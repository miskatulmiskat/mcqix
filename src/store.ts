// Per-user data store (client-only port): attempts, bookmarks, mock
// results and the spaced-repetition review queue, persisted in
// localStorage under the original `ict-kaj-*` key family so the naming
// stays consistent with settings/profile keys. Guest mode is the only
// mode in this build; a future Supabase sync can layer on top of this
// shape (it mirrors the original SQLite tables).

export type Attempt = { id: number; questionId: number; correct: boolean; createdAt: number };
export type Bookmark = { questionId: number; createdAt: number };
export type MockResult = {
  id: number; scope: string; total: number; correct: number; seconds: number; createdAt: number;
};
export type ReviewItem = { questionId: number; stage: number; dueAt: number; updatedAt: number };

export type UserData = {
  attempts: Attempt[];
  bookmarks: Bookmark[];
  mocks: MockResult[];
  review: ReviewItem[];
  nextAttemptId: number;
  nextMockId: number;
};

const KEY = "ict-kaj-userdata-v1";

const empty = (): UserData => ({
  attempts: [], bookmarks: [], mocks: [], review: [], nextAttemptId: 1, nextMockId: 1,
});

let cache: UserData | null = null;

export function loadUserData(): UserData {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UserData>;
      cache = { ...empty(), ...parsed };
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

export function clearUserData(): void {
  cache = empty();
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
