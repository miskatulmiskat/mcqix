// Offline support: question-bank cache in IndexedDB + a localStorage
// outbox queue for attempts/bookmarks/mock results made while offline.
// When connectivity returns, the queue is flushed to the server actions.
import { api, enDeep, enDigits, type ApiResponse } from "./api";

export type Question = ApiResponse<typeof api, "getQuestions">["questions"][number];
export type HomeData = ApiResponse<typeof api, "getHome">;
export type BankIndex = ApiResponse<typeof api, "getBankIndex">;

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
  if (flushing || !navigator.onLine) return 0;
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
const BANK_KEY = "bank-v3";
const BANK_AT_KEY = "bank-v3-at";
let bankCache: Question[] | null = null;
let bankDownload: Promise<Question[] | null> | null = null;
let bankDownloadActive = false;

export async function loadCachedBank(): Promise<Question[] | null> {
  if (bankCache) return bankCache;
  const bank = await idbGet<Question[]>(BANK_KEY);
  if (bank && bank.length > 0) bankCache = enDeep(bank);
  return bankCache;
}

export async function bankCachedAt(): Promise<number | null> {
  return idbGet<number>(BANK_AT_KEY);
}

/* ---------- offline download state (for the download card) ---------- */
const READY_KEY = "ict-kaj-offline-ready";
export type OfflineReady = { bankAt: number | null; fullAt: number | null; packVersion?: string | null };

export function readOfflineReady(): OfflineReady {
  try {
    const raw = localStorage.getItem(READY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<OfflineReady>;
      return { bankAt: parsed.bankAt ?? null, fullAt: parsed.fullAt ?? null, packVersion: parsed.packVersion ?? null };
    }
  } catch { /* ignore */ }
  return { bankAt: null, fullAt: null };
}

