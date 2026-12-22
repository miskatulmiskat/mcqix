// One word = one card. Merged detail: meaning, synonym/antonym with
// short POS + Bangla meaning, example, and every board occurrence as
// a small tag. Used in browse, recurring, search, saved/wrong lists.
import { useState } from "react";
import { Bookmark, BookmarkCheck, ChevronDown, Eye, EyeOff, Layers, Volume2, Zap } from "lucide-react";
import { ASKED_BN, boardBn, boardCode, uniqueBoardYears, type MergedWord } from "./mergedWords";
import type { QBRecord } from "./qbankData";
import { VOCAB_GLOSS } from "./vocabGloss";
import { ALL_VOCAB_WORDS } from "./vocabData";
import { loadVocabProgress, saveVocabProgress, toggleSavedWord, toggleVocabBookmark } from "./vocabStore";
import { PAR_MNEMONIC } from "./parMnemonics";

/* Header actions for every list: [সব Preview] [Flashcard] [Practice].
   Practice = Quick Test style, starts directly (no select). */
export function ListHeaderActions({ previewAll, onTogglePreview, onPractice, onFlash, practiceDisabled = false }: {
  previewAll: boolean;
  onTogglePreview: () => void;
  onPractice: () => void;
  onFlash?: () => void;
  practiceDisabled?: boolean;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <button type="button" onClick={onTogglePreview} aria-pressed={previewAll}
        aria-label={previewAll ? "সব Preview বন্ধ করো" : "সব Preview দেখাও"}
        className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-2 text-xs font-bold ${
          previewAll ? "bg-[#38bdf8]/20 text-[#38bdf8]" : "card card-press"}`}>
        {previewAll ? <EyeOff size={13} aria-hidden /> : <Eye size={13} aria-hidden />}
        {previewAll ? "Preview বন্ধ" : "সব Preview"}
      </button>
      {onFlash && (
        <button type="button" onClick={onFlash}
          aria-label="Flashcard শুরু করো"
          className="card card-press flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-2 text-xs font-bold">
          <Layers size={13} className="text-[#a78bfa]" aria-hidden /> Flashcard
        </button>
      )}
      {!practiceDisabled && (
        <button type="button" onClick={onPractice}
          aria-label="Practice শুরু করো"
          className="btn-glow flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-gradient-to-br from-[#7c5cff] to-[#5b8cff] px-3 py-2 text-xs font-extrabold text-white">
          <Zap size={13} aria-hidden /> Practice
        </button>
      )}
    </div>
  );
}

function SaveBtn({ word }: { word: string }) {
  const vocab = ALL_VOCAB_WORDS.find((w) => w.word.toLowerCase() === word.toLowerCase());
  const [saved, setSaved] = useState(() => {
    const p = loadVocabProgress();
    return vocab ? p.bookmarks.includes(vocab.id) : (p.savedWords ?? []).includes(word.toLowerCase());
  });
  return (
    <button type="button" aria-pressed={saved}
      aria-label={saved ? `${word} সেভ করা আছে` : `${word} সেভ করো`}
      onClick={(e) => {
        e.stopPropagation();
        const p = loadVocabProgress();
        saveVocabProgress(vocab
          ? toggleVocabBookmark(p, vocab.id)
          : toggleSavedWord(p, word.toLowerCase()));
        setSaved((v) => !v);
        window.dispatchEvent(new CustomEvent("vocab-progress-changed"));
      }}
      className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${
        saved ? "bg-[#ffb020]/20 text-[#ffb020]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
      {saved ? <BookmarkCheck size={14} aria-hidden /> : <Bookmark size={14} aria-hidden />}
      {saved ? "সেভ করা আছে" : "সেভ করো"}
    </button>
  );
}

const bn = (v: number | string) => String(v).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)] ?? d);

function SynAntList({ values }: { values: string[] }) {
  if (values.length === 0) return <>—</>;
  return (
    <span className="inline-flex flex-col gap-0.5 align-top">
      {values.map((part, i) => {
        const g = VOCAB_GLOSS[part.toLowerCase()];
        const [pos, meaning] = g ? g.split("|") : [undefined, undefined];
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

/* Tiny board code in the corner: DB-19. Multiple boards = only ×N.
   Tap it to see which boards. Never enlarges the question area. */
export function BoardShortcut({ records, className = "" }: {
  records: QBRecord[]; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const uniq = uniqueBoardYears(records);
  if (uniq.length === 0) return null;
  const first = uniq[0] as QBRecord;
  return (
    <span className={`relative inline-flex max-w-full flex-col items-end gap-1 ${className}`}>
      <span role="button" tabIndex={0}
        aria-label={uniq.length > 1 ? `${bn(uniq.length)}টি board-এ এসেছে, কোনগুলো দেখো` : `${boardBn(first.board)} ${bn(first.year)}`}
        aria-expanded={open}
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault(); e.stopPropagation(); setOpen((o) => !o);
          }
        }}
        style={{ minHeight: 0 }} className="display-num shrink-0 cursor-pointer rounded-md border border-[#38bdf8]/40 bg-[#38bdf8]/12 px-1.5 py-px text-[10px] font-extrabold leading-tight tracking-wide text-[#38bdf8]">
        {uniq.length > 1 ? `${boardCode(first)} ×${bn(uniq.length)}` : boardCode(first)}
      </span>
      {open && (
        <span className="absolute right-0 top-full z-30 mt-1 block w-max max-w-[260px] rounded-xl border border-[var(--card-border)] bg-[var(--surface2)] px-2.5 py-1.5 text-right text-[11px] font-bold leading-relaxed text-[var(--text)] shadow-xl">
          {uniq.map((r) => `${boardCode(r)} · ${boardBn(r.board)} ${bn(r.year)}`).join("  ·  ")}
        </span>
      )}
    </span>
  );
}

const glossMeaning = (word: string) => VOCAB_GLOSS[word.toLowerCase()]?.split("|")[1];

/* পারিভাষিক: সব অর্থ comma দিয়ে এক লাইনে, মাঝখানে; নিচে মনে
   রাখার টেকনিক থাকলে। Synonym/Antonym কখনো নয়। */
export const parMeanings = (records: QBRecord[]) =>
  [...new Set(records.filter((r) => r.id >= 2000).map((r) => r.answer.trim().replace(/[,।]+$/, "")))].join(", ");
export function ParMeaningBlock({ word, records }: { word: string; records: QBRecord[] }) {
  const meanings = parMeanings(records);
  const mnemonic = PAR_MNEMONIC[word.toLowerCase()];
  return (
    <div className="text-center">
      {meanings && <p className="break-words text-2xl font-extrabold leading-snug text-[#2ee6a8]">{meanings}</p>}
      {mnemonic && (
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[var(--dim)]">💡 {mnemonic}</p>
      )}
    </div>
  );
}

/* সব Preview = shortcut card: answer + Synonym | Antonym boxes.
   Clear and bright, never faint. ব্যাখ্যা tap = full card. */
export function ShortcutPreview({ m, records, onExplain }: {
  m: MergedWord; records?: QBRecord[]; onExplain: () => void;
}) {
  const recs = records ?? m.records;
  const answers = [...new Map(recs.map((r) => [
    `${r.asked}|${r.answer.toLowerCase()}`, r,
  ])).values()].slice(0, 3);
  const isPar = recs.length > 0 && recs.every((r) => r.id >= 2000);
  const syn = m.synonym.slice(0, 3);
  const ant = m.antonym.slice(0, 3);
  return (
    <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--surface2)]/80 p-3">
      {isPar ? <ParMeaningBlock word={m.word} records={recs} /> : answers.map((r) => (
        <p key={r.id} className="break-words text-[15px] leading-relaxed">
          <span className="font-bold text-[var(--dim)]">{ASKED_BN[r.asked]}: </span>
          <span className="font-extrabold text-[#2ee6a8]">{r.answer}</span>
          {glossMeaning(r.answer) && (
            <span className="font-semibold"> — {glossMeaning(r.answer)}</span>
          )}
          {r.doubtful && (
            <span className="ml-2 rounded-full bg-[#ffb020]/20 px-2 py-0.5 text-[11px] font-bold text-[#ffb020]">সন্দেহজনক</span>
          )}
        </p>
      ))}
      {!answers.every((r) => r.id >= 2000) && (syn.length > 0 || ant.length > 0) && (
        <div className="mt-2 grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-[var(--surface)] px-2.5 py-2">
            <p className="text-[10px] font-extrabold uppercase tracking-wide text-[#a78bfa]">Synonym</p>
            <p className="mt-0.5 break-words text-sm font-bold leading-snug">{syn.join(", ") || "—"}</p>
          </div>
          <div className="rounded-xl bg-[var(--surface)] px-2.5 py-2">
            <p className="text-[10px] font-extrabold uppercase tracking-wide text-[#ff8fa5]">Antonym</p>
            <p className="mt-0.5 break-words text-sm font-bold leading-snug">{ant.join(", ") || "—"}</p>
          </div>
        </div>
      )}
      <div className="mt-2 flex justify-end">
        <button type="button" onClick={onExplain}
          aria-label={`${m.word} শব্দের পুরো ব্যাখ্যা দেখো`}
          className="flex items-center gap-0.5 rounded-full bg-gradient-to-br from-[#7c5cff] to-[#5b8cff] px-3.5 py-1.5 text-xs font-extrabold text-white">
          ব্যাখ্যা <ChevronDown size={13} aria-hidden />
        </button>
      </div>
    </div>
  );
}

export function OccTags({ records }: { records: QBRecord[] }) {
  if (records.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {records.map((r) => (
        <span key={r.id}
          className={`rounded-full px-2 py-1 text-[11px] font-bold leading-tight ${
            r.doubtful
              ? "border border-[#ffb020]/50 bg-[#ffb020]/10 text-[#ffb020]"
              : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
          {boardCode(r)} · {ASKED_BN[r.asked]} → {r.answer}{r.doubtful ? " · সন্দেহজনক" : ""}
        </span>
      ))}
    </div>
  );
}

