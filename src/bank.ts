// Question bank + pure read logic (client-only port).
// The 1,542-question bank ships as a lazy JS chunk (dynamic import), so it
// is not part of the initial app-shell download; the service worker
// precaches it for offline use. Logic ported 1:1 from the original
// server actions / offline.ts local computations.

export type Question = {
  id: number;
  subject: string;
  kind: string;
  source: string;
  year: number;
  qno: number;
  chapter: number;
  question: string;
  options: string[];
  answer: number;
  explanation: string;
  defective: boolean;
  occ: number;
  label: string;
  sources: { kind: string; source: string; year: number }[];
};

export type HomeData = {
  total: number;
  boardTotal: number;
  collegeTotal: number;
  chapters: { chapter: number; total: number; board: number; college: number; important: number }[];
  practiced: number;
  practiceCorrect: number;
  bookmarkCount: number;
  wrongCount: number;
  uniquePracticed: number;
  streak: number;
  todayCount: number;
  revisionDue: number;
  revisionTotal: number;
  revisionNextDue: string | null;
  practiceDays: { date: string; count: number }[];
  bookmarkIds: number[];
  mockCount: number;
  mockBestPct: number;
  chapterStats: { chapter: number; attempted: number; correct: number; uniqueAttempted: number }[];
  mocks: { id: number; scope: string; total: number; correct: number; seconds: number; created_at: string }[];
};

export type BankIndex = {
  years: { year: number; total: number; boards: { source: string; total: number }[] }[];
  colleges: { source: string; total: number }[];
  chapters: { chapter: number; total: number }[];
};

type BankItem = Omit<Question, "subject" | "sources">;

let bankPromise: Promise<Question[]> | null = null;

export function loadBank(): Promise<Question[]> {
  if (!bankPromise) {
    bankPromise = import("./data/questions.json").then((mod) => {
      const items = (mod.default ?? mod) as unknown as BankItem[];
      return items.map((q) => ({ ...q, subject: "ict", sources: [] }));
    });
  }
  return bankPromise;
}

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i] as T;
    a[i] = a[j] as T;
    a[j] = t;
  }
  return a;
}

export type ExamArgs = {
  subject?: string;
  scope: "all" | "chapter" | "chapters" | "board" | "college" | "important" | "set" | "daily" | "analysis";
  chapter?: number;
  chapters?: number[];
  source?: string;
  year?: number;
  setKind?: "board" | "college";
  count?: number;
};

export function localSet(
  bank: Question[],
  view: { kind: string; source?: string; year?: number; chapter?: number; query?: string; chapters?: number[] },
  bookmarkIds: number[],
): { questions: Question[]; total: number } {
  let rows: Question[];
  if (view.kind === "board") {
    rows = bank
      .filter((q) => q.kind === "board" && q.source === view.source && q.year === view.year)
      .sort((a, b) => a.qno - b.qno || a.id - b.id);
  } else if (view.kind === "college") {
    rows = bank
      .filter((q) => q.kind === "college" && q.source === view.source)
      .sort((a, b) => b.year - a.year || a.qno - b.qno || a.id - b.id);
  } else if (view.kind === "chapter") {
    rows = bank
      .filter((q) => q.chapter === view.chapter)
      .sort((a, b) => b.year - a.year || (a.kind === b.kind ? 0 : a.kind === "board" ? -1 : 1) || a.qno - b.qno || a.id - b.id);
  } else if (view.kind === "search") {
    const needle = (view.query ?? "").trim().toLowerCase();
    rows = bank
      .filter(
        (q) =>
          q.question.toLowerCase().includes(needle) ||
          q.source.toLowerCase().includes(needle) ||
          q.label.toLowerCase().includes(needle),
      )
      .sort((a, b) => b.year - a.year || a.id - b.id)
      .slice(0, 200);
  } else if (view.kind === "bookmarks") {
    const byId = new Map(bank.map((q) => [q.id, q]));
    rows = bookmarkIds.flatMap((id) => {
      const q = byId.get(id);
      return q ? [q] : [];
    });
  } else if (view.kind === "important") {
    rows = localExam(bank, { scope: "important", count: 100, chapters: view.chapters });
  } else {
    rows = [];
  }
  return { questions: rows, total: rows.length };
}

