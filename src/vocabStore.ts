// English Vocabulary progress, stored on-device (works offline, guest
// included — same pattern as settings / book highlights). Word data is
// bundled in vocabData.ts; finished sessions also log to the server
// (recordVocabActivity) so streak / today count / XP stay shared.
import { api } from "./api";

export type VocabProgress = {
  // id -> SRS stage (0 = না-জানা, 1..3 = শেখা হচ্ছে, 3 = mastered)
  stage: Record<string, number>;
  // id -> next due timestamp (ms)
  due: Record<string, number>;
  bookmarks: number[];
  // saved Question Bank-only words (lowercase keys, not in the book)
  savedWords: string[];
  // ids last answered wrong (ভুলের শব্দ)
  wrong: number[];
  // word keys marked জানি না in Flashcard (আমার খাতা shows only
  // saved words + these)
  flashUnknownWords: string[];
  // word key -> when last answered wrong. Wrong words repeat in
  // later sessions; cleared only by a correct answer on a later day.
  repeatWords: Record<string, number>;
  dailyDoneDate: string;
  // sessions waiting to sync to the server
  pending: { kind: "flashcard" | "quick" | "matching" | "spelling" | "daily" | "qbank"; correct: number; total: number }[];
};

const KEY = "ict-kaj-vocab-progress";
const EMPTY: VocabProgress = { stage: {}, due: {}, bookmarks: [], savedWords: [], wrong: [], flashUnknownWords: [], repeatWords: {}, dailyDoneDate: "", pending: [] };

export function loadVocabProgress(): VocabProgress {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...EMPTY };
    return { ...EMPTY, ...(JSON.parse(raw) as Partial<VocabProgress>) };
  } catch {
    return { ...EMPTY };
  }
}

export function saveVocabProgress(p: VocabProgress) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* ignore */ }
}

export function vocabLearnedCount(): number {
  const p = loadVocabProgress();
  return Object.values(p.stage).filter((s) => s >= 1).length;
}

const DAY = 24 * 60 * 60 * 1000;
// জানি: stage 1 → ১ দিন, stage 2 → ৩ দিন, stage 3 (mastered) → ৭ দিন পর আবার
const INTERVALS = [1, 3, 7];

export function markKnown(p: VocabProgress, id: number): VocabProgress {
  const stage = Math.min(3, (p.stage[String(id)] ?? 0) + 1);
  return {
    ...p,
    stage: { ...p.stage, [String(id)]: stage },
    due: { ...p.due, [String(id)]: Date.now() + (INTERVALS[stage - 1] ?? 7) * DAY },
    wrong: p.wrong.filter((x) => x !== id),
  };
}

export function markUnknown(p: VocabProgress, id: number): VocabProgress {
  return {
    ...p,
    stage: { ...p.stage, [String(id)]: 0 },
    due: { ...p.due, [String(id)]: Date.now() + DAY },
    wrong: p.wrong.includes(id) ? p.wrong : [id, ...p.wrong],
  };
}

export function toggleSavedWord(p: VocabProgress, key: string): VocabProgress {
  const saved = p.savedWords ?? [];
  return {
    ...p,
    savedWords: saved.includes(key) ? saved.filter((x) => x !== key) : [key, ...saved],
  };
}

export function toggleVocabBookmark(p: VocabProgress, id: number): VocabProgress {
  return {
    ...p,
    bookmarks: p.bookmarks.includes(id)
      ? p.bookmarks.filter((x) => x !== id)
      : [id, ...p.bookmarks],
  };
}

/** Log a finished session to the server; queue locally when offline. */
export async function logVocabSession(
  p: VocabProgress,
  kind: VocabProgress["pending"][number]["kind"],
  correct: number,
  total: number,
): Promise<VocabProgress> {
  if (total <= 0) return p;
  try {
    await api.recordVocabActivity({ kind, correct, total });
    return p;
  } catch {
    const next = { ...p, pending: [...p.pending, { kind, correct, total }] };
    saveVocabProgress(next);
    return next;
  }
}

/** Flush queued sessions (called when the Vocabulary section opens). */
export async function flushVocabPending(p: VocabProgress): Promise<VocabProgress> {
  if (p.pending.length === 0) return p;
  const left: VocabProgress["pending"] = [];
  for (const item of p.pending) {
    try {
      await api.recordVocabActivity(item);
    } catch {
      left.push(item);
    }
  }
  const next = { ...p, pending: left };
  saveVocabProgress(next);
  return next;
}

const dhakaDay = (t: number) =>
  new Date(t).toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });

/** Wrong → repeat queue. Correct on a later day → out of the queue. */
export function markRepeat(p: VocabProgress, word: string, correct: boolean): VocabProgress {
  const key = word.toLowerCase();
  const queue = { ...(p.repeatWords ?? {}) };
  if (!correct) {
    queue[key] = Date.now();
  } else if (queue[key] !== undefined && dhakaDay(queue[key]) < dhakaDay(Date.now())) {
    delete queue[key];
  } else {
    return p;
  }
  return { ...p, repeatWords: queue };
}
