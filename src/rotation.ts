// Rotation: every practice session gives NEW questions first.
// Unseen items come before seen ones; when the whole pool has been
// seen, a fresh cycle starts. Wrong / জানি-না words return in later
// sessions too, but capped so they never crowd out the new ones.
// Seen keys persist on-device per scope (works offline, guest too).

const KEY = "ict-kaj-memorizing-rotation-v1";

type Store = Record<string, string[]>;

function load(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Store;
  } catch { /* ignore */ }
  return {};
}
function save(store: Store) {
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* ignore */ }
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j] as T; a[j] = t as T;
  }
  return a;
}

/** Stable short scope id from a pool's keys (same pool = same scope). */
export function poolScope(prefix: string, keys: string[]): string {
  let h = 5381;
  const joined = [...keys].sort().join("|");
  for (let i = 0; i < joined.length; i++) {
    h = ((h << 5) + h + joined.charCodeAt(i)) >>> 0;
  }
  return `${prefix}:${keys.length}:${h.toString(36)}`;
}

/**
 * Pick `count` items from `items`, unseen first.
 * - Same key never twice in one pick.
 * - `priorityKeys` (wrong / জানি না) return first, capped at a third
 *   of the session so new questions always dominate.
 * - Picked keys are remembered; after the pool is exhausted the
 *   cycle resets and everything is new again.
 */
export function rotatePick<T>(
  scope: string,
  items: T[],
  count: number,
  keyOf: (item: T) => string,
  priorityKeys?: Set<string>,
): T[] {
  if (items.length === 0 || count <= 0) return [];
  // Dedupe by key (shuffled first, so a word living in two resources
  // can come from either side across sessions).
  const byKey = new Map<string, T>();
  for (const item of shuffle(items)) {
    const k = keyOf(item);
    if (!byKey.has(k)) byKey.set(k, item);
  }
  const pool = [...byKey.entries()].map(([key, item]) => ({ key, item }));
  const take = Math.min(count, pool.length);

  const store = load();
  const poolKeys = new Set(pool.map((p) => p.key));
  const seen = new Set((store[scope] ?? []).filter((k) => poolKeys.has(k)));

  const priority = shuffle(pool.filter((p) => priorityKeys?.has(p.key)));
  const unseen = shuffle(pool.filter((p) => !seen.has(p.key) && !priorityKeys?.has(p.key)));
  const seenRest = shuffle(pool.filter((p) => seen.has(p.key) && !priorityKeys?.has(p.key)));

  const picked: { key: string; item: T }[] = [];
  const used = new Set<string>();
  const add = (list: { key: string; item: T }[], max: number) => {
    for (const p of list) {
      if (picked.length >= Math.min(max, take)) break;
      if (used.has(p.key)) continue;
      used.add(p.key);
      picked.push(p);
    }
  };
  // Wrong words return, but at most a third of the session (unless
  // the whole pool fits in the session anyway).
  const priorityCap = pool.length <= take ? take : Math.max(1, Math.ceil(take / 3));
  add(priority, priorityCap);
  add(unseen, take);
  const dippedIntoSeen = picked.length < take;
  add(seenRest, take);
  add(priority, take); // still short (tiny pool): remaining priority

  // Remember: if we had to dip into seen items, the cycle is done —
  // start fresh with only this session's picks marked seen, so the
  // rest count as new next time.
  store[scope] = dippedIntoSeen
    ? picked.map((p) => p.key)
    : [...new Set([...seen, ...picked.map((p) => p.key)])];
  save(store);

  return shuffle(picked).map((p) => p.item);
}