export function MergedWordDetail({ m, records, hideHead = false, hideTags = false }: {
  m: MergedWord; records?: QBRecord[]; hideHead?: boolean; hideTags?: boolean;
}) {
  const tags = records ?? m.records;
  const speaker = typeof window !== "undefined" && "speechSynthesis" in window && (
    <button type="button" aria-label={`${m.word} উচ্চারণ শোনো`}
      onClick={(e) => {
        e.stopPropagation();
        try {
          const u = new SpeechSynthesisUtterance(m.word);
          u.lang = "en-US"; u.rate = 0.9;
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(u);
        } catch { /* ignore */ }
      }}
      className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--surface2)] text-[#38bdf8]">
      <Volume2 size={17} aria-hidden />
    </button>
  );
  return (
    <div>
      {hideHead ? (
        (m.pos || speaker) && (
          <div className="mb-1 flex items-center justify-between gap-3">
            {m.pos ? (
              <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[11px] font-bold text-[var(--dim)]">{m.pos}</span>
            ) : <span />}
            {speaker}
          </div>
        )
      ) : (
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 break-words">
          <span className="text-lg font-extrabold">{m.word}</span>
          {m.pos && (
            <span className="ml-2 rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[11px] font-bold text-[var(--dim)]">
              {m.pos}
            </span>
          )}
          {m.meaning && <span className="mt-0.5 block font-bold text-[#2ee6a8]">{m.meaning}</span>}
        </p>
        {speaker}
      </div>
      )}
      {tags.length > 0 && tags.every((r) => r.id >= 2000) ? (
        <div className="mt-2"><ParMeaningBlock word={m.word} records={tags} /></div>
      ) : (
      <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <div className="rounded-2xl bg-[var(--surface2)]/70 px-3 py-2">
          <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--dim)]">Synonym</p>
          <div className="mt-0.5 break-words text-sm font-bold"><SynAntList values={m.synonym} /></div>
        </div>
        <div className="rounded-2xl bg-[var(--surface2)]/70 px-3 py-2">
          <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--dim)]">Antonym</p>
          <div className="mt-0.5 break-words text-sm font-bold"><SynAntList values={m.antonym} /></div>
        </div>
      </div>
      )}
      {!hideTags && tags.length > 0 && (
        <div className="mt-3">
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[var(--dim)]">
            Board-এ এসেছে · {bn(tags.length)} বার
          </p>
          <OccTags records={tags} />
        </div>
      )}
      <div className="mt-3"><SaveBtn word={m.word} /></div>
      {m.example && (
        <p className="mt-2.5 rounded-2xl bg-[var(--surface2)]/70 px-3.5 py-2.5 text-sm italic leading-relaxed">
          “{m.example}”
        </p>
      )}
    </div>
  );
}