export function markOfflineReady(full: boolean, packVersion?: string): OfflineReady {
  const next = readOfflineReady();
  next.bankAt = Date.now();
  if (full) { next.fullAt = Date.now(); next.packVersion = packVersion ?? next.packVersion ?? null; }
  try { localStorage.setItem(READY_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  return next;
}

export const SUBJECT_IDS = ["ict", "civics", "geography", "islamic-history", "agriculture"] as const;

/** Download every subject's MCQ bank (paginated) and cache it for offline use. */
export function downloadBank(force = false, onProgress?: (doneSubjects: number, totalSubjects: number) => void): Promise<Question[] | null> {
  // Join an in-flight download instead of fetching the bank twice
  // (auto-cache on open + user pressing download at the same time).
  if (bankDownload && (bankDownloadActive || !force)) return bankDownload;
  bankDownloadActive = true;
  bankDownload = (async () => {
    try {
      const existing = await loadCachedBank();
      if (existing && !force) return existing;
      const byId = new Map<number, Question>();
      let doneSubjects = 0;
      for (const subject of SUBJECT_IDS) {
        let offset = 0;
        for (;;) {
          const r = await api.getQuestions({ subject, kind: "all", limit: 400, offset });
          for (const q of r.questions) byId.set(q.id, q);
          offset += r.questions.length;
          if (r.questions.length === 0 || offset >= r.total) break;
        }
        doneSubjects++;
        onProgress?.(doneSubjects, SUBJECT_IDS.length);
      }
      const all = [...byId.values()];
      // A partial bank must never replace a good cached one or be
      // reported as a finished download.
      if (all.length < 5000) throw new Error("bank incomplete");
      bankCache = all;
      await idbSet(BANK_KEY, all);
      await idbSet(BANK_AT_KEY, Date.now());
      // CQ bank too (all subjects), so CQ + model answers work offline.
      // A user-pressed "Download everything" must NOT report success
      // (or show the tick) when CQ failed — that was a false tick.
      try {
        const cqAll: unknown[] = [];
        for (const subject of SUBJECT_IDS) {
          if (subject === "ict") continue;
          let offset = 0;
          for (;;) {
            const r = await api.getCqQuestions({ subject, limit: 200, offset });
            cqAll.push(...r.questions);
            offset += r.questions.length;
            if (r.questions.length === 0 || offset >= r.total) break;
          }
        }
        if (cqAll.length <= 1000) throw new Error("cq incomplete");
        await idbSet("cq-bank", cqAll);
      } catch (e) {
        if (force) throw e;
        /* auto-cache: MCQ bank still cached; CQ retries next download */
      }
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

/* ---------- local (offline) computations over the cached bank ---------- */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i] as T; a[i] = a[j] as T; a[j] = t;
  }
  return a;
}

export function localSet(
  bank: Question[],
  view: { kind: string; subject?: string; source?: string; year?: number; chapter?: number; paper?: number; chapterName?: string; query?: string; chapters?: number[] },
  bookmarkIds: number[],
): { questions: Question[]; total: number } {
  const subject = view.subject ?? "ict";
  const mine = bank.filter((q) => q.subject === subject);
  let rows: Question[];
  if (view.kind === "board") {
    rows = mine.filter((q) => q.kind === "board" && q.source === view.source && q.year === view.year &&
      (!view.paper || q.paper === view.paper))
      .sort((a, b) => a.qno - b.qno || a.id - b.id);
  } else if (view.kind === "college") {
    rows = mine.filter((q) => q.kind === "college" && q.source === view.source &&
      (!view.paper || q.paper === view.paper) && (!view.year || q.year === view.year))
      .sort((a, b) => a.paper - b.paper || b.year - a.year || a.qno - b.qno || a.id - b.id);
  } else if (view.kind === "chapter") {
    rows = mine.filter((q) => (view.chapterName ? q.chapterName === view.chapterName : q.chapter === view.chapter) &&
      (!view.paper || q.paper === view.paper))
      .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "board" ? -1 : 1) || b.year - a.year || a.qno - b.qno || a.id - b.id);
  } else if (view.kind === "search") {
    const needle = enDigits((view.query ?? "").trim());
    rows = mine.filter((q) => q.question.includes(needle) || q.source.includes(needle) || q.label.includes(needle) || q.chapterName.includes(needle))
      .sort((a, b) => b.year - a.year || a.id - b.id).slice(0, 200);
  } else if (view.kind === "bookmarks") {
    const byId = new Map(bank.map((q) => [q.id, q]));
    rows = bookmarkIds.flatMap((id) => { const q = byId.get(id); return q ? [q] : []; });
  } else if (view.kind === "important") {
    rows = localExam(bank, { subject, scope: "important", count: 1000, chapters: view.chapters, paper: view.paper });
  } else {
    rows = [];
  }
  return { questions: rows, total: rows.length };
}

export type ExamArgs = Parameters<typeof api.getExamQuestions>[0];

/* Offline no-repeat rotation (mirror of server): served question ids
   stay out of later random exams until the pool is exhausted, then the
   cycle resets. Wrong-question priority needs server data, online only. */
const SEEN_KEY = "mcqix-exam-seen";
function loadSeen(): Set<number> {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    return new Set(raw ? (JSON.parse(raw) as number[]) : []);
  } catch { return new Set(); }
}
function saveSeen(seen: Set<number>) {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify([...seen])); } catch { /* full/blocked */ }
}
function rotatedLocal(
  rows: Question[], count: number,
  order: (pool: Question[]) => Question[] = shuffle,
): Question[] {
  const seen = loadSeen();
  const seenTexts = new Set(rows.filter((r) => seen.has(r.id)).map((r) => r.question.trim()));
  const byText = new Map<string, Question>();
  for (const r of order(rows)) {
    const k = r.question.trim();
    if (!byText.has(k)) byText.set(k, r);
  }
  const pool = [...byText.values()];
  const unseen = pool.filter((r) => !seenTexts.has(r.question.trim()));
  const need = Math.min(count, pool.length);
  let picked = order(unseen).slice(0, need);
  if (picked.length < need) {
    for (const r of rows) seen.delete(r.id);
    const used = new Set(picked.map((r) => r.id));
    picked = [...picked, ...order(pool.filter((r) => !used.has(r.id))).slice(0, need - picked.length)];
  }
  for (const r of picked) seen.add(r.id);
  saveSeen(seen);
  return shuffle(picked);
}

