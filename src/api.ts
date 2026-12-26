// Static client API for MCQix (v1.5.0 deploy): a faithful port of the
// Space server actions (server/src/actions.ts) to bundled question
// banks (./bank.ts, lazy per-subject JSON) + per-user data in
// localStorage (./store.ts). No server, no network: every method
// resolves locally, so the app works fully offline once loaded.
//
// Method names, argument shapes and response shapes match the server
// actions exactly (plus getHome's all-subject totals and CQ
// chapter/chapterName), so client code written against the RPC client
// keeps working unchanged.

import {
  SUBJECT_IDS, findQuestion, loadAllMcq, loadAllSubjects, loadSubject,
  questionsByIds, subjectOfQuestionId,
  type CqOut, type QuestionOut,
} from "./bank";
import {
  clearUserData, loadUserData, saveUserData, type UserData,
} from "./store";

/* User reads English digits only (2026-12-22): every string the bank
   returns (question text, options, explanations, labels, CQ answers…)
   is shown with 0-9 instead of ০-৯. Identifier/filter fields keep
   their original value so they still match the bank when sent back;
   their display sites convert separately. Memorizing data is bundled
   client-side and never passes through here, so it keeps Bengali
   digits. */
const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
export const enDigits = (s: string) =>
  s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));

const KEEP_KEYS = new Set([
  "chapterName", "source", "board", "subject", "kind", "scope", "id", "key", "name",
]);

export function enDeep<T>(value: T): T {
  if (typeof value === "string") return enDigits(value) as T;
  if (Array.isArray(value)) return value.map((v) => enDeep(v)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = KEEP_KEYS.has(k) && typeof v === "string" ? v : enDeep(v);
    }
    return out as T;
  }
  return value;
}

// Display uses English digits; bank text has Bengali digits, so search
// matches both forms of the query.
const bnDigits = (s: string) => s.replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)] ?? d);

/** SQLite LIKE %needle% equivalent (ASCII case-insensitive substring). */
const likeIncludes = (haystack: string, needle: string) =>
  haystack.toLowerCase().includes(needle.toLowerCase());

const DAY_MS = 24 * 60 * 60 * 1000;
const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });

// Spaced repetition: wrong → review tomorrow (stage 0); correct recall at
// stage 0 → +3 days (stage 1), stage 1 → +7 days (stage 2), stage 2 →
// mastered (removed from queue). Wrong again resets to stage 0.
function scheduleReview(data: UserData, questionId: number, correct: boolean) {
  const existing = data.review.find((r) => r.questionId === questionId);
  const now = Date.now();
  if (!correct) {
    if (existing) {
      existing.stage = 0;
      existing.dueAt = now + DAY_MS;
      existing.updatedAt = now;
    } else {
      data.review.push({ questionId, stage: 0, dueAt: now + DAY_MS, updatedAt: now });
    }
    return;
  }
  if (!existing) return;
  const nextStage = existing.stage + 1;
  if (nextStage >= 3) {
    data.review = data.review.filter((r) => r.questionId !== questionId);
    return;
  }
  existing.stage = nextStage;
  existing.dueAt = now + (nextStage === 1 ? 3 : 7) * DAY_MS;
  existing.updatedAt = now;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j] as T; a[j] = t as T;
  }
  return a;
}

/* No-repeat rotation for random exams (Mock/Quick/chapter practice):
   questions already served are excluded from later exams until the
   pool runs out, then the cycle resets and starts again. Exception:
   wrong questions still in ভুলের খাতা (review queue) keep returning —
   up to a quarter of each exam — until mastered. Identical question
   text across boards counts as the same question. Served ids persist
   in the user store (examSeen). */
function pickRotated(
  rows: QuestionOut[], count: number,
  order: (pool: QuestionOut[]) => QuestionOut[] = shuffle,
): QuestionOut[] {
  const data = loadUserData();
  const seenIds = new Set(data.examSeen);
  const wrongIds = new Set(data.review.map((r) => r.questionId));
  const seenTexts = new Set(
    rows.filter((r) => seenIds.has(r.id)).map((r) => r.question.trim()),
  );
  // One representative per identical question text.
  const byText = new Map<string, QuestionOut>();
  for (const r of order(rows)) {
    const k = r.question.trim();
    if (!byText.has(k)) byText.set(k, r);
  }
  const pool = [...byText.values()];
  const wrongPool = shuffle(pool.filter((r) => wrongIds.has(r.id)));
  const wrongTake = Math.min(wrongPool.length, Math.floor(count / 4));
  const wrongPicked = wrongPool.slice(0, wrongTake);
  const wrongPickedIds = new Set(wrongPicked.map((r) => r.id));
  const unseen = pool.filter(
    (r) => !seenTexts.has(r.question.trim()) && !wrongPickedIds.has(r.id),
  );
  const need = Math.min(count, pool.length) - wrongPicked.length;
  let picked = order(unseen).slice(0, need);
  if (picked.length < need) {
    // Pool exhausted: reset this pool's cycle and fill from the rest.
    const poolIds = new Set(rows.map((r) => r.id));
    data.examSeen = data.examSeen.filter((id) => !poolIds.has(id));
    const usedIds = new Set([...picked, ...wrongPicked].map((r) => r.id));
    const rest = order(pool.filter((r) => !usedIds.has(r.id)));
    picked = [...picked, ...rest.slice(0, need - picked.length)];
  }
  const served = shuffle([...wrongPicked, ...picked]);
  if (served.length > 0) {
    const seen = new Set(data.examSeen);
    for (const r of served) seen.add(r.id);
    data.examSeen = [...seen];
    saveUserData(data);
  }
  return served;
}