/* One-word row. সব Preview (forceOpen) = shortcut only (answer +
   synonym + antonym + board shortcut). Tap the row / ব্যাখ্যা = full
   detail of that one word, every board occurrence included. */
export function MergedWordRow({ m, records, showCount = true, forceOpen = false, showTags = false }: {
  m: MergedWord; records?: QBRecord[]; showCount?: boolean; forceOpen?: boolean; showTags?: boolean;
}) {
  const [ownOpen, setOwnOpen] = useState(false);
  const recs = records ?? m.records;
  const count = recs.length;
  return (
    <div className="card overflow-hidden">
      <button type="button" onClick={() => setOwnOpen((o) => !o)} aria-expanded={ownOpen}
        aria-label={`${m.word} বিস্তারিত`}
        className="flex w-full items-center gap-2 p-3.5 text-left">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-bold">{m.word}</span>
          <span className="block truncate text-sm font-medium text-[var(--dim)]">{m.meaning}</span>
        </span>
        {(showTags || showCount) && count > 0 && (
          <span className="shrink-0 self-start"><BoardShortcut records={recs} /></span>
        )}
        <ChevronDown size={18} aria-hidden
          className={`shrink-0 text-[var(--dim)] transition-transform ${ownOpen ? "rotate-180" : ""}`} />
      </button>
      {ownOpen ? (
        <div className="border-t border-[var(--card-border)] px-3.5 py-3">
          <MergedWordDetail m={m} records={records} hideHead />
        </div>
      ) : forceOpen ? (
        <div className="border-t border-[var(--card-border)] px-3.5 py-3">
          <ShortcutPreview m={m} records={records} onExplain={() => setOwnOpen(true)} />
        </div>
      ) : null}
    </div>
  );
}