export function localExam(bank: Question[], args: ExamArgs): Question[] {
  const subject = args.subject ?? "ict";
  const subjects = (args.subjects ?? []).filter((x) => x && x !== "all");
  const multi = subjects.length > 1;
  let rows = bank.filter((q) => (subject === "all" || args.scope === "daily" || multi || q.subject === subject) && !q.defective && !q.doubtful);
  if (multi) rows = rows.filter((q) => subjects.includes(q.subject));
  const pickEqualLocal = (poolRows: Question[], total: number,
    order?: (pool: Question[]) => Question[]): Question[] => {
    if (!multi) return order ? rotatedLocal(poolRows, total, order) : rotatedLocal(poolRows, total);
    const base = Math.floor(total / subjects.length);
    const picked: Question[] = [];
    subjects.forEach((sub, i) => {
      const quota = base + (i < total % subjects.length ? 1 : 0);
      if (quota > 0) {
        const mine = poolRows.filter((r) => r.subject === sub);
        picked.push(...(order ? rotatedLocal(mine, quota, order) : rotatedLocal(mine, quota)));
      }
    });
    if (picked.length < total) {
      const used = new Set(picked.map((r) => r.id));
      picked.push(...rotatedLocal(poolRows.filter((r) => !used.has(r.id)), total - picked.length));
    }
    return shuffle(picked).slice(0, total);
  };
  if (args.paper) rows = rows.filter((r) => r.paper === args.paper);
  const count = args.count ?? 25;
  if (args.chapters && args.chapters.length > 0 && args.scope !== "set" && args.scope !== "chapters") {
    const wantedCh = new Set(args.chapters);
    rows = rows.filter((r) => wantedCh.has(r.chapter));
  }
  if (args.scope === "chapter") rows = rows.filter((r) => r.chapter === (args.chapter ?? 1));
  else if (args.scope === "chapters") {
    const wanted = new Set(args.chapters && args.chapters.length > 0 ? args.chapters : [1, 2, 3, 4, 5, 6]);
    rows = rows.filter((r) => wanted.has(r.chapter));
  }
  else if (args.scope === "board") rows = rows.filter((r) => r.kind === "board");
  else if (args.scope === "college") rows = rows.filter((r) => r.kind === "college");
  else if (args.scope === "set") {
    rows = rows.filter((r) => r.kind === (args.setKind ?? "board") && r.source === (args.source ?? "") &&
      (!args.paper || r.paper === args.paper) &&
      (!args.year || r.year === args.year));
    rows.sort((a, b) => b.year - a.year || a.qno - b.qno);
    return rows.slice(0, count);
  }
  if (args.scope === "important") {
    const groups = new Map<string, Question[]>();
    for (const r of bank.filter((q) => multi ? subjects.includes(q.subject) : q.subject === subject)) {
      const k = r.question.trim();
      if (!groups.has(k)) groups.set(k, []);
      (groups.get(k) as Question[]).push(r);
    }
    const wantedCh = args.chapters && args.chapters.length > 0 ? new Set(args.chapters) : null;
    const items = [...groups.values()].flatMap((grp) => {
      const rep = grp.filter((r) => !r.defective && !r.doubtful && (!args.paper || r.paper === args.paper))
        .sort((a, b) => b.year - a.year || a.id - b.id)[0];
      if (!rep) return [];
      if (wantedCh && !wantedCh.has(rep.chapter)) return [];
      const occ = Math.max(grp.length, ...grp.map((r) => r.occ));
      if (occ < 2) return [];
      const sources = [...grp]
        .sort((a, b) => (a.kind === b.kind ? b.year - a.year : a.kind === "board" ? -1 : 1))
        .map((r) => ({ kind: r.kind, source: r.source, year: r.year }));
      return [{ rep, occ, sources, latest: Math.max(...grp.map((r) => r.year)) }];
    });
    items.sort((a, b) => b.occ - a.occ || b.latest - a.latest || a.rep.id - b.rep.id);
    const chosen = multi
      ? (() => {
          const base = Math.floor(count / subjects.length);
          const out: typeof items = [];
          subjects.forEach((sub, i) => {
            const quota = base + (i < count % subjects.length ? 1 : 0);
            out.push(...items.filter((it) => it.rep.subject === sub).slice(0, quota));
          });
          if (out.length < count) {
            const used = new Set(out.map((it) => it.rep.id));
            out.push(...items.filter((it) => !used.has(it.rep.id)).slice(0, count - out.length));
          }
          return shuffle(out).slice(0, count);
        })()
      : items.slice(0, count);
    return chosen.map((it) => ({ ...it.rep, occ: it.occ, sources: it.sources }));
  }
  if (args.scope === "analysis") {
    const weightedOrder = (pool: Question[]): Question[] => {
      const items = pool.map((r) => ({
        r,
        w: (1 + 2.5 * (r.occ - 1)) * (r.kind === "board" ? 1.6 : 1) *
          (r.year >= 2024 ? 1.5 : r.year >= 2023 ? 1.25 : 1),
      }));
      const out: Question[] = [];
      while (items.length > 0) {
        const totalW = items.reduce((sum, x) => sum + x.w, 0);
        let roll = Math.random() * totalW;
        let idx = 0;
        for (; idx < items.length - 1; idx++) {
          roll -= (items[idx] as typeof items[number]).w;
          if (roll <= 0) break;
        }
        out.push((items.splice(idx, 1)[0] as typeof items[number]).r);
      }
      return out;
    };
    return pickEqualLocal(rows, count, weightedOrder);
  }
  if (args.scope === "daily") {
    // আজকের চ্যালেঞ্জ = সব বিষয় মিশিয়ে (৫ বিষয় × ২টি = ১০টি), তারিখভিত্তিক।
    const day = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
    let seed = 0;
    for (const ch of day) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const SUBJECTS = ["ict", "civics", "geography", "islamic-history", "agriculture"];
    const per = Math.ceil(count / SUBJECTS.length);
    const seenD = new Set<string>();
    const pools = SUBJECTS.map((sub) => {
      const a = rows.filter((r) => r.subject === sub).sort((x, y) => x.id - y.id);
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        const t = a[i] as Question; a[i] = a[j] as Question; a[j] = t;
      }
      return a.filter((r) => {
        const k = r.question.trim();
        if (seenD.has(k)) return false; seenD.add(k); return true;
      }).slice(0, per);
    });
    const picked: Question[] = [];
    for (let i = 0; i < per; i++) for (const pool of pools) {
      const q = pool[i]; if (q) picked.push(q);
    }
    return picked.slice(0, count);
  }
  return pickEqualLocal(rows, count);
}

