// Static question banks, bundled client-side (port of the server's
// server/src/data/*.json). Each subject JSON is loaded lazily via a
// dynamic import so the initial bundle stays light; the promise is
// cached so a subject is fetched/parsed once per session.
//
// `?raw` + JSON.parse is deliberate: a plain JSON import makes tsc
// infer literal types for ~6,700 question objects (very slow) and
// makes Rollup emit the bank as a JS object literal, while a raw
// string chunk + JSON.parse is faster on both sides.

export const SUBJECT_IDS = [
  "ict", "civics", "geography", "islamic-history", "agriculture",
] as const;
export type SubjectId = (typeof SUBJECT_IDS)[number];

type BankItem = {
  id: number; kind: string; source: string; year: number; qno: number;
  chapter: number; question: string; options: string[]; answer: number;
  explanation: string; defective: boolean; occ: number; label: string;
  paper?: number; chapterName?: string; doubtful?: boolean; images?: string[];
};
type CqItem = {
  id: number; kind?: string; paper: number; year: number; board: string; qno: number;
  stimulus: string; subparts: Record<string, string>;
  modelAnswer: Record<string, string>; images: string[]; doubtful: boolean;
  chapter?: number; chapterName?: string;
};

/** MCQ shape returned to the client (mirrors the server questionSchema). */
export type QuestionOut = {
  id: number; subject: string; kind: string; source: string; year: number;
  qno: number; chapter: number; question: string;
  options: string[]; answer: number; explanation: string;
  defective: boolean; occ: number; label: string;
  paper: number; chapterName: string; doubtful: boolean;
  images: string[];
  sources: { kind: string; source: string; year: number }[];
};

/** CQ shape returned to the client (server shape + chapter/chapterName). */
export type CqOut = {
  id: number; subject: string; kind: string; paper: number; year: number;
  board: string; qno: number; stimulus: string;
  subparts: { key: string; text: string }[];
  modelAnswer: { key: string; text: string }[];
  images: string[]; doubtful: boolean;
  chapter: number; chapterName: string;
};

/** Normalized CQ row kept in memory (subparts still a record, for search). */
export type CqRow = Omit<CqOut, "subparts" | "modelAnswer"> & {
  subparts: Record<string, string>;
  modelAnswer: Record<string, string>;
};

export type SubjectBank = { mcq: QuestionOut[]; cq: CqRow[] };

function normalizeMcq(subject: string, q: BankItem): QuestionOut {
  return {
    id: q.id, subject,
    kind: q.kind === "college" ? "college" : "board",
    source: q.source, year: q.year, qno: q.qno, chapter: q.chapter,
    question: q.question, options: q.options, answer: q.answer,
    explanation: q.explanation, defective: q.defective, occ: q.occ, label: q.label,
    paper: q.paper ?? 0, chapterName: q.chapterName ?? "",
    doubtful: q.doubtful ?? false, images: q.images ?? [],
    sources: [],
  };
}

function normalizeCq(subject: string, c: CqItem): CqRow {
  return {
    id: c.id, subject,
    kind: c.kind === "college" ? "college" : "board",
    paper: c.paper, year: c.year, board: c.board, qno: c.qno,
    stimulus: c.stimulus, subparts: c.subparts, modelAnswer: c.modelAnswer,
    images: c.images ?? [], doubtful: c.doubtful ?? false,
    chapter: c.chapter ?? 0, chapterName: c.chapterName ?? "",
  };
}

const LOADERS: Record<string, () => Promise<string>> = {
  ict: async () => (await import("./data/questions.json?raw")).default,
  civics: async () => (await import("./data/civics.json?raw")).default,
  geography: async () => (await import("./data/geography.json?raw")).default,
  "islamic-history": async () => (await import("./data/islamic-history.json?raw")).default,
  agriculture: async () => (await import("./data/agriculture.json?raw")).default,
};

const cache = new Map<string, Promise<SubjectBank>>();

/** Load (once) and normalize one subject's bank. Unknown subject → empty. */
export function loadSubject(subject: string): Promise<SubjectBank> {
  let p = cache.get(subject);
  if (!p) {
    const loader = LOADERS[subject];
    p = (async (): Promise<SubjectBank> => {
      if (!loader) return { mcq: [], cq: [] };
      const parsed = JSON.parse(await loader()) as
        | BankItem[]
        | { mcq: BankItem[]; cq: CqItem[] };
      if (Array.isArray(parsed)) {
        return { mcq: parsed.map((q) => normalizeMcq(subject, q)), cq: [] };
      }
      return {
        mcq: parsed.mcq.map((q) => normalizeMcq(subject, q)),
        cq: parsed.cq.map((c) => normalizeCq(subject, c)),
      };
    })();
    // A failed chunk fetch (offline before first load) must not poison
    // the cache for the rest of the session.
    p.catch(() => { if (cache.get(subject) === p) cache.delete(subject); });
    cache.set(subject, p);
  }
  return p;
}

/** All five subjects' banks, in SUBJECT_IDS order. */
export function loadAllSubjects(): Promise<SubjectBank[]> {
  return Promise.all(SUBJECT_IDS.map((s) => loadSubject(s)));
}

/** Every MCQ across all subjects (loads all banks). */
export async function loadAllMcq(): Promise<QuestionOut[]> {
  const banks = await loadAllSubjects();
  return banks.flatMap((b) => b.mcq);
}

/**
 * MCQ ids are allocated in per-subject ranges (ICT 1…, Civics 100001…,
 * Geography 200001…, Islamic History 300001…, Agriculture 400001…), so
 * a question's subject can be derived without loading every bank.
 */
export function subjectOfQuestionId(id: number): SubjectId {
  if (id >= 400000) return "agriculture";
  if (id >= 300000) return "islamic-history";
  if (id >= 200000) return "geography";
  if (id >= 100000) return "civics";
  return "ict";
}

/** Find one MCQ by id, loading only its subject's bank. */
export async function findQuestion(id: number): Promise<QuestionOut | undefined> {
  const bank = await loadSubject(subjectOfQuestionId(id));
  return bank.mcq.find((q) => q.id === id);
}

/**
 * Resolve a list of MCQ ids to questions (order preserved, unknown ids
 * dropped), loading only the subjects those ids belong to.
 */
export async function questionsByIds(ids: number[]): Promise<QuestionOut[]> {
  const subjects = [...new Set(ids.map(subjectOfQuestionId))];
  const banks = await Promise.all(subjects.map((s) => loadSubject(s)));
  const byId = new Map<number, QuestionOut>();
  for (const bank of banks) for (const q of bank.mcq) byId.set(q.id, q);
  return ids.flatMap((id) => {
    const q = byId.get(id);
    return q ? [q] : [];
  });
}
