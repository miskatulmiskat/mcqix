// Supplementary / Irregular board sets, kept separate from the main
// 839-record board bank (counts never mix). Collected 2026-12-21 from
// public sources; answers cross-checked against standard meanings.
// Sets: HSC 1st Paper irregular 2026 (2025 syllabus, ecotourism passage),
// HSC 1st Paper supplementary 2026 (Buriganga passage), HSC 1st Paper
// supplementary-irregular 2026 (Aristotle passage), HSC 2nd Paper
// irregular 2026 Q8 (mime passage, directions verified, standard answers).
// The HSC 2nd Paper supplementary hospitality set already lives in the
// main bank as "All Boards (Supplementary)" — not duplicated here.
// Doubtful: pangs of death (sources differ: pain of death / gradual
// death), foster (promote / rear both plausible) — badged সন্দেহজনক,
// excluded from Practice/Exam scoring.
import type { QBRecord } from "./qbankData";

const rec = (
  id: number, paper: 1 | 2, board: string, word: string,
  asked: QBRecord["asked"], answer: string, meaning: string,
  syn: string[], ant: string[], options: string[] | null = null,
  doubtful = false,
): QBRecord => ({
  id, year: 2026, paper, board, sub: "", q3: false, word, asked, answer,
  options, meaning, syn, ant, doubtful,
});

export const SUP_RECORDS: QBRecord[] = [
  // HSC 1st Paper irregular 2026 (2025 syllabus)
  rec(1001, 1, "Irregular", "endangered", "meaning", "threatened", "বিপন্ন", ["threatened", "at risk"], ["safe", "protected"]),
  rec(1002, 1, "Irregular", "cultural characteristics", "meaning", "the elements of a society that create its whole experience", "সাংস্কৃতিক বৈশিষ্ট্য", [], []),
  rec(1003, 1, "Irregular", "impoverished", "meaning", "poor", "দরিদ্র", ["poor", "needy"], ["rich", "wealthy"]),
  rec(1004, 1, "Irregular", "biodiversity", "meaning", "variety", "জীববৈচিত্র্য", ["variety", "diversity"], ["uniformity"]),
  rec(1005, 1, "Irregular", "strive", "meaning", "attempt", "চেষ্টা করা", ["attempt", "try", "endeavour"], ["give up", "neglect"]),
  rec(1006, 1, "Irregular", "conservation", "meaning", "preservation", "সংরক্ষণ", ["preservation", "protection"], ["destruction", "waste"]),
  // HSC 1st Paper supplementary 2026 (2026 syllabus)
  rec(1007, 1, "Supplementary", "shape", "meaning", "condition", "অবস্থা", ["condition", "state", "form"], [],
    ["structure", "location", "flow", "condition"]),
  rec(1008, 1, "Supplementary", "pangs of death", "meaning", "pain of death", "মৃত্যুযন্ত্রণা", [], [],
    ["threats of death", "pain of death", "process of death", "gradual death"], true),
  rec(1009, 1, "Supplementary", "tributary", "meaning", "a stream that flows into a larger river", "উপনদী", [], [],
    ["a stream that flows into a larger river", "a source of a river", "an ending point of a river", "a very large river"]),
  // HSC 1st Paper supplementary-irregular 2026 (2025 syllabus)
  rec(1010, 1, "Supplementary (Irregular)", "instinct", "meaning", "nature", "সহজাত প্রবৃত্তি", ["nature", "intuition"], [],
    ["environment", "nature", "training", "partnership"]),
  rec(1011, 1, "Supplementary (Irregular)", "inspire", "meaning", "encourage", "অনুপ্রাণিত করা", ["encourage", "motivate"], ["discourage", "deter"],
    ["enjoy", "spiral", "affect", "encourage"]),
  rec(1012, 1, "Supplementary (Irregular)", "familial", "meaning", "related to family", "পারিবারিক", ["related to family"], []),
  rec(1013, 1, "Supplementary (Irregular)", "close", "meaning", "near", "ঘনিষ্ঠ / কাছের", ["near", "intimate"], ["distant", "far"]),
  rec(1014, 1, "Supplementary (Irregular)", "foster", "meaning", "promote", "লালন করা / এগিয়ে নেওয়া", ["promote", "rear", "nurture"], ["abolish", "neglect"],
    ["promote", "aspire", "rear", "abolish"], true),
  rec(1015, 1, "Supplementary (Irregular)", "quite often", "meaning", "frequently", "প্রায়ই", ["frequently", "often"], ["rarely", "seldom"]),
  // HSC 2nd Paper irregular 2026, Q8 (directions verified, standard answers)
  rec(1016, 2, "Irregular", "primitive", "synonym", "ancient", "আদিম", ["ancient", "early", "primeval"], ["modern", "advanced"]),
  rec(1017, 2, "Irregular", "gestures", "synonym", "movements", "অঙ্গভঙ্গি", ["movements", "signs", "signals"], []),
  rec(1018, 2, "Irregular", "began", "synonym", "started", "শুরু করল", ["started", "commenced"], ["ended", "finished"]),
  rec(1019, 2, "Irregular", "silent", "antonym", "noisy", "নীরব", ["quiet", "still"], ["noisy", "loud"]),
  rec(1020, 2, "Irregular", "primary", "antonym", "secondary", "প্রাথমিক / প্রধান", ["main", "chief"], ["secondary", "minor"]),
  rec(1021, 2, "Irregular", "means", "synonym", "method", "উপায় / মাধ্যম", ["method", "way"], []),
  rec(1022, 2, "Irregular", "completely", "antonym", "partially", "সম্পূর্ণভাবে", ["totally", "entirely"], ["partially", "partly"]),
  rec(1023, 2, "Irregular", "disappear", "antonym", "appear", "অদৃশ্য হওয়া", ["vanish", "fade"], ["appear", "emerge"]),
  rec(1024, 2, "Irregular", "evolved", "synonym", "developed", "বিবর্তিত হলো", ["developed", "progressed"], ["regressed"]),
  rec(1025, 2, "Irregular", "entertain", "antonym", "bore", "বিনোদন দেওয়া", ["amuse", "delight"], ["bore", "tire"]),
  rec(1026, 2, "Irregular", "touched", "synonym", "moved", "মর্মস্পর্শী / ছুঁয়ে গেল", ["moved", "affected"], ["unaffected"]),
  rec(1027, 2, "Irregular", "devoted", "antonym", "disloyal", "নিবেদিতপ্রাণ", ["dedicated", "loyal"], ["disloyal", "indifferent"]),
  rec(1028, 2, "Irregular", "fascinated", "antonym", "bored", "মুগ্ধ", ["charmed", "captivated"], ["bored", "uninterested"]),
  rec(1029, 2, "Irregular", "award", "synonym", "prize", "পুরস্কার", ["prize", "reward"], ["punishment", "penalty"]),
];