const raw = {
  /** Loads every subject bank (idempotent); returns total MCQ count. */
  async seedQuestions(_args: Record<string, never> = {}) {
    const banks = await loadAllSubjects();
    return { total: banks.reduce((sum, b) => sum + b.mcq.length, 0) };
  },

  /** Bank totals, per-chapter counts, practice stats, recent mocks. */
  async getHome(args: { subject?: string } = {}) {
    const subject = args.subject ?? "ict";
    const bank = await loadSubject(subject);
    const all = bank.mcq;
    type ChAgg = {
      chapter: number; paper: number; name: string; total: number;
      board: number; college: number; important: number; cq: number;
    };
    const chapterAgg = new Map<string, ChAgg>();
    let boardTotal = 0;
    const textGroups = new Map<string, { key: string; occ: number; size: number }>();
    for (const q of all) {
      const key = `${q.paper}:${q.chapter}`;
      const agg = chapterAgg.get(key) ?? {
        chapter: q.chapter, paper: q.paper, name: q.chapterName,
        total: 0, board: 0, college: 0, important: 0, cq: 0,
      };
      agg.total++;
      if (q.kind === "board") { boardTotal++; agg.board++; } else agg.college++;
      if (!agg.name && q.chapterName) agg.name = q.chapterName;
      chapterAgg.set(key, agg);
      const k = q.question.trim();
      const g = textGroups.get(k) ?? { key, occ: 0, size: 0 };
      g.occ = Math.max(g.occ, q.occ); g.size++;
      textGroups.set(k, g);
    }
    for (const g of textGroups.values()) {
      if (Math.max(g.occ, g.size) >= 2) {
        const agg = chapterAgg.get(g.key);
        if (agg) agg.important++;
      }
    }
    for (const r of bank.cq) {
      const agg = chapterAgg.get(`${r.paper}:${r.chapter}`);
      if (agg) agg.cq++;
    }

    const data = loadUserData();
    const atts = [...data.attempts].sort((a, b) => a.id - b.id);
    const chapterOf = new Map(all.map((q) => [q.id, `${q.paper}:${q.chapter}`]));
    const statMap = new Map<string, { attempted: number; correct: number; unique: Set<number> }>();
    const wrongIds = new Set<number>();
    const allWrongIds = new Set<number>();
    const uniqueAll = new Set<number>();
    const practiceDays = new Set<string>();
    const practiceDayCounts = new Map<string, number>();
    const todayKey = dayKey(new Date());
    let todayCount = 0;
    let practiced = 0;
    let practiceCorrect = 0;
    let allPracticeCorrect = 0;
    for (const a of atts) {
      // Streak/today and the all-subject totals count every subject;
      // the per-subject stats only this one.
      const dk = dayKey(new Date(a.createdAt));
      practiceDays.add(dk);
      practiceDayCounts.set(dk, (practiceDayCounts.get(dk) ?? 0) + 1);
      if (dk === todayKey) todayCount++;
      if (a.correct) allPracticeCorrect++;
      if (a.correct) allWrongIds.delete(a.questionId); else allWrongIds.add(a.questionId);
      const key = chapterOf.get(a.questionId);
      if (!key) continue;
      practiced++;
      if (a.correct) practiceCorrect++;
      const st = statMap.get(key) ?? { attempted: 0, correct: 0, unique: new Set<number>() };
      st.attempted++; if (a.correct) st.correct++;
      st.unique.add(a.questionId);
      statMap.set(key, st);
      uniqueAll.add(a.questionId);
      if (a.correct) wrongIds.delete(a.questionId); else wrongIds.add(a.questionId);
    }
    let vocabCorrect = 0; let vocabToday = 0;
    for (const v of data.vocab) {
      vocabCorrect += v.correct;
      const dk = dayKey(new Date(v.createdAt));
      practiceDays.add(dk);
      practiceDayCounts.set(dk, (practiceDayCounts.get(dk) ?? 0) + v.total);
      if (dk === todayKey) { todayCount += v.total; vocabToday += v.total; }
    }
    let streak = 0;
    const cursor = new Date();
    if (!practiceDays.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
    while (practiceDays.has(dayKey(cursor))) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }
    const nowMs = Date.now();
    const revisionDue = data.review.filter((r) => r.dueAt <= nowMs).length;
    const upcoming = data.review.map((r) => r.dueAt).filter((t) => t > nowMs).sort((a, b) => a - b);
    const allMocks = [...data.mocks].sort((a, b) => b.id - a.id);
    const mocks = allMocks.slice(0, 8);
    const mockBestPct = allMocks.reduce(
      (best, m) => Math.max(best, m.total > 0 ? Math.round((m.correct / m.total) * 100) : 0), 0);
    const chapters = [...chapterAgg.values()]
      .sort((a, b) => a.paper - b.paper || a.chapter - b.chapter);
    return {
      total: all.length, boardTotal, collegeTotal: all.length - boardTotal,
      cqTotal: bank.cq.length,
      chapters,
      practiced, bookmarkCount: data.bookmarks.length, wrongCount: wrongIds.size,
      // All-subject practice totals (Profile stats across every subject).
      allPracticed: atts.length, allPracticeCorrect, allWrongCount: allWrongIds.size,
      uniquePracticed: uniqueAll.size, streak, todayCount,
      revisionDue, revisionTotal: data.review.length,
      revisionNextDue: upcoming[0] ? new Date(upcoming[0]).toISOString() : null,
      practiceDays: [...practiceDayCounts.entries()]
        .map(([date, count]) => ({ date, count }))
        .sort((a, b) => a.date.localeCompare(b.date)),
      bookmarkIds: data.bookmarks.map((b) => b.questionId),
      mockCount: allMocks.length, mockBestPct,
      chapterStats: chapters.map((c) => {
        const st = statMap.get(`${c.paper}:${c.chapter}`);
        return {
          chapter: c.chapter, paper: c.paper, attempted: st?.attempted ?? 0,
          correct: st?.correct ?? 0, uniqueAttempted: st?.unique.size ?? 0,
        };
      }),
      practiceCorrect,
      vocabCorrect, vocabToday,
      mocks: mocks.map((m) => ({
        id: m.id, scope: m.scope, total: m.total, correct: m.correct,
        seconds: m.seconds, created_at: new Date(m.createdAt).toISOString(),
      })),
    };
  },

  /** Year/paper/board sets, college sets and chapter counts for the bank browser. */
  async getBankIndex(args: { subject?: string } = {}) {
    const subject = args.subject ?? "ict";
    const all = (await loadSubject(subject)).mcq;
    const yearMap = new Map<number, Map<string, number>>();
    const paperMap = new Map<number, Map<number, Map<string, number>>>();
    const collegeMap = new Map<string, Map<string, number>>();
    const chapterMap = new Map<string, { chapter: number; paper: number; name: string; total: number }>();
    for (const q of all) {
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
  },

  /**
   * Questions for a board set, college, chapter, whole subject (offline
   * download), or a text search. `limit` is honoured as requested — no
   * cap — so chapter lists and offline downloads can page past 400.
   */
  async getQuestions(args: {
    subject?: string;
    kind: "board" | "college" | "chapter" | "search" | "all";
    source?: string; year?: number; chapter?: number; paper?: number;
    chapterName?: string; query?: string; limit?: number; offset?: number;
  }) {
    const subject = args.subject ?? "ict";
    const limit = args.limit ?? 100;
    const offset = args.offset ?? 0;
    const mine = (await loadSubject(subject)).mcq;
    let rows: QuestionOut[];
    if (args.kind === "board") {
      rows = mine.filter((q) => q.kind === "board" &&
        q.source === (args.source ?? "") && q.year === (args.year ?? 0) &&
        (!args.paper || q.paper === args.paper))
        .sort((a, b) => a.qno - b.qno || a.id - b.id);
    } else if (args.kind === "college") {
      rows = mine.filter((q) => q.kind === "college" &&
        q.source === (args.source ?? "") &&
        (!args.paper || q.paper === args.paper) &&
        (!args.year || q.year === args.year))
        .sort((a, b) => a.paper - b.paper || b.year - a.year || a.qno - b.qno || a.id - b.id);
    } else if (args.kind === "chapter") {
      rows = mine.filter((q) =>
        (args.chapterName ? q.chapterName === args.chapterName : q.chapter === (args.chapter ?? 1)) &&
        (!args.paper || q.paper === args.paper))
        .sort((a, b) =>
          (a.kind === b.kind ? 0 : a.kind === "board" ? -1 : 1) ||
          b.year - a.year ||
          a.qno - b.qno || a.id - b.id);
    } else if (args.kind === "all") {
      rows = [...mine].sort((a, b) => a.id - b.id);
    } else {
      const rawQ = (args.query ?? "").trim();
      const qBn = bnDigits(rawQ);
      rows = mine.filter((q) =>
        likeIncludes(q.question, rawQ) || likeIncludes(q.question, qBn) ||
        likeIncludes(q.source, rawQ) ||
        likeIncludes(q.label, rawQ) || likeIncludes(q.label, qBn) ||
        likeIncludes(q.chapterName, rawQ) || likeIncludes(q.chapterName, qBn))
        .sort((a, b) => b.year - a.year || a.id - b.id)
        .slice(0, 200);
    }
    return {
      total: rows.length,
      questions: rows.slice(offset, offset + limit),
    };
  },

  /** Shuffled, non-defective exam/mock set for the chosen scope. */
  async getExamQuestions(args: {
    subject?: string;
    /* v2.9.0 multi-subject Exam: equal questions per subject. */
    subjects?: string[];
    scope: "all" | "chapter" | "chapters" | "board" | "college" |
      "important" | "set" | "daily" | "analysis";
    chapter?: number; chapters?: number[]; paper?: number;
    source?: string; year?: number; setKind?: "board" | "college";
    count?: number;
  }) {
    const subject = args.subject ?? "ict";
    const subjects = (args.subjects ?? []).filter((x) => x && x !== "all");
    const multi = subjects.length > 1;
    const count = args.count ?? 25;
    const pool = subject === "all" || args.scope === "daily" || multi
      ? await loadAllMcq()
      : (await loadSubject(subject)).mcq;
    let rows = pool.filter((q) => !q.defective && !q.doubtful);
    if (multi) rows = rows.filter((q) => subjects.includes(q.subject));
    /* Equal split across chosen subjects (remainder to the first ones);
       a short subject pool is topped up from the others. */
    const pickEqual = (poolRows: QuestionOut[], total: number,
      order?: (pool: QuestionOut[]) => QuestionOut[]): QuestionOut[] => {
      if (!multi) return order ? pickRotated(poolRows, total, order) : pickRotated(poolRows, total);
      const base = Math.floor(total / subjects.length);
      const picked: QuestionOut[] = [];
      subjects.forEach((sub, i) => {
        const quota = base + (i < total % subjects.length ? 1 : 0);
        if (quota > 0) {
          const mine = poolRows.filter((r) => r.subject === sub);
          picked.push(...(order ? pickRotated(mine, quota, order) : pickRotated(mine, quota)));
        }
      });
      if (picked.length < total) {
        const used = new Set(picked.map((r) => r.id));
        const rest = poolRows.filter((r) => !used.has(r.id));
        picked.push(...pickRotated(rest, total - picked.length));
      }
      return shuffle(picked).slice(0, total);
    };
    if (args.paper) rows = rows.filter((r) => r.paper === args.paper);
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
      rows = rows.filter((r) =>
        r.kind === (args.setKind ?? "board") && r.source === (args.source ?? "") &&
        (!args.paper || r.paper === args.paper) &&
        (!args.year || r.year === args.year));
      rows.sort((a, b) => b.year - a.year || a.qno - b.qno);
      return { questions: rows.slice(0, count) };
    }
    if (args.scope === "important") {
      // Group identical questions across boards AND colleges; occurrence
      // count = number of sources (or recorded occ if higher). Strict
      // frequency order: x4 first, then x3, x2 (newest year breaks ties).
      const allRows = multi ? await loadAllMcq() : (await loadSubject(subject)).mcq;
      const groups = new Map<string, QuestionOut[]>();
      for (const r of allRows) {
        const k = r.question.trim();
        if (!groups.has(k)) groups.set(k, []);
        (groups.get(k) as QuestionOut[]).push(r);
      }
      const wantedCh = args.chapters && args.chapters.length > 0 ? new Set(args.chapters) : null;
      const items = [...groups.values()].flatMap((grp) => {
        const rep = grp.filter((r) => !r.defective && !r.doubtful &&
          (!args.paper || r.paper === args.paper))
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
      return {
        questions: chosen.map((it) => ({
          ...it.rep, occ: it.occ, sources: it.sources,
        })),
      };
    }
    if (args.scope === "analysis") {
      // বই থেকে বিশ্লেষণ: smart weighted pick — recurring questions,
      // board questions and recent years get higher weight (topics the
      // marked book/bank emphasizes most), still shuffled each time.
      // No-repeat rotation applies too (wrong questions exempt).
      const weightedOrder = (poolRows: QuestionOut[]): QuestionOut[] => {
        const items = poolRows.map((r) => ({
          r,
          w: (1 + 2.5 * (r.occ - 1)) * (r.kind === "board" ? 1.6 : 1) *
            (r.year >= 2024 ? 1.5 : r.year >= 2023 ? 1.25 : 1),
        }));
        const out: QuestionOut[] = [];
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
      return { questions: pickEqual(rows, count, weightedOrder) };
    }
    if (args.scope === "daily") {
      // আজকের চ্যালেঞ্জ = সব বিষয় মিশিয়ে: প্রতিটি বিষয় থেকে সমান ভাগ
      // (১০টি হলে ৫ বিষয় × ২টি), তারিখ অনুযায়ী নির্দিষ্ট সেট।
      const day = dayKey(new Date());
      let seed = 0;
      for (const ch of day) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
      const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      const per = Math.ceil(count / SUBJECT_IDS.length);
      const seenD = new Set<string>();
      const pools = SUBJECT_IDS.map((sub) => {
        const a = rows.filter((r) => r.subject === sub).sort((x, y) => x.id - y.id);
        for (let i = a.length - 1; i > 0; i--) {
          const j = Math.floor(rand() * (i + 1));
          const t = a[i]; a[i] = a[j] as typeof a[number]; a[j] = t as typeof a[number];
        }
        return a.filter((r) => {
          const k = r.question.trim();
          if (seenD.has(k)) return false; seenD.add(k); return true;
        }).slice(0, per);
      });
      const picked: QuestionOut[] = [];
      for (let i = 0; i < per; i++) for (const p of pools) {
        const q = p[i]; if (q) picked.push(q);
      }
      return { questions: picked.slice(0, count) };
    }
    // Random pool with no-repeat rotation: served questions stay out
    // of later exams until the pool is exhausted, then it restarts.
    // Wrong questions (ভুলের খাতা) are the exception and repeat.
    return { questions: pickEqual(rows, count) };
  },

  /** Records one practice answer for progress stats. */
  async recordAttempt(args: { questionId: number; correct: boolean }) {
    const exists = await findQuestion(args.questionId);
    if (!exists) throw new Error("প্রশ্নটি পাওয়া যায়নি।");
    const data = loadUserData();
    data.attempts.push({
      id: data.nextAttemptId++, questionId: args.questionId,
      correct: args.correct, createdAt: Date.now(),
    });
    scheduleReview(data, args.questionId, args.correct);
    saveUserData(data);
    return { ok: true };
  },

  /** Saves a finished mock/exam result to history. */
  async saveMockResult(args: {
    scope: string; total: number; correct: number; seconds: number;
  }) {
    if (args.correct > args.total) {
      throw new Error("সঠিক উত্তরের সংখ্যা মোট প্রশ্নের বেশি হতে পারে না।");
    }
    const data = loadUserData();
    const id = data.nextMockId++;
    data.mocks.push({ id, ...args, createdAt: Date.now() });
    saveUserData(data);
    return { id };
  },

  /** Bookmarks or un-bookmarks a question. */
  async toggleBookmark(args: { questionId: number }) {
    const data = loadUserData();
    const at = data.bookmarks.findIndex((b) => b.questionId === args.questionId);
    if (at >= 0) {
      data.bookmarks.splice(at, 1);
      saveUserData(data);
      return { bookmarked: false };
    }
    data.bookmarks.push({ questionId: args.questionId, createdAt: Date.now() });
    saveUserData(data);
    return { bookmarked: true };
  },

  /** Sets a question's bookmarked state explicitly (used by offline sync). */
  async setBookmark(args: { questionId: number; bookmarked: boolean }) {
    if (args.bookmarked) {
      const exists = await findQuestion(args.questionId);
      if (!exists) throw new Error("প্রশ্নটি পাওয়া যায়নি।");
    }
    const data = loadUserData();
    const at = data.bookmarks.findIndex((b) => b.questionId === args.questionId);
    if (args.bookmarked && at < 0) {
      data.bookmarks.push({ questionId: args.questionId, createdAt: Date.now() });
    } else if (!args.bookmarked && at >= 0) {
      data.bookmarks.splice(at, 1);
    }
    saveUserData(data);
    return { bookmarked: args.bookmarked };
  },

  /** Bookmarked questions, newest first. */
  async listBookmarks(_args: Record<string, never> = {}) {
    const data = loadUserData();
    const ids = [...data.bookmarks]
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((b) => b.questionId);
    return { questions: await questionsByIds(ids) };
  },

  /** Questions last answered wrong in practice/mock (ভুলের খাতা). */
  async getWrongList(_args: Record<string, never> = {}) {
    const data = loadUserData();
    const wrong = new Set<number>();
    for (const a of [...data.attempts].sort((x, y) => x.id - y.id)) {
      if (a.correct) wrong.delete(a.questionId);
      else wrong.add(a.questionId);
    }
    return { questions: await questionsByIds([...wrong].reverse()) };
  },

  /**
   * AI explanation needs a server, which the static build does not
   * have — always throws the Bengali fallback (the book explanation
   * bundled with each question remains available in the UI).
   */
  async explainWithAI(_args: { questionId: number }): Promise<{ explanation: string }> {
    throw new Error("AI ব্যাখ্যা এখন পাওয়া যাচ্ছে না।");
  },

  /** Due spaced-repetition questions from the wrong-answer notebook. */
  async getRevisionQuestions(args: { limit?: number; includeUpcoming?: boolean } = {}) {
    const limit = args.limit ?? 30;
    const includeUpcoming = args.includeUpcoming ?? false;
    const data = loadUserData();
    const rows = [...data.review].sort((a, b) => a.dueAt - b.dueAt);
    const nowMs = Date.now();
    const due = rows.filter((r) => r.dueAt <= nowMs);
    const picked = (includeUpcoming ? rows : due).slice(0, limit);
    const upcoming = rows.map((r) => r.dueAt).filter((t) => t > nowMs).sort((a, b) => a - b);
    return {
      questions: await questionsByIds(picked.map((r) => r.questionId)),
      stages: picked.map((r) => r.stage),
      dueCount: due.length, total: rows.length,
      nextDue: upcoming[0] ? new Date(upcoming[0]).toISOString() : null,
    };
  },

  /** Records a finished English Vocabulary session (streak/today/XP). */
  async recordVocabActivity(args: {
    kind: "flashcard" | "quick" | "matching" | "spelling" | "daily" | "qbank";
    correct: number; total: number;
  }) {
    if (args.correct > args.total) {
      throw new Error("সঠিক উত্তরের সংখ্যা মোটের বেশি হতে পারে না।");
    }
    const data = loadUserData();
    data.vocab.push({ ...args, createdAt: Date.now() });
    saveUserData(data);
    return { ok: true };
  },

  /** Overall/per-subject practice accuracy and the weakest chapter. */
  async getProgressInsights(_args: Record<string, never> = {}) {
    const data = loadUserData();
    const subjectsNeeded = [...new Set(data.attempts.map((a) => subjectOfQuestionId(a.questionId)))];
    const banks = await Promise.all(subjectsNeeded.map((s) => loadSubject(s)));
    const byId = new Map<number, QuestionOut>();
    for (const bank of banks) for (const q of bank.mcq) byId.set(q.id, q);
    const rows = data.attempts.flatMap((a) => {
      const q = byId.get(a.questionId);
      return q ? [{
        subject: q.subject, paper: q.paper, chapter: q.chapter,
        chapterName: q.chapterName, correct: a.correct,
      }] : [];
    });
    const byChapter = new Map<string, {
      subject: string; paper: number; chapter: number; chapterName: string;
      attempted: number; wrong: number;
    }>();
    for (const r of rows) {
      const key = `${r.subject}|${r.paper}|${r.chapter}`;
      const cur = byChapter.get(key) ?? {
        subject: r.subject, paper: r.paper, chapter: r.chapter,
        chapterName: r.chapterName, attempted: 0, wrong: 0,
      };
      cur.attempted += 1;
      if (!r.correct) cur.wrong += 1;
      if (!cur.chapterName && r.chapterName) cur.chapterName = r.chapterName;
      byChapter.set(key, cur);
    }
    const eligible = [...byChapter.values()].filter((c) => c.attempted >= 3 && c.wrong > 0);
    eligible.sort((a, b) =>
      b.wrong / b.attempted - a.wrong / a.attempted || b.wrong - a.wrong);
    const top = eligible[0];
    const totalCorrect = rows.filter((r) => r.correct).length;
    return {
      overall: {
        attempted: rows.length, correct: totalCorrect,
        pct: rows.length > 0 ? Math.round((totalCorrect / rows.length) * 100) : 0,
      },
      subjects: SUBJECT_IDS.map((subject) => {
        const mine = rows.filter((r) => r.subject === subject);
        const correct = mine.filter((r) => r.correct).length;
        return {
          subject, attempted: mine.length, correct,
          pct: mine.length > 0 ? Math.round((correct / mine.length) * 100) : 0,
        };
      }),
      weakest: top ? { ...top, wrongPct: Math.round((top.wrong / top.attempted) * 100) } : null,
    };
  },

  /** MCQ/CQ/board/college totals per subject for the subject cards. */
  async getSubjectStats(_args: Record<string, never> = {}) {
    const banks = await loadAllSubjects();
    return {
      subjects: SUBJECT_IDS.map((id, i) => {
        const bank = banks[i] as (typeof banks)[number];
        const mine = bank.mcq;
        const groups = new Map<string, { occ: number; size: number }>();
        for (const r of mine) {
          const g = groups.get(r.question.trim()) ?? { occ: 0, size: 0 };
          g.occ = Math.max(g.occ, r.occ); g.size++;
          groups.set(r.question.trim(), g);
        }
        return {
          id, mcq: mine.length, cq: bank.cq.length,
          collegeCq: bank.cq.filter((r) => r.kind === "college").length,
          board: mine.filter((r) => r.kind === "board").length,
          college: mine.filter((r) => r.kind === "college").length,
          important: [...groups.values()].filter((g) => Math.max(g.occ, g.size) >= 2).length,
          years: [...new Set(mine.map((r) => r.year))].sort((a, b) => b - a),
        };
      }),
    };
  },

  /** CQ sets grouped by paper, year and board/college for one subject. */
  async getCqIndex(args: { subject: string }) {
    const rows = (await loadSubject(args.subject)).cq;
    const build = (kind: string) => {
      const paperMap = new Map<number, Map<number, Map<string, number>>>();
      for (const r of rows) {
        if (r.kind !== kind) continue;
        if (!paperMap.has(r.paper)) paperMap.set(r.paper, new Map());
        const ym = paperMap.get(r.paper) as Map<number, Map<string, number>>;
        if (!ym.has(r.year)) ym.set(r.year, new Map());
        const bm = ym.get(r.year) as Map<string, number>;
        bm.set(r.board, (bm.get(r.board) ?? 0) + 1);
      }
      return [...paperMap.entries()].sort((a, b) => a[0] - b[0]).map(([paper, ym]) => {
        const years = [...ym.entries()].sort((a, b) => b[0] - a[0]).map(([year, bm]) => ({
          year,
          total: [...bm.values()].reduce((sum, v) => sum + v, 0),
          boards: [...bm.entries()].map(([board, total]) => ({ board, total }))
            .sort((a, b) => b.total - a.total || a.board.localeCompare(b.board)),
        }));
        return { paper, total: years.reduce((sum, y) => sum + y.total, 0), years };
      });
    };
    const chapterMap = new Map<string, { paper: number; chapter: number; name: string; total: number }>();
    for (const r of rows) {
      const key = `${r.paper}:${r.chapter}`;
      const agg = chapterMap.get(key) ?? { paper: r.paper, chapter: r.chapter, name: r.chapterName, total: 0 };
      agg.total++;
      if (!agg.name && r.chapterName) agg.name = r.chapterName;
      chapterMap.set(key, agg);
    }
    const chapters = [...chapterMap.values()]
      .sort((x, y) => x.paper - y.paper || x.chapter - y.chapter);
    return { total: rows.length, papers: build("board"), collegePapers: build("college"), chapters };
  },

  /** Creative questions (stimulus, কখগঘ, full model answer) for a set or search. */
  async getCqQuestions(args: {
    subject: string; kind?: "board" | "college"; paper?: number;
    year?: number; board?: string; chapter?: number; query?: string;
    limit?: number; offset?: number;
  }) {
    const limit = args.limit ?? 50;
    const offset = args.offset ?? 0;
    let rows = (await loadSubject(args.subject)).cq;
    if (args.kind) rows = rows.filter((r) => r.kind === args.kind);
    if (args.paper) rows = rows.filter((r) => r.paper === args.paper);
    if (args.year) rows = rows.filter((r) => r.year === args.year);
    if (args.board) rows = rows.filter((r) => r.board === args.board);
    if (args.chapter !== undefined) rows = rows.filter((r) => r.chapter === args.chapter);
    if (args.query?.trim()) {
      const q = args.query.trim();
      const qBn = bnDigits(q);
      rows = rows.filter((r) => {
        const sub = JSON.stringify(r.subparts);
        return likeIncludes(r.stimulus, q) || likeIncludes(r.stimulus, qBn) ||
          likeIncludes(sub, q) || likeIncludes(sub, qBn) ||
          likeIncludes(r.board, q);
      });
    }
    rows = [...rows].sort((a, b) =>
      b.year - a.year || a.paper - b.paper ||
      (a.board < b.board ? -1 : a.board > b.board ? 1 : 0) ||
      a.qno - b.qno || a.id - b.id);
    const parts = (obj: Record<string, string>) =>
      ["ক", "খ", "গ", "ঘ"].flatMap((k) =>
        obj[k] ? [{ key: k, text: obj[k] as string }] : []);
    const questions: CqOut[] = rows.slice(offset, offset + limit).map((r) => ({
      id: r.id, subject: r.subject, kind: r.kind, paper: r.paper, year: r.year,
      board: r.board, qno: r.qno, stimulus: r.stimulus,
      subparts: parts(r.subparts), modelAnswer: parts(r.modelAnswer),
      images: r.images, doubtful: r.doubtful,
      chapter: r.chapter, chapterName: r.chapterName,
    }));
    return { total: rows.length, questions };
  },

  /** Runs a student SQL query on the seeded student/result tables. */
  async runSql(args: { sql: string; history?: string[] }) {
    return runSqlLocal(args.sql, args.history ?? []);
  },

  /** Clears all user progress (attempts/bookmarks/mocks/review/vocab/seen). */
  async resetProgress(_args: Record<string, never> = {}) {
    clearUserData();
    return { ok: true };
  },
};

export const api = new Proxy(raw, {
  get(target, prop, receiver) {
    const fn = Reflect.get(target, prop, receiver) as unknown;
    if (typeof fn !== "function") return fn;
    return async (...args: unknown[]) =>
      enDeep(await (fn as (...a: unknown[]) => Promise<unknown>)(...args));
  },
}) as typeof raw;

// Convenience types so client code can do
//   import { api, type ApiResponse } from "./api";
//   type Question = ApiResponse<typeof api, "getQuestions">["questions"][number];
export type ApiResponse<T, K extends keyof T> =
  T[K] extends (...args: never[]) => unknown ? Awaited<ReturnType<T[K]>> : never;
export type ApiRequest<T, K extends keyof T> =
  T[K] extends (...args: never[]) => unknown ? Parameters<T[K]>[0] : never;

/* ------------------------------------------------------------------ */
/* SQL Playground engine (ICT chapter 6)                               */
/*                                                                     */
/* Tiny in-memory SQL interpreter over the seeded student/result     */
/* tables, replacing the server's disposable SQLite. Each run starts */
/* from the seed and replays the client's session history, so        */
/* mutations persist across runs exactly as before. Supports the    */
/* textbook surface: SELECT (WHERE / JOIN / GROUP BY / HAVING /      */
/* ORDER BY / LIMIT / DISTINCT / aggregates / subqueries / CTEs),    */
/* INSERT, UPDATE, DELETE, CREATE/DROP/ALTER TABLE.                  */
/* ------------------------------------------------------------------ */

type SqlValue = string | number | null;
type SqlTable = {
  name: string;
  columns: { name: string; pk: boolean }[];
  rows: SqlValue[][];
};
type SqlDb = Map<string, SqlTable>;
type SqlResult = {
  tables: { columns: string[]; values: SqlValue[][] }[];
  modified: number;
  error: string | null;
};

const SQL_SEED: [string, string[], SqlValue[][]][] = [
  ["student", ["roll", "name", "class", "section", "district"], [
    [1, "Arif Hossain", "XII", "A", "Dhaka"], [2, "Nusrat Jahan", "XII", "A", "Chattogram"],
    [3, "Tanvir Ahmed", "XII", "B", "Dhaka"], [4, "Faria Islam", "XI", "A", "Khulna"],
    [5, "Rakibul Hasan", "XI", "B", "Rajshahi"], [6, "Sadia Akter", "XII", "B", "Dhaka"],
    [7, "Mehedi Hasan", "XI", "A", "Sylhet"], [8, "Ishrat Jahan", "XII", "A", "Barishal"],
  ]],
  ["result", ["roll", "subject", "marks"], [
    [1, "ICT", 92], [1, "Bangla", 85], [2, "ICT", 88], [2, "Bangla", 90],
    [3, "ICT", 74], [3, "Bangla", 78], [4, "ICT", 95], [4, "Bangla", 82],
    [5, "ICT", 67], [5, "Bangla", 71], [6, "ICT", 81], [6, "Bangla", 88],
    [7, "ICT", 79], [7, "Bangla", 84], [8, "ICT", 90], [8, "Bangla", 87],
  ]],
];

function seedSqlDb(): SqlDb {
  const db: SqlDb = new Map();
  for (const [name, cols, rows] of SQL_SEED) {
    db.set(name, {
      name,
      columns: cols.map((c, i) => ({ name: c, pk: name === "student" && i === 0 })),
      rows: rows.map((r) => [...r]),
    });
  }
  return db;
}

/* ----- tokenizer ----- */
type Tok = { kind: "ident" | "number" | "string" | "op"; text: string; start: number; end: number };

function tokenizeSql(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i] as string;
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === "-" && src[i + 1] === "-") { while (i < src.length && src[i] !== "\n") i++; continue; }
    if (ch === "/" && src[i + 1] === "*") {
      const end = src.indexOf("*/", i + 2);
      i = end === -1 ? src.length : end + 2;
      continue;
    }
    const start = i;
    if (ch === "'") {
      i++;
      let v = "";
      while (i < src.length) {
        if (src[i] === "'") {
          if (src[i + 1] === "'") { v += "'"; i += 2; } else { i++; break; }
        } else { v += src[i]; i++; }
      }
      toks.push({ kind: "string", text: v, start, end: i });
    } else if (ch === '"' || ch === "`" || ch === "[") {
      const close = ch === "[" ? "]" : ch;
      const end = src.indexOf(close, i + 1);
      const stop = end === -1 ? src.length : end;
      toks.push({ kind: "ident", text: src.slice(i + 1, stop), start, end: Math.min(stop + 1, src.length) });
      i = stop + 1;
    } else if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(src[i + 1] ?? ""))) {
      const m = /^\d*\.?\d+(?:[eE][+-]?\d+)?/.exec(src.slice(i));
      const text = m ? m[0] : ch;
      i += text.length;
      toks.push({ kind: "number", text, start, end: i });
    } else if (/[A-Za-z_]/.test(ch)) {
      const m = /^[A-Za-z_][A-Za-z0-9_$]*/.exec(src.slice(i)) as RegExpExecArray;
      i += m[0].length;
      toks.push({ kind: "ident", text: m[0], start, end: i });
    } else {
      const two = src.slice(i, i + 2);
      if (["<=", ">=", "!=", "<>", "||"].includes(two)) {
        toks.push({ kind: "op", text: two, start, end: i + 2 });
        i += 2;
      } else if ("=<>+-*/%(),.;".includes(ch)) {
        toks.push({ kind: "op", text: ch, start, end: i + 1 });
        i++;
      } else {
        throw new Error(`unrecognized token: "${ch}"`);
      }
    }
  }
  return toks;
}

