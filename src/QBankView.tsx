// Question Bank: HSC board synonym/antonym/meaning questions
// 2018-2026 (qbankData.ts, bundled, offline). Only 2 options:
// English First Paper — Board Question and English Second Paper —
// Board Question; a year opens whole with small board sections,
// newest year first stepwise. Practice rotates (new questions each
// session, wrong return + repeat until correct). Sound only in
// ব্যাখ্যা. আমার খাতা lives on the Memorizing home (saved + জানি না).
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { registerBackInterceptor } from "./backGuard";
import {
Bookmark, BookmarkCheck, Check, ChevronDown, ChevronLeft, ChevronRight, Library,
CalendarDays, Search, Timer, Volume2, X
} from "lucide-react";
import { QB_RECORDS, type QBRecord } from "./qbankData";
import { SUP_RECORDS } from "./supData";
import { PAR_RECORDS } from "./parivashikData";
import { QB_MERGED_WORDS, mergedOf } from "./mergedWords";
import { BoardShortcut, ListHeaderActions, MergedWordRow, OccTags, ParMeaningBlock, ShortcutPreview } from "./MergedWordCard";
import { ALL_VOCAB_WORDS, type VocabWord } from "./vocabData";
import { VOCAB_GLOSS } from "./vocabGloss";
import { loadVocabProgress, markRepeat, markUnknown, saveVocabProgress, toggleSavedWord, toggleVocabBookmark, type VocabProgress } from "./vocabStore";
import { poolScope, rotatePick } from "./rotation";

const bn = (v: number | string) => String(v).replace(/[0-9]/g, (d) => String("0123456789".indexOf(d)));

const BOARD_BN: Record<string, string> = {
  Dhaka: "ঢাকা বোর্ড", Rajshahi: "রাজশাহী বোর্ড", Cumilla: "কুমিল্লা বোর্ড",
  Chattogram: "চট্টগ্রাম বোর্ড", Jashore: "যশোর বোর্ড", Sylhet: "সিলেট বোর্ড",
  Barishal: "বরিশাল বোর্ড", Dinajpur: "দিনাজপুর বোর্ড", Mymensingh: "ময়মনসিংহ বোর্ড",
  Madrasa: "মাদ্রাসা বোর্ড", "All Boards": "সকল বোর্ড",
  "All Boards (Supplementary)": "সকল বোর্ড (সম্পূরক)",
  Irregular: "Irregular", Supplementary: "Supplementary",
  "Supplementary (Irregular)": "Supplementary (Irregular)",
};
export const boardBn = (b: string) => BOARD_BN[b] ?? b;

function itemLabel(r: QBRecord): string {
  if (r.paper === 1) return r.q3 ? "1st Paper · Q3" : "1st Paper · Q1";
  const item = r.year >= 2023 && r.year <= 2025 ? 8 : 11;
  return `2nd Paper · Item ${bn(item)}`;
}
export const qbSourceLabel = (r: QBRecord) => `${boardBn(r.board)} ${bn(r.year)} · ${itemLabel(r)}`;

const ASKED_BN: Record<QBRecord["asked"], string> = {
  synonym: "Synonym", antonym: "Antonym", meaning: "অর্থ",
  similar: "Similar word", unknown: "Synonym/Antonym",
};
function askedPrompt(r: QBRecord): string {
  switch (r.asked) {
    case "synonym": return "Synonym কোনটি?";
    case "antonym": return "Antonym কোনটি?";
    case "meaning": return "শব্দটির অর্থ কোনটি?";
    case "similar": return "কোন শব্দটি দিয়ে বদলানো যায়?";
    default: return "";
  }
}

// Sylhet 2024 set: answers verified, occurrence doubtful (exam cancelled).
const isSylhet24 = (r: QBRecord) => r.year === 2024 && r.board === "Sylhet" && r.paper === 2;
// Practice pool: no variants, no still-doubtful (Sylhet 2024 allowed, badged).
export const qbPracticeOk = (r: QBRecord) => !r.variant && (!r.doubtful || isSylhet24(r)) && r.asked !== "unknown";
// Exam pool: doubtful fully excluded.
const examOk = (r: QBRecord) => !r.variant && !r.doubtful && r.asked !== "unknown";

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j] as T; a[j] = t as T;
  }
  return a;
}

const VOCAB_BY_WORD = new Map<string, VocabWord>();
for (const w of ALL_VOCAB_WORDS) {
  const k = w.word.toLowerCase();
  if (!VOCAB_BY_WORD.has(k)) VOCAB_BY_WORD.set(k, w);
}
const vocabOf = (r: QBRecord) => VOCAB_BY_WORD.get(r.word.toLowerCase());

export function qbWordInfo(r: QBRecord): { meaning: string | null; pos: string | null; synonym: string; antonym: string; example: string } {
  const v = vocabOf(r);
  return {
    meaning: wordMeaning(r), pos: wordPos(r),
    synonym: synList(r).join(", "), antonym: antList(r).join(", "),
    example: v?.example ?? "",
  };
}
function glossOf(word: string): { pos?: string; meaning?: string } {
  const g = VOCAB_GLOSS[word.toLowerCase()];
  if (!g) return {};
  const [pos, meaning] = g.split("|");
  return { pos, meaning };
}
function wordMeaning(r: QBRecord): string | null {
  return vocabOf(r)?.meaning ?? r.meaning ?? glossOf(r.word).meaning ?? null;
}
function wordPos(r: QBRecord): string | null {
  const v = vocabOf(r);
  if (v) return v.pos;
  return glossOf(r.word).pos ?? null;
}
function synList(r: QBRecord): string[] {
  const v = vocabOf(r);
  const base = v ? v.synonym.split(",").map((s) => s.trim()).filter(Boolean) : [...r.syn];
  if (r.asked === "synonym" && !base.some((s) => s.toLowerCase() === r.answer.toLowerCase())) {
    base.unshift(r.answer);
  }
  return base.slice(0, 4);
}
function antList(r: QBRecord): string[] {
  const v = vocabOf(r);
  const base = v ? v.antonym.split(",").map((s) => s.trim()).filter(Boolean) : [...r.ant];
  if (r.asked === "antonym" && !base.some((s) => s.toLowerCase() === r.answer.toLowerCase())) {
    base.unshift(r.answer);
  }
  return base.slice(0, 4);
}

/* ---------------- options ---------------- */

export type QBQuestion = { r: QBRecord; options: string[]; answer: number; generated: boolean };

export function buildQBQuestion(r: QBRecord): QBQuestion {
  if (r.options && r.options.length >= 3) {
    return { r, options: r.options, answer: r.options.indexOf(r.answer), generated: false };
  }
  // No original options in source: build choice from other board answers
  // of the same type, excluding anything that could also be correct.
  const excluded = new Set<string>([r.answer.toLowerCase(), r.word.toLowerCase()]);
  for (const s of [...synList(r), ...antList(r)]) excluded.add(s.toLowerCase());
  for (const o of [...QB_RECORDS, ...PAR_RECORDS]) {
    if (o.word.toLowerCase() === r.word.toLowerCase()) excluded.add(o.answer.toLowerCase());
  }
  const ansWords = r.answer.split(/\s+/).length;
  const bnAnswer = /[\u0980-\u09FF]/.test(r.answer);
  const candidates = shuffle([...QB_RECORDS, ...PAR_RECORDS].filter(
    (o) => o.asked === r.asked && !excluded.has(o.answer.toLowerCase())
      && /[\u0980-\u09FF]/.test(o.answer) === bnAnswer,
  )).sort((a, b) =>
    Math.abs(a.answer.split(/\s+/).length - ansWords) - Math.abs(b.answer.split(/\s+/).length - ansWords));
  const distractors: string[] = [];
  const seen = new Set<string>();
  for (const c of candidates) {
    const k = c.answer.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    distractors.push(c.answer);
    if (distractors.length === 3) break;
  }
  const options = shuffle([r.answer, ...distractors]);
  return { r, options, answer: options.indexOf(r.answer), generated: true };
}

/* ---------------- wrong notebook (English section only) ---------------- */

