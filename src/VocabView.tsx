// Memorizing section: Flashcard / Matching / Spelling start directly
// from all resources; Quick Test = All (সম্পূর্ণ) or Board Question
// only, count 10/20/30/custom. Rotation gives new questions each
// session, wrong words return. আমার খাতা = saved + Flashcard জানি না.
// Decks: First Paper Unit Based (956) + Question Bank (839 board).
// Data bundled, offline; progress keys unchanged, no data loss.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { registerBackInterceptor } from "./backGuard";
import {
Bookmark, BookmarkCheck, CalendarCheck, Check, ChevronDown, ChevronLeft,
ChevronRight, Flame, Layers, LayoutGrid, PenLine, RotateCcw, Search,
Library, Shuffle, Volume2, X, Zap,
} from "lucide-react";
import QBankView, {
QBExplanationPanel, applyQBResult, buildQBQuestion,
loadQB, qbPracticeOk, qbSourceLabel, qbWordInfo, saveQB,
type QBProgress, type QBQuestion
} from "./QBankView";
import { QB_RECORDS, type QBRecord } from "./qbankData";
import { PAR_RECORDS } from "./parivashikData";
import { MERGED_WORDS, QB_MERGED_WORDS, mergedOf } from "./mergedWords";
import { poolScope, rotatePick } from "./rotation";
import { BoardShortcut, ListHeaderActions, MergedWordRow, OccTags, ParMeaningBlock } from "./MergedWordCard";
import { ALL_VOCAB_WORDS, VOCAB_UNITS, type VocabLesson, type VocabUnit, type VocabWord } from "./vocabData";
import { VOCAB_GLOSS } from "./vocabGloss";
import {
flushVocabPending, loadVocabProgress, logVocabSession, markKnown,
markRepeat, markUnknown, saveVocabProgress, toggleSavedWord, toggleVocabBookmark, type VocabProgress,
} from "./vocabStore";
const ALL_BOARD_RECORDS = [...QB_RECORDS, ...PAR_RECORDS];

const bn = (v: number | string) => String(v).replace(/[0-9]/g, (d) => String("0123456789".indexOf(d)));

// Full parts-of-speech label from the PDF abbreviation (n. → Noun).
function posLabel(pos: string): string {
  const map: Record<string, string> = {
    "n.": "Noun", "v.": "Verb", "adj.": "Adjective", "adv.": "Adverb",
    "prep.": "Preposition", "n. (pl.)": "Noun (plural)", "v. (past)": "Verb (past)",
    "(phrase)": "Phrase", "n. (phrase)": "Noun phrase",
  };
  if (map[pos]) return map[pos];
  return pos.split("/").map((p) => map[p.trim()] ?? p.trim()).join(" / ");
}
// Synonym/antonym words with small short-POS + Bangla meaning labels,
// e.g. "illiterate (Adj) — নিরক্ষর". One line per word, tidy everywhere.
function SynAnt({ value, dimClass = "text-[var(--dim)]" }: { value: string; dimClass?: string }) {
  const parts = value.split(",").map((t) => t.trim()).filter(Boolean);
  if (parts.length === 0) return <>—</>;
  return (
    <span className="inline-flex flex-col gap-0.5 align-top">
      {parts.map((part, i) => {
        const gloss = VOCAB_GLOSS[part.toLowerCase()];
        const [pos, meaning] = gloss ? gloss.split("|") : [undefined, undefined];
        return (
          <span key={i} className="break-words">
            {part}
            {pos && <span className={`ml-1 text-[11px] font-bold ${dimClass}`}>({pos})</span>}
            {meaning && <span className={dimClass}> — {meaning}</span>}
          </span>
        );
      })}
    </span>
  );
}

const todayKey = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j] as T; a[j] = t as T;
  }
  return a;
}

function speak(word: string) {
  try {
    const u = new SpeechSynthesisUtterance(word);
    u.lang = "en-US";
    u.rate = 0.9;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  } catch { /* speech unavailable */ }
}
const canSpeak = typeof window !== "undefined" && "speechSynthesis" in window;
/* ---------------- universal card (all resources) ---------------- */

type MCard = {
  key: string;
  source: "vocab" | "qbank";
  word: string;
  meaning: string;
  pos: string;
  synonym: string;
  antonym: string;
  example: string;
  forms: Record<string, string>;
  tag: string;
  vocabId?: number;
  qb?: QBRecord;
  records: QBRecord[];
};

const WORD_TAG = new Map<number, string>();
for (const u of VOCAB_UNITS) for (const l of u.lessons)
  for (const w of l.words) WORD_TAG.set(w.id, `Unit ${bn(u.no)} · Lesson ${bn(l.no)}`);
const VOCAB_BY_WORD = new Map<string, VocabWord>();
for (const w of ALL_VOCAB_WORDS) {
  const k = w.word.toLowerCase();
  if (!VOCAB_BY_WORD.has(k)) VOCAB_BY_WORD.set(k, w);
}

const vocabCard = (w: VocabWord): MCard => ({
  key: `v${w.id}`, source: "vocab", word: w.word, meaning: w.meaning,
  pos: posLabel(w.pos), synonym: w.synonym, antonym: w.antonym,
  example: w.example, forms: w.forms, tag: WORD_TAG.get(w.id) ?? "Unit Based",
  vocabId: w.id, records: mergedOf(w.word)?.records ?? [],
});

const ASKED_LABEL: Record<QBRecord["asked"], string> = {
  synonym: "Synonym", antonym: "Antonym", meaning: "অর্থ",
  similar: "Similar word", unknown: "Synonym/Antonym",
};
function qbCard(r: QBRecord): MCard {
  const info = qbWordInfo(r);
  const v = VOCAB_BY_WORD.get(r.word.toLowerCase());
  return {
    key: `q${r.id}`, source: "qbank", word: r.word,
    meaning: info.meaning ?? r.answer,
    pos: info.pos ?? "", synonym: info.synonym, antonym: info.antonym,
    example: info.example, forms: {},
    tag: qbSourceLabel(r), vocabId: v?.id, qb: r,
    records: (() => {
      const main = mergedOf(r.word)?.records ?? [];
      return main.some((x) => x.id === r.id) ? main : [...main, r];
    })(),
  };
}
// One card per word for flash/matching/spelling (board repeats collapse).
function qbCards(records: QBRecord[]): MCard[] {
  const byWord = new Map<string, QBRecord>();
  for (const r of records) {
    const k = r.word.toLowerCase();
    const cur = byWord.get(k);
    if (!cur || (!qbWordInfo(cur).meaning && qbWordInfo(r).meaning)) byWord.set(k, r);
  }
  return [...byWord.values()].map(qbCard);
}

/* Multi-select source: tick any combination (Vocabulary + Question
   Bank, multiple Units/Lessons/Papers/years/boards). Nothing ticked
   = automatically all resources. */
type SourceSel = {
  vocab: boolean; qbank: boolean; recurring: boolean;
  unitNos: number[]; lessonKeys: string[];
  papers: number[]; years: number[]; boards: string[];
};
const EMPTY_SEL: SourceSel = {
  vocab: false, qbank: false, recurring: false, unitNos: [], lessonKeys: [],
  papers: [], years: [], boards: [],
};
const selAnyTicked = (sel: SourceSel) => sel.vocab || sel.qbank || sel.recurring;
const selVocabOn = (sel: SourceSel) => !selAnyTicked(sel) || sel.vocab;
const selQbankOn = (sel: SourceSel) => !selAnyTicked(sel) || sel.qbank || sel.recurring;
const RECURRING_KEYS = new Set(
  QB_MERGED_WORDS.filter((m) => m.records.filter((r) => r.id < 2000).length >= 3).map((m) => m.key));