export function localBankIndex(bank: Question[], subject = "ict"): BankIndex {
  const mine = bank.filter((q) => q.subject === subject);
  const yearMap = new Map<number, Map<string, number>>();
  const paperMap = new Map<number, Map<number, Map<string, number>>>();
  const collegeMap = new Map<string, Map<string, number>>();
  const chapterMap = new Map<string, { chapter: number; paper: number; name: string; total: number }>();
  for (const q of mine) {
    const ck = `${q.paper}:${q.chapter}`;
    const ch = chapterMap.get(ck) ?? { chapter: q.chapter, paper: q.paper, name: q.chapterName, total: 0 };
    ch.total++;
    if (!ch.name && q.chapterName) ch.name = q.chapterName;
    chapterMap.set(ck, ch);
    if (q.kind === "board") {
      if (!yearMap.has(q.year)) yearMap.set(q.year, new Map());
      const m = yearMap.get(q.year) as Map<string, number>;
      m.set(q.source, (m.get(q.source) ?? 0) + 1);
      if (!paperMap.has(q.paper)) paperMap.set(q.paper, new Map());
      const py = paperMap.get(q.paper) as Map<number, Map<string, number>>;
      if (!py.has(q.year)) py.set(q.year, new Map());
      const pm = py.get(q.year) as Map<string, number>;
      pm.set(q.source, (pm.get(q.source) ?? 0) + 1);
    } else {
      if (!collegeMap.has(q.source)) collegeMap.set(q.source, new Map());
      const cm = collegeMap.get(q.source) as Map<string, number>;
      const key = `${q.paper}:${q.year}`;
      cm.set(key, (cm.get(key) ?? 0) + 1);
    }
  }
  const BOARD_ORDER = ["ঢাকা বোর্ড", "রাজশাহী বোর্ড", "কুমিল্লা বোর্ড", "চট্টগ্রাম বোর্ড", "যশোর বোর্ড", "সিলেট বোর্ড", "বরিশাল বোর্ড", "দিনাজপুর বোর্ড", "ময়মনসিংহ বোর্ড", "মাদ্রাসা বোর্ড", "সকল বোর্ড", "সকল বোর্ড (অনিয়মিত)", "সকল বোর্ড (অভিন্ন)"];
  const boardList = (m: Map<string, number>) => [...m.entries()]
    .map(([source, total]) => ({ source, total }))
    .sort((a, b) => {
      const ia = BOARD_ORDER.indexOf(a.source); const ib = BOARD_ORDER.indexOf(b.source);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.source.localeCompare(b.source);
    });
  const yearList = (m: Map<number, Map<string, number>>) => [...m.entries()]
    .sort((a, b) => b[0] - a[0]).map(([year, bm]) => ({
      year,
      total: [...bm.values()].reduce((sum, v) => sum + v, 0),
      boards: boardList(bm),
    }));
  return {
    years: yearList(yearMap),
    papers: [...paperMap.entries()].sort((a, b) => a[0] - b[0]).map(([paper, ym]) => ({
      paper,
      total: yearList(ym).reduce((sum, y) => sum + y.total, 0),
      years: yearList(ym),
    })),
    colleges: [...collegeMap.entries()]
      .map(([source, sets]) => {
        const list = [...sets.entries()].map(([key, total]) => {
          const [paper = 0, year = 0] = key.split(":").map(Number);
          return { paper, year, total };
        }).sort((a, b) => a.paper - b.paper || b.year - a.year);
        return { source, total: list.reduce((sum, x) => sum + x.total, 0), sets: list };
      })
      .sort((a, b) => b.total - a.total),
    chapters: [...chapterMap.values()].sort((a, b) => a.paper - b.paper || a.chapter - b.chapter),
  };
}