export type QBProgress = { wrong: number[]; stage: Record<string, number>; due: Record<string, number> };
const QB_KEY = "ict-kaj-qbank-progress";
export function loadQB(): QBProgress {
  try {
    const raw = localStorage.getItem(QB_KEY);
    if (raw) return { wrong: [], stage: {}, due: {}, ...(JSON.parse(raw) as Partial<QBProgress>) };
  } catch { /* ignore */ }
  return { wrong: [], stage: {}, due: {} };
}
export function saveQB(p: QBProgress) {
  try { localStorage.setItem(QB_KEY, JSON.stringify(p)); } catch { /* ignore */ }
}
const DAY = 24 * 60 * 60 * 1000;
const INTERVALS = [1, 3, 7];

type Ctx = {
  openFlashCards: (title: string, records: QBRecord[]) => void;
  openParivashik?: () => void;
  openUnitBased?: () => void;
  qb: QBProgress;
  setQb: (p: QBProgress) => void;
  updateVocab: (fn: (p: VocabProgress) => VocabProgress) => void;
  logSession: (correct: number, total: number) => void;
  setImmersive: (v: boolean) => void;
};

export function applyQBResult(p: QBProgress, r: QBRecord, correct: boolean): QBProgress {
  if (correct) {
    const stage = Math.min(3, (p.stage[String(r.id)] ?? 0) + 1);
    return {
      wrong: stage >= 3 ? p.wrong.filter((x) => x !== r.id) : p.wrong,
      stage: { ...p.stage, [String(r.id)]: stage },
      due: { ...p.due, [String(r.id)]: Date.now() + (INTERVALS[stage - 1] ?? 7) * DAY },
    };
  }
  return {
    wrong: p.wrong.includes(r.id) ? p.wrong : [r.id, ...p.wrong],
    stage: { ...p.stage, [String(r.id)]: 0 },
    due: { ...p.due, [String(r.id)]: Date.now() + DAY },
  };
}

function recordResult(ctx: Ctx, r: QBRecord, correct: boolean) {
  if (!correct) {
    const v = vocabOf(r);
    if (v) ctx.updateVocab((vp) => markUnknown(vp, v.id));
  }
  ctx.updateVocab((vp) => markRepeat(vp, r.word, correct));
  ctx.setQb(applyQBResult(ctx.qb, r, correct));
}

/* ---------------- shared bits ---------------- */

function BackBar({ title, sub, back, actions }: {
  title: string; sub?: string; back: () => void; actions?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-2">
      <button type="button" onClick={back} aria-label="পেছনে যাও"
        className="card card-press grid h-10 w-10 shrink-0 place-items-center rounded-full">
        <ChevronLeft aria-hidden />
      </button>
      <div className="min-w-[150px] flex-1">
        <h2 className={`font-bold leading-tight ${actions ? "text-[17px]" : "truncate text-xl"}`}>{title}</h2>
        {sub && <p className={`truncate text-[var(--dim)] ${actions ? "text-[11px]" : "text-sm"}`}>{sub}</p>}
      </div>
      {actions && <div className="ml-auto">{actions}</div>}
    </div>
  );
}

function DoubtBadge() {
  return (
    <span className="shrink-0 rounded-full bg-[#ffb020]/15 px-2 py-0.5 text-[11px] font-bold text-[#ffb020]">
      সন্দেহজনক প্রশ্ন
    </span>
  );
}

function SpeakerBtn({ word }: { word: string }) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  return (
    <button type="button" aria-label={`${word} উচ্চারণ শোনো`}
      onClick={(e) => {
        e.stopPropagation();
        try {
          const u = new SpeechSynthesisUtterance(word);
          u.lang = "en-US"; u.rate = 0.9;
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(u);
        } catch { /* ignore */ }
      }}
      className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--surface2)] text-[#4da3ff]">
      <Volume2 size={17} aria-hidden />
    </button>
  );
}

// Synonym/antonym words with short POS + Bangla meaning labels.
function SynAntList({ values }: { values: string[] }) {
  if (values.length === 0) return <>—</>;
  return (
    <span className="inline-flex flex-col gap-0.5 align-top">
      {values.map((part, i) => {
        const { pos, meaning } = glossOf(part);
        return (
          <span key={i} className="break-words">
            {part}
            {pos && <span className="ml-1 text-[11px] font-bold text-[var(--dim)]">({pos})</span>}
            {meaning && <span className="text-[var(--dim)]"> — {meaning}</span>}
          </span>
        );
      })}
    </span>
  );
}

