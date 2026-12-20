// Client-only replacement for the Muse Space RPC client.
// Same call signatures as the original `api.*` actions so App.tsx and
// offline.ts barely change: reads are pure functions over the bundled
// question bank, writes go to the local user-data store (localStorage).
import {
  loadBank, localBankIndex, localExam, localSet,
  type BankIndex, type ExamArgs, type HomeData, type Question,
} from "./bank";
import { clearUserData, loadUserData, saveUserData } from "./store";

export type { BankIndex, HomeData, Question };
export type ApiResponse<T, K extends keyof T> = T[K] extends (...args: never[]) => unknown ? Awaited<ReturnType<T[K]>> : never;
export type ApiRequest<T, K extends keyof T> = T[K] extends (...args: never[]) => unknown ? Parameters<T[K]>[0] : never;

const DAY_MS = 24 * 60 * 60 * 1000;

// Spaced repetition: wrong → review tomorrow (stage 0); correct recall at
// stage 0 → +3 days (stage 1), stage 1 → +7 days (stage 2), stage 2 →
// mastered (removed from queue). Wrong again resets to stage 0.
function scheduleReview(questionId: number, correct: boolean) {
  const data = loadUserData();
  const existing = data.review.find((r) => r.questionId === questionId);
  const now = Date.now();
  if (!correct) {
    const due = now + DAY_MS;
    if (existing) {
      existing.stage = 0;
      existing.dueAt = due;
      existing.updatedAt = now;
    } else {
      data.review.push({ questionId, stage: 0, dueAt: due, updatedAt: now });
    }
    saveUserData(data);
    return;
  }
  if (!existing) return;
  const nextStage = existing.stage + 1;
  if (nextStage >= 3) {
    data.review = data.review.filter((r) => r.questionId !== questionId);
  } else {
    existing.stage = nextStage;
    existing.dueAt = now + (nextStage === 1 ? 3 : 7) * DAY_MS;
    existing.updatedAt = now;
  }
  saveUserData(data);
}

async function bankFor(subject?: string): Promise<Question[]> {
  const bank = await loadBank();
  const wanted = subject ?? "ict";
  return bank.filter((q) => q.subject === wanted);
}

