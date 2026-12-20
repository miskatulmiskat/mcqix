// Offline support: question-bank cache in IndexedDB + a localStorage
// outbox queue for attempts/bookmarks/mock results. In this client-only
// build the "server" is the local store (see api.ts), so flushing the
// outbox applies queued items locally; the queue also drains any items
// left over from the original hosted version.
import { api } from "./api";
import type { BankIndex, ExamArgs, HomeData, Question } from "./bank";

export type { BankIndex, HomeData, Question };
export type { ExamArgs };
export { localBankIndex, localExam, localSet } from "./bank";

/* ---------- tiny IndexedDB key-value store ---------- */
const DB_NAME = "ict-kaj-offline";
const STORE = "kv";
let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

export async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openDb();
    return await new Promise<T | null>((resolve) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function idbSet(key: string, value: unknown): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    /* cache is best-effort */
  }
}

/* ---------- outbox queue (localStorage) ---------- */
export type OutboxItem =
  | { type: "attempt"; questionId: number; correct: boolean }
  | { type: "bookmark"; questionId: number; bookmarked: boolean }
  | { type: "mock"; scope: string; total: number; correct: number; seconds: number };

const OUTBOX_KEY = "ict-kaj-outbox";

export function readOutbox(): OutboxItem[] {
  try {
    const raw = localStorage.getItem(OUTBOX_KEY);
    return raw ? (JSON.parse(raw) as OutboxItem[]) : [];
  } catch {
    return [];
  }
}

function writeOutbox(items: OutboxItem[]) {
  try {
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(items));
  } catch {
    /* ignore */
  }
}

export function queueOutbox(item: OutboxItem) {
  const items = readOutbox();
  // Collapse repeated bookmark changes for the same question.
  const filtered = item.type === "bookmark"
    ? items.filter((i) => !(i.type === "bookmark" && i.questionId === item.questionId))
    : items;
  filtered.push(item);
  writeOutbox(filtered);
}

let flushing = false;
export async function flushOutbox(): Promise<number> {
  if (flushing) return 0;
  flushing = true;
  let sent = 0;
  try {
    // Re-read the queue on every pass and remove only the item just sent:
    // answers queued *while* a flush is running must never be overwritten.
    for (;;) {
      const items = readOutbox();
      const item = items[0];
      if (!item) break;
      try {
        if (item.type === "attempt") await api.recordAttempt({ questionId: item.questionId, correct: item.correct });
        else if (item.type === "bookmark") await api.setBookmark({ questionId: item.questionId, bookmarked: item.bookmarked });
        else await api.saveMockResult({ scope: item.scope, total: item.total, correct: item.correct, seconds: item.seconds });
      } catch {
        break; // still offline / server unreachable — retry later
      }
      sent++;
      const key = JSON.stringify(item);
      const current = readOutbox();
      const at = current.findIndex((i) => JSON.stringify(i) === key);
      if (at >= 0) {
        current.splice(at, 1);
        writeOutbox(current);
      }
    }
  } finally {
    flushing = false;
  }
  return sent;
}

/* ---------- question bank cache ---------- */
const BANK_KEY = "bank-v1";
const BANK_AT_KEY = "bank-v1-at";
const BANK_LEN_KEY = "bank-v1-len";
let bankCache: Question[] | null = null;
let bankDownload: Promise<Question[] | null> | null = null;
let bankDownloadActive = false;

export async function loadCachedBank(): Promise<Question[] | null> {
  if (bankCache) return bankCache;
  const bank = await idbGet<Question[]>(BANK_KEY);
  if (bank && bank.length > 0) bankCache = bank;
  return bankCache;
}

export async function bankCachedAt(): Promise<number | null> {
  return idbGet<number>(BANK_AT_KEY);
}

/** Cached bank size without deserialising all 1,542 questions. */
export async function bankCachedLength(): Promise<number | null> {
  return idbGet<number>(BANK_LEN_KEY);
}

/* ---------- offline download state (for the download card) ---------- */
const READY_KEY = "ict-kaj-offline-ready";
export type OfflineReady = { bankAt: number | null; fullAt: number | null };

export function readOfflineReady(): OfflineReady {
  try {
    const raw = localStorage.getItem(READY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<OfflineReady>;
      return { bankAt: parsed.bankAt ?? null, fullAt: parsed.fullAt ?? null };
    }
  } catch { /* ignore */ }
  return { bankAt: null, fullAt: null };
}

export function markOfflineReady(full: boolean): OfflineReady {
  const next = readOfflineReady();
  next.bankAt = Date.now();
  if (full) next.fullAt = Date.now();
  try { localStorage.setItem(READY_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  return next;
}

/** Download the full bank chapter by chapter and cache it for offline use. */
export function downloadBank(force = false, onProgress?: (doneChapters: number, totalChapters: number) => void): Promise<Question[] | null> {
  // Join an in-flight download instead of fetching the bank twice
  // (auto-cache on open + user pressing download at the same time).
  if (bankDownload && (bankDownloadActive || !force)) return bankDownload;
  bankDownloadActive = true;
  bankDownload = (async () => {
    try {
      // Already cached: don't deserialise the whole bank just to check.
      if (!force && (await bankCachedAt()) !== null) return bankCache;
      const byId = new Map<number, Question>();
      for (let chapter = 1; chapter <= 6; chapter++) {
        const r = await api.getQuestions({ kind: "chapter", chapter, limit: 400, offset: 0 });
        if (r.questions.length === 0) throw new Error(`chapter ${chapter} empty`);
        for (const q of r.questions) byId.set(q.id, q);
        onProgress?.(chapter, 6);
      }
      const all = [...byId.values()];
      // A partial bank must never replace a good cached one or be
      // reported as a finished download.
      if (all.length < 1000) throw new Error("bank incomplete");
      bankCache = all;
      await idbSet(BANK_KEY, all);
      await idbSet(BANK_AT_KEY, Date.now());
      await idbSet(BANK_LEN_KEY, all.length);
      return bankCache;
    } catch {
      // Forced (user-pressed) download reports failure honestly instead
      // of passing off the old cache as a fresh download.
      return force ? null : loadCachedBank();
    } finally {
      bankDownloadActive = false;
    }
  })();
  return bankDownload;
}