function WordBlock({ r }: { r: QBRecord }) {
  const meaning = wordMeaning(r);
  const pos = wordPos(r);
  const v = vocabOf(r);
  const [saved, setSaved] = useState(() => {
    const p = loadVocabProgress();
    return v ? p.bookmarks.includes(v.id) : (p.savedWords ?? []).includes(r.word.toLowerCase());
  });
  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 break-words">
          <span className="text-lg font-extrabold">{r.word}</span>
          {pos && (
            <span className="ml-2 rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[11px] font-bold text-[var(--dim)]">
              {pos}
            </span>
          )}
          {meaning && <span className="mt-0.5 block font-bold text-[#0ea371]">{meaning}</span>}
        </p>
        <SpeakerBtn word={r.word} />
      </div>
      {r.id >= 2000 ? (
        <div className="mt-3"><ParMeaningBlock word={r.word} records={mergedOf(r.word)?.records ?? [r]} /></div>
      ) : (
      <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-2xl bg-[var(--surface2)]/70 px-3 py-2">
          <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--dim)]">Synonym</p>
          <div className="mt-0.5 break-words text-sm font-bold"><SynAntList values={synList(r)} /></div>
        </div>
        <div className="rounded-2xl bg-[var(--surface2)]/70 px-3 py-2">
          <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--dim)]">Antonym</p>
          <div className="mt-0.5 break-words text-sm font-bold"><SynAntList values={antList(r)} /></div>
        </div>
      </div>
      )}
      {(mergedOf(r.word)?.records.length ?? 0) > 0 && (
        <div className="mt-2.5">
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[var(--dim)]">
            Board-এ এসেছে · {bn(mergedOf(r.word)?.records.length ?? 0)} বার
          </p>
          <OccTags records={mergedOf(r.word)?.records ?? []} />
        </div>
      )}
      <button type="button" aria-pressed={saved}
        aria-label={saved ? `${r.word} সেভ করা আছে` : `${r.word} সেভ করো`}
        onClick={(e) => {
          e.stopPropagation();
          const p = loadVocabProgress();
          saveVocabProgress(v
            ? toggleVocabBookmark(p, v.id)
            : toggleSavedWord(p, r.word.toLowerCase()));
          setSaved((x) => !x);
          window.dispatchEvent(new CustomEvent("vocab-progress-changed"));
        }}
        className={`mt-3 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${
          saved ? "bg-[#ffb020]/20 text-[#ffb020]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
        {saved ? <BookmarkCheck size={14} aria-hidden /> : <Bookmark size={14} aria-hidden />}
        {saved ? "সেভ করা আছে" : "সেভ করো"}
      </button>
      {v?.example && (
        <p className="mt-2.5 rounded-2xl bg-[var(--surface2)]/70 px-3.5 py-2.5 text-sm italic leading-relaxed">
          “{v.example}”
        </p>
      )}
    </div>
  );
}

function whyLine(q: QBQuestion, picked: number): string {
  const r = q.r;
  const meaning = wordMeaning(r);
  const correct = q.options[q.answer] ?? r.answer;
  const chosen = q.options[picked] ?? "";
  const ok = picked === q.answer;
  const m = meaning ? ` মানে “${meaning}”` : "";
  let base: string;
  if (r.asked === "synonym" || r.asked === "similar") {
    base = `${r.word}${m}। “${correct}” শব্দের অর্থও প্রায় একই, তাই এটাই ${r.asked === "similar" ? "similar word" : "synonym"}।`;
  } else if (r.asked === "antonym") {
    base = `${r.word}${m}। তার বিপরীত অর্থ হলো “${correct}”, তাই এটাই antonym।`;
  } else {
    base = `${r.word} শব্দের অর্থ “${correct}”${meaning ? ` (বাংলায়: ${meaning})` : ""}।`;
  }
  if (ok || picked < 0) return base;
  const chosenGloss = glossOf(chosen).meaning;
  return `${base} তুমি বেছে নিয়েছ “${chosen}”${chosenGloss ? `, যার অর্থ “${chosenGloss}”` : ""} — এখানে তা মেলে না।`;
}

export function QBExplanationPanel({ q, picked, review = false }: {
  q: QBQuestion; picked: number; review?: boolean;
}) {
  const ok = picked === q.answer;
  return (
    <section aria-label={`${q.r.word} শব্দের ব্যাখ্যা`}
      className={`overflow-hidden rounded-[24px] border text-left ${
        ok ? "border-[#0ea371]/35 bg-[#0ea371]/[0.06]" : "border-[#f43f8e]/35 bg-[#f43f8e]/[0.06]"}`}>
      <div className="p-4 pb-3">
        <p className={`flex flex-wrap items-center gap-2 font-extrabold ${ok ? "text-[#0ea371]" : "text-[#fb6fa5]"}`}>
          {ok ? <Check size={19} aria-hidden /> : <X size={19} aria-hidden />}
          {picked < 0 ? "উত্তর দেওয়া হয়নি" : ok ? "সঠিক উত্তর!" : "ভুল হয়েছে"}
          {q.r.doubtful && <DoubtBadge />}
          <span className="ml-auto rounded-full bg-[var(--surface2)] px-2.5 py-1 text-[11px] font-bold text-[var(--dim)]">
            {ASKED_BN[q.r.asked]}
          </span>
        </p>
        {review && (
          <p className="mt-2 break-words text-sm text-[var(--dim)]">
            {q.r.word} — {askedPrompt(q.r)}
          </p>
        )}
        {!ok && picked >= 0 && (
          <p className="mt-2 text-sm">
            <span className="text-[var(--dim)]">তোমার উত্তর: </span>
            <span className="font-bold text-[#fb6fa5] line-through decoration-[#f43f8e]/60">{q.options[picked]}</span>
            <span className="text-[var(--dim)]"> · সঠিক উত্তর: </span>
            <span className="font-bold text-[#0ea371]">{q.options[q.answer]}</span>
          </p>
        )}
        <p className="mt-2 text-sm leading-relaxed">{whyLine(q, picked)}</p>
      </div>
      <div className="border-t border-[var(--card-border)] bg-[var(--surface)]/60 p-4 pt-3">
        <WordBlock r={q.r} />
      </div>
    </section>
  );
}

/* ---------------- record row (browse / search / wrong) ---------------- */

export function QBRecordRow({ r, showSource = false, showBoard = false, forceOpen = false }: {
  r: QBRecord; showSource?: boolean; showBoard?: boolean; forceOpen?: boolean;
}) {
  // সব Preview (forceOpen) = shortcut; tap = full ব্যাখ্যা.
  const [ownOpen, setOwnOpen] = useState(false);
  const open = ownOpen;
  const setOpen = (fn: (o: boolean) => boolean) => setOwnOpen((o) => fn(o));
  const meaning = wordMeaning(r);
  return (
    <div className="card overflow-hidden">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="flex w-full items-center gap-2 p-3.5 text-left">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-bold">{r.word}</span>
            <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[11px] font-bold text-[var(--dim)]">
              {ASKED_BN[r.asked]}
            </span>
            {showBoard && (
              <span className="rounded-full border border-[#4da3ff]/40 bg-[#4da3ff]/10 px-2 py-0.5 text-[11px] font-bold text-[#4da3ff]">
                {boardBn(r.board)} {bn(r.year)}
              </span>
            )}
            {r.doubtful && <DoubtBadge />}
          </span>
          <span className="block truncate text-sm text-[var(--dim)]">
            {showSource ? qbSourceLabel(r) : (meaning ?? "")}
          </span>
        </span>
        <span className="shrink-0 self-start">
          <BoardShortcut records={mergedOf(r.word)?.records ?? [r]} />
        </span>
        <ChevronDown size={18} aria-hidden
          className={`shrink-0 text-[var(--dim)] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open ? (
        <div className="border-t border-[var(--card-border)] px-3.5 py-3">
          <p className="mb-3 text-sm">
            <span className="text-[var(--dim)]">{ASKED_BN[r.asked]}: </span>
            <span className="font-bold text-[#0ea371]">{r.answer}</span>
          </p>
          <WordBlock r={r} />
        </div>
      ) : forceOpen && mergedOf(r.word) ? (
        <div className="border-t border-[var(--card-border)] px-3.5 py-3">
          <ShortcutPreview m={mergedOf(r.word) as NonNullable<ReturnType<typeof mergedOf>>}
            onExplain={() => setOwnOpen(true)} />
        </div>
      ) : null}
    </div>
  );
}

/* ---------------- practice ---------------- */