export function localExam(bank: Question[], args: ExamArgs): Question[] {
  let rows = bank.filter((q) => !q.defective);
  const count = args.count ?? 25;
  if (args.chapters && args.chapters.length > 0 && args.scope !== "set" && args.scope !== "chapters") {
    const wantedCh = new Set(args.chapters);
    rows = rows.filter((r) => wantedCh.has(r.chapter));
  }
  if (args.scope === "chapter") rows = rows.filter((r) => r.chapter === (args.chapter ?? 1));
  else if (args.scope === "chapters") {
    const wanted = new Set(args.chapters && args.chapters.length > 0 ? args.chapters : [1, 2, 3, 4, 5, 6]);
    rows = rows.filter((r) => wanted.has(r.chapter));
  } else if (args.scope === "board") rows = rows.filter((r) => r.kind === "board");
  else if (args.scope === "college") rows = rows.filter((r) => r.kind === "college");
  else if (args.scope === "set") {
    rows = rows.filter(
      (r) =>
        r.kind === (args.setKind ?? "board") &&
        r.source === (args.source ?? "") &&
        (args.setKind === "college" || r.year === (args.year ?? 0)),
    );
    rows.sort((a, b) => b.year - a.year || a.qno - b.qno);
    return rows.slice(0, count);
  }
  const dedupe = (list: Question[]) => {
    const seen = new Set<string>();
    return list.filter((r) => {
      const k = r.question.trim();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  };
  if (args.scope === "important") {
    const groups = new Map<string, Question[]>();
    for (const r of bank) {
      const k = r.question.trim();
      if (!groups.has(k)) groups.set(k, []);
      (groups.get(k) as Question[]).push(r);
    }
    const wantedCh = args.chapters && args.chapters.length > 0 ? new Set(args.chapters) : null;
    const items = [...groups.values()].flatMap((grp) => {
      const rep = grp
        .filter((r) => !r.defective)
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
    return items.slice(0, count).map((it) => ({ ...it.rep, occ: it.occ, sources: it.sources }));
  }
  if (args.scope === "analysis") {
    const pool = dedupe(rows).map((r) => ({
      r,
      w: (1 + 2.5 * (r.occ - 1)) * (r.kind === "board" ? 1.6 : 1) * (r.year >= 2024 ? 1.5 : r.year >= 2023 ? 1.25 : 1),
    }));
    const picked: Question[] = [];
    while (picked.length < Math.min(count, pool.length)) {
      const totalW = pool.reduce((sum, x) => sum + x.w, 0);
      let roll = Math.random() * totalW;
      let idx = 0;
      for (; idx < pool.length - 1; idx++) {
        roll -= (pool[idx] as (typeof pool)[number]).w;
        if (roll <= 0) break;
      }
      picked.push((pool.splice(idx, 1)[0] as (typeof pool)[number]).r);
    }
    return picked;
  }
  if (args.scope === "daily") {
    const day = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
    let seed = 0;
    for (const ch of day) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const a = [...rows].sort((x, y) => x.id - y.id);
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const t = a[i] as Question;
      a[i] = a[j] as Question;
      a[j] = t;
    }
    return dedupe(a).slice(0, count);
  }
  return dedupe(shuffle(rows)).slice(0, count);
}

export function localBankIndex(bank: Question[]): BankIndex {
  const yearMap = new Map<number, Map<string, number>>();
  const collegeMap = new Map<string, number>();
  const chapterMap = new Map<number, number>();
  for (const q of bank) {
    chapterMap.set(q.chapter, (chapterMap.get(q.chapter) ?? 0) + 1);
    if (q.kind === "board") {
      if (!yearMap.has(q.year)) yearMap.set(q.year, new Map());
      const m = yearMap.get(q.year) as Map<string, number>;
      m.set(q.source, (m.get(q.source) ?? 0) + 1);
    } else {
      collegeMap.set(q.source, (collegeMap.get(q.source) ?? 0) + 1);
    }
  }
  const BOARD_ORDER = [
    "ঢাকা বোর্ড", "রাজশাহী বোর্ড", "কুমিল্লা বোর্ড", "চট্টগ্রাম বোর্ড", "যশোর বোর্ড",
    "সিলেট বোর্ড", "বরিশাল বোর্ড", "দিনাজপুর বোর্ড", "ময়মনসিংহ বোর্ড", "মাদ্রাসা বোর্ড",
    "সকল বোর্ড (অভিন্ন)",
  ];
  return {
    years: [...yearMap.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([year, m]) => ({
        year,
        total: [...m.values()].reduce((s, v) => s + v, 0),
        boards: [...m.entries()]
          .map(([source, total]) => ({ source, total }))
          .sort((a, b) => BOARD_ORDER.indexOf(a.source) - BOARD_ORDER.indexOf(b.source)),
      })),
    colleges: [...collegeMap.entries()]
      .map(([source, total]) => ({ source, total }))
      .sort((a, b) => b.total - a.total),
    chapters: [1, 2, 3, 4, 5, 6].map((c) => ({ chapter: c, total: chapterMap.get(c) ?? 0 })),
  };
}
