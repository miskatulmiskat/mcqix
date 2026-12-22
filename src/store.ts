// Per-user data store (client-only port): attempts, bookmarks, mock
// results, the spaced-repetition review queue, vocabulary activity and
// the exam no-repeat rotation, persisted in localStorage under the
// original `ict-kaj-*` key family so the naming stays consistent with
// settings/profile keys. Guest mode is the only mode in this build; a
// future Supabase sync can layer on top of this shape (it mirrors the
// original SQLite tables).

export type Attempt = { id: number; questionId: number; correct: boolean; createdAt: number };
export type Bookmark = { questionId: number; createdAt: number };
export type MockResult = {
  id: number; scope: string; total: number; correct: number; seconds: number; createdAt: number;
};
export type ReviewItem = { questionId: number; stage: number; dueAt: number; updatedAt: number };
export type VocabActivity = { kind: string; correct: number; total: number; createdAt: number };

export type UserData = {
  attempts: Attempt[];
  bookmarks: Bookmark[];
  mocks: MockResult[];
  review: ReviewItem[];
  vocab: VocabActivity[];
  examSeen: number[];
  nextAttemptId: number;
  nextMockId: number;
};

const KEY = "ict-kaj-userdata-v1";

const empty = (): UserData => ({
  attempts: [], bookmarks: [], mocks: [], review: [], vocab: [], examSeen: [],
  nextAttemptId: 1, nextMockId: 1,
});

let cache: UserData | null = null;

export function loadUserData(): UserData {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserData>;
      // Merge defaults so data saved by older builds (no vocab/examSeen)
      // keeps its progress and gains the new fields empty.
      const merged: UserData = { ...empty(), ...parsed };
      if (!Array.isArray(merged.attempts)) merged.attempts = [];
      if (!Array.isArray(merged.bookmarks)) merged.bookmarks = [];
      if (!Array.isArray(merged.mocks)) merged.mocks = [];
      if (!Array.isArray(merged.review)) merged.review = [];
      if (!Array.isArray(merged.vocab)) merged.vocab = [];
      if (!Array.isArray(merged.examSeen)) merged.examSeen = [];
      if (typeof merged.nextAttemptId !== "number" || merged.nextAttemptId < 1) {
        merged.nextAttemptId = merged.attempts.reduce((m, a) => Math.max(m, a.id), 0) + 1;
      }
      if (typeof merged.nextMockId !== "number" || merged.nextMockId < 1) {
        merged.nextMockId = merged.mocks.reduce((m, a) => Math.max(m, a.id), 0) + 1;
      }
      cache = merged;
      return cache;
    }
  } catch {
    /* corrupted storage falls back to empty */
  }
  cache = empty();
  return cache;
}

export function saveUserData(data: UserData): void {
  cache = data;
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* storage full/unavailable: keep in-memory copy for the session */
  }
}

/** Load, mutate in place, persist. Returns the (cached) data object. */
export function updateUserData(mutator: (data: UserData) => void): UserData {
  const data = loadUserData();
  mutator(data);
  saveUserData(data);
  return data;
}

export function clearUserData(): void {
  cache = empty();
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
