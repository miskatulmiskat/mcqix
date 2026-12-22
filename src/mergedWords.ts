// Merged word index: ONE entry per word across Vocabulary (956 entries)
// and Question Bank (839 board records, 2018–2026). Every board
// occurrence becomes a small tag inside the one card — the same word
// never repeats as separate cards anywhere.
import { ALL_VOCAB_WORDS, type VocabWord } from "./vocabData";
import { QB_RECORDS, type QBRecord } from "./qbankData";
import { PAR_RECORDS } from "./parivashikData";
import { VOCAB_GLOSS } from "./vocabGloss";

export type MergedWord = {
  key: string;
  word: string;
  vocab?: VocabWord;
  vocabIds: number[];
  records: QBRecord[];
  meaning: string;
  pos: string;
  synonym: string[];
  antonym: string[];
  example: string;
};

const bn = (v: number | string) => String(v).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)] ?? d);

export const BOARD_BN: Record<string, string> = {
  Dhaka: "ঢাকা বোর্ড", Rajshahi: "রাজশাহী বোর্ড", Cumilla: "কুমিল্লা বোর্ড",
  Chattogram: "চট্টগ্রাম বোর্ড", Jashore: "যশোর বোর্ড", Sylhet: "সিলেট বোর্ড",
  Barishal: "বরিশাল বোর্ড", Dinajpur: "দিনাজপুর বোর্ড", Mymensingh: "ময়মনসিংহ বোর্ড",
  Madrasa: "মাদ্রাসা বোর্ড", "All Boards": "সকল বোর্ড",
  "All Boards (Supplementary)": "সকল বোর্ড (সম্পূরক)",
  Irregular: "Irregular", Supplementary: "Supplementary",
  "Supplementary (Irregular)": "Supplementary (Irregular)",
  "Madrasa (Postponed)": "মাদ্রাসা বোর্ড (স্থগিত)",
};
export const boardBn = (b: string) => BOARD_BN[b] ?? b;

export function occItemLabel(r: QBRecord): string {
  if (r.id >= 2000) return "বাংলা ২য়";
  if (r.paper === 1) return r.q3 ? "1st · Q3" : "1st · Q1";
  const item = r.year >= 2023 && r.year <= 2025 ? 8 : 11;
  return `2nd · Item ${bn(item)}`;
}
export const ASKED_BN: Record<QBRecord["asked"], string> = {
  synonym: "Synonym", antonym: "Antonym", meaning: "অর্থ",
  similar: "Similar", unknown: "Syn/Ant",
};
export const occTag = (r: QBRecord) =>
  `${boardBn(r.board)} ${bn(r.year)} · ${occItemLabel(r)} · ${ASKED_BN[r.asked]} → ${r.answer}`;

/* Board code, tiny in the corner: Dhaka = DB-19, Dinajpur = DNJ-20.
   Multiple boards = only ×N in that spot; tap shows which boards. */
export const BOARD_CODE: Record<string, string> = {
  Dhaka: "DB", Rajshahi: "RB", Cumilla: "CumB", Chattogram: "ChB",
  Jashore: "JB", Sylhet: "SB", Barishal: "BB", Dinajpur: "DNJ",
  Mymensingh: "MyB", Madrasa: "MB", "All Boards": "ALL",
  "All Boards (Supplementary)": "SUP", Irregular: "IRR",
  Supplementary: "SUP", "Supplementary (Irregular)": "SIR",
  "Madrasa (Postponed)": "MB",
};
export const boardCode = (r: QBRecord) =>
  `${BOARD_CODE[r.board] ?? r.board}-${String(r.year).slice(2)}`;

/* Unique board-year occurrences, oldest first (আগে এসেছে আগে). */
export function uniqueBoardYears(records: QBRecord[]): QBRecord[] {
  const seen = new Set<string>();
  const out: QBRecord[] = [];
  for (const r of [...records].sort((a, b) => a.year - b.year)) {
    const k = `${r.board}|${r.year}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(r);
  }
  return out;
}

function glossOf(word: string): { pos?: string; meaning?: string } {
  const g = VOCAB_GLOSS[word.toLowerCase()];
  if (!g) return {};
  const [pos, meaning] = g.split("|");
  return { pos, meaning };
}
const splitList = (s: string) => s.split(",").map((t) => t.trim()).filter(Boolean);
function mergeList(base: string[], add: string[]): string[] {
  const seen = new Set(base.map((x) => x.toLowerCase()));
  const out = [...base];
  for (const a of add) {
    const k = a.trim().toLowerCase();
    if (a.trim() && !seen.has(k)) { seen.add(k); out.push(a.trim()); }
  }
  return out.slice(0, 6);
}

function buildMerged(): MergedWord[] {
  const map = new Map<string, MergedWord>();
  for (const w of ALL_VOCAB_WORDS) {
    const k = w.word.toLowerCase();
    const cur = map.get(k);
    if (cur) { cur.vocabIds.push(w.id); continue; }
    map.set(k, {
      key: k, word: w.word, vocab: w, vocabIds: [w.id], records: [],
      meaning: w.meaning, pos: w.pos,
      synonym: splitList(w.synonym), antonym: splitList(w.antonym),
      example: w.example,
    });
  }
  for (const r of [...QB_RECORDS, ...PAR_RECORDS]) {
    const k = r.word.toLowerCase();
    let cur = map.get(k);
    if (!cur) {
      const g = glossOf(r.word);
      cur = {
        key: k, word: r.word, vocabIds: [], records: [],
        meaning: r.meaning ?? g.meaning ?? "",
        pos: g.pos ?? "", synonym: [], antonym: [], example: "",
      };
      map.set(k, cur);
    }
    cur.records.push(r);
    if (!cur.meaning && r.meaning) cur.meaning = r.meaning;
    cur.synonym = mergeList(cur.synonym, [
      ...r.syn, ...(r.asked === "synonym" || r.asked === "similar" ? [r.answer] : []),
    ]);
    cur.antonym = mergeList(cur.antonym, [
      ...r.ant, ...(r.asked === "antonym" ? [r.answer] : []),
    ]);
  }
  for (const m of map.values()) {
    m.records.sort((a, b) => a.year - b.year || a.paper - b.paper);
    if (!m.meaning) {
      const g = glossOf(m.word);
      if (g.meaning) m.meaning = g.meaning;
      if (!m.pos && g.pos) m.pos = g.pos;
    }
  }
  return [...map.values()];
}

export const MERGED_WORDS: MergedWord[] = buildMerged();
export const MERGED_BY_KEY = new Map(MERGED_WORDS.map((m) => [m.key, m]));
export const mergedOf = (word: string) => MERGED_BY_KEY.get(word.toLowerCase());
export const QB_MERGED_WORDS = MERGED_WORDS.filter((m) => m.records.length > 0);