function PracticeScreen({ ctx, title, pool, count, back }: {
  ctx: Ctx; title: string; pool: QBRecord[]; count: number; back: () => void;
}) {
  const [questions, setQuestions] = useState<QBQuestion[]>(() => {
    // Rotation: new questions each session; wrong words return (capped).
    const wrongKeys = new Set([
      ...ctx.qb.wrong
        .map((id) => QB_RECORDS.find((r) => r.id === id)?.word.toLowerCase())
        .filter((k): k is string => !!k),
      ...Object.keys(loadVocabProgress().repeatWords ?? {}),
      ...(loadVocabProgress().flashUnknownWords ?? []),
    ]);
    return rotatePick(poolScope(`practice:${title}`, pool.map((r) => r.word.toLowerCase())),
      pool, count, (r) => r.word.toLowerCase(), wrongKeys).map(buildQBQuestion);
  });
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [answers, setAnswers] = useState<(number | null)[]>(() => new Array(questions.length).fill(null));
  const [round, setRound] = useState(1);
  const firstRound = useRef<{ qs: QBQuestion[]; ans: (number | null)[] } | null>(null);
  const explainRef = useRef<HTMLDivElement>(null);
  const saved = useRef(false);
  const done = idx >= questions.length;

  useEffect(() => {
    ctx.setImmersive(!done);
    return () => ctx.setImmersive(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);
  useEffect(() => {
    if (picked !== null) explainRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [picked]);

  if (questions.length === 0) {
    return (
      <div className="stagger space-y-4">
        <BackBar title={title} back={back} />
        <p className="px-1 text-sm text-[var(--dim)]">এই scope-এ practice-এর প্রশ্ন নেই।</p>
      </div>
    );
  }

  if (done) {
    const reviewQs = firstRound.current?.qs ?? questions;
    const reviewAns = firstRound.current?.ans ?? answers;
    const correct = reviewQs.filter((q, i) => reviewAns[i] === q.answer).length;
    return (
      <div className="stagger space-y-4">
        <BackBar title="ফলাফল" sub={title} back={back} />
        <div className="card pop-in p-6 text-center">
          <p className="text-4xl" aria-hidden>{correct === reviewQs.length ? "🏆" : "🎉"}</p>
          <p className="display-num mt-2 text-3xl font-extrabold">{bn(correct)}/{bn(reviewQs.length)}</p>
          <p className="mt-1 text-sm text-[var(--dim)]">
            {correct === reviewQs.length ? "সব ঠিক — অসাধারণ!" : "সবগুলো শেষ পর্যন্ত ঠিক হয়েছে ✓"}
          </p>
          <button type="button" onClick={back}
            className="btn-glow mt-4 w-full rounded-2xl bg-gradient-to-br from-[#2f6bff] to-[#2f6bff] py-3.5 font-bold text-white">
            শেষ
          </button>
        </div>
        <div className="space-y-3">
          {reviewQs.map((q, i) => (
            <QBExplanationPanel key={q.r.id} q={q} picked={reviewAns[i] ?? -1} review />
          ))}
        </div>
      </div>
    );
  }

  const q = questions[idx] as QBQuestion;
  const scoreSoFar = questions.slice(0, idx).filter((x, i) => answers[i] === x.answer).length
    + (picked !== null && picked === q.answer ? 1 : 0);
  const pick = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    const next = [...answers];
    next[idx] = i;
    setAnswers(next);
    recordResult(ctx, q.r, i === q.answer);
  };
  const next = () => {
    setPicked(null);
    if (idx + 1 >= questions.length) {
      if (round === 1) firstRound.current = { qs: questions, ans: answers };
      const wrongQs = questions.filter((x, i) => answers[i] !== x.answer);
      if (wrongQs.length > 0) {
        const again = shuffle(wrongQs);
        setQuestions(again);
        setAnswers(new Array(again.length).fill(null));
        setIdx(0);
        setRound((r) => r + 1);
      } else {
        if (!saved.current && firstRound.current) {
          saved.current = true;
          const { qs, ans } = firstRound.current;
          ctx.logSession(qs.filter((x, i) => ans[i] === x.answer).length, qs.length);
        }
        setIdx(questions.length);
      }
    } else {
      setIdx(idx + 1);
    }
  };

  return (
    <div className="flex min-h-[calc(100dvh-8rem)] flex-col">
      <BackBar title={title}
        sub={`প্রশ্ন ${bn(idx + 1)}/${bn(questions.length)} · স্কোর ${bn(scoreSoFar)}${round > 1 ? ` · ভুলগুলো আবার (${bn(round)})` : ""}`}
        back={back} />
      <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-[var(--surface2)]">
        <div className="h-full rounded-full bg-gradient-to-r from-[#2f6bff] to-[#4da3ff] transition-all"
          style={{ width: `${(idx / questions.length) * 100}%` }} />
      </div>
      <div className="card p-5">
        <span className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-xs font-bold text-[var(--dim)]">
            {ASKED_BN[q.r.asked]}
          </span>
          {q.r.doubtful && <DoubtBadge />}
          <span className="ml-auto"><BoardShortcut records={mergedOf(q.r.word)?.records ?? [q.r]} /></span>
        </span>
        <p className="mt-3 break-words text-2xl font-extrabold leading-snug">{q.r.word}</p>
        <p className="mt-1 text-sm text-[var(--dim)]">{askedPrompt(q.r)}</p>
      </div>
      <div className="mt-3 space-y-2">
        {q.options.map((opt, i) => {
          const isAnswer = i === q.answer;
          const isPicked = i === picked;
          const cls = picked === null
            ? "card card-press"
            : isAnswer
              ? "border border-[#0ea371]/60 bg-[#0ea371]/12"
              : isPicked
                ? "border border-[#f43f8e]/60 bg-[#f43f8e]/12"
                : "card opacity-60";
          return (
            <button key={i} type="button" onClick={() => pick(i)} disabled={picked !== null}
              aria-label={`অপশন ${"কখগঘ"[i]}: ${opt}`}
              className={`flex w-full items-center gap-3 rounded-2xl p-4 text-left font-bold ${cls}`}>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--surface2)] text-sm">
                {"কখগঘ"[i]}
              </span>
              <span className="min-w-0 flex-1 break-words">{opt}</span>
              {picked !== null && isAnswer && <Check size={18} className="shrink-0 text-[#0ea371]" aria-hidden />}
              {picked !== null && isPicked && !isAnswer && <X size={18} className="shrink-0 text-[#f43f8e]" aria-hidden />}
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <>
          <div ref={explainRef} className="pop-in mt-3 scroll-mt-3">
            <QBExplanationPanel q={q} picked={picked} />
          </div>
          <div className="sticky bottom-3 z-10 mt-3 pb-1">
            <button type="button" onClick={next}
              className="btn-glow w-full rounded-2xl bg-gradient-to-br from-[#2f6bff] to-[#2f6bff] py-4 text-lg font-extrabold text-white">
              {idx + 1 >= questions.length ? "ফলাফল দেখো" : "পরের প্রশ্ন"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

/* ---------------- exam ---------------- */

function ExamScreen({ ctx, title, records, back }: {
  ctx: Ctx; title: string; records: QBRecord[]; back: () => void;
}) {
  const [questions] = useState<QBQuestion[]>(() =>
    [...records].sort((a, b) => (a.sub || "z").localeCompare(b.sub || "z")).map(buildQBQuestion));
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<(number | null)[]>(() => new Array(questions.length).fill(null));
  const [left, setLeft] = useState(questions.length * 60);
  const [submitted, setSubmitted] = useState(false);
  const saved = useRef(false);

  const submit = () => {
    if (saved.current) return;
    saved.current = true;
    let correct = 0;
    questions.forEach((q, i) => {
      const ok = answers[i] === q.answer;
      if (ok) correct++;
      recordResult(ctx, q.r, ok);
    });
    ctx.logSession(correct, questions.length);
    setSubmitted(true);
  };
  const submitRef = useRef(submit);
  submitRef.current = submit;

  useEffect(() => {
    ctx.setImmersive(!submitted);
    return () => ctx.setImmersive(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submitted]);
  useEffect(() => {
    if (submitted) return;
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [submitted]);
  useEffect(() => {
    if (left === 0 && !submitted) submitRef.current();
  }, [left, submitted]);

  if (submitted) {
    const correct = questions.filter((q, i) => answers[i] === q.answer).length;
    return (
      <div className="stagger space-y-4">
        <BackBar title="Exam ফলাফল" sub={title} back={back} />
        <div className="card pop-in p-6 text-center">
          <p className="text-4xl" aria-hidden>{correct === questions.length ? "🏆" : "🎉"}</p>
          <p className="display-num mt-2 text-3xl font-extrabold">{bn(correct)}/{bn(questions.length)}</p>
          <p className="mt-1 text-sm text-[var(--dim)]">
            {questions.length - correct > 0
              ? `ভুল ${bn(questions.length - correct)}টি আবার রিভিশনে আসবে।`
              : "সব ঠিক — অসাধারণ!"}
          </p>
          <button type="button" onClick={back}
            className="btn-glow mt-4 w-full rounded-2xl bg-gradient-to-br from-[#2f6bff] to-[#2f6bff] py-3.5 font-bold text-white">
            শেষ
          </button>
        </div>
        <div className="space-y-3">
          {questions.map((q, i) => (
            <QBExplanationPanel key={q.r.id} q={q} picked={answers[i] ?? -1} review />
          ))}
        </div>
      </div>
    );
  }

  const q = questions[idx] as QBQuestion;
  const answered = answers.filter((a) => a !== null).length;
  const mm = Math.floor(left / 60);
  const ss = left % 60;
  return (
    <div className="flex min-h-[calc(100dvh-8rem)] flex-col">
      <BackBar title={title} sub={`প্রশ্ন ${bn(idx + 1)}/${bn(questions.length)} · উত্তর দিয়েছ ${bn(answered)}টি`} back={back} />
      <div className="mb-4 flex items-center gap-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--surface2)]">
          <div className="h-full rounded-full bg-gradient-to-r from-[#2f6bff] to-[#4da3ff] transition-all"
            style={{ width: `${(answered / questions.length) * 100}%` }} />
        </div>
        <span className={`display-num flex shrink-0 items-center gap-1 text-sm font-extrabold ${left <= 60 ? "text-[#fb6fa5]" : "text-[var(--dim)]"}`}>
          <Timer size={15} aria-hidden /> {bn(mm)}:{bn(String(ss).padStart(2, "0"))}
        </span>
      </div>
      <div className="card p-5">
        <span className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-xs font-bold text-[var(--dim)]">
            {ASKED_BN[q.r.asked]}
          </span>
          <span className="ml-auto"><BoardShortcut records={mergedOf(q.r.word)?.records ?? [q.r]} /></span>
        </span>
        <p className="mt-3 break-words text-2xl font-extrabold leading-snug">{q.r.word}</p>
        <p className="mt-1 text-sm text-[var(--dim)]">{askedPrompt(q.r)}</p>
      </div>
      <div className="mt-3 space-y-2">
        {q.options.map((opt, i) => {
          const isPicked = answers[idx] === i;
          return (
            <button key={i} type="button" aria-pressed={isPicked}
              aria-label={`অপশন ${"কখগঘ"[i]}: ${opt}`}
              onClick={() => {
                const next = [...answers];
                next[idx] = isPicked ? null : i;
                setAnswers(next);
              }}
              className={`flex w-full items-center gap-3 rounded-2xl p-4 text-left font-bold ${
                isPicked
                  ? "border border-[#2f6bff]/70 bg-[#2f6bff]/15"
                  : "card card-press"}`}>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--surface2)] text-sm">
                {"কখগঘ"[i]}
              </span>
              <span className="min-w-0 flex-1 break-words">{opt}</span>
              {isPicked && <Check size={18} className="shrink-0 text-[#5b8cff]" aria-hidden />}
            </button>
          );
        })}
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <button type="button" disabled={idx === 0} onClick={() => setIdx(idx - 1)}
          className="card card-press rounded-2xl py-3.5 font-bold disabled:opacity-40">
          আগের প্রশ্ন
        </button>
        {idx + 1 < questions.length ? (
          <button type="button" onClick={() => setIdx(idx + 1)}
            className="btn-glow rounded-2xl bg-gradient-to-br from-[#2f6bff] to-[#2f6bff] py-3.5 font-bold text-white">
            পরের প্রশ্ন
          </button>
        ) : (
          <button type="button" onClick={submit}
            className="btn-glow rounded-2xl bg-gradient-to-br from-[#2f6bff] to-[#2f6bff] py-3.5 font-bold text-white">
            Submit করো
          </button>
        )}
      </div>
      {idx + 1 < questions.length && (
        <button type="button" onClick={submit}
          className="mt-2.5 w-full rounded-2xl py-2.5 text-sm font-bold text-[var(--dim)]">
          এখনই Submit করো
        </button>
      )}
    </div>
  );
}

/* ---------------- set / word / recurring / wrong screens ---------------- */

type BackTo = "home" | "paper1" | "paper2" | "sup";
type Screen =
  | { name: "home" }
  | { name: "paper1" }
  | { name: "paper2" }
  | { name: "sup" }
  | { name: "year"; paper: 1 | 2; year: number }
  | { name: "set"; year: number; paper: 1 | 2; board: string; backTo?: BackTo }
  | { name: "practice"; title: string; pool: QBRecord[]; count: number; nonce: number; backTo?: BackTo; backYear?: { paper: 1 | 2; year: number } }
  | { name: "exam"; title: string; records: QBRecord[]; nonce: number; backTo?: BackTo; backYear?: { paper: 1 | 2; year: number } };

function SetScreen({ ctx, year, paper, board, back, open, backTo }: {
  ctx: Ctx; year: number; paper: 1 | 2; board: string; back: () => void; open: (s: Screen) => void; backTo?: BackTo;
}) {
  const records = useMemo(
    () => QB_RECORDS.filter((r) => r.year === year && r.paper === paper && r.board === board)
      .sort((a, b) => (a.sub || "z").localeCompare(b.sub || "z")),
    [year, paper, board],
  );
  const practicePool = records.filter(qbPracticeOk);
  const examPool = records.filter(examOk);
  // One word = one row: occurrences of the same word merge into tags.
  const grouped = useMemo(() => {
    const map = new Map<string, QBRecord[]>();
    for (const r of records) {
      const k = r.word.toLowerCase();
      map.set(k, [...(map.get(k) ?? []), r]);
    }
    return [...map.entries()]
      .map(([key, recs]) => ({ key, recs, m: mergedOf(key) }))
      .filter((g): g is { key: string; recs: QBRecord[]; m: NonNullable<ReturnType<typeof mergedOf>> } => !!g.m)
      .sort((a, b) => (a.recs[0]?.sub || "z").localeCompare(b.recs[0]?.sub || "z"));
  }, [records]);
  const first = records[0];
  const title = `${boardBn(board)} ${bn(year)}`;
  const [previewAll, setPreviewAll] = useState(false);
  return (
    <div className="stagger space-y-4">
      <BackBar title={title}
        sub={first ? `${itemLabel(first)} · ${bn(records.length)}টি প্রশ্ন` : undefined} back={back}
        actions={<ListHeaderActions previewAll={previewAll}
          onTogglePreview={() => setPreviewAll((v) => !v)}
          practiceDisabled={practicePool.length === 0}
          onFlash={() => ctx.openFlashCards(title, records)}
          onPractice={() => open({ name: "practice", title, pool: practicePool, count: practicePool.length, nonce: Date.now(), backTo })} />} />
      {examPool.length > 0 && (
        <button type="button"
          onClick={() => open({ name: "exam", title, records: examPool, nonce: Date.now(), backTo })}
          className="btn-glow flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-[#2f6bff] to-[#2f6bff] py-3.5 font-extrabold text-white">
          <Timer size={18} aria-hidden /> Exam · {bn(examPool.length)}টি
        </button>
      )}
      <div className="space-y-2">
        {grouped.map((g) => (
          <MergedWordRow key={g.key} m={g.m} records={g.recs} forceOpen={previewAll} />
        ))}
      </div>
    </div>
  );
}

/* ---------------- home: two papers ---------------- */

const YEARS = [2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018];
const BOARD_ORDER = ["Dhaka", "Rajshahi", "Cumilla", "Chattogram", "Jashore", "Sylhet",
  "Barishal", "Dinajpur", "Mymensingh", "All Boards", "Madrasa",
  // Supplementary exam questions always at the very end.
  "All Boards (Supplementary)", "Supplementary", "Supplementary (Irregular)", "Irregular"];

/* Newest year first, stepwise: 2026 → 2025 → 2024 … */
const latestYear = (recs: QBRecord[]) => Math.max(0, ...recs.map((r) => r.year));
const byLatestYearDesc = <T extends { recs: QBRecord[]; key: string }>(a: T, b: T) =>
  latestYear(b.recs) - latestYear(a.recs)
  || b.recs.length - a.recs.length
  || a.key.localeCompare(b.key);

const PAPER1 = QB_RECORDS.filter((r) => r.paper === 1);
const PAPER2 = QB_RECORDS.filter((r) => r.paper === 2);

function QBHome({ ctx, back, open }: {
  ctx: Ctx; back: () => void; open: (s: Screen) => void;
}) {
  const [query, setQuery] = useState("");
  const [subject, setSubject] = useState<"bangla" | "english">("bangla");
  const [previewAll, setPreviewAll] = useState(false);
  const [visible, setVisible] = useState(40);
  const allWords = useMemo(
    () => [...QB_MERGED_WORDS]
      .map((m) => ({ m, recs: m.records.filter((r) => r.id < 2000), key: m.key }))
      .filter((x) => x.recs.length > 0)
      .sort(byLatestYearDesc)
      .map((x) => x.m),
    [],
  );

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return QB_MERGED_WORDS.filter(
      (m) => m.word.toLowerCase().includes(q) || m.meaning.includes(query.trim())
        || m.records.some((r) => r.answer.includes(query.trim())),
    ).slice(0, 30);
  }, [query]);

  // Question Bank = only board questions, 2 options. Unit Based lives
  // only on the Memorizing home — no duplication.
  const options = [
    {
      key: "paper1", title: "English First Paper — Board Question",
      sub: `Q1/Q3 · ${bn(PAPER1.length)}টি প্রশ্ন`,
      Icon: Library, iconColor: "text-[#2dd4bf]",
      cardCls: "bg-gradient-to-br from-[#0b4a44] to-[#0a1730] ring-1 ring-[#0ea5a4]/50", subCls: "text-[#bfe9e2]",
      onClick: () => open({ name: "paper1" }),
    },
    {
      key: "paper2", title: "English Second Paper — Board Question",
      sub: `Synonym & Antonym · ${bn(PAPER2.length)}টি`,
      Icon: Library, iconColor: "text-[#38a8e8]",
      cardCls: "bg-gradient-to-br from-[#123a6b] to-[#0a1730] ring-1 ring-[#4da3ff]/50", subCls: "text-[#bfdbfe]",
      onClick: () => open({ name: "paper2" }),
    },
  ];

  return (
    <div className="stagger space-y-5">
      <BackBar title="Question Bank"
        sub={`${bn(QB_RECORDS.length)}টি Board প্রশ্ন`} back={back}
        actions={<ListHeaderActions previewAll={previewAll}
          onTogglePreview={() => {
            if (!previewAll && !query.trim()) setVisible(40);
            setPreviewAll((v) => !v);
          }}
          onFlash={() => ctx.openFlashCards("Question Bank", QB_RECORDS)}
          onPractice={() => open({
            name: "practice", title: "Question Bank Practice",
            pool: QB_RECORDS.filter(qbPracticeOk), count: 20, nonce: Date.now(),
          })} />} />

      {/* Search first. */}
      <div>
        <div className="relative">
          <Search size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]" aria-hidden />
          <input value={query} onChange={(e) => setQuery(e.target.value)}
            aria-label="শব্দ খুঁজুন" placeholder="শব্দ খুঁজুন…"
            className="field w-full rounded-2xl py-3 pl-11 pr-11 text-[15px] outline-none" />
          {query && (
            <button type="button" aria-label="খোঁজা মুছে ফেলো" onClick={() => setQuery("")}
              className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-[var(--dim)]">
              <X size={17} aria-hidden />
            </button>
          )}
        </div>
        {query.trim() && (
          results.length > 0 ? (
            <div className="mt-3 space-y-2">
              {results.map((m) => <MergedWordRow key={m.key} m={m} forceOpen={previewAll} showTags />)}
            </div>
          ) : (
            <p className="mt-3 px-1 text-sm text-[var(--dim)]">কিছু পাওয়া যায়নি।</p>
          )
        )}
      </div>

      {/* Subject selector on top: বাংলা | English, switch instantly. */}
      <div className="grid grid-cols-2 gap-3" role="group" aria-label="বিষয় বেছে নাও">
        <button type="button" aria-pressed={subject === "bangla"} aria-label="বাংলা"
          onClick={() => setSubject("bangla")}
          className={`card-press rounded-3xl p-5 text-center text-xl font-extrabold ${subject === "bangla" ? "bg-gradient-to-br from-[#10b981] via-[#0ea5a4] to-[#0284c7] text-white shadow-[0_10px_28px_rgba(14,165,164,0.35)] ring-1 ring-white/25" : "card text-[#2dd4bf]"}`}>
          বাংলা
        </button>
        <button type="button" aria-pressed={subject === "english"} aria-label="English"
          onClick={() => setSubject("english")}
          className={`card-press rounded-3xl p-5 text-center text-xl font-extrabold ${subject === "english" ? "bg-gradient-to-br from-[#2f6bff] via-[#2f6bff] to-[#4da3ff] text-white shadow-[0_10px_28px_rgba(47,107,255,0.35)] ring-1 ring-white/25" : "card text-[#5b8cff]"}`}>
          English
        </button>
      </div>

      {subject === "bangla" ? (
        <button type="button" aria-label={`পারিভাষিক শব্দ — বাংলা 2য় পত্র, ${bn(PAR_RECORDS.length)}টি`}
          onClick={() => ctx.openParivashik?.()}
          className="hero-card card-press flex w-full items-center gap-4 rounded-3xl bg-gradient-to-br from-[#0b4a44] to-[#0a1730] p-5 text-left text-white ring-1 ring-[#0ea371]/50">
          <span aria-hidden className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/10">
            <Library className="text-[#2dd4bf]" size={30} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] font-bold leading-snug">পারিভাষিক শব্দ</span>
            <span className="block truncate text-sm text-[#bfe9e2]">বাংলা 2য় পত্র · {bn(2018)}–{bn(2026)} · {bn(PAR_RECORDS.length)}টি</span>
          </span>
          <ChevronRight className="shrink-0" aria-hidden />
        </button>
      ) : (<>
      {/* English topics: Unit Based + board papers. */}
      <div className="space-y-3">
        <button type="button" aria-label="First Paper Unit Based — 956টি শব্দ"
          onClick={() => ctx.openUnitBased?.()}
          className="hero-card card-press flex w-full items-center gap-4 rounded-3xl bg-gradient-to-br from-[#1d3fa0] to-[#141d38] p-5 text-left text-white ring-1 ring-[#2f6bff]/50">
          <span aria-hidden className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/10">
            <Library className="text-[#8fb8ff]" size={30} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] font-bold leading-snug">First Paper Unit Based</span>
            <span className="block truncate text-sm text-[#c7d6f5]">{bn(956)}টি শব্দ · {bn(12)} Unit</span>
          </span>
          <ChevronRight className="shrink-0" aria-hidden />
        </button>
        {options.map(({ key, title, sub, Icon, iconColor, cardCls, subCls, onClick }) => (
          <button key={key} type="button" aria-label={`${title} — ${sub}`}
            onClick={onClick}
            className={`hero-card card-press flex w-full items-center gap-4 rounded-3xl p-5 text-left text-white ${cardCls}`}>
            <span aria-hidden className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/10">
              <Icon className={iconColor} size={30} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] font-bold leading-snug">{title}</span>
              <span className={`block truncate text-sm ${subCls}`}>{sub}</span>
            </span>
            <ChevronRight className="shrink-0" aria-hidden />
          </button>
        ))}
      </div>

      </>)}

      {/* সব Preview: every word, shortcut only. */}
      {previewAll && !query.trim() && (
        <div className="space-y-2">
          <p className="px-1 text-sm font-bold text-[var(--dim)]">
            সব একসাথে · {bn(allWords.length)}টি শব্দ
          </p>
          {allWords.slice(0, visible).map((m) => (
            <MergedWordRow key={m.key} m={m} forceOpen showTags />
          ))}
          {visible < allWords.length && (
            <button type="button" onClick={() => setVisible((v) => v + 40)}
              className="card card-press w-full rounded-2xl py-3.5 font-extrabold">
              আরও দেখাও · বাকি {bn(allWords.length - visible)}টি
            </button>
          )}
        </div>
      )}

    </div>
  );
}

/* ---------------- English 1st Paper: all questions together ---------------- */

function Paper1Screen({ ctx, back, open }: { ctx: Ctx; back: () => void; open: (s: Screen) => void }) {
  const [visible, setVisible] = useState(40);
  const years = YEARS.filter((y) => PAPER1.some((r) => r.year === y));

  const records = useMemo(
    () => [...PAPER1]
      .sort((a, b) => b.year - a.year
        || BOARD_ORDER.indexOf(a.board) - BOARD_ORDER.indexOf(b.board)
        || (a.sub || "z").localeCompare(b.sub || "z")),
    [],
  );
  const practicePool = records.filter(qbPracticeOk);
  const examPool = records.filter(examOk);
  // One word = one row: occurrences of the same word merge into tags.
  const grouped = useMemo(() => {
    const map = new Map<string, QBRecord[]>();
    for (const r of records) {
      const k = r.word.toLowerCase();
      map.set(k, [...(map.get(k) ?? []), r]);
    }
    return [...map.entries()]
      .map(([key, recs]) => ({ key, recs, m: mergedOf(key) }))
      .filter((g): g is { key: string; recs: QBRecord[]; m: NonNullable<ReturnType<typeof mergedOf>> } => !!g.m)
      .sort(byLatestYearDesc);
  }, [records]);

  const [previewAll, setPreviewAll] = useState(false);
  return (
    <div className="stagger space-y-4">
      <BackBar title="English First Paper — Board Question"
        sub={`${bn(PAPER1.length)}টি প্রশ্ন`} back={back}
        actions={<ListHeaderActions previewAll={previewAll}
          onTogglePreview={() => { setVisible(previewAll ? 40 : grouped.length); setPreviewAll((v) => !v); }}
          practiceDisabled={practicePool.length === 0}
          onFlash={() => ctx.openFlashCards("English First Paper — Board Question", records)}
          onPractice={() => open({
            name: "practice", title: "English 1st Paper Practice",
            pool: practicePool, count: Math.min(20, practicePool.length),
            nonce: Date.now(), backTo: "paper1",
          })} />} />

      <div className="flex flex-wrap gap-2" role="group" aria-label="সাল অনুযায়ী দেখো">
        {years.map((y) => (
          <button key={y} type="button"
            aria-label={`${bn(y)} সালের সব প্রশ্ন`}
            onClick={() => open({ name: "year", paper: 1, year: y })}
            className="card card-press display-num rounded-full px-3.5 py-2 text-sm font-extrabold">
            {bn(y)}
          </button>
        ))}
      </div>

      {examPool.length > 0 && (
        <button type="button"
          onClick={() => open({
            name: "exam", title: "English 1st Paper Exam",
            records: rotatePick(poolScope("exam:paper1", examPool.map((r) => r.word.toLowerCase())),
              examPool, 25, (r) => r.word.toLowerCase()),
            nonce: Date.now(), backTo: "paper1",
          })}
          className="btn-glow flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-[#2f6bff] to-[#2f6bff] py-3.5 font-extrabold text-white">
          <Timer size={18} aria-hidden /> Exam · {bn(Math.min(25, examPool.length))}টি
        </button>
      )}

      <p className="px-1 text-sm font-bold text-[var(--dim)]">
        সব একসাথে · {bn(records.length)}টি প্রশ্ন · {bn(grouped.length)}টি শব্দ
      </p>
      <div className="space-y-2">
        {grouped.slice(0, visible).map((g) => (
          <MergedWordRow key={g.key} m={g.m} records={g.recs} forceOpen={previewAll} showTags />
        ))}
      </div>
      {visible < grouped.length && (
        <button type="button" onClick={() => setVisible((v) => v + 40)}
          className="card card-press w-full rounded-2xl py-3.5 font-extrabold">
          আরও দেখাও · বাকি {bn(grouped.length - visible)}টি শব্দ
        </button>
      )}
    </div>
  );
}

/* ---------------- English 2nd Paper: year -> board sets ---------------- */

function Paper2Screen({ ctx, back, open }: { ctx: Ctx; back: () => void; open: (s: Screen) => void }) {
  const [previewAll, setPreviewAll] = useState(false);
  const [visible, setVisible] = useState(40);
  // সব Preview: every 2nd Paper word, one merged card each, full detail.
  const grouped = useMemo(() => {
    const map = new Map<string, QBRecord[]>();
    for (const r of PAPER2) {
      const k = r.word.toLowerCase();
      map.set(k, [...(map.get(k) ?? []), r]);
    }
    return [...map.entries()]
      .map(([key, recs]) => ({ key, recs, m: mergedOf(key) }))
      .filter((g): g is { key: string; recs: QBRecord[]; m: NonNullable<ReturnType<typeof mergedOf>> } => !!g.m)
      .sort(byLatestYearDesc);
  }, []);

  const pool = useMemo(() => PAPER2.filter(qbPracticeOk), []);

  return (
    <div className="stagger space-y-4">
      <BackBar title="English Second Paper — Board Question"
        sub={`${bn(PAPER2.length)}টি প্রশ্ন`} back={back}
        actions={<ListHeaderActions previewAll={previewAll}
          onTogglePreview={() => { setVisible(previewAll ? 40 : grouped.length); setPreviewAll((v) => !v); }}
          practiceDisabled={pool.length === 0}
          onFlash={() => ctx.openFlashCards("English Second Paper — Board Question", PAPER2)}
          onPractice={() => open({
            name: "practice", title: "English 2nd Paper Practice", pool,
            count: Math.min(20, pool.length), nonce: Date.now(), backTo: "paper2",
          })} />} />

      {previewAll ? (
        <div className="space-y-2">
          <p className="px-1 text-sm font-bold text-[var(--dim)]">
            সব একসাথে · {bn(PAPER2.length)}টি প্রশ্ন · {bn(grouped.length)}টি শব্দ
          </p>
          {grouped.slice(0, visible).map((g) => (
            <MergedWordRow key={g.key} m={g.m} records={g.recs} forceOpen showTags />
          ))}
          {visible < grouped.length && (
            <button type="button" onClick={() => setVisible((v) => v + 40)}
              className="card card-press w-full rounded-2xl py-3.5 font-extrabold">
              আরও দেখাও · বাকি {bn(grouped.length - visible)}টি শব্দ
            </button>
          )}
        </div>
      ) : (
      <section aria-label="সাল অনুযায়ী" className="space-y-2">
        {YEARS.filter((y) => PAPER2.some((r) => r.year === y)).map((year) => {
          const yearRecords = PAPER2.filter((r) => r.year === year);
          return (
            <button key={year} type="button"
              aria-label={`${bn(year)} সালের সব প্রশ্ন, ${bn(yearRecords.length)}টি`}
              onClick={() => open({ name: "year", paper: 2, year })}
              className="card card-press flex w-full items-center gap-3 px-3.5 py-3 text-left">
              <span className="icon-tile h-10 w-10 shrink-0"><CalendarDays size={19} className="text-[#5b8cff]" aria-hidden /></span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{bn(year)} সাল</span>
                <span className="block text-xs text-[var(--dim)]">{bn(yearRecords.length)}টি প্রশ্ন</span>
              </span>
              <ChevronRight size={18} aria-hidden className="shrink-0 text-[var(--dim)]" />
            </button>
          );
        })}
      </section>
      )}
    </div>
  );
}

/* Supplementary / Irregular sets: separate from the main board bank,
   counts never mix. Same pattern: merged rows, corner marks, সব
   Preview, Flashcard + Practice direct. */
function SupScreen({ ctx, back, open }: { ctx: Ctx; back: () => void; open: (s: Screen) => void }) {
  const [previewAll, setPreviewAll] = useState(false);
  const grouped = useMemo(() => {
    const map = new Map<string, QBRecord[]>();
    for (const r of SUP_RECORDS) {
      const k = r.word.toLowerCase();
      map.set(k, [...(map.get(k) ?? []), r]);
    }
    return [...map.entries()]
      .map(([key, recs]) => {
        const base = mergedOf(key);
        const first = recs[0] as QBRecord;
        const m = base ?? {
          key, word: first.word, vocabIds: [], records: recs,
          meaning: first.meaning ?? "", pos: "",
          synonym: first.syn, antonym: first.ant, example: "",
        };
        return { key, recs, m: { ...m, meaning: m.meaning || (first.meaning ?? "") } };
      })
      .sort(byLatestYearDesc);
  }, []);
  const pool = useMemo(() => SUP_RECORDS.filter(qbPracticeOk), []);
  const sets = useMemo(() => {
    const map = new Map<string, QBRecord[]>();
    for (const r of SUP_RECORDS) {
      const k = `${r.board}|${r.paper}`;
      map.set(k, [...(map.get(k) ?? []), r]);
    }
    return [...map.entries()].map(([k, recs]) => {
      const [board, paper] = k.split("|");
      return { board: board as string, paper: Number(paper), recs };
    }).sort((a, b) => a.paper - b.paper
      || Number(a.board.includes("Supplementary")) - Number(b.board.includes("Supplementary"))
      || a.board.localeCompare(b.board));
  }, []);
  return (
    <div className="stagger space-y-4">
      <BackBar title="Supplementary / Irregular"
        sub={`${bn(SUP_RECORDS.length)}টি প্রশ্ন · 2026`} back={back}
        actions={<ListHeaderActions previewAll={previewAll}
          onTogglePreview={() => setPreviewAll((v) => !v)}
          practiceDisabled={pool.length === 0}
          onFlash={() => ctx.openFlashCards("Supplementary / Irregular", SUP_RECORDS)}
          onPractice={() => open({
            name: "practice", title: "Supplementary / Irregular Practice", pool,
            count: Math.min(20, pool.length), nonce: Date.now(), backTo: "sup",
          })} />} />
      {previewAll ? (
        <div className="space-y-2">
          {grouped.map((g) => (
            <MergedWordRow key={g.key} m={g.m} records={g.recs} forceOpen showTags />
          ))}
        </div>
      ) : (
        sets.map((set) => (
          <section key={`${set.board}|${set.paper}`} aria-label={`${set.board} ${set.paper}st Paper`} className="space-y-2">
            <p className="px-1 text-sm font-bold text-[var(--dim)]">
              {set.board} · {set.paper === 1 ? "1st" : "2nd"} Paper · {bn(set.recs.length)}টি
            </p>
            {grouped.filter((g) => g.recs.some((r) => r.board === set.board && r.paper === set.paper))
              .map((g) => (
                <MergedWordRow key={g.key} m={g.m} records={g.recs} showTags />
              ))}
          </section>
        ))
      )}
    </div>
  );
}

/* Whole year together: small section per board, only boards with
   questions. সকল বোর্ড / সম্পূরক / মাদ্রাসা are just sections. */
function YearScreen({ ctx, paper, year, back, open }: {
  ctx: Ctx; paper: 1 | 2; year: number; back: () => void; open: (s: Screen) => void;
}) {
  const [previewAll, setPreviewAll] = useState(false);
  const records = useMemo(
    () => QB_RECORDS.filter((r) => r.paper === paper && r.year === year),
    [paper, year],
  );
  const practicePool = records.filter(qbPracticeOk);
  const title = `${paper === 1 ? "1st" : "2nd"} Paper · ${bn(year)} সাল`;
  return (
    <div className="stagger space-y-4">
      <BackBar title={title} sub={`${bn(records.length)}টি প্রশ্ন`} back={back}
        actions={<ListHeaderActions previewAll={previewAll}
          onTogglePreview={() => setPreviewAll((v) => !v)}
          practiceDisabled={practicePool.length === 0}
          onFlash={() => ctx.openFlashCards(title, records)}
          onPractice={() => open({
            name: "practice", title: `${title} Practice`, pool: practicePool,
            count: Math.min(20, practicePool.length), nonce: Date.now(),
            backYear: { paper, year },
          })} />} />
      {BOARD_ORDER.filter((b) => records.some((r) => r.board === b)).map((board) => {
        const boardRecords = records.filter((r) => r.board === board)
          .sort((a, b) => (a.sub || "z").localeCompare(b.sub || "z"));
        const examPool = boardRecords.filter(examOk);
        const map = new Map<string, QBRecord[]>();
        for (const r of boardRecords) {
          const k = r.word.toLowerCase();
          map.set(k, [...(map.get(k) ?? []), r]);
        }
        const grouped = [...map.entries()]
          .map(([key, recs]) => ({ key, recs, m: mergedOf(key) }))
          .filter((g): g is { key: string; recs: QBRecord[]; m: NonNullable<ReturnType<typeof mergedOf>> } => !!g.m);
        return (
          <section key={board} aria-label={`${bn(year)} ${boardBn(board)}`} className="space-y-2">
            <div className="flex items-center gap-2 px-1">
              <h3 className="text-sm font-extrabold">{bn(year)} {boardBn(board)}</h3>
              <span className="display-num text-xs font-bold text-[var(--dim)]">{bn(boardRecords.length)}টি</span>
              {examPool.length > 0 && (
                <button type="button"
                  aria-label={`${bn(year)} ${boardBn(board)} Exam`}
                  onClick={() => open({
                    name: "exam", title: `${boardBn(board)} ${bn(year)}`,
                    records: examPool, nonce: Date.now(), backYear: { paper, year },
                  })}
                  className="ml-auto flex items-center gap-1 rounded-full bg-gradient-to-br from-[#2f6bff] to-[#2f6bff] px-3 py-1.5 text-xs font-extrabold text-white">
                  <Timer size={12} aria-hidden /> Exam
                </button>
              )}
            </div>
            {grouped.map((g) => (
              <MergedWordRow key={g.key} m={g.m} records={g.recs} forceOpen={previewAll} />
            ))}
          </section>
        );
      })}
      {/* Supplementary / Irregular: inside this year, below every
          board and madrasa section — always at the very bottom. */}
      {(() => {
        const sup = SUP_RECORDS.filter((r) => r.paper === paper && r.year === year);
        if (sup.length === 0) return null;
        const boards = [...new Set(sup.map((r) => r.board))].sort((a, b) =>
          (a.includes("Supplementary") ? 1 : 0) - (b.includes("Supplementary") ? 1 : 0));
        return boards.map((board) => {
          const recs = sup.filter((r) => r.board === board);
          const map = new Map<string, QBRecord[]>();
          for (const r of recs) {
            const k = r.word.toLowerCase();
            map.set(k, [...(map.get(k) ?? []), r]);
          }
          const grouped = [...map.entries()].map(([key, rs]) => {
            const first = rs[0] as QBRecord;
            const base = mergedOf(key);
            const m = base ?? {
              key, word: first.word, vocabIds: [], records: rs,
              meaning: first.meaning ?? "", pos: "",
              synonym: first.syn, antonym: first.ant, example: "",
            };
            return { key, recs: rs, m: { ...m, meaning: m.meaning || (first.meaning ?? "") } };
          });
          return (
            <section key={board} aria-label={`${bn(year)} ${boardBn(board)}`} className="space-y-2">
              <div className="flex items-center gap-2 px-1">
                <h3 className="text-sm font-extrabold">{bn(year)} {boardBn(board)}</h3>
                <span className="display-num text-xs font-bold text-[var(--dim)]">{bn(recs.length)}টি</span>
              </div>
              {grouped.map((g) => (
                <MergedWordRow key={g.key} m={g.m} records={g.recs} forceOpen={previewAll} />
              ))}
            </section>
          );
        });
      })()}
    </div>
  );
}

/* ---------------- root ---------------- */

export default function QBankView({ back, setImmersive, updateVocab, logSession, openFlashCards, openParivashik, openUnitBased }: {
  back: () => void;
  setImmersive: (v: boolean) => void;
  openFlashCards: (title: string, records: QBRecord[]) => void;
  openParivashik?: () => void;
  openUnitBased?: () => void;
  updateVocab: (fn: (p: VocabProgress) => VocabProgress) => void;
  logSession: (correct: number, total: number) => void;
}) {
  const [screenStack, setScreenStack] = useState<Screen[]>([{ name: "home" }]);
  const screen = screenStack[screenStack.length - 1] as Screen;
  const setScreen = (next: Screen) => setScreenStack((prev) => [...prev, next]);
  const goBackScreen = () => {
    if (screenStack.length <= 1) return false;
    setScreenStack((prev) => prev.slice(0, -1));
    return true;
  };
  useEffect(() => {
    if (screenStack.length <= 1) return;
    return registerBackInterceptor(goBackScreen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screenStack.length]);
  const [qb, setQbState] = useState<QBProgress>(loadQB);
  const qbRef = useRef(qb);
  qbRef.current = qb;
  const ctx: Ctx = {
    openFlashCards, openParivashik, openUnitBased,
    qb,
    setQb: (p) => { saveQB(p); qbRef.current = p; setQbState(p); },
    updateVocab, logSession, setImmersive,
  };
  // recordResult reads ctx.qb; keep it fresh during a session.
  const liveCtx: Ctx = { ...ctx, get qb() { return qbRef.current; } };

  useEffect(() => { window.scrollTo(0, 0); }, [screen.name]);
  const goBack = (to?: BackTo, backYear?: { paper: 1 | 2; year: number }) =>
    setScreen(backYear ? { name: "year", ...backYear }
      : to === "paper1" ? { name: "paper1" } : to === "paper2" ? { name: "paper2" }
      : to === "sup" ? { name: "sup" } : { name: "home" });
  if (screen.name === "paper1") {
    return <Paper1Screen ctx={liveCtx} back={() => { goBackScreen(); }} open={setScreen} />;
  }
  if (screen.name === "paper2") {
    return <Paper2Screen ctx={liveCtx} back={() => { goBackScreen(); }} open={setScreen} />;
  }
  if (screen.name === "sup") {
    return <SupScreen ctx={liveCtx} back={() => { goBackScreen(); }} open={setScreen} />;
  }
  if (screen.name === "year") {
    return <YearScreen ctx={liveCtx} paper={screen.paper} year={screen.year}
      back={() => { goBackScreen(); }}
      open={setScreen} />;
  }
  if (screen.name === "practice") {
    return (
      <PracticeScreen key={screen.nonce} ctx={liveCtx} title={screen.title}
        pool={screen.pool} count={screen.count} back={() => goBack(screen.backTo, screen.backYear)} />
    );
  }
  if (screen.name === "exam") {
    return (
      <ExamScreen key={screen.nonce} ctx={liveCtx} title={screen.title}
        records={screen.records} back={() => goBack(screen.backTo, screen.backYear)} />
    );
  }
  if (screen.name === "set") {
    return <SetScreen ctx={liveCtx} year={screen.year} paper={screen.paper} board={screen.board}
      back={() => { goBackScreen(); }} open={setScreen} backTo={screen.backTo} />;
  }
  return <QBHome ctx={liveCtx} back={back} open={setScreen} />;
}