/* ---------- Download everything pack: cache, resume, verify ----------
   The tick is only honest if every file is really in Cache Storage
   and both banks are really in IndexedDB. Fetching alone is not
   proof: without a controlling service worker the response may
   never be stored, and the browser may evict it later. So we put
   files into the same named caches the SW reads, skip files that
   are already cached (resume after an interrupted download is
   fast), retry failures, request persistent storage, and verify
   the whole pack before the UI shows the tick. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persist) return await navigator.storage.persist();
  } catch { /* best effort */ }
  return false;
}

function cacheNameFor(url: string): string {
  if (url.includes("/book/")) return "mcqix-book";
  if (url.includes("/qimg/")) return "mcqix-qimg";
  return "mcqix-assets";
}

export async function cachePackUrls(
  urls: string[],
  onProgress?: (done: number, total: number) => void,
): Promise<{ done: number; failed: string[] }> {
  const unique = [...new Set(urls)];
  let done = 0;
  const failed: string[] = [];
  const queue = [...unique];
  const worker = async () => {
    for (;;) {
      const url = queue.shift();
      if (!url) return;
      let ok = false;
      try {
        const cache = await caches.open(cacheNameFor(url));
        if (await cache.match(url, { ignoreSearch: true })) {
          ok = true; // already downloaded earlier — resume skips it
        } else {
          for (let attempt = 0; attempt < 3 && !ok; attempt++) {
            try {
              const res = await fetch(url, { cache: "reload" });
              if (res.ok) { await cache.put(url, res.clone()); ok = true; }
            } catch { /* retry */ }
          }
        }
      } catch { /* counted as failed below */ }
      if (!ok) failed.push(url);
      done++;
      onProgress?.(done, unique.length);
    }
  };
  await Promise.all(Array.from({ length: 8 }, () => worker()));
  return { done, failed };
}

export type PackStatus = { mcq: number; cq: number; files: number; missing: number; complete: boolean };

export async function verifyOfflinePack(urls: string[]): Promise<PackStatus> {
  const unique = [...new Set(urls)];
  const [bank, cq] = await Promise.all([
    idbGet<unknown[]>(BANK_KEY),
    idbGet<unknown[]>("cq-bank"),
  ]);
  let missing = 0;
  try {
    for (let i = 0; i < unique.length; i += 64) {
      const slice = unique.slice(i, i + 64);
      const hits = await Promise.all(slice.map((u) => caches.match(u, { ignoreSearch: true })));
      missing += hits.filter((h) => !h).length;
    }
  } catch { missing = unique.length; }
  const mcq = bank?.length ?? 0;
  const cqCount = cq?.length ?? 0;
  return {
    mcq, cq: cqCount, files: unique.length - missing, missing,
    complete: mcq >= 5000 && cqCount > 1000 && missing === 0,
  };
}

/** Clear a stale tick (cache evicted / pack from an older version). */
export function clearOfflineFull(): OfflineReady {
  const next = readOfflineReady();
  next.fullAt = null;
  next.packVersion = null;
  try { localStorage.setItem(READY_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  return next;
}