function vocabWordsFor(sel: SourceSel): VocabWord[] {
  const units = sel.unitNos.length > 0
    ? VOCAB_UNITS.filter((u) => sel.unitNos.includes(u.no))
    : VOCAB_UNITS;
  const words: VocabWord[] = [];
  for (const u of units) {
    for (const l of u.lessons) {
      if (sel.lessonKeys.length > 0 && !sel.lessonKeys.includes(`${u.no}-${l.no}`)) continue;
      words.push(...l.words);
    }
  }
  // One card per word even if it repeats across lessons.
  const seen = new Set<string>();
  return words.filter((w) => {
    const k = w.word.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
function qbRecordsFor(sel: SourceSel): QBRecord[] {
  return ALL_BOARD_RECORDS.filter(qbPracticeOk).filter((r) =>
    (!sel.recurring || RECURRING_KEYS.has(r.word.toLowerCase())) &&
    (sel.papers.length === 0 || sel.papers.includes(r.paper)) &&
    (sel.years.length === 0 || sel.years.includes(r.year)) &&
    (sel.boards.length === 0 || sel.boards.includes(r.board)));
}
// Mixed take: half from each side, then fill from whichever remains.
function mixedTake<T>(a: T[], b: T[], count: number): T[] {
  const out: T[] = [];
  const half = Math.ceil(count / 2);
  out.push(...shuffle(a).slice(0, half), ...shuffle(b).slice(0, count - half));
  if (out.length < count) {
    const used = new Set(out);
    out.push(...shuffle([...a, ...b]).filter((x) => !used.has(x)).slice(0, count - out.length));
  }
  return shuffle(out);
}
function allCards(sel: SourceSel, needMeaning = false): MCard[] {
  const ok = (c: MCard) => !needMeaning || (c.meaning && /[\u0980-\u09FF]/.test(c.meaning));
  const vocabPool = selVocabOn(sel) ? vocabWordsFor(sel).map(vocabCard).filter(ok) : [];
  const qbPool = selQbankOn(sel) ? qbCards(qbRecordsFor(sel)).filter(ok) : [];
  // A board word also in the book keeps both cards as candidates;
  // rotation dedupes by word, so it never appears twice in a session.
  return [...vocabPool, ...qbPool];
}
/* Rotation: unseen words first, wrong/জানি-না words return (capped). */
function cardsFor(sel: SourceSel, count: number, needMeaning = false, priorityKeys?: Set<string>): MCard[] {
  const pool = allCards(sel, needMeaning);
  const scope = poolScope(`cards:${sel.vocab ? "vocab" : sel.qbank ? "qbank" : "all"}${needMeaning ? ":meaning" : ""}`,
    pool.map((c) => c.word.toLowerCase()));
  return rotatePick(scope, pool, count, (c) => c.word.toLowerCase(), priorityKeys);
}
export type Subject = "bangla" | "english";
/* Subject pools: বাংলা = পারিভাষিক শব্দ; English = Unit Based + board. */
function subjectCards(subject: Subject, needMeaning = false): MCard[] {
  const ok = (c: MCard) => !needMeaning || (c.meaning && /[\u0980-\u09FF]/.test(c.meaning));
  if (subject === "bangla") return qbCards(PAR_RECORDS.filter(qbPracticeOk)).filter(ok);
  return [...vocabWordsFor(EMPTY_SEL).map(vocabCard),
    ...qbCards(QB_RECORDS.filter(qbPracticeOk))].filter(ok);
}
function subjectFlash(subject: Subject, priorityKeys: Set<string>): MCard[] {
  const pool = subjectCards(subject);
  return rotatePick(poolScope(`flash:${subject}`, pool.map((c) => c.word.toLowerCase())),
    pool, 20, (c) => c.word.toLowerCase(), priorityKeys);
}

/* Wrong + জানি-না word keys: these return in later sessions. */
function priorityWordKeys(progress: VocabProgress, qb: QBProgress): Set<string> {
  const keys = new Set<string>([
    ...(progress.flashUnknownWords ?? []),
    ...Object.keys(progress.repeatWords ?? {}),
  ]);
  for (const id of progress.wrong) {
    const w = ALL_VOCAB_WORDS.find((x) => x.id === id);
    if (w) keys.add(w.word.toLowerCase());
  }
  for (const id of qb.wrong) {
    const r = ALL_BOARD_RECORDS.find((x) => x.id === id);
    if (r) keys.add(r.word.toLowerCase());
  }
  return keys;
}


type Screen =
  | { name: "home" }
  | { name: "vocabDeck" }
  | { name: "lesson"; unit: VocabUnit; lesson: VocabLesson }
  | { name: "flash"; title: string; cards: MCard[]; kind: "flashcard" | "daily" }
  | { name: "quick"; subject?: Subject;
      direct?: { title: string; vocabWords: VocabWord[]; records: QBRecord[] } }
  | { name: "matching"; title: string; pool: MCard[] }
  | { name: "spelling"; title: string; pool: MCard[] }
  | { name: "wordList"; title: string; words: VocabWord[]; records: QBRecord[] }
  | { name: "qbank" }
  | { name: "recurring" }
  | { name: "parivashik" };

export default function VocabView({ back, setImmersive }: {
  back: () => void;
  setImmersive: (v: boolean) => void;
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
  const [progress, setProgressState] = useState<VocabProgress>(loadVocabProgress);
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const [qb, setQbState] = useState<QBProgress>(loadQB);
  const qbRef = useRef(qb);
  qbRef.current = qb;
  const updateQB = (fn: (p: QBProgress) => QBProgress) => {
    const next = fn(qbRef.current);
    saveQB(next);
    qbRef.current = next;
    setQbState(next);
  };

  const setProgress = (p: VocabProgress) => {
    saveVocabProgress(p);
    progressRef.current = p;
    setProgressState(p);
  };
  const update = (fn: (p: VocabProgress) => VocabProgress) => setProgress(fn(progressRef.current));

  // One grading path for every resource: Vocabulary SRS + Question Bank
  // SRS stay in their own stores (keys unchanged); a wrong board word
  // that is also in the book marks that word unknown too, as before.
  const recordCard = (card: MCard, correct: boolean) => {
    // Merged card: one grade updates both stores when the word lives
    // in Vocabulary and in the Question Bank.
    if (card.vocabId !== undefined) {
      const id = card.vocabId;
      update((p) => (correct ? markKnown(p, id) : markUnknown(p, id)));
    }
    if (card.qb) {
      const r = card.qb;
      updateQB((p) => applyQBResult(p, r, correct));
    }
    update((p) => markRepeat(p, card.word, correct));
  };

  useEffect(() => {
    const reload = () => { const p = loadVocabProgress(); progressRef.current = p; setProgressState(p); };
    window.addEventListener("vocab-progress-changed", reload);
    return () => window.removeEventListener("vocab-progress-changed", reload);
  }, []);

  useEffect(() => {
    void flushVocabPending(progressRef.current).then((p) => {
      if (p !== progressRef.current) setProgressState(p);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { window.scrollTo(0, 0); }, [screen.name]);

  const immersive = screen.name === "flash" || screen.name === "matching" || screen.name === "spelling";
  useEffect(() => {
    setImmersive(immersive);
    return () => setImmersive(false);
  }, [immersive, setImmersive]);

  const logSession = (kind: "flashcard" | "quick" | "matching" | "spelling" | "daily" | "qbank", correct: number, total: number) => {
    void logVocabSession(progressRef.current, kind, correct, total).then((p) => {
      if (p !== progressRef.current) setProgress(p);
    });
  };

  if (screen.name === "vocabDeck") {
    return (
      <VocabDeckScreen progress={progress} back={() => { goBackScreen(); }}
        update={update}
        openPractice={() => setScreen({ name: "quick",
          direct: { title: "First Paper Unit Based · Practice", vocabWords: vocabWordsFor({ ...EMPTY_SEL, vocab: true }), records: [] } })}
        openFlashAll={() => setScreen({ name: "flash", title: "First Paper Unit Based", kind: "flashcard",
          cards: cardsFor({ ...EMPTY_SEL, vocab: true }, 20, false, priorityWordKeys(progress, qb)) })}
        openUnitFlash={(unit) => setScreen({
          name: "flash", title: `Unit ${bn(unit.no)} · ${unit.name}`, kind: "flashcard",
          cards: shuffle(unit.lessons.flatMap((l) => l.words)).map(vocabCard),
        })}
        openUnitQuick={(unit) => setScreen({
          name: "quick",
          direct: { title: `Unit ${bn(unit.no)} · Practice`,
            vocabWords: unit.lessons.flatMap((l) => l.words), records: [] },
        })}
        open={(unit, lesson) => setScreen({ name: "lesson", unit, lesson })} />
    );
  }
  if (screen.name === "lesson") {
    return (
      <LessonScreen unit={screen.unit} lesson={screen.lesson} progress={progress} update={update}
        back={() => { goBackScreen(); }}
        openFlash={(words) => setScreen({ name: "flash", title: screen.lesson.title, cards: words.map(vocabCard), kind: "flashcard" })}
        openQuick={() => setScreen({ name: "quick",
          direct: { title: `${screen.lesson.title} · Practice`, vocabWords: screen.lesson.words, records: [] } })} />
    );
  }
  if (screen.name === "flash") {
    return (
      <FlashScreen key={screen.title + screen.cards.length + (screen.cards[0]?.key ?? "")}
        title={screen.title} cards={screen.cards}
        kind={screen.kind} progress={progress} update={update} recordCard={recordCard}
        logSession={logSession}
        back={() => { goBackScreen(); }} />
    );
  }
  if (screen.name === "quick") {
    return (
      <QuickScreen direct={screen.direct} subject={screen.subject ?? "english"} wrongKeys={priorityWordKeys(progress, qb)}
        recordCard={recordCard} logSession={logSession}
        setImmersive={setImmersive} back={() => { goBackScreen(); }} />
    );
  }
  if (screen.name === "matching") {
    return <MatchingScreen title={screen.title} pool={screen.pool} recordCard={recordCard} wrongKeys={priorityWordKeys(progress, qb)} logSession={logSession} back={() => { goBackScreen(); }} />;
  }
  if (screen.name === "spelling") {
    return (
      <SpellingScreen title={screen.title} pool={screen.pool} recordCard={recordCard} wrongKeys={priorityWordKeys(progress, qb)}
        logSession={logSession} back={() => { goBackScreen(); }} />
    );
  }
  if (screen.name === "wordList") {
    return (
      <WordListScreen title={screen.title} words={screen.words} records={screen.records}
        progress={progress} qb={qb} update={update}
        back={() => { goBackScreen(); }} open={setScreen} />
    );
  }
  if (screen.name === "recurring") {
    return <RecurringWordsScreen back={() => { goBackScreen(); }} open={setScreen} wrongKeys={priorityWordKeys(progress, qb)} />;
  }
  if (screen.name === "parivashik") {
    return <ParivashikScreen back={() => { goBackScreen(); }} open={setScreen} wrongKeys={priorityWordKeys(progress, qb)} />;
  }
  if (screen.name === "qbank") {
    return (
      <QBankView back={() => { goBackScreen(); }} setImmersive={setImmersive}
        openFlashCards={(title, records) => {
          const pool = qbCards(records.filter(qbPracticeOk));
          setScreen({
            name: "flash", title, kind: "flashcard",
            cards: rotatePick(poolScope(`flash:${title}`, pool.map((c) => c.word.toLowerCase())),
              pool, 30, (c) => c.word.toLowerCase(), priorityWordKeys(progress, qb)),
          });
        }}
        updateVocab={update}
        openParivashik={() => setScreen({ name: "parivashik" })}
        openUnitBased={() => setScreen({ name: "vocabDeck" })}
        logSession={(correct, total) => logSession("qbank", correct, total)} />
    );
  }
  return (
    <MemorizingHome progress={progress} qb={qb} update={update} back={back} open={setScreen} />
  );
}

/* ---------------- shared bits ---------------- */


/* Quick Test count: 10 / 20 / 30, or type your own number. */
function CountChips({ count, setCount, custom, setCustom, error }: {
  count: number; setCount: (n: number) => void;
  custom: string; setCustom: (v: string) => void; error: string;
}) {
  return (
    <section aria-label="কয়টি MCQ">
      <h3 className="mb-2 text-sm font-bold text-[var(--dim)]">কয়টি MCQ?</h3>
      <div className="grid grid-cols-3 gap-2.5">
        {[10, 20, 30].map((n) => (
          <button key={n} type="button" aria-pressed={count === n && !custom}
            aria-label={`${bn(n)}টি MCQ`}
            onClick={() => { setCount(n); setCustom(""); }}
            className={`display-num rounded-2xl py-3.5 text-lg font-extrabold ${count === n && !custom ? "bg-gradient-to-br from-[#2f6bff] to-[#2f6bff] text-white" : "card"}`}>
            {bn(n)}টি
          </button>
        ))}
      </div>
      <input value={custom} inputMode="numeric" aria-label="নিজের মতো সংখ্যা লেখো"
        placeholder="নিজের মতো সংখ্যা লেখো…"
        onChange={(e) => {
          const v = e.target.value.replace(/[0-9]/g, (d) => String("0123456789".indexOf(d)))
            .replace(/[^0-9]/g, "").slice(0, 3);
          setCustom(v);
          const n = Number(v);
          if (n >= 1 && n <= 200) setCount(n);
        }}
        className="field display-num mt-2.5 w-full rounded-2xl px-4 py-3.5 text-center text-lg font-extrabold outline-none" />
      {error && <p className="mt-2 text-center text-sm font-bold text-[#ffb020]">{error}</p>}
    </section>
  );
}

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

function SpeakerBtn({ word, hidden = false }: { word: string; hidden?: boolean }) {
  if (!canSpeak) return null;
  return (
    <button type="button" aria-label={`${word} উচ্চারণ শোনো`} aria-hidden={hidden}
      tabIndex={hidden ? -1 : undefined}
      onClick={(e) => { e.stopPropagation(); speak(word); }}
      className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--surface2)] text-[#4da3ff]">
      <Volume2 size={17} aria-hidden />
    </button>
  );
}

function WordDetail({ w, progress, update }: {
  w: VocabWord; progress: VocabProgress;
  update: (fn: (p: VocabProgress) => VocabProgress) => void;
}) {
  const bookmarked = progress.bookmarks.includes(w.id);
  const formEntries = Object.entries(w.forms);
  const records = mergedOf(w.word)?.records ?? [];
  return (
    <div className="text-sm">
      <div className="flex items-center justify-between gap-3">
        <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[11px] font-bold text-[var(--dim)]">{posLabel(w.pos)}</span>
        <SpeakerBtn word={w.word} />
      </div>
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        <div className="rounded-2xl bg-[var(--surface2)]/80 px-3 py-2">
          <p className="text-[10px] font-extrabold uppercase tracking-wide text-[#5b8cff]">Synonym</p>
          <div className="mt-0.5 break-words font-bold"><SynAnt value={w.synonym} /></div>
        </div>
        <div className="rounded-2xl bg-[var(--surface2)]/80 px-3 py-2">
          <p className="text-[10px] font-extrabold uppercase tracking-wide text-[#fb6fa5]">Antonym</p>
          <div className="mt-0.5 break-words font-bold"><SynAnt value={w.antonym} /></div>
        </div>
      </div>
      {formEntries.length > 0 && (
        <p className="mt-2.5"><span className="text-[var(--dim)]">Forms: </span>
          {formEntries.map(([k, v]) => `${k} — ${v}`).join(" · ")}</p>
      )}
      {records.length > 0 && (
        <div className="mt-2.5">
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[var(--dim)]">
            Board-এ এসেছে · {bn(records.length)} বার
          </p>
          <OccTags records={records} />
        </div>
      )}
      <button type="button" onClick={() => update((p) => toggleVocabBookmark(p, w.id))}
        aria-pressed={bookmarked}
        className={`mt-3 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${bookmarked ? "bg-[#ffb020]/20 text-[#ffb020]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
        {bookmarked ? <BookmarkCheck size={14} aria-hidden /> : <Bookmark size={14} aria-hidden />}
        {bookmarked ? "সেভ করা আছে" : "সেভ করো"}
      </button>
      {w.example && (
        <p className="mt-2.5 rounded-2xl bg-[var(--surface2)]/80 px-3.5 py-2.5 italic leading-relaxed">
          “{w.example}”
        </p>
      )}
    </div>
  );
}

function WordRow({ w, progress, update, forceOpen = false }: {
  w: VocabWord; progress: VocabProgress;
  update: (fn: (p: VocabProgress) => VocabProgress) => void;
  forceOpen?: boolean;
}) {
  // সব Preview (forceOpen) = shortcut; tap = full ব্যাখ্যা.
  const [ownOpen, setOwnOpen] = useState(false);
  const open = ownOpen;
  const setOpen = (fn: (o: boolean) => boolean) => setOwnOpen((o) => fn(o));
  const stage = progress.stage[String(w.id)] ?? -1;
  return (
    <div className="card overflow-hidden">
      <div className="flex items-center gap-2 p-3.5">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
          className="min-w-0 flex-1 text-left">
          <span className="flex items-center gap-2">
            <span className="truncate font-bold">{w.word}</span>
            {stage >= 3 && <span className="shrink-0 rounded-full bg-[#0ea371]/15 px-2 py-0.5 text-[11px] font-bold text-[#0ea371]">শেখা হয়েছে</span>}
            {stage === 0 && <span className="shrink-0 rounded-full bg-[#f43f8e]/15 px-2 py-0.5 text-[11px] font-bold text-[#fb6fa5]">রিভিশন বাকি</span>}
          </span>
          <span className="block truncate text-sm font-medium text-[var(--dim)]">{w.meaning}</span>
        </button>
        <span className="shrink-0 self-start">
          <BoardShortcut records={mergedOf(w.word)?.records ?? []} />
        </span>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
          aria-label={open ? "বিস্তারিত বন্ধ করো" : "বিস্তারিত দেখো"}
          className="grid h-10 w-8 shrink-0 place-items-center">
          <ChevronDown size={18} aria-hidden className={`text-[var(--dim)] transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </div>
      {open ? (
        <div className="border-t border-[var(--card-border)] px-3.5 py-3">
          <WordDetail w={w} progress={progress} update={update} />
        </div>
      ) : forceOpen ? (
        <div className="border-t border-[var(--card-border)] px-3.5 py-3">
          <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--surface2)]/80 p-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-[var(--surface)] px-2.5 py-2">
                <p className="text-[10px] font-extrabold uppercase tracking-wide text-[#5b8cff]">Synonym</p>
                <p className="mt-0.5 break-words text-sm font-bold leading-snug">{w.synonym.split(",").slice(0, 3).join(",") || "—"}</p>
              </div>
              <div className="rounded-xl bg-[var(--surface)] px-2.5 py-2">
                <p className="text-[10px] font-extrabold uppercase tracking-wide text-[#fb6fa5]">Antonym</p>
                <p className="mt-0.5 break-words text-sm font-bold leading-snug">{w.antonym.split(",").slice(0, 3).join(",") || "—"}</p>
              </div>
            </div>
            <div className="mt-2 flex justify-end">
              <button type="button" onClick={() => setOwnOpen(true)}
                aria-label={`${w.word} শব্দের পুরো ব্যাখ্যা দেখো`}
                className="flex items-center gap-0.5 rounded-full bg-gradient-to-br from-[#2f6bff] to-[#2f6bff] px-3.5 py-1.5 text-xs font-extrabold text-white">
                ব্যাখ্যা <ChevronDown size={13} aria-hidden />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* সব Preview order: board questions first, newest year stepwise
   (2026 → 2025 → 2024 …), then the extra/unit words. */
function boardFirstOrder(words: VocabWord[]): VocabWord[] {
  const latestYear = (w: VocabWord) =>
    Math.max(0, ...(mergedOf(w.word)?.records.map((r) => r.year) ?? []));
  return [...words].sort((a, b) =>
    latestYear(b) - latestYear(a)
    || (mergedOf(b.word)?.records.length ?? 0) - (mergedOf(a.word)?.records.length ?? 0));
}

function learnedIn(words: VocabWord[], progress: VocabProgress): number {
  return words.filter((w) => (progress.stage[String(w.id)] ?? 0) >= 1).length;
}

/* ---------------- Memorizing home ---------------- */

function dueVocabWords(progress: VocabProgress): VocabWord[] {
  const now = Date.now();
  return ALL_VOCAB_WORDS.filter((w) => {
    const due = progress.due[String(w.id)];
    return due !== undefined && due <= now && (progress.stage[String(w.id)] ?? 0) < 3;
  });
}
function dueQBRecords(qb: QBProgress): QBRecord[] {
  const now = Date.now();
  return Object.keys(qb.due)
    .filter((id) => (qb.due[id] ?? Infinity) <= now && (qb.stage[id] ?? 0) < 3)
    .map((id) => ALL_BOARD_RECORDS.find((r) => r.id === Number(id)))
    .filter((r): r is QBRecord => !!r);
}

function MemorizingHome({ progress, qb, back, open }: {
  progress: VocabProgress;
  qb: QBProgress;
  update: (fn: (p: VocabProgress) => VocabProgress) => void;
  back: () => void;
  open: (s: Screen) => void;
}) {
  const [query, setQuery] = useState("");
  const [searchPreview, setSearchPreview] = useState(false);
  const [askSubject, setAskSubject] = useState<{ title: string; run: (s: Subject) => void } | null>(null);
  const ask = (title: string, run: (s: Subject) => void) => setAskSubject({ title, run });
  const dueWords = useMemo(() => dueVocabWords(progress), [progress]);
  const dueRecords = useMemo(() => dueQBRecords(qb), [qb]);
  const dueCount = dueWords.length + dueRecords.length;
  const learned = learnedIn(ALL_VOCAB_WORDS, progress);
  const qbLearned = Object.values(qb.stage).filter((st) => st >= 1).length;
  const qbMastered = Object.values(qb.stage).filter((st) => st >= 3).length;
  const dailyDone = progress.dailyDoneDate === todayKey();
  const bookmarkWords = progress.bookmarks
    .map((id) => ALL_VOCAB_WORDS.find((w) => w.id === id))
    .filter((w): w is VocabWord => !!w);
  const savedQbRecords = (progress.savedWords ?? [])
    .flatMap((key) => ALL_BOARD_RECORDS.filter((r) => r.word.toLowerCase() === key));
  const savedCount = bookmarkWords.length + (progress.savedWords ?? []).length;
  // আমার খাতা = শুধু সেভ করা + Flashcard-এ জানি না দেওয়া শব্দ।
  const unknownKeys = progress.flashUnknownWords ?? [];
  const unknownMerged = unknownKeys
    .map((k) => mergedOf(k))
    .filter((m): m is NonNullable<typeof m> => !!m);
  const unknownWords = unknownMerged
    .map((m) => VOCAB_BY_WORD.get(m.key))
    .filter((w): w is VocabWord => !!w);
  const unknownRecords = unknownMerged.flatMap((m) => m.records);
  const unknownCount = unknownMerged.length;

  // One merged result per word across both resources.
  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return MERGED_WORDS.filter(
      (m) => m.key.includes(q) || m.meaning.includes(query.trim()),
    ).sort((a, b) => b.records.length - a.records.length).slice(0, 20);
  }, [query]);

  // আজকের রিভিশন: due from all resources first (capped so a backlog
  // never dumps hundreds at once), then new cards, 20 total.
  const dedupeByWord = (cards: MCard[]): MCard[] =>
    [...new Map(cards.map((c) => [c.word.toLowerCase(), c])).values()];
  const dailyCards = (): MCard[] => {
    const due = dedupeByWord(
      mixedTake(dueWords.map(vocabCard), dueRecords.map(qbCard), Math.min(14, dueCount)));
    const seen = new Set(due.map((c) => c.word.toLowerCase()));
    const freshVocab = vocabWordsFor(EMPTY_SEL)
      .filter((w) => progress.stage[String(w.id)] === undefined).map(vocabCard);
    const freshQB = qbCards(qbRecordsFor(EMPTY_SEL))
      .filter((c) => c.qb && qb.stage[String(c.qb.id)] === undefined);
    const fresh = dedupeByWord(mixedTake(freshVocab, freshQB, 20))
      .filter((c) => !seen.has(c.word.toLowerCase()));
    return [...due, ...fresh].slice(0, 20);
  };

  const modes = [
    { label: "Flashcard", sub: "কার্ড উল্টিয়ে শেখো", Icon: Layers, iconColor: "text-[#8fb8ff]", cardCls: "bg-gradient-to-br from-[#1d3fa0] to-[#141d38] ring-1 ring-[#2f6bff]/50", subCls: "text-[#c7d6f5]",
      onClick: () => ask("Flashcard", (s) => open({ name: "flash", title: `Flashcard · ${s === "bangla" ? "বাংলা" : "English"}`, kind: "flashcard", cards: subjectFlash(s, priorityWordKeys(progress, qb)) })) },
    { label: "Quick Test", sub: "MCQ প্র্যাকটিস", Icon: Zap, iconColor: "text-[#2dd4bf]", cardCls: "bg-gradient-to-br from-[#0b4a44] to-[#0a1730] ring-1 ring-[#0ea5a4]/50", subCls: "text-[#bfe9e2]",
      onClick: () => ask("Quick Test", (s) => open({ name: "quick", subject: s })) },
    { label: "Matching", sub: "শব্দ-অর্থ মেলাও", Icon: LayoutGrid, iconColor: "text-[#f43f8e]", cardCls: "bg-gradient-to-br from-[#1d3fa0] to-[#141d38] ring-1 ring-[#2f6bff]/50", subCls: "text-[#c7d6f5]",
      onClick: () => ask("Matching", (s) => open({ name: "matching", title: `Matching · ${s === "bangla" ? "বাংলা" : "English"}`, pool: subjectCards(s, true) })) },
    { label: "Spelling", sub: "অর্থ দেখে লেখো", Icon: PenLine, iconColor: "text-[#fbbf24]", cardCls: "bg-gradient-to-br from-[#0b4a44] to-[#0a1730] ring-1 ring-[#0ea5a4]/50", subCls: "text-[#bfe9e2]",
      onClick: () => ask("Spelling", (s) => open({ name: "spelling", title: `Spelling · ${s === "bangla" ? "বাংলা" : "English"}`, pool: subjectCards(s, true).filter((c) => /^[A-Za-z][A-Za-z-]*$/.test(c.word)) })) },
  ] as const;

  const decks = [
    {
      key: "qbank", title: "Question Bank", Icon: Library,
      sub: `Board প্রশ্ন ${bn(2018)}–${bn(2026)} · ${bn(QB_RECORDS.length)}টি`,
      stat: `শেখা ${bn(qbLearned)}/${bn(QB_RECORDS.length)} · মুখস্থ ${bn(qbMastered)}টি`,
      pct: Math.round((qbLearned / QB_RECORDS.length) * 100),
      tile: "from-[#4da3ff] to-[#2f6bff]",
      onClick: () => open({ name: "qbank" }),
    },
  ];

  const recurringCount = QB_MERGED_WORDS.filter((m) => m.records.filter((r) => r.id < 2000).length >= 3).length;
  return (
    <div className="stagger space-y-5">
      <BackBar title="Memorizing"
        sub={`Unit Based ${bn(ALL_VOCAB_WORDS.length)}টি শব্দ · Question Bank ${bn(QB_RECORDS.length)}টি`} back={back} />

      {askSubject && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-5" role="dialog" aria-label={`${askSubject.title} — বিষয় বেছে নাও`}>
          <div className="w-full max-w-sm rounded-3xl bg-[var(--surface)] p-5">
            <p className="mb-4 text-center text-lg font-extrabold">{askSubject.title}</p>
            <div className="grid grid-cols-2 gap-3">
              <button type="button" aria-label="বাংলা"
                onClick={() => { const r = askSubject.run; setAskSubject(null); r("bangla"); }}
                className="card-press rounded-3xl bg-gradient-to-br from-[#10b981] via-[#0ea5a4] to-[#0284c7] p-6 text-center text-xl font-extrabold text-white shadow-[0_10px_28px_rgba(14,165,164,0.35)] ring-1 ring-white/25">
                বাংলা
              </button>
              <button type="button" aria-label="English"
                onClick={() => { const r = askSubject.run; setAskSubject(null); r("english"); }}
                className="card-press rounded-3xl bg-gradient-to-br from-[#2f6bff] via-[#2f6bff] to-[#4da3ff] p-6 text-center text-xl font-extrabold text-white shadow-[0_10px_28px_rgba(47,107,255,0.35)] ring-1 ring-white/25">
                English
              </button>
            </div>
            <button type="button" aria-label="বাতিল" onClick={() => setAskSubject(null)}
              className="mt-4 w-full rounded-2xl py-2.5 font-bold text-[var(--dim)]">বাতিল</button>
          </div>
        </div>
      )}

      {/* Search first — the very first thing on the page. */}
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
          searchResults.length > 0 ? (
            <div className="mt-3 space-y-2">
              <div className="flex justify-end">
                <ListHeaderActions previewAll={searchPreview}
                  onTogglePreview={() => setSearchPreview((v) => !v)}
                  onFlash={() => open({
                    name: "flash", title: "শব্দ খুঁজুন", kind: "flashcard",
                    cards: rotatePick(poolScope("flash:search", searchResults.map((m) => m.key)),
                      searchResults, 20, (m) => m.key, priorityWordKeys(progress, qb)).map((m) => {
                      const w = VOCAB_BY_WORD.get(m.key);
                      const rec = m.records.find((r) => qbPracticeOk(r)) ?? m.records[0];
                      return w && rec ? { ...vocabCard(w), qb: rec } : w ? vocabCard(w) : qbCard(rec as QBRecord);
                    }),
                  })}
                  onPractice={() => open({
                    name: "quick",
                    direct: { title: "শব্দ খুঁজুন · Practice",
                      vocabWords: searchResults.flatMap((m) => {
                        const w = VOCAB_BY_WORD.get(m.key);
                        return w ? [w] : [];
                      }),
                      records: searchResults.flatMap((m) => m.records.filter(qbPracticeOk)) },
                  })} />
              </div>
              {searchResults.map((m) => <MergedWordRow key={m.key} m={m} forceOpen={searchPreview} />)}
            </div>
          ) : (
            <p className="mt-3 px-1 text-sm text-[var(--dim)]">কিছু পাওয়া যায়নি।</p>
          )
        )}
      </div>

      <button type="button" aria-label="আজকের রিভিশন শুরু করো"
        onClick={() => ask("আজকের রিভিশন", (s) => {
          const isPar = (c: MCard) => (c.qb?.id ?? 0) >= 2000;
          let cards = dailyCards().filter((c) => s === "bangla" ? isPar(c) : !isPar(c));
          if (cards.length < 10) {
            const seen = new Set(cards.map((c) => c.word.toLowerCase()));
            cards = [...cards, ...subjectFlash(s, priorityWordKeys(progress, qb))
              .filter((c) => !seen.has(c.word.toLowerCase()))].slice(0, 20);
          }
          open({ name: "flash", title: `আজকের রিভিশন · ${s === "bangla" ? "বাংলা" : "English"}`, cards, kind: "daily" });
        })}
        className="hero-card card-press relative flex w-full items-center gap-4 rounded-[24px] bg-gradient-to-br from-[#12265e] via-[#141d38] to-[#0a1730] p-5 pb-7 text-left text-white">
        <span aria-hidden className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/10">
          <CalendarCheck className="text-[#ffb020]" size={30} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2 text-xl font-bold">
            আজকের রিভিশন
            {dailyDone && <span className="rounded-full bg-[#0ea371]/20 px-2 py-0.5 text-xs font-bold text-[#0ea371]">আজ হয়ে গেছে ✓</span>}
          </span>
          <span className="block text-sm text-[#c7d6f5]">
            {dueCount > 0 ? `রিভিশন বাকি ${bn(dueCount)}টি · সব resource থেকে ${bn(20)}টি কার্ড` : `সব resource থেকে ${bn(20)}টি কার্ড`}
          </span>
        </span>
        <ChevronRight className="shrink-0" aria-hidden />
        <span className="absolute inset-x-5 bottom-3 block h-1 overflow-hidden rounded-full bg-white/10" aria-hidden>
          <span className="block h-full rounded-full bg-gradient-to-r from-[#2f6bff] to-[#4da3ff]"
            style={{ width: `${Math.round(((learned + qbLearned) / (ALL_VOCAB_WORDS.length + QB_RECORDS.length)) * 100)}%` }} />
        </span>
      </button>

      {/* 4 universal modes — Flashcard/Quick Test BIG main cards,
          Matching/Spelling a little smaller below. */}
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          {modes.slice(0, 2).map(({ label, sub, Icon, iconColor, cardCls, subCls, onClick }) => (
            <button key={label} type="button" onClick={onClick} aria-label={`${label} — ${sub}`}
              className={`card-press hero-card rounded-3xl p-5 text-left text-white ${cardCls}`}>
              <span aria-hidden className="mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-white/10">
                <Icon className={iconColor} size={28} />
              </span>
              <span className="block text-lg font-extrabold leading-snug">{label}</span>
              <span className={`mt-1 block text-[13px] leading-snug ${subCls}`}>{sub}</span>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          {modes.slice(2).map(({ label, sub, Icon, iconColor, onClick }) => (
            <button key={label} type="button" onClick={onClick} aria-label={`${label} — ${sub}`}
              className="card card-press p-4 text-left">
              <span aria-hidden className="icon-tile mb-2.5 h-11 w-11">
                <Icon className={iconColor} size={22} />
              </span>
              <span className="block text-base font-bold leading-snug">{label}</span>
              <span className="mt-0.5 block text-xs text-[var(--dim)]">{sub}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Recurring words — its own BIG section. */}
      <button type="button" aria-label="বারবার আসা শব্দ দেখো"
        onClick={() => ask("বারবার আসা শব্দ", (s) => open(s === "bangla" ? { name: "parivashik" } : { name: "recurring" }))}
        className="card card-press relative flex w-full items-center gap-4 p-5 text-left">
        <span aria-hidden className="icon-tile h-14 w-14 shrink-0">
          <Flame className="text-[#f43f8e]" size={30} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xl font-bold leading-snug">বারবার আসা শব্দ</span>
          <span className="block truncate text-sm text-[var(--dim)]">
            Board-এ বারবার · {bn(recurringCount)}টি শব্দ
          </span>
        </span>
        <ChevronRight className="shrink-0" aria-hidden />
      </button>

      <div className="space-y-3">
        {decks.map(({ key, title, Icon, sub, stat, pct, tile, onClick }) => (
          <button key={key} type="button" onClick={onClick} aria-label={`${title} — ${sub}`}
            className="hero-card card-press relative flex w-full items-center gap-4 rounded-[24px] bg-gradient-to-br from-[#12265e] via-[#141d38] to-[#0a1730] p-5 pb-7 text-left text-white">
            <span aria-hidden className={`grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br ${tile} shadow-md ring-1 ring-white/25`}>
              <Icon className="text-white" size={30} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xl font-bold leading-snug">{title}</span>
              <span className="block truncate text-sm text-[#c7d6f5]">{sub}</span>
              <span className="block truncate text-xs text-[#c7d6f5]">{stat}</span>
            </span>
            <ChevronRight className="shrink-0" aria-hidden />
            <span className="absolute inset-x-5 bottom-3 block h-1 overflow-hidden rounded-full bg-white/10" aria-hidden>
              <span className="block h-full rounded-full bg-gradient-to-r from-[#2f6bff] to-[#4da3ff]"
                style={{ width: `${pct}%` }} />
            </span>
          </button>
        ))}
      </div>

      {/* আমার খাতা — শুধু সেভ করা + Flashcard-এ জানি না */}
      <section aria-label="আমার খাতা"
        className="hero-card rounded-[24px] bg-gradient-to-br from-[#12265e] via-[#141d38] to-[#0a1730] p-4 text-white">
        <h3 className="mb-3 flex items-center gap-2 text-lg font-bold">
          <span aria-hidden className="grid h-9 w-9 place-items-center rounded-xl bg-white/10">
            <Bookmark className="text-[#ffb020]" size={19} />
          </span>
          আমার খাতা
        </h3>
        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" disabled={savedCount === 0}
            aria-label={`সেভ করা শব্দ, ${bn(savedCount)}টি`}
            onClick={() => open({ name: "wordList", title: "সেভ করা শব্দ", words: bookmarkWords, records: savedQbRecords })}
            className="rounded-2xl bg-white/[0.07] px-2 py-4 text-center ring-1 ring-white/10 disabled:opacity-45">
            <Bookmark size={24} className="mx-auto text-[#ffb020]" aria-hidden />
            <span className="display-num mt-1 block text-2xl font-extrabold leading-none">{bn(savedCount)}</span>
            <span className="mt-1 block text-xs font-bold text-[#c7d6f5]">সেভ করা</span>
          </button>
          <button type="button" disabled={unknownCount === 0}
            aria-label={`জানি না শব্দ, ${bn(unknownCount)}টি`}
            onClick={() => open({ name: "wordList", title: "জানি না শব্দ", words: unknownWords, records: unknownRecords })}
            className="rounded-2xl bg-white/[0.07] px-2 py-4 text-center ring-1 ring-white/10 disabled:opacity-45">
            <X size={24} className="mx-auto text-[#f43f8e]" aria-hidden />
            <span className="display-num mt-1 block text-2xl font-extrabold leading-none">{bn(unknownCount)}</span>
            <span className="mt-1 block text-xs font-bold text-[#c7d6f5]">জানি না</span>
          </button>
        </div>
      </section>
    </div>
  );
}

/* ---------------- recurring words (big section) ---------------- */

function RecurringWordsScreen({ back, open, wrongKeys }: { back: () => void; open: (s: Screen) => void; wrongKeys: Set<string> }) {
  const [visible, setVisible] = useState(40);
  const [previewAll, setPreviewAll] = useState(false);
  const words = useMemo(
    () => QB_MERGED_WORDS
      .map((m) => ({ ...m, records: m.records.filter((r) => r.id < 2000) }))
      .filter((m) => m.records.length >= 3)
      .sort((a, b) => b.records.length - a.records.length || a.word.localeCompare(b.word)),
    [],
  );
  const flash = () => open({
    name: "flash", title: "বারবার আসা শব্দ", kind: "flashcard",
    cards: rotatePick(poolScope("flash:recurring", words.map((m) => m.key)),
      words, 20, (m) => m.key, wrongKeys).map((m) => {
      const v = VOCAB_BY_WORD.get(m.key);
      const rec = m.records.find((r) => qbPracticeOk(r)) ?? m.records[0];
      return v && rec ? { ...vocabCard(v), qb: rec } : qbCard(rec as QBRecord);
    }),
  });
  const practice = () => open({
    name: "quick",
    direct: { title: "বারবার আসা শব্দ · Practice", vocabWords: [],
      records: words.flatMap((m) => m.records.filter(qbPracticeOk)) },
  });
  return (
    <div className="stagger space-y-4">
      <BackBar title="বারবার আসা শব্দ"
        sub={`3+ বার · ${bn(words.length)}টি শব্দ`} back={back}
        actions={<ListHeaderActions previewAll={previewAll}
          onTogglePreview={() => { setVisible(previewAll ? 40 : words.length); setPreviewAll((v) => !v); }}
          onFlash={flash} onPractice={practice} />} />
      <div className="space-y-2">
        {words.slice(0, visible).map((m) => <MergedWordRow key={m.key} m={m} forceOpen={previewAll} />)}
      </div>
      {visible < words.length && (
        <button type="button" onClick={() => setVisible((v) => v + 40)}
          className="card card-press w-full rounded-2xl py-3.5 font-extrabold">
          আরও দেখাও · বাকি {bn(words.length - visible)}টি
        </button>
      )}
    </div>
  );
}


/* ---------------- পারিভাষিক শব্দ deck (Bangla 2nd Paper) ---------------- */

function ParivashikScreen({ back, open, wrongKeys }: { back: () => void; open: (s: Screen) => void; wrongKeys: Set<string> }) {
  const [visible, setVisible] = useState(40);
  const [previewAll, setPreviewAll] = useState(false);
  const [recurringOnly, setRecurringOnly] = useState(false);
  const terms = useMemo(() => {
    const map = new Map<string, QBRecord[]>();
    for (const r of PAR_RECORDS) {
      const k = r.word.toLowerCase();
      map.set(k, [...(map.get(k) ?? []), r]);
    }
    return [...map.entries()].map(([key, recs]) => {
      const base = mergedOf(key);
      const first = recs[0] as QBRecord;
      const m = base
        ? { ...base, meaning: first.meaning ?? base.meaning }
        : { key, word: first.word, vocabIds: [], records: recs,
            meaning: first.meaning ?? "", pos: "", synonym: [], antonym: [], example: "" };
      return { key, recs, m, latest: Math.max(...recs.map((r) => r.year)) };
    }).sort((a, b) => b.latest - a.latest || b.recs.length - a.recs.length
      || a.m.word.localeCompare(b.m.word));
  }, []);
  const recurring = terms.filter((t) => t.recs.length >= 3);
  const shown = recurringOnly ? recurring : terms;
  const flash = () => open({
    name: "flash", title: "পারিভাষিক শব্দ", kind: "flashcard",
    cards: rotatePick(poolScope("flash:parivashik", shown.map((t) => t.key)),
      shown.filter((t) => t.recs.some((r) => qbPracticeOk(r))), 20, (t) => t.key, wrongKeys)
      .map((t) => qbCard(t.recs.find((r) => qbPracticeOk(r)) as QBRecord)),
  });
  const practice = () => open({
    name: "quick",
    direct: { title: "পারিভাষিক শব্দ · Practice", vocabWords: [],
      records: shown.flatMap((t) => t.recs.filter(qbPracticeOk)) },
  });
  const years = [...new Set(shown.map((t) => t.latest))].sort((a, b) => b - a);
  let rendered = 0;
  return (
    <div className="stagger space-y-4">
      <BackBar title="পারিভাষিক শব্দ"
        sub={`বাংলা 2য় পত্র · ${bn(PAR_RECORDS.length)}টি · ${bn(terms.length)}টি শব্দ`} back={back}
        actions={<ListHeaderActions previewAll={previewAll}
          onTogglePreview={() => { setVisible(previewAll ? 40 : shown.length); setPreviewAll((v) => !v); }}
          onFlash={flash} onPractice={practice} />} />
      <button type="button" aria-pressed={recurringOnly}
        aria-label={`বারবার আসা পারিভাষিক শব্দ, ${bn(recurring.length)}টি`}
        onClick={() => { setRecurringOnly((v) => !v); setVisible(40); }}
        className={`card card-press flex w-full items-center gap-3 px-4 py-3.5 text-left ${recurringOnly ? "ring-1 ring-[#fbbf24]/60" : ""}`}>
        <span className="min-w-0 flex-1">
          <span className="block font-bold">🔥 বারবার আসা</span>
          <span className="block text-xs text-[var(--dim)]">3+ বার · {bn(recurring.length)}টি শব্দ</span>
        </span>
        <ChevronRight size={18} aria-hidden className="shrink-0 text-[var(--dim)]" />
      </button>
      {years.map((year) => {
        const inYear = shown.filter((t) => t.latest === year);
        const slice = inYear.slice(0, Math.max(0, visible - rendered));
        rendered += inYear.length;
        if (slice.length === 0) return null;
        return (
          <section key={year} aria-label={`${bn(year)} সাল`} className="space-y-2">
            <p className="px-1 text-sm font-bold text-[var(--dim)]">{bn(year)} সাল · {bn(inYear.length)}টি শব্দ</p>
            {slice.map((t) => (
              <MergedWordRow key={t.key} m={t.m} records={t.recs} forceOpen={previewAll} showTags />
            ))}
          </section>
        );
      })}
      {visible < shown.length && (
        <button type="button" onClick={() => setVisible((v) => v + 40)}
          className="card card-press w-full rounded-2xl py-3.5 font-extrabold">
          আরও দেখাও · বাকি {bn(shown.length - visible)}টি
        </button>
      )}
    </div>
  );
}

/* ---------------- Vocabulary deck browse ---------------- */

function VocabDeckScreen({ progress, update, back, open, openPractice, openFlashAll, openUnitFlash, openUnitQuick }: {
  progress: VocabProgress;
  update: (fn: (p: VocabProgress) => VocabProgress) => void;
  back: () => void;
  open: (unit: VocabUnit, lesson: VocabLesson) => void;
  openPractice: () => void;
  openFlashAll: () => void;
  openUnitFlash: (unit: VocabUnit) => void;
  openUnitQuick: (unit: VocabUnit) => void;
}) {
  const [openUnits, setOpenUnits] = useState<number[]>([]);
  const [previewAll, setPreviewAll] = useState(false);
  const [previewVisible, setPreviewVisible] = useState(60);
  const learned = learnedIn(ALL_VOCAB_WORDS, progress);
  /* সব Preview order: First Paper board questions first, newest year
     stepwise (2026 → 2025 → 2024 …), then the extra unit words. */
  const previewList = useMemo(() => {
    const paper1Year = (recs: QBRecord[]) =>
      Math.max(0, ...recs.filter((r) => r.paper === 1).map((r) => r.year));
    const board = MERGED_WORDS
      .filter((m) => m.records.some((r) => r.paper === 1))
      .sort((a, b) => paper1Year(b.records) - paper1Year(a.records)
        || b.records.filter((r) => r.paper === 1).length
          - a.records.filter((r) => r.paper === 1).length
        || a.word.localeCompare(b.word));
    const boardKeys = new Set(board.map((m) => m.key));
    const extra = vocabWordsFor({ ...EMPTY_SEL, vocab: true })
      .map((w) => mergedOf(w.word))
      .filter((m): m is NonNullable<typeof m> => !!m && !boardKeys.has(m.key));
    return [...board, ...extra];
  }, []);
  return (
    <div className="stagger space-y-4">
      <BackBar title="First Paper Unit Based"
        sub={`${bn(ALL_VOCAB_WORDS.length)}টি শব্দ · শেখা হয়েছে ${bn(learned)}টি`} back={back}
        actions={<ListHeaderActions previewAll={previewAll}
          onTogglePreview={() => { setPreviewAll((v) => !v); setPreviewVisible(60); }}
          onFlash={openFlashAll} onPractice={openPractice} />} />
      {previewAll ? (
        <div className="space-y-2">
          {previewList.slice(0, previewVisible).map((m) => (
            <MergedWordRow key={m.key} m={m} forceOpen
              records={m.records.filter((r) => r.paper === 1).length > 0
                ? m.records.filter((r) => r.paper === 1) : undefined} />
          ))}
          {previewVisible < previewList.length && (
            <button type="button" onClick={() => setPreviewVisible((v) => v + 60)}
              className="card card-press w-full rounded-2xl py-3.5 font-extrabold">
              আরও দেখাও · বাকি {bn(previewList.length - previewVisible)}টি
            </button>
          )}
        </div>
      ) : (
      <section aria-label="Unit ও Lesson" className="space-y-2">
        {VOCAB_UNITS.map((unit) => {
          const unitWords = unit.lessons.flatMap((l) => l.words);
          const unitLearned = learnedIn(unitWords, progress);
          const expanded = openUnits.includes(unit.no);
          return (
            <div key={unit.no} className="card overflow-hidden">
              <button type="button" onClick={() => setOpenUnits(expanded ? openUnits.filter((n) => n !== unit.no) : [...openUnits, unit.no])}
                aria-expanded={expanded} className="flex w-full items-center gap-3 p-4 text-left">
                <span className="icon-tile display-num h-10 w-10 shrink-0 font-bold text-[#5b8cff]">{bn(unit.no)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">Unit {bn(unit.no)} · {unit.name}</span>
                  <span className="block text-xs text-[var(--dim)]">
                    {bn(unit.lessons.length)}টি Lesson · {bn(unitWords.length)}টি শব্দ · শেখা {bn(unitLearned)}/{bn(unitWords.length)}
                  </span>
                </span>
                <ChevronDown size={18} aria-hidden className={`shrink-0 text-[var(--dim)] transition-transform ${expanded ? "rotate-180" : ""}`} />
              </button>
              {expanded && (
                <div className="space-y-1 border-t border-[var(--card-border)] p-2">
                  <div className="grid grid-cols-2 gap-2 p-1 pb-2">
                    <button type="button" onClick={() => openUnitFlash(unit)}
                      aria-label={`পুরো Unit ${bn(unit.no)} Flashcard, ${bn(unitWords.length)}টি শব্দ`}
                      className="btn-glow flex items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-br from-[#2f6bff] to-[#2f6bff] py-3 text-sm font-extrabold text-white">
                      <Layers size={16} aria-hidden /> পুরো Unit · Flashcard
                    </button>
                    <button type="button" onClick={() => openUnitQuick(unit)}
                      aria-label={`পুরো Unit ${bn(unit.no)} Practice`}
                      className="btn-glow-teal flex items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-br from-[#0ea5a4] to-[#0284c7] py-3 text-sm font-extrabold text-white">
                      <Zap size={16} aria-hidden /> পুরো Unit · Practice
                    </button>
                  </div>
                  {unit.lessons.map((lesson) => {
                    const lLearned = learnedIn(lesson.words, progress);
                    const pct = lesson.words.length > 0 ? Math.round((lLearned / lesson.words.length) * 100) : 0;
                    return (
                      <button key={lesson.no} type="button"
                        onClick={() => open(unit, lesson)}
                        className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-[var(--surface2)]">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-bold">
                            Lesson {bn(lesson.no)} · {lesson.title}
                          </span>
                          <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-[var(--surface2)]">
                            <span className="block h-full rounded-full bg-gradient-to-r from-[#2f6bff] to-[#4da3ff]" style={{ width: `${pct}%` }} />
                          </span>
                        </span>
                        <span className="display-num shrink-0 text-xs font-bold text-[var(--dim)]">
                          {bn(lLearned)}/{bn(lesson.words.length)}
                        </span>
                        <ChevronRight size={16} aria-hidden className="shrink-0 text-[var(--dim)]" />
                      </button>
                    );
                  })}
                  <p className="px-2 pb-1 pt-3 text-sm font-extrabold">
                    পুরো Unit-এর সব শব্দ · {bn(unitWords.length)}টি
                  </p>
                  <div className="space-y-2 p-1">
                    {unitWords.map((w) => (
                      <WordRow key={w.id} w={w} progress={progress} update={update} forceOpen={previewAll} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </section>
      )}
    </div>
  );
}

/* ---------------- lesson + word list ---------------- */

function LessonScreen({ unit, lesson, progress, update, back, openFlash, openQuick }: {
  unit: VocabUnit; lesson: VocabLesson; progress: VocabProgress;
  update: (fn: (p: VocabProgress) => VocabProgress) => void;
  back: () => void; openFlash: (words: VocabWord[]) => void; openQuick: () => void;
}) {
  const learned = learnedIn(lesson.words, progress);
  const [previewAll, setPreviewAll] = useState(false);
  return (
    <div className="stagger space-y-4">
      <BackBar title={`Lesson ${bn(lesson.no)} · ${lesson.title}`}
        sub={`Unit ${bn(unit.no)} · শেখা ${bn(learned)}/${bn(lesson.words.length)}`} back={back}
        actions={<ListHeaderActions previewAll={previewAll}
          onTogglePreview={() => setPreviewAll((v) => !v)}
          onFlash={() => openFlash(shuffle(lesson.words))}
          onPractice={openQuick} />} />
      <div className="-mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--surface2)]" aria-hidden>
        <div className="h-full rounded-full bg-gradient-to-r from-[#2f6bff] to-[#4da3ff] transition-all"
          style={{ width: `${lesson.words.length ? Math.round((learned / lesson.words.length) * 100) : 0}%` }} />
      </div>
      <div className="space-y-2">
        {(previewAll ? boardFirstOrder(lesson.words) : lesson.words)
          .map((w) => <WordRow key={w.id} w={w} progress={progress} update={update} forceOpen={previewAll} />)}
      </div>
    </div>
  );
}

function WordListScreen({ title, words, records, progress, qb, back, open }: {
  title: string; words: VocabWord[]; records: QBRecord[];
  progress: VocabProgress; qb: QBProgress;
  update: (fn: (p: VocabProgress) => VocabProgress) => void;
  back: () => void; open: (s: Screen) => void;
}) {
  const liveWords = words.filter((w) =>
    title === "সেভ করা শব্দ" ? progress.bookmarks.includes(w.id)
      : (progress.flashUnknownWords ?? []).includes(w.word.toLowerCase()));
  const liveRecords = title === "সেভ করা শব্দ"
    ? records.filter((r) => (progress.savedWords ?? []).includes(r.word.toLowerCase()))
    : records.filter((r) => (progress.flashUnknownWords ?? []).includes(r.word.toLowerCase()));
  // One row per word: Vocabulary + board occurrences merged together.
  const entries = useMemo(() => {
    const map = new Map<string, { word?: VocabWord; recs: QBRecord[] }>();
    for (const w of liveWords) {
      const k = w.word.toLowerCase();
      map.set(k, { ...map.get(k), word: w, recs: map.get(k)?.recs ?? [] });
    }
    for (const r of liveRecords) {
      const k = r.word.toLowerCase();
      const cur = map.get(k) ?? { recs: [] };
      cur.recs = [...cur.recs, r];
      map.set(k, cur);
    }
    return [...map.entries()]
      .map(([key, e]) => ({ key, ...e, m: mergedOf(key) }))
      .filter((e): e is typeof e & { m: NonNullable<ReturnType<typeof mergedOf>> } => !!e.m);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveWords.length, liveRecords.length, progress, qb]);
  const total = entries.length;
  const cards = (): MCard[] => rotatePick(poolScope(`flash:${title}`, entries.map((e) => e.key)),
    entries, 30, (e) => e.key, priorityWordKeys(progress, qb)).map((e) => {
    const rec = e.recs[0];
    if (e.word) return rec ? { ...vocabCard(e.word), qb: rec } : vocabCard(e.word);
    return qbCard(rec as QBRecord);
  });
  const [previewAll, setPreviewAll] = useState(false);
  return (
    <div className="stagger space-y-4">
      <BackBar title={title} sub={`${bn(total)}টি শব্দ`} back={back}
        actions={<ListHeaderActions previewAll={previewAll}
          onTogglePreview={() => setPreviewAll((v) => !v)}
          practiceDisabled={total === 0}
          onFlash={() => open({ name: "flash", title, cards: cards(), kind: "flashcard" })}
          onPractice={() => open({ name: "quick",
            direct: { title: `${title} · Practice`,
              vocabWords: entries.flatMap((e) => (e.word ? [e.word] : [])),
              records: entries.flatMap((e) => e.recs.filter(qbPracticeOk)) } })} />} />
      {total === 0 ? (
        <p className="card p-5 text-center text-sm text-[var(--dim)]">এখানে এখনো কিছু নেই।</p>
      ) : (
        <div className="space-y-2">
          {entries.map((e) => (
            <MergedWordRow key={e.key} m={e.m} forceOpen={previewAll}
              records={e.recs.length > 0 ? e.recs : undefined} />
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- flashcards ---------------- */

function FlashScreen({ title, cards, kind, progress, update, recordCard, logSession, back }: {
  title: string; cards: MCard[]; kind: "flashcard" | "daily";
  progress: VocabProgress;
  update: (fn: (p: VocabProgress) => VocabProgress) => void;
  recordCard: (card: MCard, correct: boolean) => void;
  logSession: (kind: "flashcard" | "daily", correct: number, total: number) => void;
  back: () => void;
}) {
  const [deck, setDeck] = useState<MCard[]>(cards);
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  // Grading arms only after the answer side has been seen for this card.
  const [seen, setSeen] = useState(false);
  const [known, setKnown] = useState(0);
  const [done, setDone] = useState(false);
  const logged = useRef(false);
  const cur = deck[idx];

  const finish = (knownCount: number) => {
    setDone(true);
    if (kind === "daily") update((p) => ({ ...p, dailyDoneDate: todayKey() }));
    if (!logged.current) {
      logged.current = true;
      logSession(kind, knownCount, deck.length);
    }
  };

  const flip = () => {
    if (!flipped) setSeen(true);
    setFlipped((f) => !f);
  };

  const mark = (know: boolean) => {
    if (!cur || !seen) return;
    recordCard(cur, know);
    // জানি না → আমার খাতা; জানি দিলে খাতা থেকে সরে যায়।
    const key = cur.word.toLowerCase();
    update((p) => {
      const list = p.flashUnknownWords ?? [];
      return {
        ...p,
        flashUnknownWords: know
          ? list.filter((k) => k !== key)
          : list.includes(key) ? list : [key, ...list],
      };
    });
    const nextKnown = known + (know ? 1 : 0);
    setKnown(nextKnown);
    setFlipped(false);
    setSeen(false);
    if (idx + 1 >= deck.length) finish(nextKnown);
    else setIdx(idx + 1);
  };

  if (done || !cur) {
    return (
      <div className="stagger space-y-4">
        <BackBar title={title} back={back} />
        <div className="card pop-in p-6 text-center">
          <p className="text-4xl" aria-hidden>🎉</p>
          <p className="display-num mt-2 text-2xl font-extrabold">{bn(known)}/{bn(deck.length)} জানা</p>
          <p className="mt-1 text-sm text-[var(--dim)]">
            {deck.length - known > 0
              ? `না-জানা ${bn(deck.length - known)}টি শব্দ কাল আবার রিভিশনে আসবে।`
              : "সবগুলো জানা — দারুণ!"}
          </p>
          <button type="button" onClick={back}
            className="btn-glow mt-4 w-full rounded-2xl bg-gradient-to-br from-[#2f6bff] to-[#2f6bff] py-3.5 font-bold text-white">
            শেষ
          </button>
        </div>
      </div>
    );
  }

  const bookmarked = cur.vocabId !== undefined
    ? progress.bookmarks.includes(cur.vocabId)
    : (progress.savedWords ?? []).includes(cur.word.toLowerCase());
  return (
    <div className="flex min-h-[calc(100dvh-8rem)] flex-col">
      <BackBar title={title} sub={`কার্ড ${bn(idx + 1)}/${bn(deck.length)} · জানা ${bn(known)}টি`} back={back} />
      <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-[var(--surface2)]">
        <div className="h-full rounded-full bg-gradient-to-r from-[#2f6bff] to-[#4da3ff] transition-all"
          style={{ width: `${(idx / deck.length) * 100}%` }} />
      </div>

      <div key={cur.key} className="flip-scene card-next h-[54dvh] min-h-[340px]">
        <div role="button" tabIndex={0} onClick={flip}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); } }}
          aria-label={flipped ? "কার্ডের সামনে দেখো" : "কার্ড উল্টিয়ে অর্থ দেখো"}
          aria-pressed={flipped}
          className={`flip-inner ${flipped ? "flipped" : ""}`}>
          {/* front: word + parts of speech + pronunciation */}
          <div className={`flip-face hero-card flex flex-col items-center justify-center rounded-[28px] bg-gradient-to-br from-[#12265e] via-[#141d38] to-[#0a1730] p-6 text-center text-white ${flipped ? "pointer-events-none" : ""}`}>
            <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-[#c7d6f5]">{cur.pos || (cur.qb ? ASKED_LABEL[cur.qb.asked] : "")}</span>
            <span className="mt-3 max-w-full break-words text-4xl font-extrabold leading-tight">{cur.word}</span>
            {cur.records.length > 0 && (
              <span className="absolute right-4 top-4"><BoardShortcut records={cur.records} /></span>
            )}
          </div>
          {/* back: meaning, synonym, antonym, example sentence */}
          <div className={`flip-face flip-back hero-card flex flex-col justify-center overflow-y-auto rounded-[28px] bg-gradient-to-br from-[#12265e] via-[#141d38] to-[#0a1730] p-6 text-white ${flipped ? "" : "pointer-events-none"}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="break-words text-2xl font-extrabold leading-tight">{cur.word}</p>
                <p className="mt-1 text-xs font-bold text-[#a8b3cf]">{cur.pos || (cur.qb ? ASKED_LABEL[cur.qb.asked] : "")}</p>
              </div>
              <SpeakerBtn word={cur.word} hidden={!flipped} />
            </div>
            {cur.qb && cur.qb.id >= 2000 ? (
              <div className="mt-3 [&_p]:text-[#c7d6f5]"><ParMeaningBlock word={cur.word} records={cur.records} /></div>
            ) : (
            <p className="mt-3 text-xl font-bold text-[#0ea371]">{cur.meaning}</p>
            )}
            {cur.qb && cur.qb.id < 2000 && (
              <p className="mt-1.5 text-sm text-[#c7d6f5]">
                Board উত্তর ({ASKED_LABEL[cur.qb.asked]}): <span className="font-bold text-white">{cur.qb.answer}</span>
                {cur.qb.doubtful && <span className="ml-2 rounded-full bg-[#ffb020]/20 px-2 py-0.5 text-[11px] font-bold text-[#ffb020]">সন্দেহজনক প্রশ্ন</span>}
              </p>
            )}
            {cur.source === "vocab" && (
              <p className="mt-1.5 text-xs font-bold text-[#a8b3cf]">{cur.tag}</p>
            )}
            {!(cur.qb && cur.qb.id >= 2000) && (
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex gap-2">
                <dt className="w-[74px] shrink-0 font-bold text-[#a8b3cf]">Synonym</dt>
                <dd className="min-w-0 break-words"><SynAnt value={cur.synonym} dimClass="text-[#a8b3cf]" /></dd>
              </div>
              <div className="flex gap-2">
                <dt className="w-[74px] shrink-0 font-bold text-[#a8b3cf]">Antonym</dt>
                <dd className="min-w-0 break-words"><SynAnt value={cur.antonym} dimClass="text-[#a8b3cf]" /></dd>
              </div>
              {Object.entries(cur.forms).length > 0 && (
                <div className="flex gap-2">
                  <dt className="w-[74px] shrink-0 font-bold text-[#a8b3cf]">Forms</dt>
                  <dd className="min-w-0 break-words">
                    {Object.entries(cur.forms).map(([k, v]) => `${k} — ${v}`).join(" · ")}
                  </dd>
                </div>
              )}
            </dl>
            )}
            {cur.records.length > 0 && (
              <div className="mt-3">
                <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[#a8b3cf]">
                  Board-এ এসেছে · {bn(cur.records.length)} বার
                </p>
                <OccTags records={cur.records} />
              </div>
            )}
            {cur.example && (
              <p className="mt-3 rounded-2xl bg-white/[0.06] px-3.5 py-2.5 text-sm italic leading-relaxed text-[#c7d6f5]">
                “{cur.example}”
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-center gap-2">
        <button type="button" aria-label="কার্ডগুলো এলোমেলো করো"
          onClick={() => {
            setDeck([...deck.slice(0, idx), ...shuffle(deck.slice(idx))]);
            setFlipped(false); setSeen(false);
          }}
          className="flex items-center gap-1.5 rounded-full bg-[var(--surface2)] px-3.5 py-2 text-sm font-bold text-[var(--dim)]">
          <Shuffle size={15} aria-hidden /> Shuffle
        </button>
        <button type="button" aria-pressed={bookmarked}
          aria-label={bookmarked ? "সেভ তুলে নাও" : "শব্দটা সেভ করো"}
          onClick={() => update((p) => cur.vocabId !== undefined
            ? toggleVocabBookmark(p, cur.vocabId)
            : toggleSavedWord(p, cur.word.toLowerCase()))}
          className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-sm font-bold ${bookmarked ? "bg-[#ffb020]/20 text-[#ffb020]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
          {bookmarked ? <BookmarkCheck size={15} aria-hidden /> : <Bookmark size={15} aria-hidden />} সেভ
        </button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2.5 pb-2">
        <button type="button" onClick={() => mark(false)} disabled={!seen}
          aria-label={seen ? "জানি না" : "আগে কার্ড উল্টিয়ে অর্থ দেখো"}
          className="flex items-center justify-center gap-2 rounded-2xl border border-[#f43f8e]/50 bg-[#f43f8e]/12 py-4 text-lg font-extrabold text-[#fb6fa5] disabled:opacity-40">
          <X size={20} aria-hidden /> জানি না
        </button>
        <button type="button" onClick={() => mark(true)} disabled={!seen}
          aria-label={seen ? "জানি" : "আগে কার্ড উল্টিয়ে অর্থ দেখো"}
          className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-[#2f6bff] to-[#2f6bff] py-4 text-lg font-extrabold text-white disabled:opacity-40">
          <Check size={20} aria-hidden /> জানি
        </button>
      </div>
    </div>
  );
}

/* ---------------- quick test ---------------- */

type VQuestion = {
  word: VocabWord; kind: "meaning" | "synonym" | "antonym" | "blank" | "forms";
  typeLabel: string; prompt: string; sub?: string; formLabel?: string;
  options: string[]; answer: number;
};

const firstPart = (s: string) => (s.split(",")[0] ?? s).trim();

function pickOptions(answer: string, candidates: string[]): string[] | null {
  const seen = new Set([answer.toLowerCase()]);
  const distractors: string[] = [];
  for (const c of shuffle(candidates)) {
    const v = c.trim();
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    distractors.push(v);
    if (distractors.length === 3) break;
  }
  if (distractors.length < 3) return null;
  return shuffle([answer, ...distractors]);
}

function blankExample(w: VocabWord): string | null {
  if (!w.example) return null;
  const base = w.word.split(" ")[0] ?? w.word;
  const esc = base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`\\b${esc}(s|es|ed|ing|d)?\\b`, "i");
  if (!re.test(w.example)) return null;
  return w.example.replace(re, "______");
}

function buildQuestion(w: VocabWord, pool: VocabWord[]): VQuestion | null {
  const types: string[] = ["meaning"];
  if (w.synonym) types.push("synonym");
  if (w.antonym) types.push("antonym");
  if (blankExample(w)) types.push("blank");
  if (Object.keys(w.forms).length > 0) types.push("forms");
  for (const type of shuffle(types)) {
    let q: VQuestion | null = null;
    if (type === "meaning") {
      const opts = pickOptions(w.meaning, pool.map((x) => x.meaning));
      if (opts) q = { word: w, kind: "meaning", typeLabel: "অর্থ", prompt: w.word, sub: "শব্দটির অর্থ কোনটি?", options: opts, answer: opts.indexOf(w.meaning) };
    } else if (type === "synonym") {
      const ans = firstPart(w.synonym);
      const opts = pickOptions(ans, pool.filter((x) => x.synonym).map((x) => firstPart(x.synonym)));
      if (opts) q = { word: w, kind: "synonym", typeLabel: "Synonym", prompt: w.word, sub: "Synonym কোনটি?", options: opts, answer: opts.indexOf(ans) };
    } else if (type === "antonym") {
      const ans = firstPart(w.antonym);
      const opts = pickOptions(ans, pool.filter((x) => x.antonym).map((x) => firstPart(x.antonym)));
      if (opts) q = { word: w, kind: "antonym", typeLabel: "Antonym", prompt: w.word, sub: "Antonym কোনটি?", options: opts, answer: opts.indexOf(ans) };
    } else if (type === "blank") {
      const sentence = blankExample(w) as string;
      const opts = pickOptions(w.word, pool.map((x) => x.word));
      if (opts) q = { word: w, kind: "blank", typeLabel: "শূন্যস্থান", prompt: sentence, sub: "শূন্যস্থানে কোন শব্দটি বসবে?", options: opts, answer: opts.indexOf(w.word) };
    } else if (type === "forms") {
      const entries = Object.entries(w.forms);
      const [label, form] = entries[Math.floor(Math.random() * entries.length)] as [string, string];
      const others = ALL_VOCAB_WORDS.filter((x) => x.forms[label]).map((x) => x.forms[label] as string);
      const opts = pickOptions(form, others);
      if (opts) q = { word: w, kind: "forms", formLabel: label, typeLabel: "Parts of Speech", prompt: w.word, sub: `শব্দটির ${label} form কোনটি?`, options: opts, answer: opts.indexOf(form) };
    }
    if (q) return q;
  }
  return null;
}

/* Why the correct answer is correct — and, when wrong, why the picked
   option does not fit. Uses the word's own meaning/synonym/antonym and
   names the word the picked option actually belongs to when known. */
function explanationWhy(q: VQuestion, picked: number): string {
  const w = q.word;
  const correct = q.options[q.answer] ?? "";
  const chosen = q.options[picked] ?? "";
  const ok = picked === q.answer;
  const ownerOfMeaning = ALL_VOCAB_WORDS.find((x) => x.id !== w.id && x.meaning === chosen);
  const ownerOfWord = ALL_VOCAB_WORDS.find(
    (x) => x.id !== w.id && x.word.toLowerCase() === chosen.toLowerCase());
  if (q.kind === "meaning") {
    const base = `${w.word} (${posLabel(w.pos)}) শব্দের অর্থ “${w.meaning}”, তাই সঠিক উত্তর “${correct}”।`;
    return ok ? base
      : `${base} তুমি বেছে নিয়েছ “${chosen}”${ownerOfMeaning ? `, যেটা ${ownerOfMeaning.word} শব্দের অর্থ` : ""} — ${w.word}-এর অর্থ নয়।`;
  }
  if (q.kind === "synonym") {
    const base = `Synonym মানে কাছাকাছি অর্থের শব্দ। ${w.word} মানে “${w.meaning}”, আর “${correct}” শব্দের অর্থও প্রায় একই, তাই এটাই synonym।`;
    if (ok) return base;
    const isAntonym = w.antonym.toLowerCase().includes(chosen.toLowerCase());
    return `${base} “${chosen}” ${isAntonym ? `${w.word}-এর antonym (বিপরীত অর্থ), synonym নয়` : `${w.word}-এর কাছাকাছি অর্থের শব্দ নয়`}${ownerOfWord ? ` — ${chosen} মানে “${ownerOfWord.meaning}”` : ""}।`;
  }
  if (q.kind === "antonym") {
    const base = `Antonym মানে বিপরীত অর্থের শব্দ। ${w.word} মানে “${w.meaning}”, তার বিপরীত হলো “${correct}”, তাই এটাই antonym।`;
    if (ok) return base;
    const isSynonym = w.synonym.toLowerCase().includes(chosen.toLowerCase());
    return `${base} “${chosen}” ${isSynonym ? `${w.word}-এর synonym (কাছাকাছি অর্থ), antonym নয়` : `${w.word}-এর বিপরীত অর্থের শব্দ নয়`}${ownerOfWord ? ` — ${chosen} মানে “${ownerOfWord.meaning}”` : ""}।`;
  }
  if (q.kind === "blank") {
    const base = `বাক্যটিতে “${w.word}” বসালে অর্থ দাঁড়ায় ঠিকঠাক, কারণ ${w.word} মানে “${w.meaning}”।`;
    return ok ? base
      : `${base} “${chosen}”${ownerOfWord ? ` মানে “${ownerOfWord.meaning}”` : ""}, এই বাক্যের অর্থের সঙ্গে তা মেলে না।`;
  }
  const base = `${w.word} শব্দের ${q.formLabel ?? ""} form হলো “${correct}”। Parts of speech বদলালে শব্দের রূপও বদলে যায়, অর্থের মূল ভাবটা থাকে “${w.meaning}”।`;
  return ok ? base : `${base} “${chosen}” ${w.word}-এর ${q.formLabel ?? ""} form নয়।`;
}

function ExplanationPanel({ q, picked, review = false }: {
  q: VQuestion; picked: number; review?: boolean;
}) {
  const w = q.word;
  const ok = picked === q.answer;
  const formEntries = Object.entries(w.forms);
  return (
    <section aria-label={`${w.word} শব্দের ব্যাখ্যা`}
      className={`overflow-hidden rounded-[24px] border text-left ${
        ok ? "border-[#0ea371]/35 bg-[#0ea371]/[0.06]" : "border-[#f43f8e]/35 bg-[#f43f8e]/[0.06]"}`}>
      <div className="p-4 pb-3">
        <p className={`flex items-center gap-2 font-extrabold ${ok ? "text-[#0ea371]" : "text-[#fb6fa5]"}`}>
          {ok
            ? <Check size={19} aria-hidden />
            : <X size={19} aria-hidden />}
          {ok ? "সঠিক উত্তর!" : "ভুল হয়েছে"}
          <span className="ml-auto rounded-full bg-[var(--surface2)] px-2.5 py-1 text-[11px] font-bold text-[var(--dim)]">
            {q.typeLabel}
          </span>
        </p>
        {review && (
          <p className="mt-2 break-words text-sm text-[var(--dim)]">
            {q.kind === "blank" ? q.prompt : `${q.prompt}${q.sub ? ` — ${q.sub}` : ""}`}
          </p>
        )}
        {!ok && (
          <p className="mt-2 text-sm">
            <span className="text-[var(--dim)]">তোমার উত্তর: </span>
            <span className="font-bold text-[#fb6fa5] line-through decoration-[#f43f8e]/60">{q.options[picked]}</span>
            <span className="text-[var(--dim)]"> · সঠিক উত্তর: </span>
            <span className="font-bold text-[#0ea371]">{q.options[q.answer]}</span>
          </p>
        )}
        <p className="mt-2 text-sm leading-relaxed">{explanationWhy(q, picked)}</p>
      </div>
      <div className="border-t border-[var(--card-border)] bg-[var(--surface)]/60 p-4 pt-3">
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 break-words">
            <span className="text-lg font-extrabold">{w.word}</span>
            <span className="ml-2 rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[11px] font-bold text-[var(--dim)]">
              {posLabel(w.pos)}
            </span>
            <span className="mt-0.5 block font-bold text-[#0ea371]">{w.meaning}</span>
          </p>
          <SpeakerBtn word={w.word} />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-2xl bg-[var(--surface2)]/70 px-3 py-2">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--dim)]">Synonym</p>
            <div className="mt-0.5 break-words text-sm font-bold"><SynAnt value={w.synonym} /></div>
          </div>
          <div className="rounded-2xl bg-[var(--surface2)]/70 px-3 py-2">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--dim)]">Antonym</p>
            <div className="mt-0.5 break-words text-sm font-bold"><SynAnt value={w.antonym} /></div>
          </div>
        </div>
        {formEntries.length > 0 && (
          <p className="mt-2.5 text-sm">
            <span className="text-[var(--dim)]">Forms: </span>
            {formEntries.map(([k, v]) => `${k} — ${v}`).join(" · ")}
          </p>
        )}
        {(mergedOf(w.word)?.records.length ?? 0) > 0 && (
          <div className="mt-3">
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[var(--dim)]">
              Board-এ এসেছে · {bn(mergedOf(w.word)?.records.length ?? 0)} বার
            </p>
            <OccTags records={mergedOf(w.word)?.records ?? []} />
          </div>
        )}
        {w.example && (
          <p className="mt-2.5 rounded-2xl bg-[var(--surface2)]/70 px-3.5 py-2.5 text-sm italic leading-relaxed">
            “{w.example}”
          </p>
        )}
      </div>
    </section>
  );
}

type UQuestion =
  | { kind: "vocab"; q: VQuestion }
  | { kind: "qbank"; q: QBQuestion };

function QuickScreen({ direct, subject = "english", wrongKeys, recordCard, logSession, setImmersive, back }: {
  direct?: { title: string; vocabWords: VocabWord[]; records: QBRecord[] };
  subject?: Subject;
  wrongKeys: Set<string>;
  recordCard: (card: MCard, correct: boolean) => void;
  logSession: (kind: "quick", correct: number, total: number) => void;
  setImmersive: (v: boolean) => void;
  back: () => void;
}) {
  // Only two options: All (সম্পূর্ণ) or Board Question (শুধু Board).
  const [mode, setMode] = useState<"all" | "board">("all");
  const [count, setCount] = useState(20);
  const [custom, setCustom] = useState("");
  const [countError, setCountError] = useState("");
  const [questions, setQuestions] = useState<UQuestion[] | null>(null);
  const [round, setRound] = useState(1);
  const firstRound = useRef<{ qs: UQuestion[]; ans: (number | null)[] } | null>(null);
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [answers, setAnswers] = useState<(number | null)[]>([]);
  const explainRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (picked !== null) {
      explainRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [picked]);
  const saved = useRef(false);

  const answerOf = (u: UQuestion) => u.q.answer;
  const optionsOf = (u: UQuestion) => u.q.options;

  /* Rotation pick: unseen words first every session; wrong/জানি-না
     words return too (capped). Same word never twice. */
  const buildFromPools = (
    vocabPool: VocabWord[], qbPool: QBRecord[], total: number, scopePrefix: string,
  ): UQuestion[] => {
    type Cand = { key: string; word?: VocabWord; record?: QBRecord };
    const candidates: Cand[] = [
      ...vocabPool.map((w): Cand => ({ key: w.word.toLowerCase(), word: w })),
      ...qbPool.map((r): Cand => ({ key: r.word.toLowerCase(), record: r })),
    ];
    const scope = poolScope(scopePrefix, candidates.map((c) => c.key));
    const qs: UQuestion[] = [];
    const tried = new Set<string>();
    for (let attempt = 0; attempt < 4 && qs.length < total; attempt++) {
      const remaining = candidates.filter((c) => !tried.has(c.key));
      if (remaining.length === 0) break;
      const pickedCands = rotatePick(scope, remaining, total - qs.length,
        (c) => c.key, wrongKeys);
      if (pickedCands.length === 0) break;
      for (const c of pickedCands) {
        tried.add(c.key);
        if (c.word) {
          const q = buildQuestion(c.word,
            vocabPool.length >= 8 ? vocabPool : ALL_VOCAB_WORDS);
          if (q) qs.push({ kind: "vocab", q });
        } else if (c.record) {
          qs.push({ kind: "qbank", q: buildQBQuestion(c.record) });
        }
      }
    }
    return shuffle(qs).slice(0, total);
  };

  const begin = (qs: UQuestion[]) => {
    setQuestions(qs);
    setIdx(0);
    setPicked(null);
    setAnswers(new Array(qs.length).fill(null));
    setRound(1);
    firstRound.current = null;
    saved.current = false;
    setImmersive(true);
  };

  const start = () => {
    if (custom && (Number(custom) < 1 || Number(custom) > 200)) {
      setCountError("1 থেকে 200-এর মধ্যে সংখ্যা দাও।");
      return;
    }
    setCountError("");
    const boardPool = (subject === "bangla" ? PAR_RECORDS : QB_RECORDS).filter(qbPracticeOk);
    begin(mode === "board"
      // Board Question: ONLY board bank, nothing mixed in.
      ? buildFromPools([], boardPool, count, `quick:board:${subject}`)
      : buildFromPools(subject === "bangla" ? [] : vocabWordsFor(EMPTY_SEL),
          boardPool, count, `quick:all:${subject}`));
  };

  // Practice from any list: no select, exam starts directly.
  useEffect(() => {
    if (direct && questions === null) {
      begin(buildFromPools(direct.vocabWords, direct.records, 20, `practice:${direct.title}`));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [direct]);

  const finish = () => {
    if (saved.current || !firstRound.current) return;
    saved.current = true;
    const { qs, ans } = firstRound.current;
    const correct = qs.filter((u, i) => ans[i] === answerOf(u)).length;
    // Stays inside Memorizing: only the shared streak/XP log is recorded.
    logSession("quick", correct, qs.length);
    setImmersive(false);
  };

  if (!questions) {
    return (
      <div className="stagger space-y-5">
        <BackBar title="Quick Test" back={back} />
        <div className="grid grid-cols-2 gap-3" role="group" aria-label="কোথা থেকে আসবে">
          <button type="button" aria-pressed={mode === "all"}
            aria-label="All সম্পূর্ণ — সব resource থেকে"
            onClick={() => setMode("all")}
            className={`hero-card card-press rounded-3xl p-5 text-left text-white bg-gradient-to-br from-[#1d3fa0] to-[#141d38] ${mode === "all" ? "ring-2 ring-[#5b8cff]" : "opacity-70"}`}>
            <span className="block text-xl font-extrabold">All</span>
            <span className="mt-0.5 block text-sm text-[#c7d6f5]">সম্পূর্ণ</span>
          </button>
          <button type="button" aria-pressed={mode === "board"}
            aria-label="Board Question — শুধু Board প্রশ্ন থেকে"
            onClick={() => setMode("board")}
            className={`hero-card card-press rounded-3xl p-5 text-left text-white bg-gradient-to-br from-[#0b4a44] to-[#0a1730] ${mode === "board" ? "ring-2 ring-[#2dd4bf]" : "opacity-70"}`}>
            <span className="block text-xl font-extrabold">Board Question</span>
            <span className="mt-0.5 block text-sm text-[#bfe9e2]">শুধু Board</span>
          </button>
        </div>
        <CountChips count={count} setCount={setCount}
          custom={custom} setCustom={setCustom} error={countError} />
        <button type="button" onClick={start}
          className="btn-glow w-full rounded-2xl bg-gradient-to-br from-[#2f6bff] to-[#2f6bff] py-4 text-lg font-extrabold text-white">
          টেস্ট শুরু করো
        </button>
      </div>
    );
  }

  const done = idx >= questions.length;
  if (done) {
    const reviewQs = firstRound.current?.qs ?? questions;
    const reviewAns = firstRound.current?.ans ?? answers;
    const correct = reviewQs.filter((u, i) => reviewAns[i] === answerOf(u)).length;
    return (
      <div className="stagger space-y-4">
        <BackBar title="ফলাফল" sub={direct ? direct.title : mode === "board" ? "Board Question" : "All · সম্পূর্ণ"} back={back} />
        <div className="card pop-in p-6 text-center">
          <p className="text-4xl" aria-hidden>{correct === reviewQs.length ? "🏆" : "🎉"}</p>
          <p className="display-num mt-2 text-3xl font-extrabold">{bn(correct)}/{bn(reviewQs.length)}</p>
          <p className="mt-1 text-sm text-[var(--dim)]">
            {correct === reviewQs.length ? "সব ঠিক — অসাধারণ!" : "সবগুলো শেষ পর্যন্ত ঠিক হয়েছে ✓"}
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <button type="button" onClick={() => {
              if (direct) begin(buildFromPools(direct.vocabWords, direct.records, 20, `practice:${direct.title}`));
              else setQuestions(null);
            }}
              className="card card-press flex items-center justify-center gap-2 rounded-2xl py-3.5 font-bold">
              <RotateCcw size={17} aria-hidden /> আবার দাও
            </button>
            <button type="button" onClick={back}
              className="btn-glow rounded-2xl bg-gradient-to-br from-[#2f6bff] to-[#2f6bff] py-3.5 font-bold text-white">
              শেষ
            </button>
          </div>
        </div>
        <div className="space-y-3">
          {reviewQs.map((u, i) => u.kind === "vocab"
            ? <ExplanationPanel key={i} q={u.q} picked={reviewAns[i] ?? -1} review />
            : <QBExplanationPanel key={i} q={u.q} picked={reviewAns[i] ?? -1} review />)}
        </div>
      </div>
    );
  }

  const u = questions[idx] as UQuestion;
  const scoreSoFar = questions.slice(0, idx).filter((x, i) => answers[i] === answerOf(x)).length
    + (picked !== null && picked === answerOf(u) ? 1 : 0);
  const pick = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    const next = [...answers];
    next[idx] = i;
    setAnswers(next);
    if (u.kind === "vocab") recordCard(vocabCard(u.q.word), i === u.q.answer);
    else recordCard(qbCard(u.q.r), i === u.q.answer);
  };
  const next = () => {
    setPicked(null);
    if (idx + 1 >= questions.length) {
      if (round === 1) firstRound.current = { qs: questions, ans: answers };
      const wrongQs = questions.filter((u, i) => answers[i] !== answerOf(u));
      if (wrongQs.length > 0) {
        // ভুলগুলো আবার — সব ঠিক না হলে শেষ নয়।
        const again = shuffle(wrongQs);
        setQuestions(again);
        setAnswers(new Array(again.length).fill(null));
        setIdx(0);
        setRound((r) => r + 1);
      } else {
        finish();
        setIdx(questions.length);
      }
    } else {
      setIdx(idx + 1);
    }
  };

  const prompt = u.kind === "vocab" ? u.q.prompt : u.q.r.word;
  const sub = u.kind === "vocab" ? u.q.sub
    : u.q.r.asked === "synonym" ? "Synonym কোনটি?"
    : u.q.r.asked === "antonym" ? "Antonym কোনটি?"
    : u.q.r.asked === "meaning" ? "শব্দটির অর্থ কোনটি?"
    : "কোন শব্দটি দিয়ে বদলানো যায়?";
  const typeLabel = u.kind === "vocab" ? u.q.typeLabel : ASKED_LABEL[u.q.r.asked];
  const tag = u.kind === "vocab" ? (WORD_TAG.get(u.q.word.id) ?? "Unit Based") : null;

  return (
    <div className="flex min-h-[calc(100dvh-8rem)] flex-col">
      <BackBar title={direct ? direct.title : "Quick Test"}
        sub={`প্রশ্ন ${bn(idx + 1)}/${bn(questions.length)} · স্কোর ${bn(scoreSoFar)}${round > 1 ? ` · ভুলগুলো আবার (${bn(round)})` : ""}`}
        back={() => { setImmersive(false); back(); }} />
      <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-[var(--surface2)]">
        <div className="h-full rounded-full bg-gradient-to-r from-[#2f6bff] to-[#4da3ff] transition-all"
          style={{ width: `${(idx / questions.length) * 100}%` }} />
      </div>
      <div className="card p-5">
        <span className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-xs font-bold text-[var(--dim)]">{typeLabel}</span>
          {u.kind === "qbank" && u.q.r.doubtful && (
            <span className="rounded-full bg-[#ffb020]/15 px-2 py-0.5 text-[11px] font-bold text-[#ffb020]">সন্দেহজনক প্রশ্ন</span>
          )}
          <span className="ml-auto flex shrink-0 items-center gap-2">
            {tag && <span className="text-xs text-[var(--dim)]">{tag}</span>}
            {u.kind === "qbank"
              ? <BoardShortcut records={mergedOf(u.q.r.word)?.records ?? [u.q.r]} />
              : <BoardShortcut records={mergedOf(u.q.word.word)?.records ?? []} />}
          </span>
        </span>
        <p className="mt-3 break-words text-2xl font-extrabold leading-snug">{prompt}</p>
        {sub && <p className="mt-1 text-sm text-[var(--dim)]">{sub}</p>}
      </div>
      <div className="mt-3 space-y-2">
        {optionsOf(u).map((opt, i) => {
          const isAnswer = i === answerOf(u);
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
            {u.kind === "vocab"
              ? <ExplanationPanel q={u.q} picked={picked} />
              : <QBExplanationPanel q={u.q} picked={picked} />}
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

/* ---------------- matching game ---------------- */

function MatchingScreen({ title, pool, recordCard, wrongKeys, logSession, back }: {
  title: string; pool: MCard[];
  recordCard: (card: MCard, correct: boolean) => void;
  wrongKeys: Set<string>;
  logSession: (kind: "matching", correct: number, total: number) => void;
  back: () => void;
}) {
  const [round, setRound] = useState(0);
  const wrongedRef = useRef<Set<string>>(new Set());
  const words = useMemo(() => {
    void round;
    // Rotation: new words each round; meanings unique within a round.
    const seenMeaning = new Set<string>();
    const pick: MCard[] = [];
    for (let attempt = 0; attempt < 4 && pick.length < 8; attempt++) {
      const batch = rotatePick(
        poolScope(`matching:${title}`, pool.map((c) => c.word.toLowerCase())),
        pool.filter((c) => !pick.some((x) => x.word.toLowerCase() === c.word.toLowerCase())),
        8 - pick.length, (c) => c.word.toLowerCase(), wrongKeys);
      if (batch.length === 0) break;
      for (const w of batch) {
        if (seenMeaning.has(w.meaning)) continue;
        seenMeaning.add(w.meaning);
        pick.push(w);
      }
    }
    return pick;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round]);
  const meanings = useMemo(() => shuffle(words), [words]);
  const [selected, setSelected] = useState<string | null>(null);
  const [matched, setMatched] = useState<Set<string>>(new Set());
  const [mistakes, setMistakes] = useState(0);
  const [wrongFlash, setWrongFlash] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);
  const logged = useRef(false);
  const done = matched.size === words.length && words.length > 0;

  useEffect(() => {
    if (done) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [done, round]);

  useEffect(() => {
    if (done && !logged.current) {
      logged.current = true;
      logSession("matching", Math.max(0, words.length - mistakes), words.length);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);

  const tapMeaning = (w: MCard) => {
    if (selected === null || matched.has(w.key)) return;
    const selectedCard = words.find((x) => x.key === selected);
    if (selected === w.key) {
      setMatched((m) => new Set(m).add(w.key));
      setSelected(null);
      if (selectedCard && !wrongedRef.current.has(selectedCard.key)) {
        recordCard(selectedCard, true);
      }
    } else {
      setMistakes((m) => m + 1);
      setWrongFlash(w.key);
      setTimeout(() => setWrongFlash(null), 450);
      if (selectedCard && !wrongedRef.current.has(selectedCard.key)) {
        wrongedRef.current.add(selectedCard.key);
        recordCard(selectedCard, false);
      }
    }
  };

  const restart = () => {
    wrongedRef.current = new Set();
    setRound((r) => r + 1);
    setSelected(null);
    setMatched(new Set());
    setMistakes(0);
    setSeconds(0);
    logged.current = false;
  };

  return (
    <div className="stagger space-y-4">
      <BackBar title={title}
        sub={`মিলেছে ${bn(matched.size)}/${bn(words.length)} · ভুল ${bn(mistakes)}টি · ${bn(Math.floor(seconds / 60))}:${bn(String(seconds % 60).padStart(2, "0"))}`}
        back={back} />
      <div className="-mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--surface2)]" aria-hidden>
        <div className="h-full rounded-full bg-gradient-to-r from-[#2f6bff] to-[#4da3ff] transition-all"
          style={{ width: `${words.length ? Math.round((matched.size / words.length) * 100) : 0}%` }} />
      </div>
      {done ? (
        <div className="card pop-in p-6 text-center">
          <p className="text-4xl" aria-hidden>🏆</p>
          <p className="display-num mt-2 text-2xl font-extrabold">
            {bn(seconds)} সেকেন্ডে শেষ · ভুল {bn(mistakes)}টি
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <button type="button" onClick={restart}
              className="card card-press flex items-center justify-center gap-2 rounded-2xl py-3.5 font-bold">
              <RotateCcw size={17} aria-hidden /> আবার খেলো
            </button>
            <button type="button" onClick={back}
              className="btn-glow rounded-2xl bg-gradient-to-br from-[#2f6bff] to-[#2f6bff] py-3.5 font-bold text-white">
              শেষ
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-2">
            {words.map((w) => {
              const isMatched = matched.has(w.key);
              return (
                <button key={w.key} type="button" disabled={isMatched}
                  aria-pressed={selected === w.key} aria-label={`শব্দ ${w.word}`}
                  onClick={() => setSelected(selected === w.key ? null : w.key)}
                  className={`relative flex min-h-[54px] w-full flex-col items-start justify-center gap-1 break-words rounded-2xl p-3.5 pr-12 text-left font-bold transition-all ${
                    isMatched
                      ? "border border-[#0ea371]/50 bg-[#0ea371]/10 text-[#0ea371]"
                      : selected === w.key
                        ? "bg-gradient-to-br from-[#2f6bff] to-[#2f6bff] text-white ring-2 ring-[#5b8cff]/60"
                        : "card card-press"}`}>
                  <span>{w.word}</span>
                  {w.records.length > 0 && !isMatched && (
                    <span className="absolute right-1.5 top-1.5"><BoardShortcut records={w.records} /></span>
                  )}
                  {isMatched && w.records.length > 0 && <OccTags records={w.records} />}
                </button>
              );
            })}
          </div>
          <div className="space-y-2">
            {meanings.map((w) => {
              const isMatched = matched.has(w.key);
              return (
                <button key={w.key} type="button" disabled={isMatched}
                  aria-label={`অর্থ ${w.meaning}`}
                  onClick={() => tapMeaning(w)}
                  className={`flex min-h-[54px] w-full items-center break-words rounded-2xl p-3.5 text-left font-bold transition-all ${
                    isMatched
                      ? "border border-[#0ea371]/50 bg-[#0ea371]/10 text-[#0ea371] opacity-60"
                      : wrongFlash === w.key
                        ? "border border-[#f43f8e]/70 bg-[#f43f8e]/15 text-[#fb6fa5]"
                        : "card card-press"}`}>
                  {w.meaning}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- spelling test ---------------- */

function SpellingScreen({ title, pool, recordCard, wrongKeys, logSession, back }: {
  title: string; pool: MCard[];
  recordCard: (card: MCard, correct: boolean) => void;
  wrongKeys: Set<string>;
  logSession: (kind: "spelling", correct: number, total: number) => void;
  back: () => void;
}) {
  const [round, setRound] = useState(0);
  const initialWords = useMemo(() => {
    void round;
    return rotatePick(poolScope(`spelling:${title}`, pool.map((c) => c.word.toLowerCase())),
      pool, 10, (c) => c.word.toLowerCase(), wrongKeys);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round]);
  // ভুল হলে শব্দটা আবার আসবে — সব ঠিক না হলে শেষ নয়।
  const [words, setWords] = useState<MCard[]>(initialWords);
  useEffect(() => { setWords(initialWords); }, [initialWords]);
  const totalWords = initialWords.length;
  const [idx, setIdx] = useState(0);
  const [input, setInput] = useState("");
  const [checked, setChecked] = useState<boolean | null>(null);
  const [score, setScore] = useState(0);
  const [error, setError] = useState("");
  const logged = useRef(false);
  const attempted = useRef<Set<string>>(new Set());
  const cur = words[idx];
  const done = idx >= words.length;

  const check = () => {
    if (!cur || checked !== null) return;
    if (!input.trim()) { setError("আগে শব্দটা লেখো।"); return; }
    setError("");
    const ok = input.trim().toLowerCase() === cur.word.toLowerCase();
    setChecked(ok);
    if (ok && !attempted.current.has(cur.key)) setScore((s) => s + 1);
    attempted.current.add(cur.key);
    recordCard(cur, ok);
  };

  const next = () => {
    const wasWrong = checked === false;
    setInput("");
    setChecked(null);
    if (wasWrong && cur) setWords((ws) => [...ws, cur]);
    if (idx + 1 >= words.length && !wasWrong) {
      if (!logged.current) {
        logged.current = true;
        logSession("spelling", score, totalWords);
      }
      setIdx(words.length);
    } else {
      setIdx(idx + 1);
    }
  };

  if (done || !cur) {
    return (
      <div className="stagger space-y-4">
        <BackBar title={title} back={back} />
        <div className="card pop-in p-6 text-center">
          <p className="text-4xl" aria-hidden>🎉</p>
          <p className="display-num mt-2 text-3xl font-extrabold">{bn(score)}/{bn(totalWords)}</p>
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <button type="button"
              onClick={() => { setRound((r) => r + 1); setIdx(0); setScore(0); setInput(""); setChecked(null); logged.current = false; attempted.current = new Set(); }}
              className="card card-press flex items-center justify-center gap-2 rounded-2xl py-3.5 font-bold">
              <RotateCcw size={17} aria-hidden /> আবার দাও
            </button>
            <button type="button" onClick={back}
              className="btn-glow rounded-2xl bg-gradient-to-br from-[#2f6bff] to-[#2f6bff] py-3.5 font-bold text-white">
              শেষ
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-[calc(100dvh-8rem)] flex-col">
      <BackBar title={title} sub={`শব্দ ${bn(Math.min(idx + 1, words.length))}/${bn(words.length)} · স্কোর ${bn(score)}`} back={back} />
      <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-[var(--surface2)]">
        <div className="h-full rounded-full bg-gradient-to-r from-[#2f6bff] to-[#4da3ff] transition-all"
          style={{ width: `${(idx / words.length) * 100}%` }} />
      </div>
      <div className="card relative p-5 text-center">
        <p className="text-3xl font-extrabold text-[#0ea371]">{cur.meaning}</p>
        <span className="mt-2 inline-block rounded-full bg-[var(--surface2)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--dim)]">{cur.pos || (cur.qb ? ASKED_LABEL[cur.qb.asked] : "")}</span>
        {cur.records.length > 0 && checked === null && (
          <span className="absolute right-3 top-3"><BoardShortcut records={cur.records} /></span>
        )}
        {cur.synonym && (
          <p className="mt-2 text-sm text-[var(--dim)]">Hint: <SynAnt value={firstPart(cur.synonym)} /></p>
        )}
        {checked !== null && (
          <div className="mt-3 flex justify-center"><SpeakerBtn word={cur.word} /></div>
        )}
      </div>
      <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); if (checked === null) check(); else next(); }}>
        <input value={input} onChange={(e) => setInput(e.target.value)}
          aria-label="ইংরেজি শব্দটি লেখো" placeholder="English word…"
          autoCapitalize="none" autoCorrect="off" spellCheck={false}
          disabled={checked !== null}
          className={`field w-full rounded-2xl px-4 py-4 text-center text-xl font-bold outline-none ${
            checked === true ? "border-[#0ea371]/70" : checked === false ? "border-[#f43f8e]/70" : ""}`} />
        {error && <p className="text-center text-sm font-medium text-[#ffb020]">{error}</p>}
        {checked !== null && (
          <>
            <p className={`pop-in text-center font-bold ${checked ? "text-[#0ea371]" : "text-[#fb6fa5]"}`}>
              {checked ? "✅ সঠিক!" : <>❌ ভুল — সঠিক বানান: <span className="text-lg">{cur.word}</span></>}
            </p>
            {cur.records.length > 0 && (
              <div className="pop-in flex justify-center"><OccTags records={cur.records} /></div>
            )}
          </>
        )}
        <button type="submit"
          className="btn-glow w-full rounded-2xl bg-gradient-to-br from-[#2f6bff] to-[#2f6bff] py-4 text-lg font-extrabold text-white">
          {checked === null ? "যাচাই করো" : checked && idx + 1 >= words.length ? "ফলাফল দেখো" : "পরের শব্দ"}
        </button>
      </form>
    </div>
  );
}