function splitSqlStatements(sql: string): string[] {
  const out: string[] = [];
  let cur = "";
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i] as string;
    if (ch === "'" || ch === '"' || ch === "`") {
      cur += ch; i++;
      while (i < sql.length) {
        cur += sql[i];
        if (sql[i] === ch) {
          if (ch === "'" && sql[i + 1] === "'") { cur += sql[i + 1]; i += 2; continue; }
          i++; break;
        }
        i++;
      }
      continue;
    }
    if (ch === "-" && sql[i + 1] === "-") {
      while (i < sql.length && sql[i] !== "\n") { cur += sql[i]; i++; }
      continue;
    }
    if (ch === "/" && sql[i + 1] === "*") {
      const end = sql.indexOf("*/", i + 2);
      const stop = end === -1 ? sql.length : end + 2;
      cur += sql.slice(i, stop); i = stop;
      continue;
    }
    if (ch === ";") { out.push(cur); cur = ""; i++; continue; }
    cur += ch; i++;
  }
  out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

/* ----- expression AST ----- */
type Expr =
  | { t: "lit"; v: SqlValue; src: string; real?: boolean }
  | { t: "col"; table?: string; name: string; src: string }
  | { t: "star"; table?: string; src: string }
  | { t: "bin"; op: string; l: Expr; r: Expr; src: string }
  | { t: "un"; op: string; e: Expr; src: string }
  | { t: "func"; name: string; args: Expr[]; star: boolean; distinct: boolean; src: string }
  | { t: "in"; e: Expr; list: SqlValue[]; neg: boolean; src: string }
  | { t: "like"; e: Expr; pat: Expr; neg: boolean; src: string }
  | { t: "between"; e: Expr; lo: Expr; hi: Expr; neg: boolean; src: string }
  | { t: "isnull"; e: Expr; neg: boolean; src: string }
  | { t: "case"; base?: Expr; whens: [Expr, Expr][]; els?: Expr; src: string };