export const api = {
  async seedQuestions(_args: Record<string, never> = {}): Promise<{ total: number }> {
    const bank = await loadBank();
    return { total: bank.length };
  },

  async getHome(args: { subject?: string } = {}): Promise<HomeData> {
    const all = await bankFor(args.subject);
    const chapterMap = new Map<number, number>();
    const boardMap = new Map<number, number>();
    const collegeMap = new Map<number, number>();
    let boardTotal = 0;
    const textGroups = new Map<string, { chapter: number; occ: number; size: number }>();
    for (const q of all) {
      chapterMap.set(q.chapter, (chapterMap.get(q.chapter) ?? 0) + 1);
      if (q.kind === "board") {
        boardTotal++;
        boardMap.set(q.chapter, (boardMap.get(q.chapter) ?? 0) + 1);
      } else {
        collegeMap.set(q.chapter, (collegeMap.get(q.chapter) ?? 0) + 1);
      }
      const k = q.question.trim();
      const g = textGroups.get(k) ?? { chapter: q.chapter, occ: 0, size: 0 };
      g.occ = Math.max(g.occ, q.occ);
      g.size++;
      textGroups.set(k, g);
    }
    const importantMap = new Map<number, number>();
    for (const g of textGroups.values()) {
      if (Math.max(g.occ, g.size) >= 2) {
        importantMap.set(g.chapter, (importantMap.get(g.chapter) ?? 0) + 1);
      }
    }

    const data = loadUserData();
    const atts = [...data.attempts].sort((a, b) => a.id - b.id);
    const chapterOf = new Map(all.map((q) => [q.id, q.chapter]));
    const statMap = new Map<number, { attempted: number; correct: number; unique: Set<number> }>();
    const wrongIds = new Set<number>();
    const uniqueAll = new Set<number>();
    const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
    const practiceDays = new Set<string>();
    const practiceDayCounts = new Map<string, number>();
    const todayKey = dayKey(new Date());
    let todayCount = 0;
    for (const a of atts) {
      const ch = chapterOf.get(a.questionId) ?? 0;
      const st = statMap.get(ch) ?? { attempted: 0, correct: 0, unique: new Set<number>() };
      st.attempted++;
      if (a.correct) st.correct++;
      st.unique.add(a.questionId);
      statMap.set(ch, st);
      uniqueAll.add(a.questionId);
      const dk = dayKey(new Date(a.createdAt));
      practiceDays.add(dk);
      practiceDayCounts.set(dk, (practiceDayCounts.get(dk) ?? 0) + 1);
      if (dk === todayKey) todayCount++;
      if (a.correct) wrongIds.delete(a.questionId);
      else wrongIds.add(a.questionId);
    }
    // Streak: consecutive practice days ending today (or yesterday if
    // today has no practice yet), Asia/Dhaka.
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
    const mockBestPct = allMocks.reduce(
      (best, m) => Math.max(best, m.total > 0 ? Math.round((m.correct / m.total) * 100) : 0), 0);
    return {
      total: all.length,
      boardTotal,
      collegeTotal: all.length - boardTotal,
      chapters: [1, 2, 3, 4, 5, 6].map((c) => ({
        chapter: c,
        total: chapterMap.get(c) ?? 0,
        board: boardMap.get(c) ?? 0,
        college: collegeMap.get(c) ?? 0,
        important: importantMap.get(c) ?? 0,
      })),
      practiced: atts.length,
      bookmarkCount: data.bookmarks.length,
      wrongCount: wrongIds.size,
      uniquePracticed: uniqueAll.size,
      streak,
      todayCount,
      revisionDue,
      revisionTotal: data.review.length,
      revisionNextDue: upcoming[0] ? new Date(upcoming[0]).toISOString() : null,
      practiceDays: [...practiceDayCounts.entries()]
        .map(([date, count]) => ({ date, count }))
        .sort((a, b) => a.date.localeCompare(b.date)),
      bookmarkIds: data.bookmarks.map((b) => b.questionId),
      mockCount: allMocks.length,
      mockBestPct,
      chapterStats: [1, 2, 3, 4, 5, 6].map((c) => ({
        chapter: c,
        attempted: statMap.get(c)?.attempted ?? 0,
        correct: statMap.get(c)?.correct ?? 0,
        uniqueAttempted: statMap.get(c)?.unique.size ?? 0,
      })),
      practiceCorrect: atts.filter((a) => a.correct).length,
      mocks: allMocks.slice(0, 8).map((m) => ({
        id: m.id, scope: m.scope, total: m.total, correct: m.correct,
        seconds: m.seconds, created_at: new Date(m.createdAt).toISOString(),
      })),
    };
  },

  async getBankIndex(args: { subject?: string } = {}): Promise<BankIndex> {
    return localBankIndex(await bankFor(args.subject));
  },

  async getQuestions(args: {
    subject?: string;
    kind: "board" | "college" | "chapter" | "search";
    source?: string;
    year?: number;
    chapter?: number;
    query?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ questions: Question[]; total: number }> {
    const bank = await bankFor(args.subject);
    const limit = args.limit ?? 100;
    const offset = args.offset ?? 0;
    const { questions, total } = localSet(bank, args, []);
    return { total, questions: questions.slice(offset, offset + limit) };
  },

  async getExamQuestions(args: ExamArgs): Promise<{ questions: Question[] }> {
    const bank = await bankFor(args.subject);
    return { questions: localExam(bank, args) };
  },

  async recordAttempt(args: { questionId: number; correct: boolean }): Promise<{ ok: boolean }> {
    const bank = await loadBank();
    if (!bank.some((q) => q.id === args.questionId)) {
      throw new Error("প্রশ্নটি পাওয়া যায়নি।");
    }
    const data = loadUserData();
    data.attempts.push({
      id: data.nextAttemptId++, questionId: args.questionId,
      correct: args.correct, createdAt: Date.now(),
    });
    saveUserData(data);
    scheduleReview(args.questionId, args.correct);
    return { ok: true };
  },

  async saveMockResult(args: {
    scope: string; total: number; correct: number; seconds: number;
  }): Promise<{ id: number }> {
    if (args.correct > args.total) {
      throw new Error("সঠিক উত্তরের সংখ্যা মোট প্রশ্নের বেশি হতে পারে না।");
    }
    const data = loadUserData();
    const id = data.nextMockId++;
    data.mocks.push({ id, ...args, createdAt: Date.now() });
    saveUserData(data);
    return { id };
  },

  async toggleBookmark(args: { questionId: number }): Promise<{ bookmarked: boolean }> {
    const data = loadUserData();
    const existing = data.bookmarks.some((b) => b.questionId === args.questionId);
    if (existing) {
      data.bookmarks = data.bookmarks.filter((b) => b.questionId !== args.questionId);
      saveUserData(data);
      return { bookmarked: false };
    }
    data.bookmarks.push({ questionId: args.questionId, createdAt: Date.now() });
    saveUserData(data);
    return { bookmarked: true };
  },

  async setBookmark(args: { questionId: number; bookmarked: boolean }): Promise<{ bookmarked: boolean }> {
    if (args.bookmarked) {
      const bank = await loadBank();
      if (!bank.some((q) => q.id === args.questionId)) {
        throw new Error("প্রশ্নটি পাওয়া যায়নি।");
      }
    }
    const data = loadUserData();
    const existing = data.bookmarks.some((b) => b.questionId === args.questionId);
    if (args.bookmarked && !existing) {
      data.bookmarks.push({ questionId: args.questionId, createdAt: Date.now() });
    } else if (!args.bookmarked && existing) {
      data.bookmarks = data.bookmarks.filter((b) => b.questionId !== args.questionId);
    }
    saveUserData(data);
    return { bookmarked: args.bookmarked };
  },

  async listBookmarks(_args: Record<string, never> = {}): Promise<{ questions: Question[] }> {
    const bank = await loadBank();
    const byId = new Map(bank.map((q) => [q.id, q]));
    const bms = [...loadUserData().bookmarks].sort((a, b) => b.createdAt - a.createdAt);
    return {
      questions: bms.flatMap((b) => {
        const q = byId.get(b.questionId);
        return q ? [q] : [];
      }),
    };
  },

  async getWrongList(_args: Record<string, never> = {}): Promise<{ questions: Question[] }> {
    const bank = await loadBank();
    const atts = [...loadUserData().attempts].sort((a, b) => a.id - b.id);
    const wrong = new Set<number>();
    for (const a of atts) {
      if (a.correct) wrong.delete(a.questionId);
      else wrong.add(a.questionId);
    }
    const byId = new Map(bank.map((q) => [q.id, q]));
    return {
      questions: [...wrong].reverse().flatMap((id) => {
        const q = byId.get(id);
        return q ? [q] : [];
      }),
    };
  },

  // No LLM backend in the static build (and no API key may ship in the
  // client bundle). Throwing routes the UI to its existing Bengali
  // fallback message; the book explanation stays visible above it.
  async explainWithAI(_args: { questionId: number }): Promise<{ explanation: string }> {
    throw new Error("AI ব্যাখ্যা এখন পাওয়া যাচ্ছে না।");
  },

  async getRevisionQuestions(args: { limit?: number; includeUpcoming?: boolean } = {}): Promise<{
    questions: Question[];
    stages: number[];
    dueCount: number;
    total: number;
    nextDue: string | null;
  }> {
    const bank = await loadBank();
    const rows = [...loadUserData().review].sort((a, b) => a.dueAt - b.dueAt);
    const nowMs = Date.now();
    const due = rows.filter((r) => r.dueAt <= nowMs);
    const picked = (args.includeUpcoming ? rows : due).slice(0, args.limit ?? 30);
    const byId = new Map(bank.map((q) => [q.id, q]));
    const upcoming = rows.map((r) => r.dueAt).filter((t) => t > nowMs).sort((a, b) => a - b);
    const questions: Question[] = [];
    const stages: number[] = [];
    for (const r of picked) {
      const q = byId.get(r.questionId);
      if (q) {
        questions.push(q);
        stages.push(r.stage);
      }
    }
    return {
      questions,
      stages,
      dueCount: due.length,
      total: rows.length,
      nextDue: upcoming[0] ? new Date(upcoming[0]).toISOString() : null,
    };
  },

  async resetProgress(_args: Record<string, never> = {}): Promise<{ ok: boolean }> {
    clearUserData();
    return { ok: true };
  },
};

export type Api = typeof api;