const AGG_FUNCS = new Set(["count", "sum", "avg", "total", "group_concat"]);
const isAggregate = (e: Expr): boolean => {
  switch (e.t) {
    case "func":
      return AGG_FUNCS.has(e.name) ||
        ((e.name === "min" || e.name === "max") && e.args.length <= 1);
    case "bin": return isAggregate(e.l) || isAggregate(e.r);
    case "un": case "isnull": return isAggregate(e.e);
    case "like": return isAggregate(e.e) || isAggregate(e.pat);
    case "between": return isAggregate(e.e) || isAggregate(e.lo) || isAggregate(e.hi);
    case "in": return isAggregate(e.e);
    case "case":
      return (e.base ? isAggregate(e.base) : false) ||
        e.whens.some(([a, b]) => isAggregate(a) || isAggregate(b)) ||
        (e.els ? isAggregate(e.els) : false);
    default: return false;
  }
};

/* ----- value semantics (SQLite-flavoured) ----- */
const sqlTruthy = (v: SqlValue): boolean => {
  if (v === null) return false;
  if (typeof v === "number") return v !== 0;
  const n = parseFloat(v);
  return !Number.isNaN(n) && n !== 0;
};
const sqlNumber = (v: SqlValue): number | null => {
  if (v === null) return null;
  if (typeof v === "number") return v;
  const n = parseFloat(v);
  return Number.isNaN(n) ? 0 : n;
};
/** -1/0/1, or null when either side is NULL. Numbers sort before text. */
function sqlCompare(a: SqlValue, b: SqlValue): number | null {
  if (a === null || b === null) return null;
  const na = typeof a === "number" ? a : (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(a.trim()) ? Number(a) : null);
  const nb = typeof b === "number" ? b : (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(b.trim()) ? Number(b) : null);
  if (na !== null && nb !== null) return na < nb ? -1 : na > nb ? 1 : 0;
  if (typeof a === "number" && typeof b === "string") return -1;
  if (typeof a === "string" && typeof b === "number") return 1;
  const sa = String(a); const sb = String(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}
const sqlSortCompare = (a: SqlValue, b: SqlValue): number => {
  if (a === null && b === null) return 0;
  if (a === null) return -1;
  if (b === null) return 1;
  return sqlCompare(a, b) ?? 0;
};

/* ----- row context ----- */
type Source = { alias: string; table: SqlTable };
type RowCtx = { qualified: Map<string, SqlValue>; plain: Map<string, SqlValue> };

function buildCtx(sources: Source[], rows: (SqlValue[] | null)[]): RowCtx {
  const qualified = new Map<string, SqlValue>();
  const plain = new Map<string, SqlValue>();
  sources.forEach((s, si) => {
    s.table.columns.forEach((c, ci) => {
      const v = rows[si]?.[ci] ?? null;
      qualified.set(`${s.alias.toLowerCase()}.${c.name.toLowerCase()}`, v);
      const key = c.name.toLowerCase();
      if (!plain.has(key)) plain.set(key, v);
    });
  });
  return { qualified, plain };
}

function validateExpr(e: Expr, sources: Source[]) {
  switch (e.t) {
    case "col": {
      if (e.table) {
        const src = sources.find((s) => s.alias.toLowerCase() === (e.table as string).toLowerCase());
        if (!src || !src.table.columns.some((c) => c.name.toLowerCase() === e.name.toLowerCase())) {
          throw new Error(`no such column: ${e.table}.${e.name}`);
        }
      } else {
        const hits = sources.filter((s) =>
          s.table.columns.some((c) => c.name.toLowerCase() === e.name.toLowerCase()));
        if (hits.length === 0) throw new Error(`no such column: ${e.name}`);
        if (hits.length > 1) throw new Error(`ambiguous column name: ${e.name}`);
      }
      return;
    }
    case "star": {
      if (e.table && !sources.some((s) => s.alias.toLowerCase() === (e.table as string).toLowerCase())) {
        throw new Error(`no such column: ${e.table}.*`);
      }
      return;
    }
    case "bin": validateExpr(e.l, sources); validateExpr(e.r, sources); return;
    case "un": case "isnull": case "in": validateExpr(e.e, sources); return;
    case "like": validateExpr(e.e, sources); validateExpr(e.pat, sources); return;
    case "between":
      validateExpr(e.e, sources); validateExpr(e.lo, sources); validateExpr(e.hi, sources); return;
    case "func": for (const a of e.args) validateExpr(a, sources); return;
    case "case":
      if (e.base) validateExpr(e.base, sources);
      for (const [a, b] of e.whens) { validateExpr(a, sources); validateExpr(b, sources); }
      if (e.els) validateExpr(e.els, sources);
      return;
    default: return;
  }
}

function evalExpr(e: Expr, ctx: RowCtx, group?: RowCtx[]): SqlValue {
  switch (e.t) {
    case "lit": return e.v;
    case "col": {
      const v = e.table
        ? ctx.qualified.get(`${e.table.toLowerCase()}.${e.name.toLowerCase()}`)
        : ctx.plain.get(e.name.toLowerCase());
      if (v === undefined) {
        throw new Error(`no such column: ${e.table ? `${e.table}.` : ""}${e.name}`);
      }
      return v;
    }
    case "star": throw new Error("misuse of *");
    case "un": {
      if (e.op === "not") {
        const v = evalExpr(e.e, ctx, group);
        return v === null ? null : sqlTruthy(v) ? 0 : 1;
      }
      const n = sqlNumber(evalExpr(e.e, ctx, group));
      return n === null ? null : e.op === "-" ? -n : n;
    }
    case "bin": {
      if (e.op === "and") {
        const l = evalExpr(e.l, ctx, group);
        if (l !== null && !sqlTruthy(l)) return 0;
        const r = evalExpr(e.r, ctx, group);
        if (r !== null && !sqlTruthy(r)) return 0;
        return l === null || r === null ? null : 1;
      }
      if (e.op === "or") {
        const l = evalExpr(e.l, ctx, group);
        if (l !== null && sqlTruthy(l)) return 1;
        const r = evalExpr(e.r, ctx, group);
        if (r !== null && sqlTruthy(r)) return 1;
        return l === null || r === null ? null : 0;
      }
      const l = evalExpr(e.l, ctx, group);
      const r = evalExpr(e.r, ctx, group);
      if (["=", "!=", "<>", "<", "<=", ">", ">="].includes(e.op)) {
        const c = sqlCompare(l, r);
        if (c === null) return null;
        const res = e.op === "=" ? c === 0
          : e.op === "!=" || e.op === "<>" ? c !== 0
          : e.op === "<" ? c < 0
          : e.op === "<=" ? c <= 0
          : e.op === ">" ? c > 0 : c >= 0;
        return res ? 1 : 0;
      }
      if (e.op === "||") {
        return l === null || r === null ? null : String(l) + String(r);
      }
      const ln = sqlNumber(l); const rn = sqlNumber(r);
      if (ln === null || rn === null) return null;
      switch (e.op) {
        case "+": return ln + rn;
        case "-": return ln - rn;
        case "*": return ln * rn;
        case "/":
          if (rn === 0) return null;
          const realLit = (x: Expr) => x.t === "lit" && x.real === true;
          return Number.isInteger(ln) && Number.isInteger(rn) && !realLit(e.l) && !realLit(e.r)
            ? Math.trunc(ln / rn) : ln / rn;
        case "%":
          if (rn === 0) return null;
          return Math.trunc(ln) % Math.trunc(rn);
        default: throw new Error(`unsupported operator: ${e.op}`);
      }
    }
    case "isnull": {
      const v = evalExpr(e.e, ctx, group);
      return (v === null) !== e.neg ? 1 : 0;
    }
    case "in": {
      const v = evalExpr(e.e, ctx, group);
      if (v === null) return null;
      const found = e.list.some((x) => sqlCompare(v, x) === 0);
      return found !== e.neg ? 1 : 0;
    }
    case "like": {
      const v = evalExpr(e.e, ctx, group);
      const p = evalExpr(e.pat, ctx, group);
      if (v === null || p === null) return null;
      const re = new RegExp(
        "^" + String(p).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
          .replace(/%/g, ".*").replace(/_/g, ".") + "$", "is");
      return re.test(String(v)) !== e.neg ? 1 : 0;
    }
    case "between": {
      const v = evalExpr(e.e, ctx, group);
      const lo = sqlCompare(v, evalExpr(e.lo, ctx, group));
      const hi = sqlCompare(v, evalExpr(e.hi, ctx, group));
      if (lo === null || hi === null) return null;
      return (lo >= 0 && hi <= 0) !== e.neg ? 1 : 0;
    }
    case "case": {
      const base = e.base ? evalExpr(e.base, ctx, group) : undefined;
      for (const [cond, val] of e.whens) {
        const c = evalExpr(cond, ctx, group);
        const hit = base !== undefined ? sqlCompare(base, c) === 0 : sqlTruthy(c);
        if (hit) return evalExpr(val, ctx, group);
      }
      return e.els ? evalExpr(e.els, ctx, group) : null;
    }
    case "func": return evalFunc(e, ctx, group);
  }
}

function evalFunc(
  e: Extract<Expr, { t: "func" }>, ctx: RowCtx, group?: RowCtx[],
): SqlValue {
  const name = e.name;
  const isAgg = AGG_FUNCS.has(name) ||
    ((name === "min" || name === "max") && e.args.length <= 1);
  if (isAgg) {
    const rows = group ?? [ctx];
    const arg = e.args[0];
    let vals: SqlValue[] = e.star || !arg
      ? rows.map(() => 1)
      : rows.map((r) => evalExpr(arg, r));
    if (e.distinct) {
      const seen = new Set<string>();
      vals = vals.filter((v) => {
        const k = `${typeof v}:${String(v)}`;
        if (seen.has(k)) return false;
        seen.add(k); return true;
      });
    }
    const nonNull = vals.filter((v) => v !== null);
    switch (name) {
      case "count": return e.star ? rows.length : nonNull.length;
      case "sum": case "total": {
        if (nonNull.length === 0) return name === "total" ? 0 : null;
        return nonNull.reduce<number>((s, v) => s + (sqlNumber(v) ?? 0), 0);
      }
      case "avg":
        return nonNull.length === 0 ? null
          : nonNull.reduce<number>((s, v) => s + (sqlNumber(v) ?? 0), 0) / nonNull.length;
      case "min": case "max": {
        if (nonNull.length === 0) return null;
        return nonNull.reduce((best, v) => {
          const c = sqlCompare(v, best) ?? 0;
          return (name === "min" ? c < 0 : c > 0) ? v : best;
        });
      }
      case "group_concat": {
        if (nonNull.length === 0) return null;
        const sep = e.args[1] ? String(evalExpr(e.args[1], ctx, group) ?? ",") : ",";
        return nonNull.map(String).join(sep);
      }
      default: break;
    }
  }
  const args = e.args.map((a) => evalExpr(a, ctx, group));
  const a0 = args[0] ?? null;
  switch (name) {
    case "upper": return a0 === null ? null : String(a0).toUpperCase();
    case "lower": return a0 === null ? null : String(a0).toLowerCase();
    case "length": return a0 === null ? null : String(a0).length;
    case "abs": { const n = sqlNumber(a0); return n === null ? null : Math.abs(n); }
    case "round": {
      const n = sqlNumber(a0);
      if (n === null) return null;
      const digits = Math.trunc(sqlNumber(args[1] ?? 0) ?? 0);
      const f = 10 ** digits;
      return Math.round(n * f) / f;
    }
    case "coalesce": case "ifnull":
      return args.find((v) => v !== null) ?? null;
    case "nullif":
      return sqlCompare(a0, args[1] ?? null) === 0 ? null : a0;
    case "trim": return a0 === null ? null : String(a0).trim();
    case "ltrim": return a0 === null ? null : String(a0).trimStart();
    case "rtrim": return a0 === null ? null : String(a0).trimEnd();
    case "substr": case "substring": {
      if (a0 === null) return null;
      const s = String(a0);
      let from = Math.trunc(sqlNumber(args[1] ?? 1) ?? 1);
      from = from > 0 ? from - 1 : Math.max(0, s.length + from);
      const len = args[2] === undefined || args[2] === null
        ? undefined : Math.trunc(sqlNumber(args[2]) ?? 0);
      return len === undefined ? s.slice(from) : s.slice(from, from + len);
    }
    case "replace":
      return a0 === null || args[1] == null || args[2] == null ? null
        : String(a0).split(String(args[1])).join(String(args[2]));
    case "instr": {
      if (a0 === null || args[1] == null) return null;
      return String(a0).indexOf(String(args[1])) + 1;
    }
    case "typeof":
      return a0 === null ? "null" : typeof a0 === "number"
        ? (Number.isInteger(a0) ? "integer" : "real") : "text";
    case "min": case "max": {
      if (args.some((v) => v === null)) return null;
      return args.reduce((best, v) => {
        const c = sqlCompare(v, best) ?? 0;
        return (name === "min" ? c < 0 : c > 0) ? v : best;
      });
    }
    default: throw new Error(`no such function: ${name}`);
  }
}

/* ----- parser + executor ----- */
const SQL_KEYWORDS = new Set([
  "select", "from", "where", "group", "order", "having", "limit", "offset",
  "join", "left", "inner", "cross", "outer", "on", "as", "and", "or", "not",
  "in", "like", "between", "is", "null", "distinct", "by", "asc", "desc",
  "union", "case", "when", "then", "else", "end", "values", "into", "set",
]);

class SqlParser {
  pos = 0;
  constructor(
    readonly toks: Tok[],
    readonly src: string,
    readonly db: SqlDb,
  ) {}
  peek(): Tok | undefined { return this.toks[this.pos]; }
  next(): Tok {
    const t = this.toks[this.pos++];
    if (!t) throw new Error("incomplete input");
    return t;
  }
  atEnd(): boolean { return this.pos >= this.toks.length; }
  isKw(word: string): boolean {
    const t = this.peek();
    return !!t && t.kind === "ident" && t.text.toLowerCase() === word;
  }
  eatKw(word: string): boolean {
    if (this.isKw(word)) { this.pos++; return true; }
    return false;
  }
  expectKw(word: string) {
    if (!this.eatKw(word)) throw new Error(`near "${this.peek()?.text ?? ""}": syntax error`);
  }
  isOp(op: string): boolean {
    const t = this.peek();
    return !!t && t.kind === "op" && t.text === op;
  }
  eatOp(op: string): boolean {
    if (this.isOp(op)) { this.pos++; return true; }
    return false;
  }
  expectOp(op: string) {
    if (!this.eatOp(op)) throw new Error(`near "${this.peek()?.text ?? ""}": syntax error`);
  }
  ident(): string {
    const t = this.next();
    if (t.kind !== "ident") throw new Error(`near "${t.text}": syntax error`);
    return t.text;
  }
  srcOf(from: number, to: number): string {
    const a = this.toks[from];
    const b = this.toks[to - 1];
    return a && b ? this.src.slice(a.start, b.end).trim() : "";
  }

  parseExpr(): Expr { return this.parseOr(); }
  parseOr(): Expr {
    const from = this.pos;
    let l = this.parseAnd();
    while (this.eatKw("or")) {
      const r = this.parseAnd();
      l = { t: "bin", op: "or", l, r, src: this.srcOf(from, this.pos) };
    }
    return l;
  }
  parseAnd(): Expr {
    const from = this.pos;
    let l = this.parseNot();
    while (this.eatKw("and")) {
      const r = this.parseNot();
      l = { t: "bin", op: "and", l, r, src: this.srcOf(from, this.pos) };
    }
    return l;
  }
  parseNot(): Expr {
    const from = this.pos;
    if (this.eatKw("not")) {
      const e = this.parseNot();
      return { t: "un", op: "not", e, src: this.srcOf(from, this.pos) };
    }
    return this.parseComparison();
  }
  parseComparison(): Expr {
    const from = this.pos;
    const l = this.parseAdd();
    const neg = this.isKw("not") &&
      ["in", "like", "between"].includes(
        (this.toks[this.pos + 1]?.text ?? "").toLowerCase());
    if (neg) this.pos++;
    if (this.eatKw("is")) {
      const notNull = this.eatKw("not");
      this.expectKw("null");
      return { t: "isnull", e: l, neg: notNull, src: this.srcOf(from, this.pos) };
    }
    if (this.eatKw("in")) {
      this.expectOp("(");
      let list: SqlValue[];
      if (this.isKw("select") || this.isKw("with")) {
        const res = this.parseSelect();
        list = res.rows.map((r) => r[0] ?? null);
      } else {
        list = [];
        if (!this.isOp(")")) {
          for (;;) {
            const item = this.parseExpr();
            list.push(evalExpr(item, { qualified: new Map(), plain: new Map() }));
            if (!this.eatOp(",")) break;
          }
        }
      }
      this.expectOp(")");
      return { t: "in", e: l, list, neg, src: this.srcOf(from, this.pos) };
    }
    if (this.eatKw("like")) {
      const pat = this.parseAdd();
      return { t: "like", e: l, pat, neg, src: this.srcOf(from, this.pos) };
    }
    if (this.eatKw("between")) {
      const lo = this.parseAdd();
      this.expectKw("and");
      const hi = this.parseAdd();
      return { t: "between", e: l, lo, hi, neg, src: this.srcOf(from, this.pos) };
    }
    if (neg) throw new Error("near \"NOT\": syntax error");
    const t = this.peek();
    if (t && t.kind === "op" && ["=", "!=", "<>", "<", "<=", ">", ">="].includes(t.text)) {
      this.pos++;
      const r = this.parseAdd();
      return { t: "bin", op: t.text, l, r, src: this.srcOf(from, this.pos) };
    }
    return l;
  }
  parseAdd(): Expr {
    const from = this.pos;
    let l = this.parseMul();
    for (;;) {
      const t = this.peek();
      if (t && t.kind === "op" && ["+", "-", "||"].includes(t.text)) {
        this.pos++;
        const r = this.parseMul();
        l = { t: "bin", op: t.text, l, r, src: this.srcOf(from, this.pos) };
      } else return l;
    }
  }
  parseMul(): Expr {
    const from = this.pos;
    let l = this.parseUnary();
    for (;;) {
      const t = this.peek();
      if (t && t.kind === "op" && ["*", "/", "%"].includes(t.text)) {
        this.pos++;
        const r = this.parseUnary();
        l = { t: "bin", op: t.text, l, r, src: this.srcOf(from, this.pos) };
      } else return l;
    }
  }
  parseUnary(): Expr {
    const from = this.pos;
    if (this.eatOp("-") || this.eatOp("+")) {
      const op = (this.toks[from] as Tok).text;
      const e = this.parseUnary();
      if (e.t === "lit" && typeof e.v === "number") {
        return { t: "lit", v: op === "-" ? -e.v : e.v, src: this.srcOf(from, this.pos) };
      }
      return { t: "un", op, e, src: this.srcOf(from, this.pos) };
    }
    return this.parsePrimary();
  }
  parsePrimary(): Expr {
    const from = this.pos;
    const t = this.next();
    if (t.kind === "number") {
      return { t: "lit", v: Number(t.text), src: t.text, real: /[.eE]/.test(t.text) };
    }
    if (t.kind === "string") return { t: "lit", v: t.text, src: this.srcOf(from, this.pos) };
    if (t.kind === "op" && t.text === "(") {
      if (this.isKw("select") || this.isKw("with")) {
        const res = this.parseSelect();
        this.expectOp(")");
        return { t: "lit", v: res.rows[0]?.[0] ?? null, src: this.srcOf(from, this.pos) };
      }
      const e = this.parseExpr();
      this.expectOp(")");
      return { ...e, src: this.srcOf(from, this.pos) };
    }
    if (t.kind === "op" && t.text === "*") return { t: "star", src: "*" };
    if (t.kind !== "ident") throw new Error(`near "${t.text}": syntax error`);
    const lower = t.text.toLowerCase();
    if (lower === "null") return { t: "lit", v: null, src: t.text };
    if (lower === "true") return { t: "lit", v: 1, src: t.text };
    if (lower === "false") return { t: "lit", v: 0, src: t.text };
    if (lower === "case") {
      let base: Expr | undefined;
      if (!this.isKw("when")) base = this.parseExpr();
      const whens: [Expr, Expr][] = [];
      while (this.eatKw("when")) {
        const cond = this.parseExpr();
        this.expectKw("then");
        whens.push([cond, this.parseExpr()]);
      }
      let els: Expr | undefined;
      if (this.eatKw("else")) els = this.parseExpr();
      this.expectKw("end");
      return { t: "case", base, whens, els, src: this.srcOf(from, this.pos) };
    }
    if (this.isOp("(")) {
      this.pos++;
      const distinct = this.eatKw("distinct");
      let star = false;
      const args: Expr[] = [];
      if (this.eatOp("*")) star = true;
      else if (!this.isOp(")")) {
        for (;;) {
          args.push(this.parseExpr());
          if (!this.eatOp(",")) break;
        }
      }
      this.expectOp(")");
      return { t: "func", name: lower, args, star, distinct, src: this.srcOf(from, this.pos) };
    }
    if (this.eatOp(".")) {
      if (this.eatOp("*")) return { t: "star", table: t.text, src: this.srcOf(from, this.pos) };
      const col = this.ident();
      return { t: "col", table: t.text, name: col, src: this.srcOf(from, this.pos) };
    }
    return { t: "col", name: t.text, src: t.text };
  }

  /** Optional [AS] alias; returns undefined when the next token is a keyword. */
  optAlias(): string | undefined {
    if (this.eatKw("as")) {
      const t = this.next();
      if (t.kind !== "ident" && t.kind !== "string") {
        throw new Error(`near "${t.text}": syntax error`);
      }
      return t.text;
    }
    const t = this.peek();
    if (t && t.kind === "ident" && !SQL_KEYWORDS.has(t.text.toLowerCase())) {
      this.pos++;
      return t.text;
    }
    return undefined;
  }

  tableRef(): Source {
    if (this.eatOp("(")) {
      const res = this.parseSelect();
      this.expectOp(")");
      const alias = this.optAlias() ?? "subquery";
      return {
        alias,
        table: {
          name: alias,
          columns: res.columns.map((c) => ({ name: c, pk: false })),
          rows: res.rows,
        },
      };
    }
    const name = this.ident();
    const table = this.db.get(name.toLowerCase());
    if (!table) throw new Error(`no such table: ${name}`);
    return { alias: this.optAlias() ?? name, table };
  }

  parseSelect(): { columns: string[]; rows: SqlValue[][] } {
    if (this.eatKw("with")) {
      const added: string[] = [];
      for (;;) {
        const name = this.ident();
        this.expectKw("as");
        this.expectOp("(");
        const res = this.parseSelect();
        this.expectOp(")");
        const key = name.toLowerCase();
        if (!this.db.has(key)) added.push(key);
        this.db.set(key, {
          name,
          columns: res.columns.map((c) => ({ name: c, pk: false })),
          rows: res.rows,
        });
        if (!this.eatOp(",")) break;
      }
      try {
        return this.parseSelect();
      } finally {
        for (const k of added) this.db.delete(k);
      }
    }
    this.expectKw("select");
    const distinct = this.eatKw("distinct");
    const items: { expr: Expr; alias?: string }[] = [];
    for (;;) {
      const expr = this.parseExpr();
      const alias = expr.t === "star" ? undefined : this.optAlias();
      items.push({ expr, alias });
      if (!this.eatOp(",")) break;
    }

    const sources: Source[] = [];
    const joinConds: { type: "inner" | "left" | "cross"; on?: Expr }[] = [];
    if (this.eatKw("from")) {
      sources.push(this.tableRef());
      for (;;) {
        if (this.eatOp(",")) {
          sources.push(this.tableRef());
          joinConds.push({ type: "cross" });
          continue;
        }
        let type: "inner" | "left" | "cross" | null = null;
        if (this.eatKw("left")) { this.eatKw("outer"); type = "left"; }
        else if (this.eatKw("inner")) type = "inner";
        else if (this.eatKw("cross")) type = "cross";
        if (type !== null || this.isKw("join")) {
          this.expectKw("join");
          sources.push(this.tableRef());
          let on: Expr | undefined;
          if (this.eatKw("on")) on = this.parseExpr();
          joinConds.push({ type: type ?? "inner", on });
          continue;
        }
        break;
      }
    }

    let where: Expr | undefined;
    if (this.eatKw("where")) where = this.parseExpr();
    const groupBy: Expr[] = [];
    if (this.eatKw("group")) {
      this.expectKw("by");
      for (;;) {
        groupBy.push(this.parseExpr());
        if (!this.eatOp(",")) break;
      }
    }
    let having: Expr | undefined;
    if (this.eatKw("having")) having = this.parseExpr();
    const orderBy: { expr: Expr; desc: boolean }[] = [];
    if (this.eatKw("order")) {
      this.expectKw("by");
      for (;;) {
        const expr = this.parseExpr();
        let desc = false;
        if (this.eatKw("desc")) desc = true;
        else this.eatKw("asc");
        if (this.eatKw("nulls")) { this.eatKw("first"); this.eatKw("last"); }
        orderBy.push({ expr, desc });
        if (!this.eatOp(",")) break;
      }
    }
    let limit = -1;
    let offset = 0;
    if (this.eatKw("limit")) {
      const first = this.parseExpr();
      const v = evalExpr(first, { qualified: new Map(), plain: new Map() });
      limit = v === null ? -1 : Math.trunc(sqlNumber(v) ?? -1);
      if (this.eatOp(",")) {
        offset = limit;
        const second = this.parseExpr();
        const v2 = evalExpr(second, { qualified: new Map(), plain: new Map() });
        limit = v2 === null ? -1 : Math.trunc(sqlNumber(v2) ?? -1);
      } else if (this.eatKw("offset")) {
        const o = this.parseExpr();
        offset = Math.trunc(sqlNumber(evalExpr(o, { qualified: new Map(), plain: new Map() })) ?? 0);
      }
    }

    // Expand * items and resolve output column names.
    const expanded: { expr: Expr; name: string }[] = [];
    for (const item of items) {
      if (item.expr.t === "star") {
        const starTable = item.expr.table;
        for (const s of sources) {
          if (starTable && s.alias.toLowerCase() !== starTable.toLowerCase()) continue;
          for (const c of s.table.columns) {
            expanded.push({
              expr: { t: "col", table: s.alias, name: c.name, src: c.name },
              name: c.name,
            });
          }
        }
        if (sources.length === 0) throw new Error("no tables specified");
      } else {
        let name = item.alias;
        if (!name && item.expr.t === "col") {
          const colName = (item.expr as Extract<Expr, { t: "col" }>).name;
          const src = sources.find((s) =>
            s.table.columns.some((c) => c.name.toLowerCase() === colName.toLowerCase()));
          name = src?.table.columns.find(
            (c) => c.name.toLowerCase() === colName.toLowerCase())?.name ?? colName;
        }
        expanded.push({ expr: item.expr, name: name ?? item.expr.src });
      }
    }
    const columns = expanded.map((x) => x.name);

    // SQLite lets GROUP BY / HAVING reference select aliases (when the
    // name is not also a real column): substitute the aliased expression.
    const aliasExprs = new Map<string, Expr>();
    for (const item of items) {
      if (item.alias) aliasExprs.set(item.alias.toLowerCase(), item.expr);
    }
    const isRealColumn = (name: string) => sources.some((s) =>
      s.table.columns.some((c) => c.name.toLowerCase() === name.toLowerCase()));
    const substAlias = (e: Expr): Expr => {
      switch (e.t) {
        case "col":
          return !e.table && aliasExprs.has(e.name.toLowerCase()) && !isRealColumn(e.name)
            ? (aliasExprs.get(e.name.toLowerCase()) as Expr)
            : e;
        case "bin": return { ...e, l: substAlias(e.l), r: substAlias(e.r) };
        case "un": case "isnull": case "in": return { ...e, e: substAlias(e.e) };
        case "like": return { ...e, e: substAlias(e.e), pat: substAlias(e.pat) };
        case "between":
          return { ...e, e: substAlias(e.e), lo: substAlias(e.lo), hi: substAlias(e.hi) };
        case "func": return { ...e, args: e.args.map(substAlias) };
        case "case":
          return {
            ...e,
            base: e.base ? substAlias(e.base) : undefined,
            whens: e.whens.map(([a, b]) => [substAlias(a), substAlias(b)] as [Expr, Expr]),
            els: e.els ? substAlias(e.els) : undefined,
          };
        default: return e;
      }
    };
    for (let i = 0; i < groupBy.length; i++) {
      const g = groupBy[i] as Expr;
      groupBy[i] = g.t === "lit" && typeof g.v === "number"
        ? (expanded[Math.trunc(g.v) - 1]?.expr ?? g)
        : substAlias(g);
    }
    if (having) having = substAlias(having);

    // Validate column references up front (errors even on empty tables).
    for (const x of expanded) validateExpr(x.expr, sources);
    if (where) validateExpr(where, sources);
    for (const g of groupBy) validateExpr(g, sources);
    if (having) validateExpr(having, sources);
    for (const j of joinConds) if (j.on) validateExpr(j.on, sources);
    for (const o of orderBy) {
      const isAlias = o.expr.t === "col" && !o.expr.table &&
        columns.some((c) => c.toLowerCase() === (o.expr as Extract<Expr, { t: "col" }>).name.toLowerCase());
      const isOrdinal = o.expr.t === "lit" && typeof o.expr.v === "number";
      if (!isAlias && !isOrdinal) validateExpr(o.expr, sources);
    }

    // Join rows.
    let joined: (SqlValue[] | null)[][] = sources.length === 0
      ? [[]]
      : sources[0]!.table.rows.map((r) => [r]);
    for (let si = 1; si < sources.length; si++) {
      const cond = joinConds[si - 1] as { type: string; on?: Expr };
      const next: (SqlValue[] | null)[][] = [];
      for (const left of joined) {
        let matched = false;
        for (const right of (sources[si] as Source).table.rows) {
          const combo = [...left, right];
          if (!cond.on || sqlTruthy(evalExpr(cond.on, buildCtx(sources, combo)))) {
            next.push(combo);
            matched = true;
          }
        }
        if (!matched && cond.type === "left") {
          next.push([...left, null]);
        }
      }
      joined = next;
    }
    let ctxs = joined.map((rows) => buildCtx(sources, rows));
    if (where) ctxs = ctxs.filter((c) => sqlTruthy(evalExpr(where as Expr, c)));

    // Group / aggregate.
    const hasAgg = expanded.some((x) => isAggregate(x.expr)) ||
      (having ? isAggregate(having) : false) ||
      orderBy.some((o) => isAggregate(o.expr));
    type OutRow = { values: SqlValue[]; ctx: RowCtx; group?: RowCtx[] };
    let out: OutRow[] = [];
    if (groupBy.length > 0 || hasAgg) {
      const groups = new Map<string, RowCtx[]>();
      if (groupBy.length === 0) {
        groups.set("", ctxs);
      } else {
        for (const c of ctxs) {
          const key = groupBy.map((g) => {
            const v = evalExpr(g, c);
            return `${typeof v}:${String(v)}`;
          }).join("|");
          const arr = groups.get(key) ?? [];
          arr.push(c);
          groups.set(key, arr);
        }
      }
      const emptyCtx = buildCtx(sources, sources.map(() => null));
      for (const group of groups.values()) {
        const rep = group[0] ?? emptyCtx;
        if (having && !sqlTruthy(evalExpr(having, rep, group))) continue;
        out.push({
          values: expanded.map((x) => evalExpr(x.expr, rep, group)),
          ctx: rep, group,
        });
      }
    } else {
      out = ctxs.map((c) => ({
        values: expanded.map((x) => evalExpr(x.expr, c)),
        ctx: c,
      }));
    }

    if (distinct) {
      const seen = new Set<string>();
      out = out.filter((r) => {
        const k = r.values.map((v) => `${typeof v}:${String(v)}`).join("|");
        if (seen.has(k)) return false;
        seen.add(k); return true;
      });
    }

    if (orderBy.length > 0) {
      const keys = out.map((r) => orderBy.map((o) => {
        if (o.expr.t === "lit" && typeof o.expr.v === "number") {
          return r.values[Math.trunc(o.expr.v) - 1] ?? null;
        }
        if (o.expr.t === "col" && !o.expr.table) {
          const idx = columns.findIndex(
            (c) => c.toLowerCase() === (o.expr as Extract<Expr, { t: "col" }>).name.toLowerCase());
          if (idx >= 0) return r.values[idx] ?? null;
        }
        return evalExpr(o.expr, r.ctx, r.group);
      }));
      out = out
        .map((r, i) => ({ r, k: keys[i] as SqlValue[] }))
        .sort((a, b) => {
          for (let i = 0; i < orderBy.length; i++) {
            const c = sqlSortCompare(a.k[i] ?? null, b.k[i] ?? null);
            if (c !== 0) return (orderBy[i] as { desc: boolean }).desc ? -c : c;
          }
          return 0;
        })
        .map((x) => x.r);
    }

    let rows = out.map((r) => r.values);
    if (offset > 0) rows = rows.slice(offset);
    if (limit >= 0) rows = rows.slice(0, limit);
    return { columns, rows };
  }
}

function getTable(db: SqlDb, name: string): SqlTable {
  const table = db.get(name.toLowerCase());
  if (!table) throw new Error(`no such table: ${name}`);
  return table;
}

function checkPk(table: SqlTable, candidate: SqlValue[], replace: boolean): boolean {
  const pkIdx = table.columns.flatMap((c, i) => (c.pk ? [i] : []));
  if (pkIdx.length === 0) return false;
  if (pkIdx.some((i) => candidate[i] === null)) return false;
  const at = table.rows.findIndex((r) =>
    pkIdx.every((i) => sqlCompare(r[i] ?? null, candidate[i] ?? null) === 0));
  if (at === -1) return false;
  if (replace) {
    table.rows.splice(at, 1);
    return true;
  }
  const cols = pkIdx.map((i) => `${table.name}.${(table.columns[i] as { name: string }).name}`);
  throw new Error(`UNIQUE constraint failed: ${cols.join(", ")}`);
}

/** Executes one statement; returns result table (SELECT) and/or modified count. */
function execSqlStatement(
  db: SqlDb, stmt: string,
): { table?: { columns: string[]; values: SqlValue[][] }; modified: number } {
  const toks = tokenizeSql(stmt);
  if (toks.length === 0) return { modified: 0 };
  const p = new SqlParser(toks, stmt, db);
  const head = (toks[0] as Tok).text.toLowerCase();

  if (head === "select" || head === "with") {
    const res = p.parseSelect();
    return { table: { columns: res.columns, values: res.rows.slice(0, 200) }, modified: 0 };
  }

  if (head === "insert" || head === "replace") {
    const replace = head === "replace";
    p.next();
    p.eatKw("into");
    const table = getTable(db, p.ident());
    let colIdx = table.columns.map((_, i) => i);
    if (p.eatOp("(")) {
      colIdx = [];
      for (;;) {
        const colName = p.ident();
        const idx = table.columns.findIndex(
          (c) => c.name.toLowerCase() === colName.toLowerCase());
        if (idx === -1) throw new Error(`table ${table.name} has no column named ${colName}`);
        colIdx.push(idx);
        if (!p.eatOp(",")) break;
      }
      p.expectOp(")");
    }
    let valueRows: SqlValue[][] = [];
    if (p.eatKw("values")) {
      for (;;) {
        p.expectOp("(");
        const vals: SqlValue[] = [];
        if (!p.isOp(")")) {
          for (;;) {
            const e = p.parseExpr();
            vals.push(evalExpr(e, { qualified: new Map(), plain: new Map() }));
            if (!p.eatOp(",")) break;
          }
        }
        p.expectOp(")");
        valueRows.push(vals);
        if (!p.eatOp(",")) break;
      }
    } else if (p.isKw("select") || p.isKw("with")) {
      valueRows = p.parseSelect().rows;
    } else {
      throw new Error(`near "${p.peek()?.text ?? ""}": syntax error`);
    }
    let modified = 0;
    for (const vals of valueRows) {
      if (vals.length !== colIdx.length) {
        throw new Error(
          `table ${table.name} has ${colIdx.length} columns but ${vals.length} values were supplied`);
      }
      const row: SqlValue[] = table.columns.map(() => null);
      colIdx.forEach((ci, i) => { row[ci] = vals[i] ?? null; });
      checkPk(table, row, replace);
      table.rows.push(row);
      modified++;
    }
    return { modified };
  }

  if (head === "update") {
    p.next();
    const table = getTable(db, p.ident());
    p.expectKw("set");
    const sets: { idx: number; expr: Expr }[] = [];
    for (;;) {
      const colName = p.ident();
      const idx = table.columns.findIndex(
        (c) => c.name.toLowerCase() === colName.toLowerCase());
      if (idx === -1) throw new Error(`no such column: ${colName}`);
      p.expectOp("=");
      sets.push({ idx, expr: p.parseExpr() });
      if (!p.eatOp(",")) break;
    }
    let where: Expr | undefined;
    if (p.eatKw("where")) where = p.parseExpr();
    const source: Source = { alias: table.name, table };
    for (const s of sets) validateExpr(s.expr, [source]);
    if (where) validateExpr(where, [source]);
    let modified = 0;
    for (let ri = 0; ri < table.rows.length; ri++) {
      const row = table.rows[ri] as SqlValue[];
      const ctx = buildCtx([source], [row]);
      if (where && !sqlTruthy(evalExpr(where, ctx))) continue;
      const next = [...row];
      for (const s of sets) next[s.idx] = evalExpr(s.expr, ctx);
      const others = table.rows.filter((_, i) => i !== ri);
      const probe: SqlTable = { ...table, rows: others };
      checkPk(probe, next, false);
      table.rows[ri] = next;
      modified++;
    }
    return { modified };
  }

  if (head === "delete") {
    p.next();
    p.eatKw("from");
    const table = getTable(db, p.ident());
    let where: Expr | undefined;
    if (p.eatKw("where")) where = p.parseExpr();
    const source: Source = { alias: table.name, table };
    if (where) validateExpr(where, [source]);
    const before = table.rows.length;
    table.rows = table.rows.filter((row) =>
      !where || !sqlTruthy(evalExpr(where, buildCtx([source], [row]))));
    return { modified: before - table.rows.length };
  }

  if (head === "create") {
    p.next();
    if (p.eatKw("unique") || p.isKw("index")) {
      return { modified: 0 }; // indexes are no-ops in the playground
    }
    p.expectKw("table");
    let ifNotExists = false;
    if (p.eatKw("if")) { p.expectKw("not"); p.expectKw("exists"); ifNotExists = true; }
    const name = p.ident();
    if (db.has(name.toLowerCase())) {
      if (ifNotExists) return { modified: 0 };
      throw new Error(`table ${name} already exists`);
    }
    if (p.eatKw("as")) {
      const res = p.parseSelect();
      db.set(name.toLowerCase(), {
        name,
        columns: res.columns.map((c) => ({ name: c, pk: false })),
        rows: res.rows.map((r) => [...r]),
      });
      return { modified: 0 };
    }
    p.expectOp("(");
    // Collect top-level comma-separated definitions as token ranges.
    const defs: Tok[][] = [];
    let cur: Tok[] = [];
    let depth = 0;
    for (;;) {
      const t = p.next();
      if (t.kind === "op" && t.text === "(") depth++;
      if (t.kind === "op" && t.text === ")") {
        if (depth === 0) { defs.push(cur); break; }
        depth--;
      }
      if (depth === 0 && t.kind === "op" && t.text === ",") {
        defs.push(cur); cur = []; continue;
      }
      cur.push(t);
    }
    const columns: { name: string; pk: boolean }[] = [];
    const pkNames = new Set<string>();
    for (const def of defs) {
      const first = def[0];
      if (!first) continue;
      const firstWord = first.text.toLowerCase();
      const words = def.map((t) => t.text.toLowerCase());
      if (["primary", "foreign", "unique", "check", "constraint", "key"].includes(firstWord)) {
        if (firstWord === "primary" || (firstWord === "constraint" && words.includes("primary"))) {
          for (const t of def) {
            if (t.kind === "ident" && !["primary", "key", "constraint"].includes(t.text.toLowerCase())) {
              pkNames.add(t.text.toLowerCase());
            }
          }
        }
        continue;
      }
      if (first.kind !== "ident") throw new Error(`near "${first.text}": syntax error`);
      const pk = words.some((w, i) => w === "primary" && words[i + 1] === "key");
      columns.push({ name: first.text, pk });
    }
    for (const c of columns) if (pkNames.has(c.name.toLowerCase())) c.pk = true;
    db.set(name.toLowerCase(), { name, columns, rows: [] });
    return { modified: 0 };
  }

  if (head === "drop") {
    p.next();
    p.expectKw("table");
    let ifExists = false;
    if (p.eatKw("if")) { p.expectKw("exists"); ifExists = true; }
    const name = p.ident();
    if (!db.delete(name.toLowerCase()) && !ifExists) {
      throw new Error(`no such table: ${name}`);
    }
    return { modified: 0 };
  }

  if (head === "alter") {
    p.next();
    p.expectKw("table");
    const table = getTable(db, p.ident());
    if (p.eatKw("add")) {
      p.eatKw("column");
      const colName = p.ident();
      table.columns.push({ name: colName, pk: false });
      for (const row of table.rows) row.push(null);
      return { modified: 0 };
    }
    if (p.eatKw("rename")) {
      if (p.eatKw("to")) {
        const newName = p.ident();
        db.delete(table.name.toLowerCase());
        table.name = newName;
        db.set(newName.toLowerCase(), table);
        return { modified: 0 };
      }
      p.eatKw("column");
      const oldName = p.ident();
      p.expectKw("to");
      const newName = p.ident();
      const col = table.columns.find((c) => c.name.toLowerCase() === oldName.toLowerCase());
      if (!col) throw new Error(`no such column: ${oldName}`);
      col.name = newName;
      return { modified: 0 };
    }
    if (p.eatKw("drop")) {
      p.eatKw("column");
      const colName = p.ident();
      const idx = table.columns.findIndex((c) => c.name.toLowerCase() === colName.toLowerCase());
      if (idx === -1) throw new Error(`no such column: ${colName}`);
      table.columns.splice(idx, 1);
      for (const row of table.rows) row.splice(idx, 1);
      return { modified: 0 };
    }
    throw new Error(`near "${p.peek()?.text ?? ""}": syntax error`);
  }

  if (["begin", "commit", "rollback", "end"].includes(head)) {
    return { modified: 0 };
  }

  throw new Error(`near "${(toks[0] as Tok).text}": syntax error`);
}

function runSqlLocal(sql: string, history: string[]): SqlResult {
  const blocked = /\b(attach|detach|vacuum|pragma|load_extension)\b/i;
  if (blocked.test(sql) || history.some((h) => blocked.test(h))) {
    return { tables: [], modified: 0, error: "এই কমান্ড Playground-এ চলবে না।" };
  }
  const db = seedSqlDb();
  try {
    for (const h of history) {
      for (const stmt of splitSqlStatements(h)) execSqlStatement(db, stmt);
    }
    const tables: SqlResult["tables"] = [];
    let modified = 0;
    for (const stmt of splitSqlStatements(sql).slice(0, 10)) {
      const res = execSqlStatement(db, stmt);
      if (res.table) tables.push(res.table);
      modified += res.modified;
    }
    return { tables, modified, error: null };
  } catch (e) {
    return { tables: [], modified: 0, error: e instanceof Error ? e.message : String(e) };
  }
}
