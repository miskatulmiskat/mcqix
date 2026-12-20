import { memo, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
Bell, BellRing, BookOpen, Bookmark, BookmarkCheck, Brain, CalendarDays, Camera, Check,
ChevronDown, ChevronLeft, ChevronRight, CircuitBoard, Clock, Code2, Download, Eye, EyeOff, Facebook, Flame, Globe, Instagram,
Flag, GraduationCap, Home, Layers, Library, Maximize, Minus, Moon, Pencil, Play, Plus, RotateCcw, Search,
Settings as SettingsIcon, Shuffle, Sun, Mail, MessageCircle,
Shapes, Sparkles, Target, Terminal, Timer, Trash2, Trophy, User, WifiOff,
Highlighter, LayoutGrid, Undo2,
X, Zap
} from "lucide-react";
import { api } from "./api";
import {
bankCachedAt, bankCachedLength, downloadBank, flushOutbox, idbGet, idbSet, loadCachedBank,
localBankIndex, localExam, localSet, markOfflineReady, queueOutbox, readOfflineReady, readOutbox,
type BankIndex, type HomeData, type Question,
} from "./offline";
import { C_EXAMPLES } from "./cExamples";
import developerPhoto from "./assets/developer.jpg";
import mcqixLogo from "./assets/mcqix-logo.png";
import { signInWithGoogle, supabaseConfigured, currentSupabaseEmail } from "./supabase";
import studyCrackerLogo from "./assets/study-cracker-logo.jpg";
import { BOOK_PAGES, BOOK_LANDSCAPE_PAGES } from "./bookPages";

type Tab = "home" | "exam" | "playground" | "profile";
type Tool = "html" | "gate" | "c";
type View =
  | { name: "tab" }
  | { name: "set"; title: string; kind: "board" | "college" | "chapter" | "search" | "bookmarks" | "wrong" | "important"; source?: string; year?: number; chapter?: number; query?: string }
  | { name: "exam"; title: string; scopeLabel: string; minutes: number; mode?: "exam" | "quick"; retryQuestions?: Question[]; fetchArgs: Parameters<typeof api.getExamQuestions>[0] }
  | { name: "bank"; mode?: "year" | "college" | "chapter" }
  | { name: "tool"; tool: Tool }
  | { name: "book" }
  | { name: "revision" }
  | { name: "notifications" }
  | { name: "streak" }
  | { name: "settings" }
  | { name: "developer" }
  | { name: "signin" };

/* Android/browser BACK handling: full-screen overlays (exam dialogs,
   book grid/jump) register an interceptor; if it returns true the back
   press is consumed by closing the overlay instead of leaving the page. */
const backInterceptors: Array<() => boolean> = [];
function registerBackInterceptor(fn: () => boolean): () => void {
  backInterceptors.push(fn);
  return () => {
    const i = backInterceptors.indexOf(fn);
    if (i >= 0) backInterceptors.splice(i, 1);
  };
}

// Subject layer: today only ICT is live. Adding a subject later = add an
// entry here + its question bank rows tagged with that subject id; screens
// read name/chapters from this config instead of hard-coding ICT.
const SUBJECTS = [
  { id: "ict", name: "ICT", fullName: "তথ্য ও যোগাযোগ প্রযুক্তি", tagline: "HSC ICT প্রস্তুতি", live: true },
] as const;
const ACTIVE_SUBJECT = SUBJECTS[0];

// App branding (renamed 2026-12-20; internal storage keys keep the old
// "ict-kaj-*" names so saved progress/settings survive the rename).
const APP_NAME = "MCQix – HSC Prep App";
const APP_TAGLINE = "Learn & Practice";

// MCQix logo: a "Q" ring with a mint checkmark inside and the Q tail —
// MCQ + correct-answer motif, in the app's violet→cyan gradient.
function LogoMark({ size = 44 }: { size?: number }) {
  return (
    <img src={mcqixLogo} alt="MCQix লোগো" width={size} height={size}
      className="shrink-0 rounded-[22%] object-cover drop-shadow-[0_6px_16px_rgba(124,92,255,0.35)]"
      style={{ width: size, height: size }} />
  );
}

const CHAPTERS = [
  { n: 1, name: "বিশ্ব ও বাংলাদেশ প্রেক্ষিত", color: "#38bdf8" },
  { n: 2, name: "কমিউনিকেশন সিস্টেম ও নেটওয়ার্কিং", color: "#a78bfa" },
  { n: 3, name: "সংখ্যা পদ্ধতি ও ডিজিটাল ডিভাইস", color: "#f472b6" },
  { n: 4, name: "ওয়েব ডিজাইন পরিচিতি ও HTML", color: "#34d399" },
  { n: 5, name: "প্রোগ্রামিং ভাষা", color: "#fbbf24" },
  { n: 6, name: "ডেটাবেজ ম্যানেজমেন্ট সিস্টেম", color: "#fb7185" },
];
const OPT = ["ক", "খ", "গ", "ঘ"];

// Compact source codes for recurring questions: DB-25 = ঢাকা বোর্ড ২০২৫.
const SOURCE_CODES: Record<string, string> = {
  "ঢাকা বোর্ড": "DB", "রাজশাহী বোর্ড": "RB", "কুমিল্লা বোর্ড": "CB",
  "চট্টগ্রাম বোর্ড": "ChB", "যশোর বোর্ড": "JB", "সিলেট বোর্ড": "SB",
  "বরিশাল বোর্ড": "BB", "দিনাজপুর বোর্ড": "DinB", "ময়মনসিংহ বোর্ড": "MyB",
  "মাদ্রাসা বোর্ড": "MdB", "সকল বোর্ড (অভিন্ন)": "সব বোর্ড",
  "নটরডেম কলেজ": "NDC", "হলি ক্রস কলেজ": "HCC", "ঢাকা কলেজ": "DC",
  "ঢাকা সিটি কলেজ": "DCC", "রাজউক উত্তরা মডেল কলেজ": "RUMC",
  "আদমজী ক্যান্টনমেন্ট কলেজ": "ACC", "ভিকারুননিসা নূন স্কুল অ্যান্ড কলেজ": "VNSC",
  "চট্টগ্রাম কলেজ": "ChC", "সরকারি আজিজুল হক কলেজ, বগুড়া": "AHC",
  "এমসি কলেজ, সিলেট": "MCC", "নিউ গভঃ ডিগ্রী কলেজ, রাজশাহী": "NGDC",
};
function sourceCode(src: { source: string; year: number }): string {
  const code = SOURCE_CODES[src.source] ?? src.source;
  return `${code}-${bn(String(src.year).slice(2))}`;
}

const SourceChips = memo(function SourceChips({ q }: { q: Question }) {
  const [expanded, setExpanded] = useState(false);
  if (!q.sources || q.sources.length === 0) {
    return (
      <>
        <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 font-semibold text-[var(--dim)]">{q.label}</span>
        {q.occ > 1 && <span className="rounded-full bg-[#ff5c7a]/15 px-2 py-0.5 font-bold text-[#ff8fa5]">×{bn(q.occ)}</span>}
      </>
    );
  }
  const shown = expanded ? q.sources : q.sources.slice(0, 3);
  const extra = q.sources.length - shown.length;
  return (
    <>
      <span className="rounded-full bg-[#ff5c7a] px-2 py-0.5 font-bold text-white" aria-label={`মোট ${bn(q.occ)} বার এসেছে`}>×{bn(q.occ)}</span>
      {shown.map((src, i) => (
        <span key={i} title={`${src.source} ${bn(src.year)}`}
          className={`rounded-full px-2 py-0.5 font-bold ${src.kind === "board" ? "bg-[var(--accent)]/20 text-[#c4b5fd]" : "bg-[#38bdf8]/15 text-[#7dd3fc]"}`}>
          {expanded ? `${src.source} ${bn(src.year)}` : sourceCode(src)}
        </span>
      ))}
      {extra > 0 && (
        <button type="button" onClick={() => setExpanded(true)}
          aria-label={`আরো ${bn(extra)}টি সোর্স দেখো`}
          className="rounded-full bg-[var(--surface2)] px-2 py-0.5 font-bold text-[var(--dim)]">
          +{bn(extra)}
        </button>
      )}
      {expanded && q.sources.length > 3 && (
        <button type="button" onClick={() => setExpanded(false)}
          className="rounded-full bg-[var(--surface2)] px-2 py-0.5 font-bold text-[var(--dim)]">
          কম দেখাও
        </button>
      )}
    </>
  );
});
const bn = (v: number | string) => String(v).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)] ?? d);

// Branded skeleton loading state (shimmer blocks + label) so a slow load
// never looks like a blank/broken page.
function LoadingSkeleton({ label = "লোড হচ্ছে…" }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-3 py-2">
      <div className="skeleton h-28" aria-hidden />
      <div className="skeleton h-16" aria-hidden />
      <div className="grid grid-cols-2 gap-3" aria-hidden>
        <div className="skeleton h-24" />
        <div className="skeleton h-24" />
      </div>
      <p className="pt-1 text-center text-sm font-semibold text-[var(--dim)]">{label}</p>
    </div>
  );
}
const chapterColor = (c: number) => CHAPTERS[c - 1]?.color ?? "#7c5cff";
const todayKey = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });

function rolledExamDate(dateStr = "2027-01-05"): Date {
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Dhaka" }));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [y = 2027, m = 1, d = 5] = dateStr.split("-").map(Number);
  let exam = new Date(y, (m || 1) - 1, d || 1);
  // Date already passed -> roll to the same date next year (next batch),
  // so the countdown never sits on "পরীক্ষার দিন এসে গেছে" forever.
  while (exam.getTime() < today.getTime()) {
    exam = new Date(exam.getFullYear() + 1, exam.getMonth(), exam.getDate());
  }
  return exam;
}
function daysToExam(dateStr = "2027-01-05") {
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Dhaka" }));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.ceil((rolledExamDate(dateStr).getTime() - today.getTime()) / 86400000));
}
function formatBnDate(dateStr: string): string {
  const rolled = rolledExamDate(dateStr);
  const y = rolled.getFullYear(); const m = rolled.getMonth() + 1; const d = rolled.getDate();
  const months = ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"];
  return `${bn(d || 1)} ${months[(m || 1) - 1] ?? ""} ${bn(y)}`;
}

/* ---------------- settings (reminder etc.) ---------------- */
interface Settings {
  name: string;
  reminderEnabled: boolean;
  reminderTime: string;
  lastNotified: string;
  dismissedDate: string;
  examName: string;
  examDate: string;
  batch: string;
  classLevel: string;
  theme: "dark" | "light";
  photo: string;
  welcomeSeen: boolean;
  email: string;
  bio: string;
  // First-entry login/guest choice: "" = not chosen yet (gate shows),
  // "guest" / "email" = chosen, everything unlocked, never nag again.
  authChoice: "" | "guest" | "email";
}
const SETTINGS_KEY = "ict-kaj-settings";
function loadSettings(): Settings {
  const fallback: Settings = {
    name: "", reminderEnabled: true, reminderTime: "20:00", lastNotified: "", dismissedDate: "",
    examName: "HSC ICT পরীক্ষা", examDate: "2027-01-05", batch: "2027", classLevel: "দ্বাদশ",
    theme: "dark", photo: "", welcomeSeen: false, email: "", bio: "", authChoice: "",
  };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return raw ? { ...fallback, ...(JSON.parse(raw) as Partial<Settings>) } : fallback;
  } catch {
    return fallback;
  }
}
function saveSettings(s: Settings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

/* ---------------- data fetching with offline fallback ---------------- */
// Fold not-yet-synced offline activity into the cached home stats so
// streak / today count / totals stay truthful while offline.
function overlayOutbox(d: HomeData, bank: Question[] | null): HomeData {
  const items = readOutbox();
  if (items.length === 0) return d;
  const out: HomeData = {
    ...d,
    bookmarkIds: [...d.bookmarkIds],
    chapterStats: d.chapterStats.map((c) => ({ ...c })),
    practiceDays: d.practiceDays.map((x) => ({ ...x })),
    mocks: [...d.mocks],
  };
  const chapterOf = new Map((bank ?? []).map((q) => [q.id, q.chapter]));
  for (const item of items) {
    if (item.type === "attempt") {
      out.practiced++;
      out.todayCount++;
      if (item.correct) out.practiceCorrect++;
      const st = out.chapterStats.find((c) => c.chapter === chapterOf.get(item.questionId));
      if (st) { st.attempted++; if (item.correct) st.correct++; }
    } else if (item.type === "bookmark") {
      out.bookmarkIds = item.bookmarked
        ? [item.questionId, ...out.bookmarkIds.filter((id) => id !== item.questionId)]
        : out.bookmarkIds.filter((id) => id !== item.questionId);
    } else {
      out.mockCount++;
      const pct = item.total > 0 ? Math.round((item.correct / item.total) * 100) : 0;
      out.mockBestPct = Math.max(out.mockBestPct, pct);
      out.mocks = [{
        id: -out.mocks.length - 1, scope: item.scope, total: item.total,
        correct: item.correct, seconds: item.seconds, created_at: new Date().toISOString(),
      }, ...out.mocks].slice(0, 8);
    }
  }
  out.bookmarkCount = out.bookmarkIds.length;
  if (out.todayCount > 0 && d.todayCount === 0) out.streak = d.streak + 1;
  const today = todayKey();
  const dayRow = out.practiceDays.find((x) => x.date === today);
  const todayAttempts = items.filter((i) => i.type === "attempt").length;
  if (todayAttempts > 0) {
    if (dayRow) dayRow.count += todayAttempts;
    else out.practiceDays.push({ date: today, count: todayAttempts });
  }
  return out;
}

async function fetchHome(): Promise<HomeData> {
  try {
    const data = await api.getHome({});
    void idbSet("home", data);
    return data;
  } catch (e) {
    const cached = await idbGet<HomeData>("home");
    if (cached) return overlayOutbox(cached, await loadCachedBank());
    throw e;
  }
}
function useHome() {
  return useQuery({ queryKey: ["home"], queryFn: fetchHome, staleTime: 60_000 });
}

async function fetchBankIndex(): Promise<BankIndex> {
  try {
    const data = await api.getBankIndex({});
    void idbSet("bank-index", data);
    return data;
  } catch (e) {
    const cached = await idbGet<BankIndex>("bank-index");
    if (cached) return cached;
    const bank = await loadCachedBank();
    if (bank) return localBankIndex(bank);
    throw e;
  }
}

type SetViewT = Extract<View, { name: "set" }>;
async function fetchSet(view: SetViewT, limit: number, chapters?: number[]): Promise<{ questions: Question[]; total: number }> {
  try {
    if (view.kind === "bookmarks") {
      const r = await api.listBookmarks({});
      void idbSet("bookmarks", r.questions);
      return { questions: r.questions, total: r.questions.length };
    }
    if (view.kind === "wrong") {
      const r = await api.getWrongList({});
      void idbSet("wrong", r.questions);
      return { questions: r.questions, total: r.questions.length };
    }
    if (view.kind === "important") {
      const r = await api.getExamQuestions({ scope: "important", count: 100, chapters });
      return { questions: r.questions, total: r.questions.length };
    }
    const r = await api.getQuestions({
      kind: view.kind, source: view.source, year: view.year,
      chapter: view.chapter, query: view.query, limit, offset: 0,
    });
    return r;
  } catch (e) {
    const bank = await loadCachedBank();
    if (!bank) throw e;
    if (view.kind === "wrong") {
      const cached = (await idbGet<Question[]>("wrong")) ?? [];
      // Apply offline answers on top of the cached notebook: new
      // mistakes appear, corrected ones leave — even before sync.
      const byId = new Map(bank.map((q) => [q.id, q]));
      let ids = cached.map((q) => q.id);
      for (const item of readOutbox()) {
        if (item.type !== "attempt") continue;
        ids = ids.filter((id) => id !== item.questionId);
        if (!item.correct) ids.unshift(item.questionId);
      }
      const questions = ids.flatMap((id) => { const q = byId.get(id); return q ? [q] : []; });
      return { questions, total: questions.length };
    }
    const home = await idbGet<HomeData>("home");
    const ids = new Set(home?.bookmarkIds ?? []);
    for (const item of readOutbox()) {
      if (item.type === "bookmark") {
        if (item.bookmarked) ids.add(item.questionId); else ids.delete(item.questionId);
      }
    }
    const local = localSet(bank, { ...view, chapters }, [...ids]);
    const isSpecial = view.kind === "bookmarks" || view.kind === "important";
    return {
      questions: isSpecial ? local.questions : local.questions.slice(0, limit),
      total: local.total,
    };
  }
}

async function fetchExam(args: Parameters<typeof api.getExamQuestions>[0]): Promise<{ questions: Question[] }> {
  try {
    return await api.getExamQuestions(args);
  } catch (e) {
    const bank = await loadCachedBank();
    if (!bank) throw e;
    return { questions: localExam(bank, args) };
  }
}

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  return online;
}

/* Tab views are memoised + kept alive once visited: switching sections
   is then a show/hide, not a full unmount/remount + refetch. */
const HomeViewM = memo(HomeView);
const ExamViewM = memo(ExamView);
const PlaygroundViewM = memo(PlaygroundView);
const ProfileViewM = memo(ProfileView);

/* True while the on-screen keyboard is open. With
   interactive-widget=resizes-visual the layout viewport does not shrink,
   so compare visualViewport height against the tallest seen height. */
function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    let maxH = vv.height;
    const onResize = () => {
      maxH = Math.max(maxH, vv.height);
      setOpen(maxH - vv.height > 120);
    };
    vv.addEventListener("resize", onResize);
    return () => vv.removeEventListener("resize", onResize);
  }, []);
  return open;
}

/* ---------------- App shell ---------------- */
export function App() {
  const [tab, setTab] = useState<Tab>("home");
  const [examMode, setExamMode] = useState<"mock" | "quick">("mock");
  const [view, setView] = useState<View>({ name: "tab" });
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [reminderDue, setReminderDue] = useState(false);
  const online = useOnline();
  const keyboardOpen = useKeyboardOpen();
  const queryClient = useQueryClient();
  const home = useHome();
  // Tabs mounted once stay mounted (hidden) for instant switching.
  const [visited, setVisited] = useState<ReadonlySet<Tab>>(() => new Set<Tab>(["home"]));

  /* ---- Navigation history stack (Android/browser BACK) ----
     Every tab switch and sub-page pushes a real history entry, so BACK
     walks back page by page (book/exam/set/profile sub-pages first,
     then the previous tab) and only exits the app from the Home root.
     Entries live in memory (views can carry retry question objects);
     the browser history state only carries the stack index. */
  type NavEntry = { tab: Tab; view: View; examMode: "mock" | "quick"; scroll: number };
  const navStack = useRef<NavEntry[]>([{ tab: "home", view: { name: "tab" }, examMode: "mock", scroll: 0 }]);
  const navIndex = useRef(0);
  const [navTick, setNavTick] = useState(0);
  const [navDir, setNavDir] = useState<"fwd" | "back">("fwd");

  const applyEntry = useCallback((e: NavEntry, restoreScroll: boolean) => {
    setVisited((v) => (v.has(e.tab) ? v : new Set(v).add(e.tab)));
    setTab(e.tab); setView(e.view); setExamMode(e.examMode);
    setNavTick((n) => n + 1);
    const y = restoreScroll ? e.scroll : 0;
    requestAnimationFrame(() => window.scrollTo(0, y));
    if (y > 0) window.setTimeout(() => window.scrollTo(0, y), 80);
  }, []);

  const navigate = useCallback((entry: Omit<NavEntry, "scroll">, replace = false) => {
    const cur = navStack.current[navIndex.current] as NavEntry;
    const same = cur.tab === entry.tab && cur.examMode === entry.examMode
      && JSON.stringify(cur.view) === JSON.stringify(entry.view);
    if (same && !replace) { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    cur.scroll = window.scrollY;
    if (replace) {
      navStack.current[navIndex.current] = { ...entry, scroll: 0 };
    } else {
      navStack.current = navStack.current.slice(0, navIndex.current + 1);
      navStack.current.push({ ...entry, scroll: 0 });
      navIndex.current += 1;
      try { window.history.pushState({ mcqix: navIndex.current }, ""); } catch { /* history unavailable */ }
    }
    setNavDir("fwd");
    applyEntry(navStack.current[navIndex.current] as NavEntry, false);
  }, [applyEntry]);

  const go = useCallback((t: Tab) => {
    const cur = navStack.current[navIndex.current] as NavEntry;
    navigate({ tab: t, view: { name: "tab" }, examMode: cur.examMode });
  }, [navigate]);
  const goExam = useCallback((mode: "mock" | "quick") => {
    navigate({ tab: "exam", view: { name: "tab" }, examMode: mode });
  }, [navigate]);
  const open = useCallback((v: View) => {
    const cur = navStack.current[navIndex.current] as NavEntry;
    // Retry-wrong replaces the finished exam entry, so BACK from the
    // retry goes to the page before the exam, not a restarted exam.
    const replace = cur.view.name === "exam" && v.name === "exam" && !!v.retryQuestions;
    navigate({ tab: cur.tab, view: v, examMode: cur.examMode }, replace);
  }, [navigate]);
  const goBack = useCallback(() => {
    if (navIndex.current > 0) window.history.back();
    else navigate({ tab: "home", view: { name: "tab" }, examMode: "mock" });
  }, [navigate]);

  useEffect(() => {
    try { window.history.replaceState({ mcqix: 0 }, ""); } catch { /* ignore */ }
    const onPop = (e: PopStateEvent) => {
      // Overlay first: exam leave/submit dialog, book grid/jump sheet.
      for (let i = backInterceptors.length - 1; i >= 0; i--) {
        if ((backInterceptors[i] as () => boolean)()) {
          try { window.history.pushState({ mcqix: navIndex.current }, ""); } catch { /* ignore */ }
          return;
        }
      }
      const raw = (e.state as { mcqix?: unknown } | null)?.mcqix;
      const idx = typeof raw === "number"
        ? Math.min(Math.max(raw, 0), navStack.current.length - 1)
        : Math.max(0, navIndex.current - 1);
      setNavDir(idx < navIndex.current ? "back" : "fwd");
      navIndex.current = idx;
      applyEntry(navStack.current[idx] as NavEntry, true);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [applyEntry]);
  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  // Idle-prefetch the other tabs after first paint so the first tap on
  // Exam/Playground/Profile is already instant.
  useEffect(() => {
    const showAll = () => setVisited(new Set<Tab>(["home", "exam", "playground", "profile"]));
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(showAll, { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(showAll, 2500);
    return () => window.clearTimeout(id);
  }, []);

  // Keep the focused field visible above the keyboard without the whole
  // layout jumping: scroll only the field into the visual viewport.
  useEffect(() => {
    const onFocus = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el || !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      const type = (el as HTMLInputElement).type;
      if (["file", "checkbox", "radio", "date", "time"].includes(type)) return;
      window.setTimeout(() => {
        el.scrollIntoView({ block: "center", behavior: "smooth" });
      }, 280);
    };
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    document.querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", settings.theme === "light" ? "#eef1fc" : "#070a16");
    document.querySelector('meta[name="color-scheme"]')
      ?.setAttribute("content", settings.theme);
  }, [settings.theme]);

  // Supabase Google login return: if configured and a session exists,
  // adopt its email as the account (guest mode never depends on this).
  useEffect(() => {
    if (!supabaseConfigured()) return;
    void currentSupabaseEmail().then((email) => {
      if (email) updateSettings({ email, authChoice: "email" });
    }).catch(() => { /* guest/local mode continues */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // First load: cache the whole question bank for offline practice and
  // flush anything queued while offline.
  useEffect(() => {
    void flushOutbox().then((sent) => {
      if (sent > 0) void queryClient.invalidateQueries({ queryKey: ["home"] });
    });
    // Bank caching is background work: never compete with first paint.
    const t = window.setTimeout(() => { void downloadBank(); }, 3000);
    return () => window.clearTimeout(t);
  }, [queryClient]);

  useEffect(() => {
    if (!online) return;
    void flushOutbox().then((sent) => {
      if (sent > 0) void queryClient.invalidateQueries({ queryKey: ["home"] });
    });
  }, [online, queryClient]);

  // If the question bank changed on the server, refresh the offline
  // copy automatically (otherwise it would stay stale forever).
  const homeTotal = home.data?.total;
  useEffect(() => {
    if (!online || !homeTotal) return;
    void (async () => {
      const cachedLen = await bankCachedLength();
      if (cachedLen !== null && cachedLen !== homeTotal) void downloadBank(true);
    })();
  }, [online, homeTotal]);

  // Daily practice reminder: in-app banner + browser notification (when
  // permission is granted and the app/browser is open).
  useEffect(() => {
    const check = () => {
      if (!settings.reminderEnabled) { setReminderDue(false); return; }
      const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Dhaka" }));
      const [hh = 20, mm = 0] = settings.reminderTime.split(":").map(Number);
      const due = now.getHours() * 60 + now.getMinutes() >= hh * 60 + mm;
      const practicedToday = (home.data?.todayCount ?? 0) > 0;
      const show = due && !practicedToday && settings.dismissedDate !== todayKey();
      setReminderDue(show);
      if (show && settings.lastNotified !== todayKey() && "Notification" in window && Notification.permission === "granted") {
        try {
          new Notification("MCQix — আজকের প্র্যাকটিস বাকি!", {
            body: "ডেইলি চ্যালেঞ্জ দিয়ে শুরু করো।",
          });
        } catch { /* notification unsupported in this shell */ }
        updateSettings({ lastNotified: todayKey() });
      }
    };
    check();
    const t = setInterval(check, 60000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.reminderEnabled, settings.reminderTime, settings.dismissedDate, settings.lastNotified, home.data?.todayCount]);

  // Leaderboard deleted for now (user, 2026-12-20 — will return later).
  // XP/score data stays in getHome; design notes in DATA-PLAN.md.
  const navItems = [
    ["home", "Home", Home],
    ["exam", "Exam", Target],
    ["playground", "Playground", Shapes],
    ["profile", "Profile", User],
  ] as const;

  return (
    <div className="min-h-screen text-[var(--text)]">
      {/* Book reader is a true full-screen overlay: rendered outside the
          animated view wrapper so its fixed positioning fills the screen. */}
      {view.name === "book" && <BookView back={goBack} />}
      {/* First entry: login-or-guest gate. Existing profiles (name, photo
          or email already set) count as choice made and skip it. */}
      {!settings.authChoice && !settings.email && !settings.name && !settings.photo && (
        <AuthGate updateSettings={updateSettings} />
      )}
      <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-30 h-[env(safe-area-inset-top)] bg-[var(--bg)]" />
      {view.name === "tab" && tab === "home" && (
      <header className="glass sticky top-0 z-20 border-b border-[var(--card-border)] pt-safe">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
          <LogoMark size={44} />
          <div className="min-w-0">
            <p className="font-display truncate text-[16px] font-extrabold leading-tight tracking-tight min-[430px]:text-[21px]">MCQix <span className="text-[12px] font-bold text-[var(--dim)] min-[430px]:text-[14px]">– HSC Prep App</span></p>
            <p className="truncate text-xs font-semibold tracking-wide text-[var(--dim)]">{APP_TAGLINE} · {ACTIVE_SUBJECT.name}</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {!online && (
              <span className="flex items-center gap-1 rounded-full bg-[#ffb020]/15 px-2.5 py-1.5 text-xs font-bold text-[#ffb020]">
                <WifiOff size={13} aria-hidden /> <span className="hidden min-[430px]:inline">অফলাইন</span>
              </span>
            )}
            <button type="button" onClick={() => open({ name: "streak" })}
              aria-label={`স্ট্রিক ${bn(home.data?.streak ?? 0)} দিন, ক্যালেন্ডার দেখো`}
              className="flex items-center gap-1 rounded-full border border-[#ffb020]/30 bg-[#ffb020]/12 px-3 py-2 text-sm font-bold text-[#ffb020]">
              <Flame size={17} aria-hidden /> {bn(home.data?.streak ?? 0)}
            </button>
            <button type="button"
              onClick={() => { open({ name: "notifications" }); updateSettings({ welcomeSeen: true }); }}
              aria-label="নোটিফিকেশন"
              className="card card-press relative grid h-10 w-10 place-items-center rounded-full">
              <Bell size={19} aria-hidden />
              {(reminderDue || !settings.welcomeSeen) && <span aria-hidden className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-[#ff5c7a]" />}
            </button>
          </div>
        </div>
      </header>
      )}

      <main className="mx-auto max-w-3xl px-4 pb-32 pt-4">
        {reminderDue && view.name === "tab" && (
          <section aria-label="প্র্যাকটিস রিমাইন্ডার" className="mb-4 flex items-start gap-3 rounded-2xl border border-[#ffb020]/50 bg-[#ffb020]/10 p-4">
            <BellRing className="mt-0.5 shrink-0 text-[#ffb020]" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="font-bold">আজকের প্র্যাকটিস এখনো বাকি!</p>
              <p className="text-sm text-[var(--dim)]">ডেইলি চ্যালেঞ্জ দিয়ে শুরু করো।</p>
              <div className="mt-2.5 flex gap-2">
                <button type="button"
                  onClick={() => open({ name: "exam", title: "আজকের চ্যালেঞ্জ", scopeLabel: "ডেইলি চ্যালেঞ্জ", minutes: 10, fetchArgs: { scope: "daily", count: 10 } })}
                  className="rounded-full bg-[#ffb020] px-4 py-2 text-sm font-bold text-[#431407]">
                  চ্যালেঞ্জ শুরু করো
                </button>
                <button type="button" onClick={() => updateSettings({ dismissedDate: todayKey() })}
                  className="card card-press rounded-full px-4 py-2 text-sm font-bold">
                  পরে করবো
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Keep-alive tabs: visited sections stay mounted (hidden), so
            switching is instant; the light fade/slide runs on show. */}
        {(["home", "exam", "playground", "profile"] as Tab[]).map((t) => visited.has(t) && (
          <div key={t} hidden={view.name !== "tab" || tab !== t}
            className={view.name === "tab" && tab === t ? (navDir === "back" ? "view-enter-back" : "view-enter") : undefined}>
            {t === "home" ? <HomeViewM go={go} goExam={goExam} open={open} settings={settings} updateSettings={updateSettings} />
              : t === "exam" ? <ExamViewM mode={examMode} setMode={setExamMode} open={open} />
              : t === "playground" ? <PlaygroundViewM open={open} />
              : <ProfileViewM open={open} settings={settings} updateSettings={updateSettings} />}
          </div>
        ))}
        <div key={navTick} className={view.name === "tab" ? undefined : (navDir === "back" ? "page-enter-back" : "page-enter")}>
        {view.name === "set" ? (
          <SetView view={view} back={goBack} openExam={open} />
        ) : view.name === "exam" ? (
          <ExamRunner key={view.title + view.scopeLabel + String(view.retryQuestions?.length ?? 0)} view={view} back={goBack} open={open} />
        ) : view.name === "bank" ? (
          <div className="space-y-4">
            <button type="button" onClick={goBack} className="card card-press flex items-center gap-1 rounded-full py-2 pl-2 pr-4 font-bold">
              <ChevronLeft aria-hidden /> ফিরে যাও
            </button>
            <BankView open={open} initialMode={view.mode ?? "year"} />
          </div>
        ) : view.name === "tool" ? (
          <ToolView tool={view.tool} back={goBack} />
        ) : view.name === "book" ? null
        : view.name === "revision" ? (
          <RevisionView back={goBack} />
        ) : view.name === "notifications" ? (
          <NotificationsView back={goBack} reminderDue={reminderDue} open={open} />
        ) : view.name === "streak" ? (
          <StreakView back={goBack} />
        ) : view.name === "signin" ? (
          <SignInView back={goBack} settings={settings} updateSettings={updateSettings} />
        ) : view.name === "settings" ? (
          <SettingsView back={goBack} settings={settings} updateSettings={updateSettings} />
        ) : view.name === "developer" ? (
          <DeveloperView back={goBack} />
        ) : null}
        </div>
      </main>

      {/* Hidden in the full-screen book reader and during an exam, where
          it overlapped the reader controls / invited accidental exits. */}
      {view.name !== "book" && view.name !== "exam" && (
      <nav aria-label="প্রধান মেনু" aria-hidden={keyboardOpen}
        className={`fixed inset-x-0 bottom-0 z-20 px-3 pb-safe transition-[transform,opacity] duration-200 ${keyboardOpen ? "pointer-events-none translate-y-[130%] opacity-0" : ""}`}>
        <div className="glass mx-auto mb-3 grid max-w-3xl grid-cols-4 gap-1 rounded-[26px] border border-[var(--card-border)] p-1.5 shadow-[0_12px_32px_rgba(2,4,18,0.38)]">
          {navItems.map(([t, label, Icon]) => {
            const active = tab === t && view.name === "tab";
            return (
              <button key={t} type="button" onClick={() => go(t)} aria-label={label}
                aria-current={active ? "page" : undefined}
                className={`flex min-w-0 flex-col items-center gap-0.5 rounded-[20px] px-0.5 py-2 text-[12px] font-bold leading-tight transition-all ${active ? "btn-glow bg-gradient-to-br from-[#7c5cff] to-[#5b8cff] text-white" : "text-[var(--dim)]"}`}>
                <Icon size={22} aria-hidden strokeWidth={active ? 2.4 : 2} />
                {label}
              </button>
            );
          })}
        </div>
      </nav>
      )}
    </div>
  );
}

/* ---------------- Home ---------------- */
function HomeView({ go, goExam, open, settings, updateSettings }: {
  go: (t: Tab) => void; goExam: (m: "mock" | "quick") => void; open: (v: View) => void;
  settings: Settings; updateSettings: (patch: Partial<Settings>) => void;
}) {
  const home = useHome();
  const d = home.data;
  const [query, setQuery] = useState("");
  const [searchHint, setSearchHint] = useState(false);
  const [editingExam, setEditingExam] = useState(false);
  const [examNameDraft, setExamNameDraft] = useState(settings.examName);
  const [examDateDraft, setExamDateDraft] = useState(settings.examDate);
  const overallPct = d && d.total > 0 ? Math.round((d.uniquePracticed / d.total) * 100) : 0;

  // Weak / strong chapter detection from accuracy (needs enough attempts).
  const eligible = (d?.chapterStats ?? []).filter((s) => s.attempted >= 8);
  const weakest = eligible.length > 0
    ? eligible.reduce((min, s) => (s.correct / s.attempted < min.correct / min.attempted ? s : min))
    : null;
  const weakestAcc = weakest ? Math.round((weakest.correct / weakest.attempted) * 100) : null;

  return (
    <div className="stagger space-y-5">
      {/* Exam countdown — tap to customize */}
      <section className="overflow-hidden hero-card rounded-[28px] bg-gradient-to-br from-[#2a2060] via-[#1a2145] to-[#0b2c42] p-5 text-white">
        <button type="button" onClick={() => { setExamNameDraft(settings.examName); setExamDateDraft(settings.examDate); setEditingExam((e) => !e); }}
          aria-expanded={editingExam} aria-label="পরীক্ষার কাউন্টডাউন বদলাও"
          className="block w-full text-left">
          <p className="flex items-center gap-2 text-sm text-[#c4b5fd]">
            {settings.examName}: {formatBnDate(settings.examDate)}
            <Pencil size={13} aria-hidden />
          </p>
          <div className="mt-1 flex flex-wrap items-end gap-x-4 gap-y-1">
            {daysToExam(settings.examDate) > 0 ? (
              <p className="display-num text-[52px] font-extrabold leading-none">{bn(daysToExam(settings.examDate))} <span className="text-xl font-semibold">দিন বাকি</span></p>
            ) : (
              <p className="display-num text-[32px] font-extrabold leading-tight">পরীক্ষার দিন এসে গেছে 🎉</p>
            )}
          </div>
        </button>

        {editingExam && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateSettings({
                examName: examNameDraft.trim() || "পরীক্ষা",
                examDate: examDateDraft || settings.examDate,
              });
              setEditingExam(false);
            }}
            className="mt-3 space-y-2 rounded-2xl bg-white/5 p-3.5">
            <label className="block">
              <span className="mb-1 block text-sm font-bold">পরীক্ষার নাম</span>
              <input value={examNameDraft} onChange={(e) => setExamNameDraft(e.target.value)}
                aria-label="পরীক্ষার নাম" placeholder="যেমন: HSC ICT পরীক্ষা"
                className="w-full rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-white outline-none focus:border-[#a78bfa]" />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-bold">পরীক্ষার তারিখ</span>
              <input type="date" value={examDateDraft} onChange={(e) => setExamDateDraft(e.target.value)}
                aria-label="পরীক্ষার তারিখ"
                className="w-full rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-white outline-none focus:border-[#a78bfa] [color-scheme:dark]" />
            </label>
            <div className="flex gap-2">
              <button type="submit" className="btn-glow flex-1 rounded-xl bg-gradient-to-br from-[#7c5cff] to-[#5b8cff] py-2.5 font-bold text-white">সেভ করো</button>
              <button type="button" onClick={() => setEditingExam(false)} className="flex-1 rounded-xl bg-white/10 py-2.5 font-bold">বাতিল</button>
            </div>
          </form>
        )}

      </section>

      {/* 1) Daily challenge first */}
      <button type="button"
        onClick={() => open({ name: "exam", title: "আজকের চ্যালেঞ্জ", scopeLabel: "ডেইলি চ্যালেঞ্জ", minutes: 10, fetchArgs: { scope: "daily", count: 10 } })}
        className="hero-card card-press flex w-full items-center gap-3 rounded-[24px] border border-[#ffb020]/40 bg-gradient-to-r from-[#382a0c] via-[#2a2110] to-[#1a2145] p-5 text-left text-white">
        <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#ffb020] to-[#ff7a45] shadow-md shadow-[#ffb020]/20 ring-1 ring-white/25">
          <Zap className="text-white" size={26} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2 text-lg font-bold">
            আজকের চ্যালেঞ্জ
            {d && d.todayCount > 0 && <span className="rounded-full bg-[#2ee6a8]/20 px-2 py-0.5 text-xs font-bold text-[#2ee6a8]">আজ মোট {bn(d.todayCount)}টি প্র্যাকটিস</span>}
          </span>
          <span className="block text-sm text-[#9aa3c7]">১০টি প্রশ্ন · ১০ মিনিট</span>
        </span>
        <ChevronRight className="shrink-0" aria-hidden />
      </button>

      {/* Search */}

      <form
        onSubmit={(e) => { e.preventDefault(); if (query.trim()) open({ name: "set", title: `খোঁজা: ${query.trim()}`, kind: "search", query: query.trim() }); else setSearchHint(true); }}
        className="flex gap-2">
        <label className="sr-only" htmlFor="home-search">প্রশ্ন বা বোর্ড খোঁজো</label>
        <div className="relative flex-1">
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" aria-hidden />
          <input id="home-search" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="প্রশ্ন, বোর্ড বা কলেজ খোঁজো…"
            className="field w-full rounded-2xl py-3 pl-10 pr-3 outline-none" />
        </div>
        <button type="submit" className="btn-glow rounded-2xl bg-gradient-to-br from-[#7c5cff] to-[#5b8cff] px-4 font-bold text-white">খোঁজো</button>
      </form>

      {searchHint && !query.trim() && (
        <p className="-mt-3 px-1 text-sm font-medium text-[#ffb020]">আগে কিছু লেখো।</p>
      )}
      {home.isPending && <LoadingSkeleton label="প্রশ্ন ব্যাংক লোড হচ্ছে…" />}
      {home.isError && (
        <div className="card p-4 text-center">
          <p>লোড করা যায়নি।</p>
          <button type="button" onClick={() => home.refetch()} className="btn-glow mt-2 rounded-full bg-gradient-to-br from-[#7c5cff] to-[#5b8cff] px-4 py-2 font-semibold text-white">আবার চেষ্টা করো</button>
        </div>
      )}

      {/* 2) Question bank section */}
      <section aria-label="প্রশ্ন ব্যাংক">
        <h2 className="mb-2.5 flex items-center gap-2.5 text-xl font-extrabold"><span className="icon-tile h-9 w-9"><Library size={18} className="text-[#a78bfa]" aria-hidden /></span> প্রশ্ন ব্যাংক</h2>
        <div className="grid grid-cols-3 gap-2">
          {([
            ["year", "বোর্ড প্রশ্ন", "২০২৬ → ২০১৭", CalendarDays, "#38bdf8"],
            ["college", "কলেজভিত্তিক", "কলেজের টেস্ট প্রশ্ন", GraduationCap, "#34d399"],
            ["chapter", "অধ্যায়ভিত্তিক", "৬টি অধ্যায়", Layers, "#f472b6"],
          ] as const).map(([mode, label, sub, Icon, color]) => (
            <button key={mode} type="button" onClick={() => open({ name: "bank", mode })}
              className="card card-press p-3.5 text-left">
              <span className="icon-tile mb-2 h-10 w-10"><Icon size={20} style={{ color }} aria-hidden /></span>
              <span className="block whitespace-nowrap text-[13px] font-bold leading-snug tracking-tight min-[430px]:text-[15px]">{label}</span>
              <span className="block break-keep text-xs leading-snug text-[var(--dim)]">{sub}</span>
            </button>
          ))}
        </div>
      </section>

      {/* 3) Exam section: Mock + Quick */}
      <section aria-label="এক্সাম">
        <h2 className="mb-2.5 flex items-center gap-2.5 text-xl font-extrabold"><span className="icon-tile h-9 w-9"><Target size={18} className="text-[#2dd4bf]" aria-hidden /></span> এক্সাম</h2>
        <div className="grid grid-cols-2 gap-2.5">
          <button type="button" onClick={() => goExam("mock")} aria-label="Mock Test — সময় ধরে পরীক্ষা"
            className="card-press hero-card rounded-3xl bg-gradient-to-br from-[#3b2a7a] to-[#1a2145] p-5 text-left text-white ring-1 ring-[#7c5cff]/50">
            <span className="mb-2.5 grid h-11 w-11 place-items-center rounded-2xl bg-white/10">
              <Target size={22} className="text-[#c4b5fd]" aria-hidden />
            </span>
            <span className="block text-lg font-extrabold leading-snug">Mock Test</span>
            <span className="mt-1 block text-[13px] leading-snug text-[#c9cdf5]">সময় ধরে · টাইমারসহ</span>
          </button>
          <button type="button" onClick={() => goExam("quick")} aria-label="Quick Test — সাথে সাথে উত্তর ও ব্যাখ্যা"
            className="card-press hero-card rounded-3xl bg-gradient-to-br from-[#0b4a44] to-[#0b2c42] p-5 text-left text-white ring-1 ring-[#0ea5a4]/50">
            <span className="mb-2.5 grid h-11 w-11 place-items-center rounded-2xl bg-white/10">
              <Zap size={22} className="text-[#5eead4]" aria-hidden />
            </span>
            <span className="block text-lg font-extrabold leading-snug">Quick Test</span>
            <span className="mt-1 block text-[13px] leading-snug text-[#bfe9e2]">সাথে সাথে উত্তর · টাইমার ছাড়া</span>
          </button>
        </div>
      </section>

      {/* 4) Recurring questions + book */}
      <section aria-label="বারবার আসা প্রশ্ন ও বই" className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => open({ name: "set", title: "বারবার আসা গুরুত্বপূর্ণ প্রশ্ন", kind: "important" })}
          className="card card-press p-4 text-left">
          <span className="icon-tile mb-2 h-10 w-10"><Flame size={20} className="text-[#ff5c7a]" aria-hidden /></span>
          <span className="block font-bold leading-snug">বারবার আসা প্রশ্ন</span>
          <span className="block text-xs text-[var(--dim)]">গুরুত্বপূর্ণ MCQ</span>
        </button>
        <button type="button" onClick={() => open({ name: "book" })}
          className="card card-press p-4 text-left">
          <span className="icon-tile mb-2 h-10 w-10"><BookOpen size={20} className="text-[#34d399]" aria-hidden /></span>
          <span className="block font-bold leading-snug">দাগানো বই</span>
          <span className="block text-xs text-[var(--dim)]">{bn(BOOK_PAGES.length)} পৃষ্ঠা</span>
        </button>
      </section>

      {/* 5) Playground */}
      <button type="button" onClick={() => go("playground")}
        className="card card-press flex w-full items-center gap-3 p-4 text-left">
        <Shapes className="shrink-0 text-[#38bdf8]" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block font-bold">Playground</span>
          <span className="block text-sm text-[var(--dim)]">HTML · লজিক গেট · C</span>
        </span>
        <ChevronRight className="shrink-0" aria-hidden />
      </button>

      {d && weakest && weakestAcc !== null && weakestAcc < 70 && (
        <button type="button"
          onClick={() => open({ name: "set", title: `অধ্যায় ${bn(weakest.chapter)}: ${CHAPTERS[weakest.chapter - 1]?.name ?? ""}`, kind: "chapter", chapter: weakest.chapter })}
          className="flex w-full items-center gap-3 rounded-2xl border border-[#ff5c7a]/50 bg-[#ff5c7a]/10 p-4 text-left">
          <Target className="shrink-0 text-[#ff8fa5]" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block font-bold">দুর্বল অধ্যায়: অধ্যায় {bn(weakest.chapter)} — {CHAPTERS[weakest.chapter - 1]?.name}</span>
            <span className="block text-sm text-[var(--dim)]">সঠিক হার {bn(weakestAcc)}% · ঝালিয়ে নাও</span>
          </span>
          <ChevronRight className="shrink-0" aria-hidden />
        </button>
      )}

      {/* Chapters */}

      {d && (
        <section>
          <h2 className="mb-2.5 text-xl font-extrabold">অধ্যায়ভিত্তিক প্র্যাকটিস</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {CHAPTERS.map((c) => {
              const total = d.chapters.find((x) => x.chapter === c.n)?.total ?? 0;
              const st = d.chapterStats.find((x) => x.chapter === c.n);
              const attempted = st?.attempted ?? 0;
              const unique = st?.uniqueAttempted ?? 0;
              const pct = attempted > 0 ? Math.round(((st?.correct ?? 0) / attempted) * 100) : null;
              const progressPct = total > 0 ? Math.min(100, Math.round((unique / total) * 100)) : 0;
              const isWeak = weakest?.chapter === c.n && weakestAcc !== null && weakestAcc < 70;
              const isStrong = pct !== null && attempted >= 8 && pct >= 80;
              return (
                <button key={c.n} type="button"
                  onClick={() => open({ name: "set", title: `অধ্যায় ${bn(c.n)}: ${c.name}`, kind: "chapter", chapter: c.n })}
                  className="card card-press p-4 text-left">
                  <span className="flex items-start justify-between gap-2">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-block rounded-full px-2.5 py-0.5 text-xs font-bold text-[#0b0e1a]" style={{ background: c.color }}>
                        অধ্যায় {bn(c.n)}
                      </span>
                      {isWeak && <span className="rounded-full bg-[#ff5c7a]/20 px-2 py-0.5 text-xs font-bold text-[#ff8fa5]">দুর্বল</span>}
                      {isStrong && <span className="rounded-full bg-[#2ee6a8]/20 px-2 py-0.5 text-xs font-bold text-[#2ee6a8]">ভালো হচ্ছে</span>}
                    </span>
                    <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-full"
                      style={{ background: `conic-gradient(${c.color} ${progressPct * 3.6}deg, var(--surface2) 0deg)` }}>
                      <span className="grid h-9 w-9 place-items-center rounded-full bg-[var(--surface)] text-[12px] font-extrabold" style={{ color: c.color }}>
                        {bn(progressPct)}%
                      </span>
                    </span>
                  </span>
                  <span className="mt-2 block font-semibold leading-snug">{c.name}</span>
                  <span className="mt-1 block text-sm text-[var(--dim)]">
                    {bn(total)}টি প্রশ্ন · প্র্যাকটিস {bn(unique)}/{bn(total)}
                  </span>
                  <span className="mt-2 block h-2 overflow-hidden rounded-full bg-[var(--surface2)]" role="progressbar"
                    aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}
                    aria-label={`অধ্যায় ${bn(c.n)} অগ্রগতি ${bn(progressPct)} শতাংশ`}>
                    <span className="block h-full rounded-full transition-all" style={{ width: `${progressPct}%`, background: c.color }} />
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Syllabus completion */}
      {d && (
        <section aria-label="সিলেবাস কতটুকু শেষ" className="card p-4">
          <div className="flex items-center gap-4">
            <div className="relative grid h-24 w-24 shrink-0 place-items-center" role="progressbar"
              aria-valuenow={overallPct} aria-valuemin={0} aria-valuemax={100}
              aria-label={`সিলেবাস ${bn(overallPct)} শতাংশ শেষ`}>
              <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden>
                <circle cx="50" cy="50" r="42" fill="none" stroke="var(--surface2)" strokeWidth="10" />
                <circle cx="50" cy="50" r="42" fill="none" stroke="#2ee6a8" strokeWidth="10" strokeLinecap="round"
                  strokeDasharray={`${(overallPct / 100) * 264} 264`} />
              </svg>
              <span className="display-num text-[26px] font-extrabold">{bn(overallPct)}%</span>
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-xl font-extrabold">সিলেবাস অগ্রগতি</h2>
              <p className="mt-1 text-sm text-[var(--dim)]">
                প্র্যাকটিস <b className="text-[var(--text)]">{bn(d.uniquePracticed)}/{bn(d.total)}</b>টি
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

/* ---------------- Exam tab (Mock Test + Quick Test) ---------------- */
function chapterSummary(selected: number[]): string {
  if (selected.length === 0) return "অধ্যায় সিলেক্ট করুন";
  if (selected.length === 6) return "সব অধ্যায় (পুরো বই)";
  return `অধ্যায় ${selected.map((c) => bn(c)).join(", ")}`;
}

/* Compact chapter select: one summary row; tap to open the chapter list
   (multi-select). Keeps setup screens clean — no chip clutter. */
function ChapterMultiSelect({ selected, setSelected, prominent = false, promptKey = 0 }: {
  selected: number[]; setSelected: (next: number[]) => void; prominent?: boolean;
  /* Increment to force-open the list + show the "select chapter" prompt
     (start tapped with nothing selected). */
  promptKey?: number;
}) {
  const [open, setOpen] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (promptKey > 0) {
      setOpen(true);
      sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [promptKey]);
  const toggle = (n: number) => {
    setSelected(selected.includes(n) ? selected.filter((c) => c !== n) : [...selected, n].sort((a, b) => a - b));
  };
  const allSelected = selected.length === 6;
  const check = (active: boolean) => (
    <span aria-hidden className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg border-2 transition-colors ${active ? "border-transparent bg-gradient-to-br from-[#6650d8] to-[#4f6fd8] text-white" : "border-[var(--border)] bg-[var(--surface2)] text-transparent"}`}>
      <Check size={17} strokeWidth={3} />
    </span>
  );
  const rowCls = (active: boolean) =>
    `flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition-colors ${active ? "bg-[#7c5cff]/10 ring-1 ring-[#7c5cff]/35" : "bg-[var(--surface2)]/50"}`;
  return (
    <section ref={sectionRef} aria-label="অধ্যায় বাছো" className={`card scroll-mt-4 overflow-hidden ${prominent ? "ring-1 ring-[#7c5cff]/40" : ""}`}>
      {prominent ? (
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
          aria-label={`অধ্যায় সিলেক্ট করো — এখন ${chapterSummary(selected)}`}
          className="flex w-full items-center gap-3 bg-gradient-to-br from-[#3b2a7a] to-[#1a2145] px-4 py-5 text-left text-white">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#6650d8] to-[#2f7fc4]">
            <Layers size={24} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-extrabold leading-snug">অধ্যায় সিলেক্ট করো</span>
            <span className="block truncate text-sm font-semibold text-[#c9cdf5]">{chapterSummary(selected)}</span>
          </span>
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10">
            <ChevronDown size={19} aria-hidden className={`transition-transform ${open ? "rotate-180" : ""}`} />
          </span>
        </button>
      ) : (
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
          aria-label={`অধ্যায় বাছো — এখন ${chapterSummary(selected)}`}
          className="flex w-full items-center gap-2.5 px-4 py-[18px] text-left">
          <Layers size={18} className="shrink-0 text-[#a78bfa]" aria-hidden />
          <span className="text-[15px] font-bold">অধ্যায়</span>
          <span className="min-w-0 flex-1 truncate text-right text-[15px] font-semibold text-[var(--dim)]">{chapterSummary(selected)}</span>
          <ChevronDown size={18} aria-hidden className={`shrink-0 text-[var(--dim)] transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      )}
      {selected.length === 0 && promptKey > 0 && (
        <p role="alert" className="mx-2 mt-2 rounded-xl bg-[#ffb020]/12 px-3.5 py-2.5 text-sm font-bold text-[#ffb020]">
          অনুগ্রহ করে অধ্যায় সিলেক্ট করুন
        </p>
      )}
      {open && (
        <div className="flex flex-col gap-1.5 border-t border-[var(--card-border)] px-2 py-2">
          <button type="button" onClick={() => setSelected(allSelected ? [] : [1, 2, 3, 4, 5, 6])} aria-pressed={allSelected}
            aria-label={`সব অধ্যায় (পুরো বই)${allSelected ? " (বাছা হয়েছে)" : ""}`}
            className={rowCls(allSelected)}>
            <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#6650d8] to-[#2f7fc4] text-white">
              <Layers size={18} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-extrabold leading-snug">সব অধ্যায়</span>
              <span className="block text-[13px] leading-snug text-[var(--dim)]">পুরো বই</span>
            </span>
            {check(allSelected)}
          </button>
          {CHAPTERS.map((c) => {
            const active = selected.includes(c.n);
            return (
              <button key={c.n} type="button" onClick={() => toggle(c.n)} aria-pressed={active}
                aria-label={`অধ্যায় ${bn(c.n)}: ${c.name}${active ? " (বাছা হয়েছে)" : ""}`}
                className={rowCls(active)}>
                <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[15px] font-extrabold text-[#0b0e1a]" style={{ background: c.color }}>
                  {bn(c.n)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-extrabold leading-snug">অধ্যায় {bn(c.n)}</span>
                  <span className={`block truncate text-[13px] leading-snug ${active ? "text-[var(--text)]" : "text-[var(--dim)]"}`}>{c.name}</span>
                </span>
                {check(active)}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

function QuickView({ open }: { open: (v: View) => void }) {
  const [selected, setSelected] = useState<number[]>([]);
  const [promptKey, setPromptKey] = useState(0);
  const [count, setCount] = useState<10 | 20 | 30>(20);
  const chip = (active: boolean) =>
    `card-press rounded-2xl border py-3.5 text-lg font-extrabold leading-none transition-all ${active ? "border-transparent bg-gradient-to-br from-[#0d9488] to-[#14b8a6] text-white" : "border-[var(--card-border)] bg-[var(--surface2)] text-[var(--dim)]"}`;
  const scopeLabel = `কুইক টেস্ট — ${chapterSummary(selected)}`;
  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="flex flex-1 flex-col justify-center gap-3.5">
        <ChapterMultiSelect selected={selected} setSelected={setSelected} prominent promptKey={promptKey} />
        <section aria-label="কয়টা প্রশ্ন" className="card px-4 py-4">
          <p className="mb-2.5 text-sm font-bold">প্রশ্ন</p>
          <div className="grid grid-cols-3 gap-2.5" role="group" aria-label="প্রশ্নের সংখ্যা বাছো">
            {([10, 20, 30] as const).map((n) => (
              <button key={n} type="button" className={chip(count === n)} aria-pressed={count === n}
                aria-label={`${bn(n)}টি প্রশ্ন`} onClick={() => setCount(n)}>
                {bn(n)}টি
              </button>
            ))}
          </div>
          <p className="mt-2.5 flex items-center gap-1.5 text-[13px] text-[var(--dim)]">
            <Zap size={13} className="text-[#2dd4bf]" aria-hidden /> টাইমার নেই · সাথে সাথে উত্তর ও ব্যাখ্যা
          </p>
        </section>
      </div>
      <button type="button"
        onClick={() => {
          if (selected.length === 0) { setPromptKey((k) => k + 1); return; }
          open({
            name: "exam", title: "কুইক টেস্ট", scopeLabel, minutes: count, mode: "quick",
            fetchArgs: { scope: "chapters", chapters: selected, count },
          });
        }}
        className="sticky bottom-24 z-10 mt-auto flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#0d9488] to-[#14b8a6] py-4 text-lg font-bold text-white">
        <Play size={20} aria-hidden /> এক্সাম শুরু করো
      </button>
    </div>
  );
}

function ExamView({ mode, setMode, open }: { mode: "mock" | "quick"; setMode: (m: "mock" | "quick") => void; open: (v: View) => void }) {
  const cards = [
    {
      m: "mock" as const, title: "Mock Test", sub: "সময় ধরে · সব প্রশ্ন এক পেজে",
      icon: Target, cls: "bg-gradient-to-br from-[#322463] to-[#1a2145]", ring: "ring-[#7c5cff]/60",
      iconColor: "#c4b5fd", subColor: "text-[#c9cdf5]",
    },
    {
      m: "quick" as const, title: "Quick Test", sub: "একটা একটা · সাথে সাথে উত্তর",
      icon: Zap, cls: "bg-gradient-to-br from-[#0a3f3a] to-[#0b2c42]", ring: "ring-[#14b8a6]/60",
      iconColor: "#5eead4", subColor: "text-[#bfe9e2]",
    },
  ];
  return (
    <div className="flex min-h-[calc(100dvh-9.5rem)] flex-col gap-4">
      <section aria-label="পরীক্ষার ধরন বাছো">
        <h1 className="mb-3 flex items-center gap-2.5 text-xl font-extrabold"><LogoMark size={30} /> পরীক্ষা দাও</h1>
        <div role="tablist" aria-label="পরীক্ষার ধরন" className="grid grid-cols-2 gap-2">
          {cards.map((c) => {
            const active = mode === c.m;
            return (
              <button key={c.m} type="button" role="tab" aria-selected={active} onClick={() => setMode(c.m)}
                aria-label={`${c.title} — ${c.sub}`}
                className={`card-press relative rounded-3xl p-5 text-left text-white transition-all ${c.cls} ${active ? `ring-2 ${c.ring}` : "opacity-70 ring-1 ring-white/10"}`}>
                {active && (
                  <span aria-hidden className="absolute right-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full bg-white/90 text-[#141b3d]">
                    <Check size={12} />
                  </span>
                )}
                <span className="flex items-center gap-2">
                  <c.icon size={20} style={{ color: c.iconColor }} aria-hidden />
                  <span className="text-lg font-extrabold">{c.title}</span>
                </span>
                <span className={`mt-1.5 block text-[13px] leading-snug ${c.subColor}`}>{c.sub}</span>
              </button>
            );
          })}
        </div>
      </section>
      {mode === "mock" ? <MockView open={open} /> : <QuickView open={open} />}
    </div>
  );
}

/* ---------------- Question Bank ---------------- */
function BankView({ open, initialMode = "year" }: { open: (v: View) => void; initialMode?: "year" | "college" | "chapter" }) {
  const [mode, setMode] = useState<"year" | "college" | "chapter">(initialMode);
  const [query, setQuery] = useState("");
  const idx = useQuery({ queryKey: ["bank-index"], queryFn: fetchBankIndex, staleTime: Infinity });
  const d = idx.data;
  return (
    <div className="space-y-4">
      <h1 className="text-[28px] font-extrabold">প্রশ্ন ব্যাংক</h1>
      <form
        onSubmit={(e) => { e.preventDefault(); if (query.trim()) open({ name: "set", title: `খোঁজা: ${query.trim()}`, kind: "search", query: query.trim() }); }}
        className="flex gap-2">
        <label className="sr-only" htmlFor="qsearch">প্রশ্ন বা বোর্ড খোঁজো</label>
        <div className="relative flex-1">
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" aria-hidden />
          <input id="qsearch" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder="প্রশ্ন, বোর্ড বা কলেজ খোঁজো…"
            className="field w-full rounded-2xl py-3 pl-10 pr-3 outline-none" />
        </div>
        <button type="submit" className="btn-glow rounded-2xl bg-gradient-to-br from-[#7c5cff] to-[#5b8cff] px-4 font-bold text-white">খোঁজো</button>
      </form>

      <div role="tablist" aria-label="প্রশ্ন ব্যাংকের ভাগ" className="card grid grid-cols-3 gap-1 p-1">
        {([["year", "বোর্ড প্রশ্ন"], ["college", "কলেজভিত্তিক"], ["chapter", "অধ্যায়ভিত্তিক"]] as const).map(([m, label]) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
            className={`rounded-2xl px-1 py-2.5 text-[15px] font-bold leading-tight ${mode === m ? "btn-glow bg-gradient-to-br from-[#7c5cff] to-[#5b8cff] text-white" : "text-[var(--dim)]"}`}>
            {label}
          </button>
        ))}
      </div>

      {idx.isPending && <LoadingSkeleton label="প্রশ্ন ব্যাংক লোড হচ্ছে…" />}
      {idx.isError && <p className="py-8 text-center">লোড করা যায়নি। <button type="button" className="font-bold text-[#a78bfa]" onClick={() => idx.refetch()}>আবার চেষ্টা করো</button></p>}

      {d && mode === "year" && (
        <div className="space-y-3">
          {d.years.map((y) => (
            <section key={y.year} className="card p-4">
              <h2 className="flex items-baseline gap-2 text-lg font-bold">
                <CalendarDays size={18} className="self-center text-[#38bdf8]" aria-hidden />
                {bn(y.year)} সাল <span className="text-sm font-medium text-[var(--dim)]">{bn(y.total)}টি প্রশ্ন</span>
              </h2>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {y.boards.map((b) => (
                  <button key={b.source} type="button"
                    onClick={() => open({ name: "set", title: `${b.source} ${bn(y.year)}`, kind: "board", source: b.source, year: y.year })}
                    className="flex items-center gap-2 rounded-xl bg-[var(--surface2)] px-3.5 py-3 text-left font-semibold">
                    {b.source}
                    <span className="ml-auto rounded-full bg-[var(--bg)] px-2 py-0.5 text-xs text-[var(--dim)]">{bn(b.total)}টি</span>
                    <ChevronRight size={16} className="text-[var(--dim)]" aria-hidden />
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {d && mode === "college" && (
        <div className="grid gap-2 sm:grid-cols-2">
          {d.colleges.map((c) => (
            <button key={c.source} type="button"
              onClick={() => open({ name: "set", title: c.source, kind: "college", source: c.source })}
              className="card card-press flex items-center gap-3 p-4 text-left">
              <GraduationCap className="shrink-0 text-[#34d399]" aria-hidden />
              <span className="min-w-0 flex-1 font-semibold leading-snug">{c.source}</span>
              <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-xs text-[var(--dim)]">{bn(c.total)}টি</span>
            </button>
          ))}
        </div>
      )}

      {d && mode === "chapter" && (
        <div className="grid gap-2 sm:grid-cols-2">
          {CHAPTERS.map((c) => (
            <button key={c.n} type="button"
              onClick={() => open({ name: "set", title: `অধ্যায় ${bn(c.n)}: ${c.name}`, kind: "chapter", chapter: c.n })}
              className="card card-press p-4 text-left">
              <span className="inline-block rounded-full px-2.5 py-0.5 text-xs font-bold text-[#0b0e1a]" style={{ background: c.color }}>অধ্যায় {bn(c.n)}</span>
              <span className="mt-2 block font-semibold leading-snug">{c.name}</span>
              <span className="mt-1 block text-sm text-[var(--dim)]">{bn(d.chapters.find((x) => x.chapter === c.n)?.total ?? 0)}টি প্রশ্ন</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- Set (practice list) ---------------- */
function SetView({ view, back, openExam }: {
  view: Extract<View, { name: "set" }>; back: () => void; openExam: (v: View) => void;
}) {
  const [limit, setLimit] = useState(30);
  const [revealAll, setRevealAll] = useState(false);
  const [impChapters, setImpChapters] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const isSpecial = view.kind === "bookmarks" || view.kind === "wrong" || view.kind === "important";
  const homeQ = useHome();
  const q = useQuery({
    queryKey: ["set", view.kind, view.source, view.year, view.chapter, view.query, limit, view.kind === "important" ? impChapters.join(",") : ""],
    queryFn: () => fetchSet(view, limit, view.kind === "important" && impChapters.length < 6 ? impChapters : undefined),
    staleTime: 30_000,
  });
  const questions = q.data?.questions ?? [];
  const total = q.data?.total ?? 0;
  const examArgs = (): Extract<View, { name: "exam" }> | null => {
    if (view.kind === "board") return { name: "exam", title: `${view.title} — পরীক্ষা`, scopeLabel: view.title, minutes: Math.max(5, questions.length), fetchArgs: { scope: "set", setKind: "board", source: view.source, year: view.year, count: 30 } };
    if (view.kind === "college") return { name: "exam", title: `${view.title} — পরীক্ষা`, scopeLabel: view.title, minutes: 25, fetchArgs: { scope: "set", setKind: "college", source: view.source, count: 25 } };
    if (view.kind === "chapter") return { name: "exam", title: `${view.title} — পরীক্ষা`, scopeLabel: view.title, minutes: 25, fetchArgs: { scope: "chapter", chapter: view.chapter, count: 25 } };
    if (view.kind === "important") return { name: "exam", title: "বারবার আসা প্রশ্ন — পরীক্ষা", scopeLabel: "বারবার আসা গুরুত্বপূর্ণ প্রশ্ন", minutes: 25, fetchArgs: { scope: "important", count: 25 } };
    return null;
  };
  const exam = examArgs();

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2">
        <button type="button" onClick={back} aria-label="পেছনে যাও" className="card card-press grid h-10 w-10 shrink-0 place-items-center rounded-full">
          <ChevronLeft aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold leading-snug">{view.title}</h1>
          <p className="text-sm text-[var(--dim)]">
            {q.isPending ? "লোড হচ্ছে…" : `${bn(total)}টি প্রশ্ন`}
          </p>
        </div>
        <button type="button" onClick={() => setRevealAll((v) => !v)} aria-pressed={revealAll}
          aria-label={revealAll ? "সব উত্তর লুকাও" : "সব উত্তর একসাথে দেখাও"}
          title={revealAll ? "সব উত্তর লুকাও" : "সব উত্তর একসাথে দেখাও"}
          className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${revealAll ? "bg-[#2ee6a8] text-[#06281c]" : "bg-[var(--surface)]"}`}>
          {revealAll ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
        </button>
      </div>

      {view.kind === "wrong" && (
        <section aria-label="আজকের রিভিশন" className="hero-card rounded-[24px] bg-gradient-to-br from-[#3a1020] via-[#2c1226] to-[#1a2145] p-4 text-white">
          <div className="flex items-center gap-3">
            <span className="icon-tile h-11 w-11 shrink-0"><Brain size={21} className="text-[#ff8fa5]" aria-hidden /></span>
            <div className="min-w-0 flex-1">
              <h2 className="flex flex-wrap items-center gap-2 text-lg font-extrabold">
                আজকের রিভিশন
                {(homeQ.data?.revisionDue ?? 0) > 0 && (
                  <span className="rounded-full bg-[#ff5c7a] px-2 py-0.5 text-xs font-bold">{bn(homeQ.data?.revisionDue ?? 0)}টি বাকি</span>
                )}
              </h2>
              <p className="text-sm leading-snug text-[#c9cdf5]">
                {(homeQ.data?.revisionDue ?? 0) > 0
                  ? `${bn(homeQ.data?.revisionDue ?? 0)}টি বাকি`
                  : (homeQ.data?.revisionTotal ?? 0) > 0
                    ? homeQ.data?.revisionNextDue
                      ? `আজ শেষ 🎉 পরেরটা ${new Date(homeQ.data.revisionNextDue).toLocaleDateString("bn-BD", { day: "numeric", month: "long" })}`
                      : "আজ শেষ 🎉"
                    : "ভুল প্রশ্ন এখানে রিভিশনে আসবে"}
              </p>
            </div>
          </div>
          <button type="button" onClick={() => openExam({ name: "revision" })}
            className="btn-glow mt-3.5 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#ff5c7a] to-[#c026d3] py-3 font-bold text-white">
            <RotateCcw size={18} aria-hidden />
            {(homeQ.data?.revisionDue ?? 0) > 0 ? "রিভিশন শুরু করো" : (homeQ.data?.revisionTotal ?? 0) > 0 ? "আগেভাগেই রিভিশন করো" : "রিভিশন কুইজ দেখো"}
          </button>
        </section>
      )}

      {view.kind === "important" && (
        <>
          <ChapterMultiSelect selected={impChapters} setSelected={setImpChapters} />
          <p className="px-1 text-xs text-[var(--dim)]">
            <b className="text-[#ff8fa5]">×৪</b> = ৪ বার এসেছে · + চাপলে সোর্সের পুরো নাম
          </p>
        </>
      )}

      {exam && questions.length > 0 && (
        <button type="button" onClick={() => openExam(exam)}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#0ea5a4] px-4 py-3.5 font-bold text-white shadow-lg shadow-[#0ea5a4]/25">
          <Timer aria-hidden /> সময় ধরে পরীক্ষা দাও ({bn(exam.minutes)} মিনিট)
        </button>
      )}

      {q.isError && <p className="py-8 text-center">প্রশ্ন লোড করা যায়নি। <button type="button" className="font-bold text-[#a78bfa]" onClick={() => q.refetch()}>আবার চেষ্টা করো</button></p>}
      {!q.isPending && questions.length === 0 && (
        <div className="card p-6 text-center text-[var(--dim)]">
          {view.kind === "bookmarks" ? "সেভ করা প্রশ্ন নেই।"
            : view.kind === "wrong" ? "ভুলের খাতা খালি 🎉"
            : view.kind === "important" && impChapters.length === 0 ? "অন্তত একটা অধ্যায় বাছো।"
            : "কোনো প্রশ্ন নেই।"}
        </div>
      )}

      <div className="space-y-3">
        {questions.map((question, i) => (
          <PracticeCard key={question.id} q={question} index={i} showAnswer={revealAll} bookmarked={view.kind === "bookmarks" || (homeQ.data?.bookmarkIds.includes(question.id) ?? false)} />
        ))}
      </div>

      {!isSpecial && total > questions.length && (
        <button type="button" onClick={() => setLimit((l) => l + 30)}
          className="card card-press w-full py-3.5 font-bold">
          আরো প্রশ্ন দেখাও ({bn(questions.length)}/{bn(total)})
        </button>
      )}
    </div>
  );
}

const PracticeCard = memo(function PracticeCard({ q, index, bookmarked = false, showAnswer = false }: { q: Question; index: number; bookmarked?: boolean; showAnswer?: boolean }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [showExplain, setShowExplain] = useState(false);
  const [aiText, setAiText] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const [saved, setSaved] = useState(bookmarked);
  useEffect(() => { setSaved(bookmarked); }, [bookmarked]);
  const seenAnswer = useRef(false);
  useEffect(() => { if (showAnswer) seenAnswer.current = true; }, [showAnswer]);
  const record = useMutation({
    mutationFn: async (correct: boolean) => {
      try {
        await api.recordAttempt({ questionId: q.id, correct });
      } catch {
        queueOutbox({ type: "attempt", questionId: q.id, correct });
      }
    },
    onError: () => {},
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["home"] }),
  });
  const bookmark = useMutation({
    mutationFn: async (next: boolean) => {
      try {
        await api.setBookmark({ questionId: q.id, bookmarked: next });
      } catch {
        queueOutbox({ type: "bookmark", questionId: q.id, bookmarked: next });
      }
    },
    onError: () => {},
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["home"] });
      queryClient.invalidateQueries({ queryKey: ["set", "bookmarks"] });
    },
  });
  const ai = useMutation({
    mutationFn: () => api.explainWithAI({ questionId: q.id }),
    onSuccess: (r) => setAiText(r.explanation),
    onError: () => setAiText(navigator.onLine
      ? "AI ব্যাখ্যা এখন পাওয়া যাচ্ছে না।"
      : "AI ব্যাখ্যার জন্য ইন্টারনেট লাগবে।"),
  });

  const pick = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    // Answer already revealed ("সব উত্তর দেখাও") — don't count it as
    // practice, that would inflate stats/streak without real recall.
    if (!seenAnswer.current) record.mutate(i === q.answer);
  };

  return (
    <article className="card practice-card p-4">
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="rounded-full px-2 py-0.5 font-bold text-[#0b0e1a]" style={{ background: chapterColor(q.chapter) }}>
          অধ্যায় {bn(q.chapter)}
        </span>
        <SourceChips q={q} />
        {q.defective && <span className="rounded-full bg-[#ffb020]/15 px-2 py-0.5 font-bold text-[#ffb020]">ত্রুটিপূর্ণ প্রশ্ন</span>}
        <button type="button" aria-label={saved ? "বুকমার্ক সরাও" : "বুকমার্ক করো"}
          onClick={() => { const next = !saved; setSaved(next); bookmark.mutate(next); }}
          className="ml-auto grid h-9 w-9 place-items-center rounded-full bg-[var(--surface2)]">
          {saved ? <BookmarkCheck size={18} className="text-[#38bdf8]" aria-hidden /> : <Bookmark size={18} aria-hidden />}
        </button>
      </div>
      <h3 className="mt-2.5 whitespace-pre-line text-[17px] font-semibold leading-relaxed">
        {bn(index + 1)}. {q.question}
      </h3>
      <div className="mt-3 grid gap-2">
        {q.options.map((opt, i) => {
          const isAnswer = i === q.answer;
          const isPicked = i === picked;
          const revealed = picked !== null || showAnswer;
          return (
            <button key={i} type="button" onClick={() => pick(i)}
              aria-label={`অপশন ${OPT[i]}: ${opt}`}
              className={`flex items-center gap-3 rounded-2xl border px-3.5 py-3 text-left text-[16px] font-medium transition-all ${
                revealed && isAnswer ? "border-[#2ee6a8] bg-[#2ee6a8]/12"
                : revealed && isPicked ? "border-[#ff5c7a] bg-[#ff5c7a]/12"
                : "border-[var(--border)] bg-[var(--surface2)] active:border-[var(--accent)]"
              }`}>
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-bold ${
                revealed && isAnswer ? "bg-[#2ee6a8] text-[#06281c]"
                : revealed && isPicked ? "bg-[#ff5c7a] text-white"
                : "bg-[var(--bg)] text-[var(--dim)]"}`}>
                {revealed && isAnswer ? <Check size={16} aria-hidden /> : revealed && isPicked ? <X size={16} aria-hidden /> : OPT[i]}
              </span>
              <span className="min-w-0 whitespace-pre-line">{opt}</span>
            </button>
          );
        })}
      </div>
      {(picked !== null || showAnswer) && (
        <div className="mt-3 rounded-2xl border border-[var(--card-border)] bg-[var(--bg)]/60 p-3.5">
          {picked !== null ? (
            <p className={`font-bold ${picked === q.answer ? "text-[#2ee6a8]" : "text-[#ff8fa5]"}`}>
              {picked === q.answer ? "ঠিক উত্তর!" : `ভুল হয়েছে — সঠিক উত্তর: ${OPT[q.answer]}) ${q.options[q.answer] ?? ""}`}
            </p>
          ) : (
            <p className="font-bold text-[#2ee6a8]">সঠিক উত্তর: {OPT[q.answer]}) {q.options[q.answer] ?? ""}</p>
          )}
          {!showExplain ? (
            <button type="button" onClick={() => setShowExplain(true)} aria-expanded={false}
              className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[var(--surface2)] px-3.5 py-2 text-sm font-bold">
              <BookOpen size={15} aria-hidden /> ব্যাখ্যা দেখো
            </button>
          ) : (
            <>
              <p className="mt-1 leading-relaxed text-[var(--dim)]"><b className="text-[var(--text)]">ব্যাখ্যা:</b> {q.explanation}</p>
              <button type="button" onClick={() => setShowExplain(false)} aria-expanded={true}
                className="mt-1 text-sm font-bold text-[var(--dim)]">ব্যাখ্যা লুকাও</button>
            </>
          )}
          {aiText ? (
            <p className="mt-2 whitespace-pre-line rounded-lg bg-[#7c5cff]/10 p-3 leading-relaxed">
              <Sparkles size={15} className="mr-1 inline text-[#a78bfa]" aria-hidden />{aiText}
            </p>
          ) : (
            <button type="button" disabled={ai.isPending} onClick={() => ai.mutate()}
              className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#7c5cff]/20 px-3.5 py-2 text-sm font-bold text-[#c4b5fd] disabled:opacity-60">
              <Brain size={16} aria-hidden /> {ai.isPending ? "AI বুঝিয়ে দিচ্ছে…" : "AI দিয়ে বোঝাও"}
            </button>
          )}
        </div>
      )}
    </article>
  );
});


/* ---------------- Exam result hero (Mock + Quick) ----------------
   Pass mark 33% of total (100-তে 33 = pass, same % any total).
   Congratulations animation + score-based Bengali review. */
function resultBand(pct: number): { pass: boolean; title: string; review: string; color: string } {
  if (pct < 33) return { pass: false, title: "আফসোস! পাস হয়নি 😔", color: "#ff5c7a",
    review: "পাস করতে ৩৩% লাগবে। ভুলগুলো মন দিয়ে দেখে আবার চেষ্টা করো — তুমি অবশ্যই পারবে!" };
  if (pct < 50) return { pass: true, title: "অভিনন্দন! পাস করেছো 🎉", color: "#ffb020",
    review: "পাস হয়ে গেছে! আরেকটু নিয়মিত প্র্যাকটিস করলেই স্কোর অনেক বেড়ে যাবে।" };
  if (pct < 70) return { pass: true, title: "অভিনন্দন! ভালো ফলাফল 🎉", color: "#2ee6a8",
    review: "ভালো হচ্ছে! ভুলগুলো ঝালিয়ে নিলে পরের বার আরো ভালো হবে।" };
  if (pct < 80) return { pass: true, title: "অভিনন্দন! খুব ভালো 🎊", color: "#2ee6a8",
    review: "খুব ভালো প্রস্তুতি! এভাবে চালিয়ে যাও, বোর্ড পরীক্ষায়ও এমনই হবে।" };
  if (pct < 90) return { pass: true, title: "অসাধারণ! চমৎকার ফলাফল 🏆", color: "#2ee6a8",
    review: "দারুণ! তুমি প্রায় পুরোপুরি প্রস্তুত। অল্প কিছু ভুল ঠিক করলেই পারফেক্ট।" };
  return { pass: true, title: "অবিশ্বাস্য! প্রায় পারফেক্ট 👑", color: "#ffd166",
    review: "অসাধারণ স্কোর! এই ধারাবাহিকতা ধরে রাখো — তুমি সেরাদের একজন।" };
}

const CONFETTI_COLORS = ["#2ee6a8", "#38bdf8", "#a78bfa", "#ffb020", "#ff5c7a", "#ffd166"];
function ResultHero({ correct, total, scopeLabel, accuracy, timeTaken, wrongCount }: {
  correct: number; total: number; scopeLabel: string;
  accuracy: number; timeTaken: number; wrongCount: number;
}) {
  const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
  const band = resultBand(pct);
  const passNeed = Math.ceil(total * 0.33);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setShown(pct); return; }
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 900);
      setShown(Math.round(pct * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [pct]);
  const R = 52; const CIRC = 2 * Math.PI * R;
  return (
    <section className="hero-card relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#2a2060] via-[#1a2145] to-[#0b2c42] p-6 text-center text-white">
      {band.pass && (
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
          {Array.from({ length: 30 }, (_, i) => (
            <span key={i} className="confetti-piece" style={{
              left: `${(i * 37) % 100}%`,
              background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
              animationDelay: `${(i % 10) * 0.12}s`,
              animationDuration: `${1.6 + (i % 5) * 0.25}s`,
              transform: `rotate(${(i * 53) % 360}deg)`,
            }} />
          ))}
        </div>
      )}
      <div className="pop-in relative">
        <p className="text-[26px] font-extrabold leading-tight">{band.title}</p>
        <span className={`mt-2 inline-block rounded-full px-4 py-1 text-sm font-extrabold ${band.pass ? "bg-[#2ee6a8] text-[#06281c]" : "bg-[#ff5c7a] text-white"}`}>
          {band.pass ? "✓ পাস" : "✗ ফেল"} · পাস মার্ক ৩৩% ({bn(passNeed)}টি সঠিক লাগবে)
        </span>
      </div>
      <div className="relative mx-auto mt-4 h-32 w-32">
        <svg viewBox="0 0 128 128" className="h-32 w-32 -rotate-90" role="img" aria-label={`স্কোর ${bn(correct)} এর মধ্যে ${bn(total)}, ${bn(pct)} শতাংশ, ${band.pass ? "পাস" : "ফেল"}`}>
          <circle cx="64" cy="64" r={R} fill="none" stroke="#ffffff22" strokeWidth="11" />
          <circle cx="64" cy="64" r={R} fill="none" stroke={band.color} strokeWidth="11"
            strokeLinecap="round" strokeDasharray={CIRC}
            strokeDashoffset={CIRC * (1 - shown / 100)}
            style={{ transition: "stroke-dashoffset 0.1s linear" }} />
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <div>
            <p className="display-num text-4xl font-extrabold">{bn(correct)}/{bn(total)}</p>
            <p className="text-sm text-[#9aa3c7]">{bn(shown)}% সঠিক</p>
          </div>
        </div>
      </div>
      <p className="relative mt-2 font-semibold">{scopeLabel}</p>
      <p className="relative mx-auto mt-2 max-w-md leading-relaxed text-[#dfe4ff]">{band.review}</p>
      <div className="relative mx-auto mt-4 grid max-w-md grid-cols-3 gap-2 text-center">
        <div className="rounded-2xl bg-white/5 px-1 py-2.5">
          <p className="font-bold text-[#2ee6a8]">{bn(accuracy)}%</p>
          <p className="text-[12px] text-[#9aa3c7]">অ্যাকুরেসি</p>
        </div>
        <div className="rounded-2xl bg-white/5 px-1 py-2.5">
          <p className="font-bold">{bn(Math.floor(timeTaken / 60))}:{bn(String(timeTaken % 60).padStart(2, "0"))}</p>
          <p className="text-[12px] text-[#9aa3c7]">সময় লেগেছে</p>
        </div>
        <div className="rounded-2xl bg-white/5 px-1 py-2.5">
          <p className="font-bold text-[#ff8fa5]">{bn(wrongCount)}</p>
          <p className="text-[12px] text-[#9aa3c7]">ভুল হয়েছে</p>
        </div>
      </div>
    </section>
  );
}

/* ---------------- Exam / Mock runner ---------------- */
function ExamRunner({ view, back, open }: {
  view: Extract<View, { name: "exam" }>; back: () => void; open: (v: View) => void;
}) {
  const quick = view.mode === "quick";
  const queryClient = useQueryClient();
  const home = useHome();
  const q = useQuery({
    queryKey: ["exam", view.title, JSON.stringify(view.fetchArgs), view.retryQuestions?.map((x) => x.id).join(",") ?? ""],
    queryFn: async () => view.retryQuestions
      ? { questions: view.retryQuestions }
      : fetchExam(view.fetchArgs),
    staleTime: Infinity,
  });
  const questions = useMemo(() => q.data?.questions ?? [], [q.data]);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [flags, setFlags] = useState<Set<number>>(new Set());
  const [current, setCurrent] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(view.minutes * 60);
  const [submitted, setSubmitted] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<"all" | "wrong" | "correct" | "flagged">("all");
  const [timeTaken, setTimeTaken] = useState(0);
  const startedAt = useRef(Date.now());
  const deadlineRef = useRef<number | null>(null);
  const clockStarted = useRef(false);
  const savedRef = useRef(false);
  const [leaving, setLeaving] = useState(false);
  // BACK inside an exam: close dialog first, then ask before leaving a
  // started exam; on the result screen BACK goes to the previous page.
  const examBackRef = useRef({ submitted, confirming, leaving, answered: Object.keys(answers).length });
  examBackRef.current = { submitted, confirming, leaving, answered: Object.keys(answers).length };
  useEffect(() => registerBackInterceptor(() => {
    const st = examBackRef.current;
    if (st.confirming) { setConfirming(false); return true; }
    if (st.leaving) { setLeaving(false); return true; }
    if (!st.submitted && st.answered > 0) { setLeaving(true); return true; }
    return false;
  }), []);
  useEffect(() => {
    if (questions.length > 0 && !clockStarted.current) {
      clockStarted.current = true;
      startedAt.current = Date.now();
      deadlineRef.current = Date.now() + view.minutes * 60 * 1000;
      setSecondsLeft(view.minutes * 60);
    }
  }, [questions.length, view.minutes]);

  const save = useMutation({
    mutationFn: async (payload: { correct: number; seconds: number }) => {
      // Each write queues individually on failure — a connection drop
      // mid-save must not duplicate the mock result or earlier answers.
      try {
        await api.saveMockResult({ scope: view.scopeLabel, total: questions.length, correct: payload.correct, seconds: payload.seconds });
      } catch {
        queueOutbox({ type: "mock", scope: view.scopeLabel, total: questions.length, correct: payload.correct, seconds: payload.seconds });
      }
      for (const question of questions) {
        const a = answers[question.id];
        if (a === undefined) continue;
        try {
          await api.recordAttempt({ questionId: question.id, correct: a === question.answer });
        } catch {
          queueOutbox({ type: "attempt", questionId: question.id, correct: a === question.answer });
        }
      }
    },
    onError: () => {},
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["home"] }),
  });

  const submit = () => {
    if (submitted || questions.length === 0) return;
    setSubmitted(true);
    setConfirming(false);
    window.scrollTo(0, 0);
    const secs = Math.round((Date.now() - startedAt.current) / 1000);
    setTimeTaken(secs);
    if (!savedRef.current) {
      savedRef.current = true;
      const correct = questions.filter((x) => answers[x.id] === x.answer).length;
      save.mutate({ correct, seconds: secs });
    }
  };

  useEffect(() => {
    if (quick || submitted || questions.length === 0) return;
    const tick = () => {
      if (deadlineRef.current !== null) {
        setSecondsLeft(Math.max(0, Math.round((deadlineRef.current - Date.now()) / 1000)));
      }
    };
    tick();
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, [quick, submitted, questions.length]);

  useEffect(() => {
    if (!quick && secondsLeft === 0 && !submitted && questions.length > 0) submit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft]);

  if (q.isPending) return <LoadingSkeleton label="প্রশ্ন সাজানো হচ্ছে…" />;
  if (q.isError || questions.length === 0) {
    return (
      <div className="py-16 text-center">
        <p>এই সেটে পরীক্ষার প্রশ্ন পাওয়া যায়নি।</p>
        <button type="button" onClick={back} className="btn-glow mt-3 rounded-full bg-gradient-to-br from-[#7c5cff] to-[#5b8cff] px-5 py-2.5 font-bold text-white">ফিরে যাও</button>
      </div>
    );
  }

  const correct = questions.filter((x) => answers[x.id] === x.answer).length;
  const answered = Object.keys(answers).length;
  const wrongCount = answered - correct;
  const unanswered = questions.length - answered;
  const cur = questions[Math.min(current, questions.length - 1)] as Question;
  const mm = Math.floor(secondsLeft / 60);
  const ss = secondsLeft % 60;
  const toggleFlag = (id: number) => setFlags((f) => {
    const next = new Set(f);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  if (submitted) {
    const accuracy = answered > 0 ? Math.round((correct / answered) * 100) : 0;
    const chapterBreak = [1, 2, 3, 4, 5, 6].map((c) => {
      const qs = questions.filter((x) => x.chapter === c);
      return { chapter: c, total: qs.length, correct: qs.filter((x) => answers[x.id] === x.answer).length };
    }).filter((c) => c.total > 0);
    const weakest = [...chapterBreak].sort((a, b) => a.correct / a.total - b.correct / b.total)[0];
    const wrongQs = questions.filter((x) => answers[x.id] !== x.answer);
    const prevMocks = (home.data?.mocks ?? []).slice(0, 6);
    const reviewList = questions.map((question, i) => ({ question, i })).filter(({ question }) => {
      const a = answers[question.id];
      if (reviewFilter === "wrong") return a !== question.answer;
      if (reviewFilter === "correct") return a === question.answer;
      if (reviewFilter === "flagged") return flags.has(question.id);
      return true;
    });
    return (
      <div className="space-y-4">
        <ResultHero correct={correct} total={questions.length} scopeLabel={view.scopeLabel}
          accuracy={accuracy} timeTaken={timeTaken} wrongCount={wrongCount} />
        <section className="hero-card rounded-[28px] bg-gradient-to-br from-[#2a2060] via-[#1a2145] to-[#0b2c42] p-4 text-center text-white">
          <div className="flex flex-wrap justify-center gap-2">
            {wrongQs.length > 0 && (
              <button type="button"
                onClick={() => open({
                  name: "exam", title: "ভুলগুলো আবার দাও", scopeLabel: `${view.scopeLabel} — ভুলের রিট্রাই`,
                  minutes: Math.max(5, wrongQs.length),
                  retryQuestions: wrongQs, fetchArgs: { scope: "all", count: wrongQs.length },
                })}
                className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#ff5c7a] to-[#c026d3] px-5 py-3 font-bold text-white shadow-md shadow-[#ff5c7a]/20">
                <RotateCcw size={17} aria-hidden /> ভুলগুলো আবার দাও ({bn(wrongQs.length)}টি)
              </button>
            )}
            <button type="button" onClick={back} className="btn-glow rounded-full bg-gradient-to-br from-[#7c5cff] to-[#5b8cff] px-6 py-3 font-bold text-white">শেষ করো</button>
          </div>
        </section>

        <section className="card p-4">
          <h2 className="font-bold">অধ্যায়ভিত্তিক ফল</h2>
          <div className="mt-2.5 grid gap-2">
            {chapterBreak.map((c) => (
              <div key={c.chapter} className="flex items-center gap-2.5 text-sm">
                <span className="w-24 shrink-0 font-semibold">অধ্যায় {bn(c.chapter)}
                  {weakest && c.chapter === weakest.chapter && chapterBreak.length > 1 && c.correct < c.total
                    ? <span className="ml-1 rounded-full bg-[#ff5c7a]/15 px-1.5 py-0.5 text-[12px] font-bold text-[#ff8fa5]">দুর্বল</span> : null}
                </span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--surface2)]">
                  <div className="h-full rounded-full" style={{ width: `${(c.correct / c.total) * 100}%`, background: chapterColor(c.chapter) }} />
                </div>
                <span className="w-14 shrink-0 text-right font-bold tabular-nums">{bn(c.correct)}/{bn(c.total)}</span>
              </div>
            ))}
          </div>
          {prevMocks.length > 1 && (
            <>
              <h3 className="mt-4 font-bold">আগের মকগুলোর সাথে তুলনা</h3>
              <div className="mt-2 flex items-end gap-2" aria-label="আগের মক স্কোরের গ্রাফ">
                {[...prevMocks].reverse().map((m) => {
                  const p = m.total > 0 ? Math.round((m.correct / m.total) * 100) : 0;
                  return (
                    <div key={m.id} className="flex flex-1 flex-col items-center gap-1">
                      <span className="text-[12px] font-bold text-[var(--dim)]">{bn(p)}%</span>
                      <div className="w-full max-w-10 rounded-t-lg bg-[var(--accent)]/60" style={{ height: `${Math.max(8, p * 0.7)}px` }} />
                      <span className="text-[12px] text-[var(--dim)]">{new Date(m.created_at).toLocaleDateString("bn-BD", { day: "numeric", month: "short" })}</span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>

        <div>
          <h2 className="text-lg font-bold">উত্তরপত্র ও ব্যাখ্যা</h2>
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="রিভিউ ফিল্টার">
            {([["all", "সব"], ["wrong", "ভুল"], ["correct", "সঠিক"], ["flagged", "ফ্ল্যাগ করা"]] as const).map(([key, label]) => (
              <button key={key} type="button" onClick={() => setReviewFilter(key)} aria-pressed={reviewFilter === key}
                className={`rounded-full border px-4 py-2 text-sm font-bold ${reviewFilter === key ? "btn-glow border-transparent bg-gradient-to-r from-[#7c5cff] to-[#38bdf8] text-white" : "border-[var(--card-border)] bg-[var(--surface)] text-[var(--dim)]"}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {reviewList.length === 0 && <p className="py-6 text-center text-[var(--dim)]">এই ফিল্টারে কোনো প্রশ্ন নেই।</p>}
        <div className="space-y-3">
          {reviewList.map(({ question, i }) => {
            const a = answers[question.id];
            const ok = a === question.answer;
            return (
              <article key={question.id} className="card practice-card p-4">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className={`rounded-full px-2 py-0.5 font-bold ${ok ? "bg-[#2ee6a8]/15 text-[#2ee6a8]" : "bg-[#ff5c7a]/15 text-[#ff8fa5]"}`}>
                    {a === undefined ? "উত্তর দাওনি" : ok ? "ঠিক" : "ভুল"}
                  </span>
                  {flags.has(question.id) && <span className="rounded-full bg-[#ffb020]/15 px-2 py-0.5 font-bold text-[#ffb020]">🚩 ফ্ল্যাগ করা</span>}
                  <span className="rounded-full px-2 py-0.5 font-bold text-[#0b0e1a]" style={{ background: chapterColor(question.chapter) }}>অধ্যায় {bn(question.chapter)}</span>
                  <SourceChips q={question} />
                </div>
                <h3 className="mt-2 whitespace-pre-line font-semibold leading-relaxed">{bn(i + 1)}. {question.question}</h3>
                <div className="mt-2 grid gap-1.5">
                  {question.options.map((opt, oi) => (
                    <p key={oi} className={`rounded-lg px-3 py-2 ${
                      oi === question.answer ? "bg-[#2ee6a8]/12 font-semibold"
                      : oi === a ? "bg-[#ff5c7a]/12" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
                      {OPT[oi]}) {opt}{oi === question.answer ? " ✓" : oi === a ? " ✗ তোমার উত্তর" : ""}
                    </p>
                  ))}
                </div>
                <p className="mt-2 leading-relaxed text-[var(--dim)]"><b className="text-[var(--text)]">ব্যাখ্যা:</b> {question.explanation}</p>
              </article>
            );
          })}
        </div>
      </div>
    );
  }

  /* Portal: the animated view wrapper's transform would otherwise trap
     fixed dialogs in the middle of the long mock page. */
  const dialogs = createPortal(
    <>
      {leaving && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="পরীক্ষা ছেড়ে যাওয়ার নিশ্চিতকরণ">
          <div className="card pop-in w-full max-w-sm p-6 text-center">
            <h2 className="text-xl font-bold">পরীক্ষা ছেড়ে যাবে?</h2>
            <p className="mt-2 leading-relaxed text-[var(--dim)]">
              {bn(answered)}টি উত্তর দিয়েছো — এখন বের হলে এই পরীক্ষার রেজাল্ট সেভ হবে না।
            </p>
            <div className="mt-4 grid gap-2">
              <button type="button" onClick={() => setLeaving(false)} className="btn-glow rounded-2xl bg-gradient-to-br from-[#7c5cff] to-[#5b8cff] py-3.5 font-bold text-white">না, পরীক্ষা চালিয়ে যাই</button>
              <button type="button" onClick={back} className="rounded-2xl bg-[var(--surface2)] py-3.5 font-bold text-[#ff8fa5]">হ্যাঁ, ছেড়ে যাও</button>
            </div>
          </div>
        </div>
      )}

      {confirming && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="জমা দেওয়ার নিশ্চিতকরণ">
          <div className="card pop-in w-full max-w-sm p-6 text-center">
            <h2 className="text-xl font-bold">পরীক্ষা জমা দেবে?</h2>
            <p className="mt-2 leading-relaxed text-[var(--dim)]">
              উত্তর দিয়েছো {bn(answered)}টি, বাকি আছে <b className="text-[#ffb020]">{bn(unanswered)}টি</b>
              {flags.size > 0 ? <>, ফ্ল্যাগ করা আছে <b className="text-[#ffb020]">{bn(flags.size)}টি</b></> : null}।
              জমা দিলে আর উত্তর বদলানো যাবে না।
            </p>
            <div className="mt-4 grid gap-2">
              <button type="button" onClick={submit} className="btn-glow-teal rounded-2xl bg-gradient-to-r from-[#0ea5a4] to-[#2ee6a8] py-3.5 font-bold text-white">হ্যাঁ, জমা দাও</button>
              <button type="button" onClick={() => setConfirming(false)} className="rounded-2xl bg-[var(--surface2)] py-3.5 font-bold">আরো উত্তর দিই</button>
            </div>
          </div>
        </div>
      )}
    </>,
    document.body,
  );

  const flagBtn = (question: Question) => (
    <button type="button" onClick={() => toggleFlag(question.id)} aria-pressed={flags.has(question.id)}
      aria-label={flags.has(question.id) ? "ফ্ল্যাগ সরাও" : "পরে দেখার জন্য ফ্ল্যাগ করো"}
      className={`ml-auto grid h-8 w-8 shrink-0 place-items-center rounded-full ${
        flags.has(question.id) ? "bg-[#ffb020] text-[#3a2a05]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
      <Flag size={15} aria-hidden />
    </button>
  );

  /* Quick Test: one question at a time, everything on one screen —
     question, options, explanation and the next button (sticky). */
  if (quick) {
    const picked = answers[cur.id];
    const revealed = picked !== undefined;
    return (
      <div className="flex min-h-[calc(100dvh-10.5rem)] flex-col gap-3">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => (answered > 0 ? setLeaving(true) : back())} aria-label="পরীক্ষা ছেড়ে যাও" className="card card-press grid h-9 w-9 shrink-0 place-items-center rounded-full">
            <ChevronLeft size={19} aria-hidden />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[17px] font-extrabold leading-tight">{view.title}</h1>
            <p className="text-xs text-[var(--dim)]">প্রশ্ন {bn(current + 1)}/{bn(questions.length)}</p>
          </div>
          <div aria-label={`এখন পর্যন্ত স্কোর ${bn(correct)} সঠিক, ${bn(answered)}টির মধ্যে`}
            className="flex shrink-0 items-center gap-1 rounded-full border border-[#0ea5a4]/40 bg-[#0ea5a4]/15 px-2.5 py-1.5 text-sm font-bold tabular-nums text-[#2dd4bf]">
            <Zap size={14} aria-hidden /> {bn(correct)}/{bn(answered)}
          </div>
        </div>

        <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface2)]" role="progressbar"
          aria-valuenow={answered} aria-valuemin={0} aria-valuemax={questions.length} aria-label="উত্তর দেওয়ার অগ্রগতি">
          <div className="h-full rounded-full bg-gradient-to-r from-[#0ea5a4] to-[#2ee6a8] transition-all" style={{ width: `${(answered / questions.length) * 100}%` }} />
        </div>

        <article className="card p-3.5">
          <div className="flex items-center gap-1.5 text-xs">
            {flagBtn(cur)}
          </div>
          <h2 className="mt-2 whitespace-pre-line text-[16px] font-semibold leading-relaxed">
            {bn(current + 1)}. {cur.question}
          </h2>
          <div className="mt-2.5 grid gap-1.5">
            {cur.options.map((opt, i) => {
              const isAnswer = i === cur.answer;
              const isPicked = picked === i;
              return (
                <button key={i} type="button" aria-label={`অপশন ${OPT[i]}: ${opt}`} aria-pressed={isPicked}
                  onClick={() => {
                    if (answers[cur.id] !== undefined) return;
                    setAnswers((a) => ({ ...a, [cur.id]: i }));
                  }}
                  className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-[15px] font-medium transition-all ${
                    revealed && isAnswer ? "border-[#2ee6a8] bg-[#2ee6a8]/12"
                    : revealed && isPicked ? "border-[#ff5c7a] bg-[#ff5c7a]/12"
                    : "border-[var(--border)] bg-[var(--surface2)]"}`}>
                  <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[13px] font-bold ${
                    revealed && isAnswer ? "bg-[#2ee6a8] text-[#06281c]"
                    : revealed && isPicked ? "bg-[#ff5c7a] text-white"
                    : "bg-[var(--bg)] text-[var(--dim)]"}`}>
                    {revealed && isAnswer ? <Check size={14} aria-hidden /> : revealed && isPicked ? <X size={14} aria-hidden /> : OPT[i]}
                  </span>
                  <span className="whitespace-pre-line">{opt}</span>
                </button>
              );
            })}
          </div>
          {revealed && (
            <div className="mt-2.5 max-h-36 overflow-y-auto rounded-xl border border-[var(--card-border)] bg-[var(--bg)]/60 p-3 text-sm">
              <p className={`font-bold ${picked === cur.answer ? "text-[#2ee6a8]" : "text-[#ff8fa5]"}`}>
                {picked === cur.answer ? "ঠিক উত্তর!" : `ভুল হয়েছে — সঠিক উত্তর: ${OPT[cur.answer]}) ${cur.options[cur.answer] ?? ""}`}
              </p>
              <p className="mt-0.5 leading-relaxed text-[var(--dim)]"><b className="text-[var(--text)]">ব্যাখ্যা:</b> {cur.explanation}</p>
              <p className="mt-1.5 text-xs font-semibold text-[var(--dim)]">{cur.label} · অধ্যায় {bn(cur.chapter)}</p>
            </div>
          )}
        </article>

        <div className="sticky bottom-4 z-10 mt-auto flex gap-2 pb-safe">
          <button type="button" disabled={current === 0} onClick={() => setCurrent((c) => c - 1)}
            className="card card-press flex-1 py-3 font-bold disabled:opacity-40">আগের প্রশ্ন</button>
          {current < questions.length - 1 ? (
            <button type="button" onClick={() => setCurrent((c) => c + 1)}
              className="btn-glow-teal flex-[2] rounded-2xl bg-gradient-to-r from-[#0ea5a4] to-[#2ee6a8] py-3 font-bold text-white">পরের প্রশ্ন</button>
          ) : (
            <button type="button" onClick={submit}
              className="btn-glow-teal flex-[2] rounded-2xl bg-gradient-to-r from-[#0ea5a4] to-[#2ee6a8] py-3 font-bold text-white">রেজাল্ট দেখো</button>
          )}
        </div>
        {dialogs}
      </div>
    );
  }

  /* Mock Test: every question on one scrolling page, like a board MCQ
     sheet — scroll, select, change answers, flag, then submit. */
  return (
    <div className="space-y-3">
      <div className="glass sticky top-[max(0.5rem,env(safe-area-inset-top))] z-20 rounded-2xl border border-[var(--card-border)] px-3 py-2.5">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => (answered > 0 ? setLeaving(true) : back())} aria-label="পরীক্ষা ছেড়ে যাও" className="card card-press grid h-9 w-9 shrink-0 place-items-center rounded-full">
            <ChevronLeft size={19} aria-hidden />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[15px] font-extrabold leading-tight">{view.title}</h1>
            <p className="text-xs text-[var(--dim)]">
              উত্তর {bn(answered)}/{bn(questions.length)}
              {flags.size > 0 ? ` · ফ্ল্যাগ ${bn(flags.size)}টি` : ""}
            </p>
          </div>
          <div aria-label={`বাকি সময় ${bn(mm)} মিনিট ${bn(ss)} সেকেন্ড`}
            className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-sm font-bold tabular-nums ${
              secondsLeft <= 60 ? "animate-pulse bg-[#ff5c7a]/25 text-[#ff8fa5]"
              : secondsLeft <= 300 ? "bg-[#ffb020]/20 text-[#ffb020]" : "bg-[var(--surface2)]"}`}>
            <Clock size={14} aria-hidden /> {bn(String(mm).padStart(2, "0"))}:{bn(String(ss).padStart(2, "0"))}
          </div>
          <button type="button" onClick={() => setConfirming(true)}
            className="btn-glow-teal shrink-0 rounded-full bg-gradient-to-r from-[#0ea5a4] to-[#2ee6a8] px-3.5 py-2 text-sm font-bold text-white">
            জমা দাও
          </button>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--surface2)]" role="progressbar"
          aria-valuenow={answered} aria-valuemin={0} aria-valuemax={questions.length} aria-label="উত্তর দেওয়ার অগ্রগতি">
          <div className="h-full rounded-full bg-gradient-to-r from-[#7c5cff] to-[#38bdf8] transition-all" style={{ width: `${(answered / questions.length) * 100}%` }} />
        </div>
      </div>

      {questions.map((question, i) => {
        const picked = answers[question.id];
        return (
          <article key={question.id} className="card practice-card p-3.5">
            <div className="flex items-center gap-1.5 text-xs">
              {picked !== undefined && <span className="rounded-full bg-[#2ee6a8]/15 px-2 py-0.5 font-bold text-[#2ee6a8]">উত্তর দেওয়া</span>}
              {flagBtn(question)}
            </div>
            <h2 className="mt-2 whitespace-pre-line text-[16px] font-semibold leading-relaxed">
              {bn(i + 1)}. {question.question}
            </h2>
            <div className="mt-2.5 grid gap-1.5">
              {question.options.map((opt, oi) => {
                const isPicked = picked === oi;
                return (
                  <button key={oi} type="button" aria-label={`প্রশ্ন ${bn(i + 1)} অপশন ${OPT[oi]}: ${opt}`} aria-pressed={isPicked}
                    onClick={() => setAnswers((a) => ({ ...a, [question.id]: oi }))}
                    className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-[15px] font-medium transition-all ${
                      isPicked ? "border-[var(--accent)] bg-[#7c5cff]/15" : "border-[var(--border)] bg-[var(--surface2)]"}`}>
                    <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[13px] font-bold ${
                      isPicked ? "bg-[var(--accent)] text-white" : "bg-[var(--bg)] text-[var(--dim)]"}`}>
                      {OPT[oi]}
                    </span>
                    <span className="whitespace-pre-line">{opt}</span>
                  </button>
                );
              })}
            </div>
          </article>
        );
      })}

      <button type="button" onClick={() => setConfirming(true)}
        className="btn-glow-teal w-full rounded-2xl bg-gradient-to-r from-[#0ea5a4] to-[#2ee6a8] py-3.5 font-bold text-white">
        জমা দাও ({bn(answered)}/{bn(questions.length)} উত্তর দেওয়া)
      </button>
      {dialogs}
    </div>
  );
}


/* ---------------- Mock count/time card ----------------
   Clean preset + stepper layout (inspired by popular exam apps):
   preset chips set count+time together, stepper rows fine-tune, the
   number itself is tap-to-type for any custom value (e.g. 53 / 52). */
function MockCountTime({ count, setCount, minutes, setMinutes }: {
  count: number; setCount: (n: number) => void;
  minutes: number; setMinutes: (n: number) => void;
}) {
  // Time is automatic (1 minute per question) unless the student quietly
  // customizes it via the small "বদলাও" link — no prominent toggle.
  const [custom, setCustom] = useState(false);
  const [editingTime, setEditingTime] = useState(false);
  const applyCount = (n: number) => {
    setCount(n);
    if (!custom && Number.isFinite(n)) setMinutes(n);
  };
  const applyMinutes = (n: number) => {
    setMinutes(n);
    setCustom(Number.isFinite(n) && n !== count);
  };
  const numInput = (value: number, set: (n: number) => void, aria: string, color: string, size: string) => (
    <input type="number" inputMode="numeric" aria-label={aria}
      value={Number.isFinite(value) ? value : ""} placeholder="—"
      onFocus={(e) => e.target.select()}
      onChange={(e) => set(e.target.value === "" ? NaN : Number(e.target.value))}
      className={`display-num bg-transparent text-center font-extrabold leading-none outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${size}`}
      style={{ width: `${Math.max(2, String(Number.isFinite(value) ? value : "").length) + 0.4}ch`, color }} />
  );
  return (
    <div className="card px-4 py-3.5">
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1 text-sm font-bold">প্রশ্ন</p>
        <label className="num-field flex shrink-0 cursor-text items-center gap-1.5 rounded-xl border border-[#7c5cff]/40 bg-[var(--surface2)] px-3 py-2">
          <input type="number" inputMode="numeric" aria-label="কয়টা প্রশ্ন, সংখ্যা লেখো"
            value={Number.isFinite(count) ? count : ""} placeholder="৩০"
            onFocus={(e) => e.target.select()}
            onChange={(e) => applyCount(e.target.value === "" ? NaN : Number(e.target.value))}
            onBlur={() => {
              if (!Number.isFinite(count) || count < 1) applyCount(30);
              else if (count > 200) applyCount(200);
            }}
            className="display-num w-[3ch] bg-transparent text-center text-lg font-extrabold leading-none text-[#a78bfa] outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
          <span className="text-sm font-bold text-[var(--dim)]">টি</span>
          <Pencil size={14} className="shrink-0 text-[var(--dim)]" aria-hidden />
        </label>
      </div>
      <div className="mt-2.5 flex items-center gap-1.5 text-[13px] text-[var(--dim)]">
        <Clock size={14} aria-hidden />
        <span>সময় <b className="font-bold text-[var(--text)]">{Number.isFinite(minutes) ? bn(minutes) : "—"} মিনিট</b></span>
        {!editingTime && (
          <button type="button" onClick={() => setEditingTime(true)} aria-label="সময় বদলাও"
            className="ml-1 font-semibold text-[#a78bfa]">বদলাও</button>
        )}
        {editingTime && (
          <span className="ml-auto flex items-center gap-1">
            <button type="button" aria-label="সময় এক কমাও"
              onClick={() => applyMinutes(Math.max(1, (Number.isFinite(minutes) ? minutes : 1) - 1))}
              className="grid h-7 w-7 place-items-center rounded-lg bg-[var(--surface2)] text-[var(--text)]">
              <Minus size={13} aria-hidden />
            </button>
            {numInput(minutes, applyMinutes, "সময় মিনিটে লেখো", "#2dd4bf", "text-[15px]")}
            <button type="button" aria-label="সময় এক বাড়াও"
              onClick={() => applyMinutes(Math.min(600, (Number.isFinite(minutes) ? minutes : 1) + 1))}
              className="grid h-7 w-7 place-items-center rounded-lg bg-[var(--surface2)] text-[var(--text)]">
              <Plus size={13} aria-hidden />
            </button>
            {custom && (
              <button type="button" aria-label="সময় অটো করো"
                onClick={() => { setCustom(false); if (Number.isFinite(count)) setMinutes(count); }}
                className="ml-1 font-semibold text-[#a78bfa]">অটো</button>
            )}
            <button type="button" onClick={() => setEditingTime(false)} aria-label="সময় বদলানো শেষ"
              className="ml-1 font-semibold text-[var(--dim)]">হয়ে গেছে</button>
          </span>
        )}
      </div>
    </div>
  );
}

/* ---------------- Mock setup ---------------- */
function MockView({ open }: { open: (v: View) => void }) {
  const [selectedChapters, setSelectedChapters] = useState<number[]>([]);
  const [promptKey, setPromptKey] = useState(0);
  const [scope, setScope] = useState<"all" | "board" | "college" | "important" | "analysis">("all");
  const [count, setCount] = useState(30);
  const [minutes, setMinutes] = useState(30);
  const home = useHome();

  const chapterPool = home.data
    ? home.data.chapters.filter((c) => selectedChapters.includes(c.chapter))
        .reduce((sum, c) => sum + (scope === "board" ? c.board : scope === "college" ? c.college : scope === "important" ? c.important : c.total), 0)
    : null;
  const countValid = Number.isInteger(count) && count >= 1 && count <= 200;
  const minutesValid = Number.isInteger(minutes) && minutes >= 1 && minutes <= 600;
  const chaptersValid = selectedChapters.length > 0;
  const overPool = chaptersValid && chapterPool !== null && count > chapterPool;

  const sourceLabel =
    scope === "all" ? "মিশ্র প্রশ্ন"
    : scope === "board" ? "বোর্ড প্রশ্ন"
    : scope === "college" ? "কলেজভিত্তিক প্রশ্ন"
    : scope === "important" ? "বারবার আসা প্রশ্ন"
    : "বই থেকে বিশ্লেষণ";
  const scopeLabel = `মক টেস্ট — ${sourceLabel} · ${chapterSummary(selectedChapters)}`;

  type LastMock = { chapters: number[]; scope: typeof scope; count: number; minutes: number; label: string };
  const startExam = (cfg: LastMock) => {
    open({
      name: "exam", title: cfg.label, scopeLabel: cfg.label, minutes: cfg.minutes,
      fetchArgs: { scope: cfg.scope, chapters: cfg.chapters.length < 6 ? cfg.chapters : undefined, count: cfg.count },
    });
  };

  const sourceOptions = [
    { value: "all", label: "মিশ্র", icon: Shuffle, color: "#a78bfa" },
    { value: "board", label: "বোর্ড প্রশ্ন", icon: CalendarDays, color: "#38bdf8" },
    { value: "college", label: "কলেজভিত্তিক", icon: GraduationCap, color: "#34d399" },
    { value: "important", label: "বারবার আসা প্রশ্ন", icon: Flame, color: "#ff5c7a" },
    { value: "analysis", label: "বই থেকে বিশ্লেষণ", icon: Sparkles, color: "#ffb020" },
  ] as const;

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="flex flex-1 flex-col justify-center gap-3.5">
      <ChapterMultiSelect prominent selected={selectedChapters} setSelected={setSelectedChapters} promptKey={promptKey} />

      <section aria-label="কোন প্রশ্ন থেকে আসবে" className="card px-4 py-4">
        <p className="mb-2.5 flex items-center gap-1.5 text-sm font-bold">
          <Library size={15} className="shrink-0 text-[#38bdf8]" aria-hidden /> প্রশ্নের ধরন
        </p>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="প্রশ্নের ধরন বাছো">
          {sourceOptions.map(({ value, label, icon: Icon, color }) => {
            const active = scope === value;
            return (
              <button key={value} type="button" aria-pressed={active}
                aria-label={`প্রশ্নের ধরন: ${label}${active ? " (বাছা হয়েছে)" : ""}`}
                onClick={() => setScope(value)}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-2 text-[13px] font-bold leading-none transition-all ${active ? "border-transparent bg-gradient-to-br from-[#6650d8] to-[#4f6fd8] text-white" : "border-[var(--card-border)] bg-[var(--surface2)] text-[var(--dim)]"}`}>
                <Icon size={14} aria-hidden className="shrink-0" style={{ color: active ? "#ffffff" : color }} />
                {label}
                {active && <Check size={13} aria-hidden className="shrink-0" />}
              </button>
            );
          })}
        </div>
      </section>

      <div>
        <MockCountTime count={count} setCount={setCount} minutes={minutes} setMinutes={setMinutes} />
        {chapterPool !== null && overPool && (
          <p className="mt-1.5 px-1 text-xs text-[var(--dim)]">
            মোট {bn(chapterPool)}টি প্রশ্ন আছে — যতগুলো আছে ততগুলোই আসবে।
          </p>
        )}
        {!countValid && <p className="mt-1.5 px-1 text-sm font-semibold text-[#ff8fa5]">প্রশ্নের সংখ্যা ১ থেকে ২০০-এর মধ্যে লেখো।</p>}
        {!minutesValid && <p className="mt-1.5 px-1 text-sm font-semibold text-[#ff8fa5]">সময় অন্তত ১ মিনিট লেখো।</p>}
      </div>
      </div>

      <button type="button" disabled={!countValid || !minutesValid}
        onClick={() => {
          if (!chaptersValid) { setPromptKey((k) => k + 1); return; }
          startExam({ chapters: selectedChapters, scope, count, minutes, label: scopeLabel });
        }}
        className="sticky bottom-24 z-10 mt-auto flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#6650d8] to-[#4f6fd8] py-4 text-lg font-bold text-white disabled:opacity-40">
        <Play size={20} aria-hidden /> এক্সাম শুরু করো
      </button>

    </div>
  );
}

/* ---------------- HTML Runner ---------------- */
const HTML_EXAMPLES: { name: string; code: string }[] = [
  { name: "হেডিং ও প্যারাগ্রাফ", code: `<!DOCTYPE html>\n<html>\n<head><title>Miskatul Miskat</title></head>\n<body>\n  <h1>আসসালামু আলাইকুম!</h1>\n  <h2>আমি Miskatul Miskat</h2>\n  <p>এটা আমার প্রথম <b>HTML</b> পেজ।</p>\n  <p>HSC ICT অধ্যায় ৪ প্র্যাকটিস করছি।</p>\n</body>\n</html>` },
  { name: "টেবিল", code: `<!DOCTYPE html>\n<html>\n<body>\n  <h2>Miskatul Miskat-এর রেজাল্ট শিট</h2>\n  <table border="1" cellpadding="8">\n    <tr><th>বিষয়</th><th>নম্বর</th></tr>\n    <tr><td>ICT</td><td>95</td></tr>\n    <tr><td>বাংলা</td><td>88</td></tr>\n  </table>\n</body>\n</html>` },
  { name: "লিস্ট", code: `<!DOCTYPE html>\n<html>\n<body>\n  <h2>ICT অধ্যায়সমূহ</h2>\n  <ol>\n    <li>বিশ্ব ও বাংলাদেশ প্রেক্ষিত</li>\n    <li>কমিউনিকেশন ও নেটওয়ার্কিং</li>\n    <li>সংখ্যা পদ্ধতি ও ডিজিটাল ডিভাইস</li>\n  </ol>\n  <ul>\n    <li>HTML ট্যাগ</li>\n    <li>হাইপারলিংক</li>\n  </ul>\n</body>\n</html>` },
  { name: "লিংক ও ছবি", code: `<!DOCTYPE html>\n<html>\n<body>\n  <h2>Miskatul Miskat-এর কলেজ</h2>\n  <a href="https://www.google.com" target="_blank">Google-এ যাও</a>\n  <br><br>\n  <img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='150'%3E%3Crect width='300' height='150' fill='%2338bdf8'/%3E%3Ctext x='150' y='80' font-size='20' text-anchor='middle' fill='white'%3EMy College%3C/text%3E%3C/svg%3E" alt="নমুনা ছবি" width="300">\n</body>\n</html>` },
  { name: "ফর্ম", code: `<!DOCTYPE html>\n<html>\n<body>\n  <h2>শিক্ষার্থী ফর্ম</h2>\n  <form>\n    নাম: <input type="text" value="Miskatul Miskat"><br><br>\n    রোল: <input type="number"><br><br>\n    লিঙ্গ:\n    <input type="radio" name="g"> ছেলে\n    <input type="radio" name="g"> মেয়ে<br><br>\n    <input type="submit" value="জমা দাও">\n  </form>\n</body>\n</html>` },
];

function HtmlRunner() {
  const [code, setCode] = useState(() => {
    try { return localStorage.getItem("ict-kaj-playground-html") || (HTML_EXAMPLES[0]?.code ?? ""); }
    catch { return HTML_EXAMPLES[0]?.code ?? ""; }
  });
  const [preview, setPreview] = useState(code);
  useEffect(() => {
    try { localStorage.setItem("ict-kaj-playground-html", code); } catch { /* ignore */ }
  }, [code]);
  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold"><Code2 className="text-[#34d399]" aria-hidden /> HTML রানার</h1>
              </div>
      <div className="flex flex-wrap gap-2" aria-label="নমুনা কোড">
        {HTML_EXAMPLES.map((ex) => (
          <button key={ex.name} type="button"
            onClick={() => { setCode(ex.code); setPreview(ex.code); }}
            className="card card-press rounded-full px-3.5 py-2 text-sm font-bold text-[var(--dim)]">
            {ex.name}
          </button>
        ))}
      </div>
      <label className="block">
        <span className="mb-1.5 block font-bold">তোমার HTML কোড</span>
        <textarea value={code} onChange={(e) => setCode(e.target.value)} rows={12} spellCheck={false}
          aria-label="HTML কোড এডিটর"
          className="w-full rounded-2xl border border-[var(--border)] bg-[#0d1226] p-4 font-mono text-[13px] leading-relaxed text-[#a5f3c4] outline-none focus:border-[#34d399]" />
      </label>
      <button type="button" onClick={() => setPreview(code)}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#059669] py-3.5 text-lg font-bold text-white shadow-lg shadow-[#059669]/25">
        <Play aria-hidden /> রান করো
      </button>
      <div>
        <h2 className="mb-1.5 font-bold">আউটপুট</h2>
        <iframe title="HTML আউটপুট প্রিভিউ" sandbox="" srcDoc={preview}
          className="h-80 w-full rounded-2xl border border-[var(--border)] bg-white" />
      </div>
    </div>
  );
}

/* ---------------- Logic Gate Simulator ---------------- */
const GATES = ["AND", "OR", "NOT", "NAND", "NOR", "XOR", "XNOR"] as const;
type Gate = (typeof GATES)[number];
function gateOut(g: Gate, a: number, b: number): number {
  switch (g) {
    case "AND": return a & b;
    case "OR": return a | b;
    case "NOT": return a ? 0 : 1;
    case "NAND": return (a & b) ? 0 : 1;
    case "NOR": return (a | b) ? 0 : 1;
    case "XOR": return a ^ b;
    case "XNOR": return (a ^ b) ? 0 : 1;
  }
}
const GATE_INFO: Record<Gate, string> = {
  AND: "দুই ইনপুটই 1 হলেই আউটপুট 1। Y = A·B",
  OR: "যেকোনো একটা ইনপুট 1 হলেই আউটপুট 1। Y = A + B",
  NOT: "ইনপুট উল্টে দেয়। Y = Ā",
  NAND: "AND-এর উল্টো। দুইটাই 1 হলে আউটপুট 0। Y = ¬(A·B)",
  NOR: "OR-এর উল্টো। দুইটাই 0 হলেই আউটপুট 1। Y = ¬(A + B)",
  XOR: "ইনপুট দুইটা আলাদা হলেই আউটপুট 1। Y = A ⊕ B",
  XNOR: "ইনপুট দুইটা একই হলেই আউটপুট 1। Y = ¬(A ⊕ B)",
};

function LogicGate() {
  const [gate, setGate] = useState<Gate>("AND");
  const [a, setA] = useState(1);
  const [b, setB] = useState(0);
  const [adder, setAdder] = useState<"half" | "full">("half");
  const [cin, setCin] = useState(0);
  const out = gateOut(gate, a, b);
  const rows = gate === "NOT" ? [[0, 0], [1, 0]] : [[0, 0], [0, 1], [1, 0], [1, 1]];
  const sum = adder === "half" ? a ^ b : a ^ b ^ cin;
  const carry = adder === "half" ? a & b : (a & b) | (cin & (a ^ b));

  const toggleBtn = (label: string, val: number, set: (v: number) => void) => (
    <button type="button" onClick={() => set(val ? 0 : 1)} aria-label={`ইনপুট ${label} এখন ${bn(val)}, ট্যাপ করে বদলাও`}
      className={`flex-1 rounded-2xl border-2 py-4 text-center transition-colors ${val ? "border-[#2ee6a8] bg-[#2ee6a8]/12" : "border-[var(--border)] bg-[var(--surface)]"}`}>
      <span className="block text-sm font-bold text-[var(--dim)]">ইনপুট {label}</span>
      <span className={`text-4xl font-bold ${val ? "text-[#2ee6a8]" : "text-[var(--dim)]"}`}>{bn(val)}</span>
      <span className="block text-xs text-[var(--dim)]">ট্যাপ করে বদলাও</span>
    </button>
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold"><CircuitBoard className="text-[#f472b6]" aria-hidden /> লজিক গেট সিমুলেটর</h1>
              </div>

      <div className="flex flex-wrap gap-2" aria-label="গেট বেছে নাও">
        {GATES.map((g) => (
          <button key={g} type="button" onClick={() => setGate(g)} aria-pressed={gate === g}
            className={`rounded-full px-4 py-2.5 font-mono font-bold ${gate === g ? "bg-[#db2777] text-white" : "bg-[var(--surface)] text-[var(--dim)]"}`}>
            {g}
          </button>
        ))}
      </div>
      <p className="card p-3.5 font-medium">{GATE_INFO[gate]}</p>

      <div className="flex items-stretch gap-3">
        {toggleBtn("A", a, setA)}
        {gate !== "NOT" && toggleBtn("B", b, setB)}
        <div className="flex flex-col items-center justify-center" aria-hidden>
          <ChevronRight className="text-[var(--dim)]" />
          <span className="rounded-md bg-[#db2777] px-2 py-0.5 font-mono text-xs font-bold text-white">{gate}</span>
          <ChevronRight className="text-[var(--dim)]" />
        </div>
        <div aria-label={`আউটপুট Y এখন ${bn(out)}`}
          className={`flex-1 rounded-2xl border-2 py-4 text-center ${out ? "border-[#ffb020] bg-[#ffb020]/15" : "border-[var(--border)] bg-[var(--surface)]"}`}>
          <span className="block text-sm font-bold text-[var(--dim)]">আউটপুট Y</span>
          <span className={`text-4xl font-bold ${out ? "text-[#ffb020]" : "text-[var(--dim)]"}`}>{bn(out)}</span>
          <span className="block text-xs text-[var(--dim)]">{out ? "বাতি জ্বলছে" : "বাতি নিভে আছে"}</span>
        </div>
      </div>

      <section>
        <h2 className="mb-2 font-bold">সত্যক সারণি (Truth Table)</h2>
        <table className="w-full overflow-hidden rounded-2xl bg-[var(--surface)] text-center">
          <thead>
            <tr className="bg-[var(--surface2)] text-[var(--dim)]">
              <th className="py-2.5">A</th>{gate !== "NOT" && <th>B</th>}<th>Y = {gate}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([ra, rb]) => {
              const active = ra === a && (gate === "NOT" || rb === b);
              return (
                <tr key={`${ra}-${rb}`} className={active ? "bg-[#ffb020]/15 font-bold" : ""}>
                  <td className="py-2.5">{bn(ra ?? 0)}</td>
                  {gate !== "NOT" && <td>{bn(rb ?? 0)}</td>}
                  <td>{bn(gateOut(gate, ra ?? 0, rb ?? 0))}{active ? " ← এখন" : ""}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="card p-4">
        <h2 className="flex items-center gap-2 font-bold"><Layers size={18} className="text-[#38bdf8]" aria-hidden /> অ্যাডার (যোগকারী বর্তনী)</h2>
        <div className="mt-3 flex gap-2">
          {(["half", "full"] as const).map((t) => (
            <button key={t} type="button" onClick={() => setAdder(t)} aria-pressed={adder === t}
              className={`flex-1 rounded-xl py-2.5 font-bold ${adder === t ? "bg-[#0284c7] text-white" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
              {t === "half" ? "হাফ অ্যাডার" : "ফুল অ্যাডার"}
            </button>
          ))}
        </div>
        <p className="mt-2 text-sm text-[var(--dim)]">
          উপরের A = {bn(a)}, B = {bn(b)} ইনপুটই ব্যবহার হচ্ছে।
          {adder === "half" ? " Sum = A ⊕ B, Carry = A·B" : " Sum = A ⊕ B ⊕ Cin, Carry = AB + Cin(A ⊕ B)"}
        </p>
        {adder === "full" && (
          <button type="button" onClick={() => setCin(cin ? 0 : 1)} aria-label={`ক্যারি ইনপুট Cin এখন ${bn(cin)}, ট্যাপ করে বদলাও`}
            className="mt-3 w-full rounded-xl bg-[var(--surface2)] py-3 font-bold">
            Cin (আগের ক্যারি) = {bn(cin)} — ট্যাপ করে বদলাও
          </button>
        )}
        <div className="mt-3 grid grid-cols-2 gap-3 text-center">
          <div className="rounded-xl bg-[var(--bg)] py-3">
            <p className="text-sm text-[var(--dim)]">Sum (যোগফল)</p>
            <p className="text-3xl font-bold text-[#38bdf8]">{bn(sum)}</p>
          </div>
          <div className="rounded-xl bg-[var(--bg)] py-3">
            <p className="text-sm text-[var(--dim)]">Carry (হাতে থাকা)</p>
            <p className="text-3xl font-bold text-[#ffb020]">{bn(carry)}</p>
          </div>
        </div>
      </section>
    </div>
  );
}


/* ---------------- Playground ---------------- */
function PlaygroundView({ open }: { open: (v: View) => void }) {
  const tools = [
    {
      tool: "html" as Tool, title: "HTML রানার", chapter: "অধ্যায় ৪",
      desc: "কোড লিখে আউটপুট দেখো",
      icon: Code2, color: "#34d399", bg: "from-[#0a3527] to-[#1a2145]",
    },
    {
      tool: "gate" as Tool, title: "লজিক গেট সিমুলেটর", chapter: "অধ্যায় ৩.২",
      desc: "গেট · সত্যক সারণি · অ্যাডার",
      icon: CircuitBoard, color: "#f472b6", bg: "from-[#3a1028] to-[#1a2145]",
    },
    {
      tool: "c" as Tool, title: "C প্রোগ্রামিং রানার", chapter: "অধ্যায় ৫",
      desc: "C কোড রান করো",
      icon: Terminal, color: "#fbbf24", bg: "from-[#382a0c] to-[#1a2145]",
    },
  ];
  return (
    <div className="stagger space-y-4">
      <h1 className="flex items-center gap-2.5 text-xl font-extrabold"><LogoMark size={30} /> Playground</h1>
      <div className="grid gap-3">
        {tools.map((t) => (
          <button key={t.tool} type="button" onClick={() => open({ name: "tool", tool: t.tool })}
            className={`hero-card card-press rounded-[24px] bg-gradient-to-br ${t.bg} p-4 text-left text-white`}>
            <span className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10">
                <t.icon size={21} style={{ color: t.color }} aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-lg font-bold">{t.title}</span>
                  <span className="rounded-full px-2 py-0.5 text-xs font-bold text-[#0b0e1a]" style={{ background: t.color }}>{t.chapter}</span>
                </span>
                <span className="mt-0.5 block text-sm leading-relaxed text-[#aab4d8]">{t.desc}</span>
              </span>
              <ChevronRight className="shrink-0 text-[#aab4d8]" aria-hidden />
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function ToolView({ tool, back }: { tool: Tool; back: () => void }) {
  return (
    <div className="space-y-4">
      <button type="button" onClick={back} className="card card-press flex items-center gap-1 rounded-full py-2 pl-2 pr-4 font-bold">
        <ChevronLeft aria-hidden /> Playground
      </button>
      {tool === "html" ? <HtmlRunner /> : tool === "gate" ? <LogicGate /> : <CRunner />}
    </div>
  );
}

/* ---------------- C programming runner ---------------- */
function CRunner() {
  const [code, setCode] = useState(() => {
    try { return localStorage.getItem("ict-kaj-playground-c") || (C_EXAMPLES[0]?.code ?? ""); }
    catch { return C_EXAMPLES[0]?.code ?? ""; }
  });
  const [input, setInput] = useState(() => {
    try { return localStorage.getItem("ict-kaj-playground-c-input") ?? (C_EXAMPLES[0]?.input ?? ""); }
    catch { return C_EXAMPLES[0]?.input ?? ""; }
  });
  useEffect(() => {
    try {
      localStorage.setItem("ict-kaj-playground-c", code);
      localStorage.setItem("ict-kaj-playground-c-input", input);
    } catch { /* ignore */ }
  }, [code, input]);
  const [output, setOutput] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeExample, setActiveExample] = useState(C_EXAMPLES[0]?.name ?? "");

  const run = async () => {
    // Interpreter is a lazy chunk: only C-tool users download/parse it.
    const { runC } = await import("./cRunner");
    const r = runC(code, input);
    setOutput(r.output);
    setError(r.error);
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold"><Terminal className="text-[#fbbf24]" aria-hidden /> C প্রোগ্রামিং রানার</h1>
        <p className="mt-1 text-sm text-[var(--dim)]">scanf ইনপুট নিচে দাও।</p>
      </div>
      <div className="flex flex-wrap gap-2" aria-label="নমুনা C প্রোগ্রাম">
        {C_EXAMPLES.map((ex) => (
          <button key={ex.name} type="button"
            onClick={() => { setCode(ex.code); setInput(ex.input); setActiveExample(ex.name); setOutput(null); setError(null); }}
            aria-pressed={activeExample === ex.name}
            className={`rounded-full px-3.5 py-2 text-sm font-bold ${activeExample === ex.name ? "bg-[#d97706] text-white" : "bg-[var(--surface)] text-[var(--dim)]"}`}>
            {ex.name}
          </button>
        ))}
      </div>
      <label className="block">
        <span className="mb-1.5 block font-bold">তোমার C কোড</span>
        <textarea value={code} onChange={(e) => setCode(e.target.value)} rows={14} spellCheck={false}
          aria-label="C কোড এডিটর"
          className="w-full rounded-2xl border border-[var(--border)] bg-[#0d1226] p-4 font-mono text-[13px] leading-relaxed text-[#fde68a] outline-none focus:border-[#fbbf24]" />
      </label>
      <label className="block">
        <span className="mb-1.5 block font-bold">ইনপুট (scanf-এর জন্য)</span>
        <input value={input} onChange={(e) => setInput(e.target.value)}
          aria-label="scanf ইনপুট"
          placeholder="যেমন: 15 7 — একাধিক মান স্পেস দিয়ে আলাদা করো"
          className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 font-mono outline-none focus:border-[#fbbf24]" />
      </label>
      <button type="button" onClick={() => void run()}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#d97706] py-3.5 text-lg font-bold text-white shadow-lg shadow-[#d97706]/25">
        <Play aria-hidden /> রান করো
      </button>
      {(output !== null || error) && (
        <div>
          <h2 className="mb-1.5 font-bold">আউটপুট</h2>
          <pre aria-label="প্রোগ্রামের আউটপুট" className="min-h-20 overflow-x-auto whitespace-pre-wrap rounded-2xl border border-[var(--border)] bg-[#05070f] p-4 font-mono text-[14px] leading-relaxed text-[#a5f3c4]">
            {output ? output : error ? "" : "(কোনো আউটপুট নেই — printf আছে তো?)"}
          </pre>
          {error && (
            <p role="alert" className="mt-2 rounded-2xl border border-[#ff5c7a]/50 bg-[#ff5c7a]/10 p-3.5 font-medium text-[#ffb3c1]">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------- Book reader (full-screen, ReadEra style) ----------------
   Continuous vertical scroll, pages full-width edge to edge; toolbars
   auto-hide (tap to show). Pinch / double-tap zoom with native-scroll pan,
   page slider, go-to-page, thumbnail grid, bookmarks, night mode, and
   per-page highlighting (strokes saved on-device, % coordinates so they
   stay aligned at any zoom). Pages 2 and 154 were scanned sideways in the
   source PDF and are stored rotated upright (154 is a landscape table). */
const BOOK_PAGE_KEY = "ict-kaj-book-page";
type HlStroke = { color: string; points: { x: number; y: number }[] };
const HL_KEY = "ict-kaj-book-highlights";
const HL_COLORS = ["#facc15", "#4ade80", "#f472b6", "#38bdf8"];

function loadHighlights(): Record<number, HlStroke[]> {
  try {
    const raw = JSON.parse(localStorage.getItem(HL_KEY) ?? "{}") as Record<string, HlStroke[]>;
    const out: Record<number, HlStroke[]> = {};
    for (const [k, v] of Object.entries(raw)) {
      const page = parseInt(k, 10);
      if (Number.isFinite(page) && Array.isArray(v)) out[page] = v;
    }
    // One-time: pages 2 & 154 images were rotated upright (2026-12-20);
    // rotate any strokes drawn on the old sideways pages to match.
    if (!localStorage.getItem("ict-kaj-book-highlights-rot1")) {
      for (const p of [2, 154]) {
        const list = out[p];
        if (list) {
          out[p] = list.map((st) => ({
            ...st,
            points: st.points.map((pt) => ({ x: 100 - pt.y, y: pt.x })),
          }));
        }
      }
      localStorage.setItem("ict-kaj-book-highlights-rot1", "1");
      localStorage.setItem(HL_KEY, JSON.stringify(out));
    }
    return out;
  } catch { return {}; }
}

/* One book page in the continuous scroll: the image only loads when the
   page nears the viewport, so 520 pages scroll smoothly. */
function BookPageImg({ src, alt, filter }: { src: string; alt: string; filter?: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [show, setShow] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShow(true);
          io.disconnect();
        }
      },
      { rootMargin: "60% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className="absolute inset-0 bg-white">
      {show && (
        <img src={src} alt={alt} draggable={false} loading="lazy" decoding="async" style={{ filter }}
          className="block h-full w-full select-none" />
      )}
    </div>
  );
}

function BookView({ back }: { back: () => void }) {
  const total = BOOK_PAGES.length;
  const [page, setPage] = useState(() => {
    try {
      const saved = parseInt(localStorage.getItem(BOOK_PAGE_KEY) ?? "1", 10);
      return Number.isFinite(saved) ? Math.min(Math.max(saved, 1), total) : 1;
    } catch { return 1; }
  });
  const [chrome, setChrome] = useState(true);
  const [chromeTick, setChromeTick] = useState(0);
  const [night, setNight] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [jump, setJump] = useState("");
  const [highlight, setHighlight] = useState(false);
  const [hlColor, setHlColor] = useState(HL_COLORS[0] as string);
  const [strokes, setStrokes] = useState<Record<number, HlStroke[]>>(loadHighlights);
  const [current, setCurrent] = useState<{ page: number; stroke: HlStroke } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [marks, setMarks] = useState<number[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("ict-kaj-book-marks") ?? "[]") as number[];
      return Array.isArray(raw) ? raw.filter((n) => n >= 1 && n <= total).sort((a, b) => a - b) : [];
    } catch { return []; }
  });
  const rootRef = useRef<HTMLDivElement | null>(null);
  // BACK in the reader: close grid/jump/highlight first, then exit book.
  const bookBackRef = useRef({ showGrid, jumpOpen, highlight, zoom });
  bookBackRef.current = { showGrid, jumpOpen, highlight, zoom };
  useEffect(() => registerBackInterceptor(() => {
    const st = bookBackRef.current;
    if (st.showGrid) { setShowGrid(false); return true; }
    if (st.jumpOpen) { setJumpOpen(false); return true; }
    if (st.highlight) { setHighlight(false); return true; }
    if (st.zoom > 1) { setZoom(1); zoomRef.current = 1; return true; }
    return false;
  }), []);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const zoomRef = useRef(1);
  const pageRef = useRef(page);
  const gesture = useRef({
    downX: 0, downY: 0, downTime: 0, moved: false,
    lastTapTime: 0, lastTapX: 0, lastTapY: 0,
    tapTimer: 0 as ReturnType<typeof setTimeout> | 0,
    pinchDist: 0, pinchZoom: 1, pinching: false,
  });
  const saveTimer = useRef<ReturnType<typeof setTimeout> | 0>(0);
  const scrollRaf = useRef(0);

  const showChrome = () => { setChrome(true); setChromeTick((t) => t + 1); };

  /* Toolbars auto-hide so the book owns the whole screen; tap brings
     them back (ReadEra style). */
  useEffect(() => {
    if (!chrome || highlight || showGrid || jumpOpen) return;
    const t = setTimeout(() => setChrome(false), 3500);
    return () => clearTimeout(t);
  }, [chrome, highlight, showGrid, jumpOpen, chromeTick]);

  const pageEl = (p: number) =>
    innerRef.current?.children[p - 1] as HTMLElement | undefined;

  const scrollToPage = (p: number, smooth = false) => {
    const c = scrollRef.current;
    const el = pageEl(Math.min(Math.max(p, 1), total));
    if (!c || !el) return;
    c.scrollTo({ top: Math.max(0, el.offsetTop - 6), behavior: smooth ? "smooth" : "auto" });
  };

  const goPage = (p: number, smooth = false) => {
    const next = Math.min(Math.max(p, 1), total);
    pageRef.current = next;
    setPage(next);
    scrollToPage(next, smooth);
    try { localStorage.setItem(BOOK_PAGE_KEY, String(next)); } catch { /* ignore */ }
  };

  /* Open at the last-read page; keep it across rotation/resize. */
  useEffect(() => {
    scrollToPage(pageRef.current);
    let lastW = window.innerWidth;
    const onResize = () => {
      if (window.innerWidth === lastW) return;
      lastW = window.innerWidth;
      requestAnimationFrame(() => scrollToPage(pageRef.current));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") goPage(pageRef.current + 1, true);
      else if (e.key === "ArrowLeft" || e.key === "ArrowUp") goPage(pageRef.current - 1, true);
      else if (e.key === "Escape") { setShowGrid(false); setHighlight(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total]);

  /* Current page follows the scroll position. */
  const onScroll = () => {
    if (scrollRaf.current) return;
    scrollRaf.current = requestAnimationFrame(() => {
      scrollRaf.current = 0;
      const c = scrollRef.current;
      const inner = innerRef.current;
      if (!c || !inner) return;
      const mid = c.scrollTop + c.clientHeight * 0.4;
      let lo = 0;
      let hi = inner.children.length - 1;
      let found = 0;
      while (lo <= hi) {
        const midIdx = (lo + hi) >> 1;
        const el = inner.children[midIdx] as HTMLElement;
        if (el.offsetTop <= mid) { found = midIdx; lo = midIdx + 1; }
        else hi = midIdx - 1;
      }
      const p = found + 1;
      if (p !== pageRef.current) {
        pageRef.current = p;
        setPage(p);
        if (saveTimer.current) clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(() => {
          try { localStorage.setItem(BOOK_PAGE_KEY, String(pageRef.current)); } catch { /* ignore */ }
        }, 400);
      }
    });
  };

  /* Zoom = page width scale inside the scroll area, so native scroll
     pans in every direction while zoomed and text re-renders sharp. */
  const applyZoom = (z: number, focalX: number, focalY: number) => {
    const c = scrollRef.current;
    const inner = innerRef.current;
    if (!c || !inner) return;
    const old = zoomRef.current;
    const next = Math.min(3.5, Math.max(1, z));
    if (next === old) return;
    const cx = (c.scrollLeft + focalX) / old;
    const cy = (c.scrollTop + focalY) / old;
    zoomRef.current = next;
    inner.style.width = `${next * 100}%`;
    c.scrollLeft = cx * next - focalX;
    c.scrollTop = cy * next - focalY;
    setZoom(next);
  };

  /* Pinch via touch events (non-passive so the browser doesn't take
     the gesture over); taps/highlight via pointer events. */
  useEffect(() => {
    const c = scrollRef.current;
    if (!c) return;
    const dist = (t: TouchList) => {
      const a = t[0] as Touch;
      const b = t[1] as Touch;
      return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    };
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        gesture.current.pinching = true;
        gesture.current.pinchDist = dist(e.touches);
        gesture.current.pinchZoom = zoomRef.current;
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && gesture.current.pinchDist > 0) {
        e.preventDefault();
        const a = e.touches[0] as Touch;
        const b = e.touches[1] as Touch;
        const rect = c.getBoundingClientRect();
        applyZoom(
          gesture.current.pinchZoom * (dist(e.touches) / gesture.current.pinchDist),
          (a.clientX + b.clientX) / 2 - rect.left,
          (a.clientY + b.clientY) / 2 - rect.top,
        );
      }
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        gesture.current.pinchDist = 0;
        if (zoomRef.current < 1.05 && zoomRef.current !== 1) {
          applyZoom(1, c.clientWidth / 2, c.clientHeight / 2);
        }
        setTimeout(() => { gesture.current.pinching = false; }, 60);
      }
    };
    c.addEventListener("touchstart", onTouchStart, { passive: true });
    c.addEventListener("touchmove", onTouchMove, { passive: false });
    c.addEventListener("touchend", onTouchEnd);
    c.addEventListener("touchcancel", onTouchEnd);
    return () => {
      c.removeEventListener("touchstart", onTouchStart);
      c.removeEventListener("touchmove", onTouchMove);
      c.removeEventListener("touchend", onTouchEnd);
      c.removeEventListener("touchcancel", onTouchEnd);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleFull = () => {
    try {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      else void rootRef.current?.requestFullscreen?.().catch(() => undefined);
    } catch { /* already full-screen in-app */ }
  };

  const toggleMark = () => {
    const next = marks.includes(page) ? marks.filter((m) => m !== page) : [...marks, page].sort((a, b) => a - b);
    setMarks(next);
    try { localStorage.setItem("ict-kaj-book-marks", JSON.stringify(next)); } catch { /* ignore */ }
  };

  const saveStrokes = (next: Record<number, HlStroke[]>) => {
    setStrokes(next);
    try { localStorage.setItem(HL_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };
  const undoStroke = () => {
    const list = strokes[page] ?? [];
    if (list.length === 0) return;
    saveStrokes({ ...strokes, [page]: list.slice(0, -1) });
  };
  const clearStrokes = () => {
    if ((strokes[page] ?? []).length === 0) return;
    const next = { ...strokes };
    delete next[page];
    saveStrokes(next);
  };

  /* Highlight point in % of the page under the finger, so strokes stay
     aligned at any zoom/scroll position. */
  const pagePoint = (clientX: number, clientY: number, target: EventTarget | null) => {
    const el = (target as HTMLElement | null)?.closest?.("[data-book-page]") as HTMLElement | null;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0) return null;
    return {
      page: parseInt(el.dataset.bookPage ?? "0", 10),
      x: Math.min(100, Math.max(0, ((clientX - rect.left) / rect.width) * 100)),
      y: Math.min(100, Math.max(0, ((clientY - rect.top) / rect.height) * 100)),
    };
  };

  const onPointerDown = (e: ReactPointerEvent) => {
    const g = gesture.current;
    g.downX = e.clientX; g.downY = e.clientY;
    g.downTime = Date.now(); g.moved = false;
    if (highlight) {
      (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
      const pt = pagePoint(e.clientX, e.clientY, e.target);
      if (pt && pt.page >= 1) {
        setCurrent({ page: pt.page, stroke: { color: hlColor, points: [{ x: pt.x, y: pt.y }] } });
      }
    }
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const g = gesture.current;
    if (Math.hypot(e.clientX - g.downX, e.clientY - g.downY) > 10) g.moved = true;
    if (!highlight || !current) return;
    const el = pageEl(current.page);
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pt = {
      x: Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100)),
      y: Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100)),
    };
    const last = current.stroke.points[current.stroke.points.length - 1];
    if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 0.35) return;
    setCurrent({ page: current.page, stroke: { ...current.stroke, points: [...current.stroke.points, pt] } });
  };

  const onPointerUp = (e: ReactPointerEvent) => {
    const g = gesture.current;
    if (highlight) {
      if (current && current.stroke.points.length > 1) {
        saveStrokes({
          ...strokes,
          [current.page]: [...(strokes[current.page] ?? []), current.stroke],
        });
      }
      setCurrent(null);
      return;
    }
    if (g.pinching || g.moved || Date.now() - g.downTime > 600) return;
    const now = Date.now();
    // Ignore duplicate pointerups some webviews fire for one tap.
    if (now - g.lastTapTime < 80) return;
    const isDouble = now - g.lastTapTime < 300
      && Math.hypot(e.clientX - g.lastTapX, e.clientY - g.lastTapY) < 48;
    g.lastTapTime = now; g.lastTapX = e.clientX; g.lastTapY = e.clientY;
    if (isDouble) {
      if (g.tapTimer) { clearTimeout(g.tapTimer); g.tapTimer = 0; }
      const rect = scrollRef.current?.getBoundingClientRect();
      const fx = e.clientX - (rect?.left ?? 0);
      const fy = e.clientY - (rect?.top ?? 0);
      applyZoom(zoomRef.current > 1.05 ? 1 : 2.2, fx, fy);
      return;
    }
    g.tapTimer = setTimeout(() => {
      g.tapTimer = 0;
      if (chrome) setChrome(false);
      else showChrome();
    }, 280);
  };

  const imgFilter = night ? "brightness(0.92) sepia(0.45) contrast(0.95)" : undefined;
  const toolBtn = "grid h-10 w-10 shrink-0 place-items-center rounded-full bg-black/45 text-white backdrop-blur";
  const chromeCls = `transition-opacity duration-200 ${chrome || highlight ? "opacity-100" : "pointer-events-none opacity-0"}`;

  return (
    <div ref={rootRef} className="fixed inset-0 z-50 bg-[#05070f] text-white">
      {/* Continuous vertical scroll: pages full-width, edge to edge. */}
      <div
        ref={scrollRef}
        onScroll={onScroll}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className={`absolute inset-0 ${highlight ? "touch-none overflow-hidden" : "overflow-auto"}`}
        style={{ touchAction: highlight ? "none" : "pan-x pan-y", cursor: highlight ? "crosshair" : "default" }}
        role="application"
        aria-label={`দাগানো বই, পৃষ্ঠা ${bn(page)} / ${bn(total)}`}
      >
        <div ref={innerRef} className="mx-auto flex flex-col gap-2" style={{ width: "100%" }}>
          {BOOK_PAGES.map((src, i) => {
            const p = i + 1;
            const landscapePage = BOOK_LANDSCAPE_PAGES.has(p);
            const vbH = landscapePage ? 70.7 : 141.3;
            const pageStrokes = [
              ...(strokes[p] ?? []),
              ...(current && current.page === p ? [current.stroke] : []),
            ];
            return (
              <div key={p} data-book-page={p} className="relative w-full shrink-0"
                style={{ aspectRatio: landscapePage ? "1159 / 820" : "820 / 1159" }}>
                <BookPageImg src={src} alt={`ICT দাগানো বই — পৃষ্ঠা ${bn(p)}`} filter={imgFilter} />
                {pageStrokes.length > 0 && (
                  <svg className="pointer-events-none absolute inset-0 h-full w-full"
                    viewBox={`0 0 100 ${vbH}`} preserveAspectRatio="none" aria-hidden>
                    {pageStrokes.map((st, si) => (
                      <polyline key={si} fill="none" stroke={st.color} strokeOpacity="0.45"
                        strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"
                        points={st.points.map((pt) => `${pt.x},${(pt.y * vbH) / 100}`).join(" ")} />
                    ))}
                  </svg>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Floating page pill while toolbars are hidden */}
      {!chrome && !highlight && (
        <div className="pointer-events-none absolute bottom-4 right-3 rounded-full bg-black/45 px-2.5 py-1 text-xs font-bold tabular-nums text-white/90 backdrop-blur">
          {bn(page)} / {bn(total)}
        </div>
      )}

      {/* Top bar */}
      <div className={`absolute inset-x-0 top-0 bg-gradient-to-b from-black/75 to-transparent px-3 pb-6 pt-safe ${chromeCls}`}>
        <div className="flex items-center gap-2 pt-2">
          <button type="button" onClick={back} aria-label="বই থেকে বের হও" className={toolBtn}>
            <ChevronLeft aria-hidden />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold leading-tight">দাগানো বই</p>
            <p className="text-xs text-white/70">
              পৃষ্ঠা {bn(page)} / {bn(total)}
              {zoom > 1.01 ? ` · ${bn(Math.round(zoom * 100))}%` : ""}
            </p>
          </div>
          <button type="button" aria-pressed={highlight}
            aria-label={highlight ? "হাইলাইট বন্ধ করো" : "হাইলাইট করো"}
            onClick={() => { setHighlight((v) => !v); showChrome(); }}
            className={`${toolBtn} ${highlight ? "!bg-[#ffb020] text-[#3a2a05]" : ""}`}>
            <Highlighter size={19} aria-hidden />
          </button>
          <button type="button" onClick={toggleMark} aria-pressed={marks.includes(page)}
            aria-label={marks.includes(page) ? "বুকমার্ক সরাও" : "পৃষ্ঠা বুকমার্ক করো"} className={toolBtn}>
            {marks.includes(page) ? <BookmarkCheck size={19} className="text-[#ffb020]" aria-hidden /> : <Bookmark size={19} aria-hidden />}
          </button>
          <button type="button" onClick={() => setShowGrid(true)} aria-label="সব পৃষ্ঠা দেখো" className={toolBtn}>
            <LayoutGrid size={19} aria-hidden />
          </button>
          <button type="button" onClick={() => setNight((v) => !v)} aria-pressed={night}
            aria-label={night ? "নাইট মোড বন্ধ" : "নাইট মোড"} className={toolBtn}>
            <Moon size={19} className={night ? "text-[#ffb020]" : ""} aria-hidden />
          </button>
          <button type="button" onClick={toggleFull} aria-label="ফুলস্ক্রিন" className={toolBtn}>
            <Maximize size={18} aria-hidden />
          </button>
        </div>
      </div>

      {/* Highlight toolbar */}
      {highlight && (
        <div className="absolute inset-x-0 bottom-24 flex justify-center px-3">
          <div className="flex items-center gap-2 rounded-full bg-black/70 px-3 py-2 backdrop-blur" role="toolbar" aria-label="হাইলাইট টুল">
            {HL_COLORS.map((c) => (
              <button key={c} type="button" onClick={() => setHlColor(c)} aria-pressed={hlColor === c}
                aria-label={`হাইলাইট রঙ ${c}`}
                className={`h-8 w-8 rounded-full ${hlColor === c ? "ring-2 ring-white ring-offset-2 ring-offset-black/60" : ""}`}
                style={{ background: c }} />
            ))}
            <button type="button" onClick={undoStroke} aria-label="শেষ দাগ মুছো" className={toolBtn}>
              <Undo2 size={18} aria-hidden />
            </button>
            <button type="button" onClick={clearStrokes} aria-label="এই পৃষ্ঠার সব হাইলাইট মুছো" className={toolBtn}>
              <Trash2 size={18} aria-hidden />
            </button>
            <button type="button" onClick={() => setHighlight(false)}
              className="rounded-full bg-[#ffb020] px-4 py-2 text-sm font-bold text-[#3a2a05]">
              হয়ে গেছে
            </button>
          </div>
        </div>
      )}

      {/* Bottom bar */}
      <div className={`absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-3 pt-8 ${chromeCls}`}>
        <div className="pb-safe">
          <div className="flex items-center gap-2 pb-3">
            <button type="button" disabled={page <= 1} onClick={() => { goPage(page - 1, true); showChrome(); }} aria-label="আগের পৃষ্ঠা"
              className={`${toolBtn} disabled:opacity-40`}>
              <ChevronLeft aria-hidden />
            </button>
            <input type="range" min={1} max={total} value={page} aria-label="পৃষ্ঠা স্লাইডার"
              onChange={(e) => { goPage(parseInt(e.target.value, 10)); showChrome(); }}
              className="min-w-0 flex-1 accent-[#ffb020]" />
            {jumpOpen ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const p = parseInt(jump, 10);
                  if (Number.isFinite(p) && p >= 1 && p <= total) { goPage(p); setJump(""); setJumpOpen(false); }
                }}
                className="flex shrink-0 items-center gap-1">
                <label className="sr-only" htmlFor="book-jump">পৃষ্ঠা নম্বর</label>
                <input id="book-jump" value={jump} onChange={(e) => setJump(e.target.value)} inputMode="numeric"
                  autoFocus placeholder={bn(page)}
                  className="w-16 rounded-full bg-black/50 px-3 py-2 text-center text-sm font-bold text-white outline-none ring-1 ring-white/25" />
                <button type="submit" className="rounded-full bg-[#ffb020] px-3 py-2 text-sm font-bold text-[#3a2a05]">যাও</button>
              </form>
            ) : (
              <button type="button" onClick={() => setJumpOpen(true)} aria-label="পৃষ্ঠা নম্বর লিখে যাও"
                className="shrink-0 rounded-full bg-black/45 px-3 py-2 text-sm font-bold tabular-nums backdrop-blur">
                {bn(page)} / {bn(total)}
              </button>
            )}
            <button type="button" disabled={page >= total} onClick={() => { goPage(page + 1, true); showChrome(); }} aria-label="পরের পৃষ্ঠা"
              className={`${toolBtn} disabled:opacity-40`}>
              <ChevronRight aria-hidden />
            </button>
          </div>
        </div>
      </div>

      {/* Thumbnail grid */}
      {showGrid && (
        <div className="absolute inset-0 z-[60] flex flex-col bg-[#070a16]" role="dialog" aria-modal="true" aria-label="সব পৃষ্ঠা">
          <div className="flex items-center gap-2 px-3 pb-2 pt-safe">
            <button type="button" onClick={() => setShowGrid(false)} aria-label="বন্ধ করো" className={toolBtn}>
              <X aria-hidden />
            </button>
            <h2 className="flex-1 text-lg font-bold">পৃষ্ঠা বাছো</h2>
            <span className="text-sm text-white/60">{bn(total)} পৃষ্ঠা</span>
          </div>
          {marks.length > 0 && (
            <div className="flex flex-wrap gap-1.5 px-3 pb-2">
              {marks.map((m) => (
                <button key={m} type="button" onClick={() => { goPage(m); setShowGrid(false); }}
                  className="flex items-center gap-1 rounded-full bg-[#ffb020]/15 px-2.5 py-1 text-xs font-bold text-[#ffb020]">
                  <Bookmark size={12} aria-hidden /> {bn(m)}
                </button>
              ))}
            </div>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-safe">
            <div className="grid grid-cols-4 gap-2 pb-4 sm:grid-cols-6">
              {BOOK_PAGES.map((src, i) => {
                const p = i + 1;
                return (
                  <button key={p} type="button" onClick={() => { goPage(p); setShowGrid(false); }}
                    aria-label={`পৃষ্ঠা ${bn(p)}${marks.includes(p) ? " (বুকমার্ক করা)" : ""}`}
                    aria-current={p === page ? "page" : undefined}
                    className={`relative overflow-hidden rounded-lg bg-white ${p === page ? "ring-2 ring-[#ffb020]" : ""}`}>
                    <img src={src} alt="" loading="lazy" decoding="async" draggable={false}
                      className="block aspect-[820/1159] w-full object-contain" />
                    <span className="absolute bottom-1 left-1 rounded bg-black/65 px-1.5 py-0.5 text-[12px] font-bold text-white">
                      {bn(p)}
                    </span>
                    {marks.includes(p) && (
                      <span aria-hidden className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-[#ffb020] text-[#3a2a05]">
                        <Bookmark size={11} />
                      </span>
                    )}
                    {(strokes[p]?.length ?? 0) > 0 && (
                      <span aria-hidden className="absolute left-1 top-1 h-2.5 w-2.5 rounded-full bg-[#facc15] ring-1 ring-black/40" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------------- Auto-revision quiz (spaced repetition) ---------------- */
function RevisionView({ back }: { back: () => void }) {
  const queryClient = useQueryClient();
  const [early, setEarly] = useState(false);
  const q = useQuery({
    queryKey: ["revision", early],
    queryFn: async () => {
      try {
        const r = await api.getRevisionQuestions({ limit: 30, includeUpcoming: early });
        void idbSet("revision", r);
        return r;
      } catch (e) {
        const cached = await idbGet<Awaited<ReturnType<typeof api.getRevisionQuestions>>>("revision");
        if (cached && cached.questions.length > 0) return cached;
        // Never opened revision online? Build today's queue from the
        // cached wrong-answer notebook so offline revision still works.
        const wrong = (await idbGet<Question[]>("wrong")) ?? [];
        if (wrong.length > 0) {
          const questions = wrong.slice(0, 30);
          return {
            questions, stages: questions.map(() => 0),
            dueCount: questions.length, total: wrong.length, nextDue: null,
          };
        }
        if (cached) return cached;
        throw e;
      }
    },
    staleTime: Infinity,
  });
  const questions = q.data?.questions ?? [];
  const stages = q.data?.stages ?? [];
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [results, setResults] = useState<boolean[]>([]);
  const [done, setDone] = useState(false);
  const current = questions[idx];

  const pick = (i: number) => {
    if (picked !== null || !current) return;
    setPicked(i);
    const correct = i === current.answer;
    setResults((r) => [...r, correct]);
    void (async () => {
      try { await api.recordAttempt({ questionId: current.id, correct }); }
      catch { queueOutbox({ type: "attempt", questionId: current.id, correct }); }
    })();
  };
  const next = () => {
    setPicked(null);
    if (idx + 1 >= questions.length) {
      setDone(true);
      void queryClient.invalidateQueries({ queryKey: ["home"] });
    } else setIdx(idx + 1);
  };

  const correctCount = results.filter(Boolean).length;
  const masteredCount = results.filter((ok, i) => ok && (stages[i] ?? 0) >= 2).length;
  const returnCount = results.length - masteredCount;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button type="button" onClick={back} aria-label="পেছনে যাও" className="card card-press grid h-10 w-10 shrink-0 place-items-center rounded-full">
          <ChevronLeft aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <RotateCcw className="text-[#ff8fa5]" aria-hidden /> আজকের রিভিশন
          </h1>
        </div>
      </div>

      {q.isPending && <LoadingSkeleton label="রিভিশনের প্রশ্ন লোড হচ্ছে…" />}
      {q.isError && <p className="py-10 text-center">লোড করা যায়নি। <button type="button" className="font-bold text-[#a78bfa]" onClick={() => q.refetch()}>আবার চেষ্টা করো</button></p>}

      {!q.isPending && !done && questions.length === 0 && (
        <div className="card p-6 text-center">
          <p className="text-lg font-bold">{(q.data?.total ?? 0) > 0 ? "আজকের রিভিশন শেষ! 🎉" : "রিভিশনের লাইনে এখনো কিছু নেই"}</p>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
            {(q.data?.total ?? 0) > 0
              ? q.data?.nextDue
                ? `পরের রিভিশন ${new Date(q.data.nextDue).toLocaleDateString("bn-BD", { day: "numeric", month: "long" })}`
                : "সব প্রশ্ন আয়ত্তে এসেছে।"
              : "ভুল প্রশ্ন এখানে রিভিশনে আসবে।"}
          </p>
          {(q.data?.total ?? 0) > 0 && !early && (
            <button type="button" onClick={() => setEarly(true)}
              className="btn-glow mt-4 rounded-full bg-gradient-to-br from-[#7c5cff] to-[#5b8cff] px-5 py-2.5 font-bold text-white">
              আগেভাগেই রিভিশন করো
            </button>
          )}
        </div>
      )}

      {!done && current && (
        <>
          <div>
            <div className="flex items-center justify-between text-sm font-bold">
              <span>প্রশ্ন {bn(idx + 1)} / {bn(questions.length)}</span>
              <span className="text-[#2ee6a8]">ঠিক {bn(correctCount)}টি</span>
            </div>
            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-[var(--surface2)]" role="progressbar"
              aria-valuenow={idx + 1} aria-valuemin={1} aria-valuemax={questions.length} aria-label="রিভিশনের অগ্রগতি">
              <div className="h-full rounded-full bg-[#ff5c7a] transition-all" style={{ width: `${((idx + 1) / questions.length) * 100}%` }} />
            </div>
          </div>

          <article className="card p-4">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="rounded-full px-2 py-0.5 font-bold text-[#0b0e1a]" style={{ background: chapterColor(current.chapter) }}>
                অধ্যায় {bn(current.chapter)}
              </span>
              <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 font-semibold text-[var(--dim)]">{current.label}</span>
              <span className="rounded-full bg-[#ff5c7a]/15 px-2 py-0.5 font-bold text-[#ff8fa5]">
                {(stages[idx] ?? 0) >= 2 ? "শেষ ধাপ — ঠিক হলেই আয়ত্তে" : (stages[idx] ?? 0) === 1 ? "দ্বিতীয় ধাপ" : "প্রথম রিভিশন"}
              </span>
            </div>
            <h2 className="mt-2.5 whitespace-pre-line text-[17px] font-semibold leading-relaxed">{current.question}</h2>
            <div className="mt-3 grid gap-2">
              {current.options.map((opt, i) => {
                const isAnswer = i === current.answer;
                const isPicked = i === picked;
                const revealed = picked !== null;
                return (
                  <button key={i} type="button" onClick={() => pick(i)}
                    aria-label={`অপশন ${OPT[i]}: ${opt}`}
                    className={`flex items-center gap-3 rounded-2xl border px-3.5 py-3 text-left text-[16px] font-medium transition-all ${
                      revealed && isAnswer ? "border-[#2ee6a8] bg-[#2ee6a8]/12"
                      : revealed && isPicked ? "border-[#ff5c7a] bg-[#ff5c7a]/12"
                      : "border-[var(--border)] bg-[var(--surface2)] active:border-[var(--accent)]"
                    }`}>
                    <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-bold ${
                      revealed && isAnswer ? "bg-[#2ee6a8] text-[#06281c]"
                      : revealed && isPicked ? "bg-[#ff5c7a] text-white"
                      : "bg-[var(--bg)] text-[var(--dim)]"}`}>
                      {revealed && isAnswer ? <Check size={16} aria-hidden /> : revealed && isPicked ? <X size={16} aria-hidden /> : OPT[i]}
                    </span>
                    <span className="min-w-0 whitespace-pre-line">{opt}</span>
                  </button>
                );
              })}
            </div>
            {picked !== null && (
              <div className="mt-3 rounded-2xl border border-[var(--card-border)] bg-[var(--bg)]/60 p-3.5">
                <p className={`font-bold ${picked === current.answer ? "text-[#2ee6a8]" : "text-[#ff8fa5]"}`}>
                  {picked === current.answer
                    ? (stages[idx] ?? 0) >= 2 ? "ঠিক উত্তর — এই প্রশ্নটা আয়ত্তে এসেছে! 🎉" : "ঠিক উত্তর! পরের রিভিশন আরো পরে আসবে।"
                    : `ভুল হয়েছে — সঠিক উত্তর: ${OPT[current.answer]}) ${current.options[current.answer] ?? ""}। কাল আবার আসবে।`}
                </p>
                <p className="mt-1 leading-relaxed text-[var(--dim)]"><b className="text-[var(--text)]">ব্যাখ্যা:</b> {current.explanation}</p>
              </div>
            )}
          </article>

          <button type="button" disabled={picked === null} onClick={next}
            className="btn-glow w-full rounded-2xl bg-gradient-to-br from-[#7c5cff] to-[#5b8cff] py-3.5 font-bold text-white disabled:opacity-40">
            {idx + 1 >= questions.length ? "রেজাল্ট দেখো" : "পরের প্রশ্ন →"}
          </button>
        </>
      )}

      {done && (
        <div className="card p-6 text-center">
          <Trophy className="mx-auto text-[#ffb020]" size={44} aria-hidden />
          <h2 className="mt-2 text-2xl font-bold">রিভিশন শেষ!</h2>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl bg-[var(--bg)] px-1 py-3.5">
              <p className="text-xl font-bold text-[#2ee6a8]">{bn(correctCount)}/{bn(results.length)}</p>
              <p className="text-[12px] text-[var(--dim)]">ঠিক হয়েছে</p>
            </div>
            <div className="rounded-2xl bg-[var(--bg)] px-1 py-3.5">
              <p className="text-xl font-bold text-[#ffb020]">{bn(masteredCount)}টি</p>
              <p className="text-[12px] text-[var(--dim)]">আয়ত্তে এসেছে</p>
            </div>
            <div className="rounded-2xl bg-[var(--bg)] px-1 py-3.5">
              <p className="text-xl font-bold text-[#ff8fa5]">{bn(returnCount)}টি</p>
              <p className="text-[12px] text-[var(--dim)]">আবার আসবে</p>
            </div>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-[var(--dim)]">
            {returnCount === 0 ? "সব প্রশ্ন আয়ত্তে! 💪" : "বাকিগুলো আবার রিভিশনে আসবে।"}
          </p>
          <button type="button" onClick={back}
            className="btn-glow mt-4 rounded-full bg-gradient-to-br from-[#7c5cff] to-[#5b8cff] px-6 py-3 font-bold text-white">
            ফিরে যাও
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------------- Notifications ---------------- */
function NotificationsView({ back, reminderDue, open }: {
  back: () => void; reminderDue: boolean; open: (v: View) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button type="button" onClick={back} aria-label="পেছনে যাও" className="card card-press grid h-10 w-10 shrink-0 place-items-center rounded-full">
          <ChevronLeft aria-hidden />
        </button>
        <h1 className="flex items-center gap-2 text-2xl font-bold"><Bell className="text-[#ffb020]" aria-hidden /> নোটিফিকেশন</h1>
      </div>

      {reminderDue && (
        <button type="button"
          onClick={() => open({ name: "exam", title: "আজকের চ্যালেঞ্জ", scopeLabel: "ডেইলি চ্যালেঞ্জ", minutes: 10, fetchArgs: { scope: "daily", count: 10 } })}
          className="flex w-full items-start gap-3 rounded-2xl border border-[#ffb020]/50 bg-[#ffb020]/10 p-4 text-left">
          <BellRing className="mt-0.5 shrink-0 text-[#ffb020]" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block font-bold">আজকের প্র্যাকটিস এখনো বাকি!</span>
            <span className="block text-sm text-[var(--dim)]">ডেইলি চ্যালেঞ্জ দিয়ে শুরু করো।</span>
          </span>
          <ChevronRight className="shrink-0" aria-hidden />
        </button>
      )}

      <article className="card flex items-center gap-3 p-4">
        <LogoMark size={44} />
        <div className="min-w-0 flex-1">
          <h2 className="font-bold">স্বাগতম MCQix-এ! 🎉</h2>
          <p className="mt-0.5 text-sm text-[var(--dim)]">{APP_NAME} · {APP_TAGLINE}</p>
        </div>
      </article>

      {!reminderDue && (
        <p className="px-1 text-center text-sm text-[var(--dim)]">আর কোনো নোটিফিকেশন নেই।</p>
      )}
    </div>
  );
}

/* ---------------- Streak calendar ---------------- */
const BN_MONTHS = ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"];
const BN_WEEKDAYS = ["রবি", "সোম", "মঙ্গল", "বুধ", "বৃহঃ", "শুক্র", "শনি"];

function StreakView({ back }: { back: () => void }) {
  const home = useHome();
  const d = home.data;
  const nowDhaka = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Dhaka" }));
  const [cursor, setCursor] = useState(() => ({ year: nowDhaka.getFullYear(), month: nowDhaka.getMonth() }));

  const counts = new Map((d?.practiceDays ?? []).map((p) => [p.date, p.count]));
  const firstDay = new Date(cursor.year, cursor.month, 1);
  const daysInMonth = new Date(cursor.year, cursor.month + 1, 0).getDate();
  const startBlank = firstDay.getDay();
  const todayStr = todayKey();
  const keyOf = (day: number) =>
    `${cursor.year}-${String(cursor.month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  let activeDays = 0;
  let monthPractice = 0;
  for (let day = 1; day <= daysInMonth; day++) {
    const c = counts.get(keyOf(day)) ?? 0;
    if (c > 0) { activeDays++; monthPractice += c; }
  }
  const move = (delta: number) => {
    setCursor((cur) => {
      const next = new Date(cur.year, cur.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button type="button" onClick={back} aria-label="পেছনে যাও" className="card card-press grid h-10 w-10 shrink-0 place-items-center rounded-full">
          <ChevronLeft aria-hidden />
        </button>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Flame className="text-[#ffb020]" aria-hidden /> স্ট্রিক ক্যালেন্ডার
        </h1>
      </div>

      <section className="rounded-3xl bg-gradient-to-br from-[#3a2a05] via-[#1c2340] to-[#0e2a3a] p-5 text-center text-white">
        <p className="text-5xl font-bold">🔥 {bn(d?.streak ?? 0)}</p>
        <p className="mt-1 text-sm text-[#9aa3c7]">
          দিনের ধারাবাহিক প্র্যাকটিস{d && d.todayCount > 0 ? ` · আজ ${bn(d.todayCount)}টি প্রশ্ন হয়েছে` : " · আজ এখনো প্র্যাকটিস হয়নি"}
        </p>
      </section>

      <section className="card p-4">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => move(-1)} aria-label="আগের মাস" className="grid h-10 w-10 place-items-center rounded-full bg-[var(--surface2)]">
            <ChevronLeft aria-hidden />
          </button>
          <h2 className="flex-1 text-center text-lg font-bold">{BN_MONTHS[cursor.month]} {bn(cursor.year)}</h2>
          <button type="button" onClick={() => move(1)} aria-label="পরের মাস"
            disabled={cursor.year > nowDhaka.getFullYear() || (cursor.year === nowDhaka.getFullYear() && cursor.month >= nowDhaka.getMonth())}
            className="grid h-10 w-10 place-items-center rounded-full bg-[var(--surface2)] disabled:opacity-30">
            <ChevronRight aria-hidden />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-7 gap-1 text-center text-xs font-bold text-[var(--dim)]" aria-hidden>
          {BN_WEEKDAYS.map((w) => <span key={w} className="py-1">{w}</span>)}
        </div>
        <div className="grid grid-cols-7 gap-1" role="grid" aria-label={`${BN_MONTHS[cursor.month]} ${bn(cursor.year)} স্ট্রিক ক্যালেন্ডার`}>
          {Array.from({ length: startBlank }).map((_, i) => <span key={`blank-${i}`} />)}
          {Array.from({ length: daysInMonth }).map((_, i) => {
            const day = i + 1;
            const key = keyOf(day);
            const count = counts.get(key) ?? 0;
            const isToday = key === todayStr;
            const isFuture = key > todayStr;
            return (
              <div key={key} role="gridcell"
                aria-label={`${bn(day)} ${BN_MONTHS[cursor.month]}${count > 0 ? `, ${bn(count)}টি প্র্যাকটিস` : ", প্র্যাকটিস হয়নি"}${isToday ? ", আজ" : ""}`}
                className={`flex aspect-square flex-col items-center justify-center rounded-xl text-sm font-bold ${
                  count > 0 ? "bg-[#ffb020]/25 text-[#ffb020]"
                  : isFuture ? "text-[var(--dim)] opacity-40"
                  : "bg-[var(--surface2)] text-[var(--dim)]"
                } ${isToday ? "ring-2 ring-[#7c5cff]" : ""}`}>
                {count > 0 ? <Flame size={15} aria-hidden /> : null}
                <span className="leading-none">{bn(day)}</span>
                {count > 0 && <span className="text-[12px] leading-none opacity-80">{bn(count)}টি</span>}
              </div>
            );
          })}
        </div>

        <p className="mt-3 text-center text-sm text-[var(--dim)]">
          এই মাসে <b className="text-[var(--text)]">{bn(activeDays)} দিন</b> · <b className="text-[var(--text)]">{bn(monthPractice)}টি</b> প্রশ্ন
        </p>
      </section>
    </div>
  );
}

/* ---------------- Offline download ----------------
   Sizes measured from the real bundle (2026-12-20): app JS+CSS+HTML
   ≈ 0.54 MB, question-bank payload ≈ 1 MB, marked book 520 pages
   ≈ 21.8 MB after recompression (560px WebP q40, 2026-12-20 full review; was 30.1 MB at 620px). Book pages load on demand, so the
   app itself stays light to install; the full offline pack is opt-in. */
async function runOfflineDownload(
  full: boolean,
  onProgress: (label: string, pct: number) => void,
): Promise<{ sent: number }> {
  if (!navigator.onLine) throw new Error("offline");
  onProgress("অফলাইন রেজাল্ট সিঙ্ক হচ্ছে…", 2);
  const sent = await flushOutbox();
  onProgress("প্রশ্ন ব্যাংক ডাউনলোড হচ্ছে…", 5);
  const bank = await downloadBank(true, (done, totalCh) =>
    onProgress(
      `প্রশ্ন ব্যাংক ডাউনলোড হচ্ছে — অধ্যায় ${bn(done)}/${bn(totalCh)}`,
      full ? 5 + Math.round((done / totalCh) * 15) : 5 + Math.round((done / totalCh) * 90),
    ));
  if (!bank || bank.length === 0) throw new Error("bank");
  markOfflineReady(false);
  if (full) {
    // Warm the browser cache with every book page so the book opens offline too.
    const pages = BOOK_PAGES.length;
    let failed = 0;
    for (let i = 0; i < pages; i += 8) {
      const results = await Promise.all(BOOK_PAGES.slice(i, i + 8).map((src) =>
        fetch(src).then((r) => (r.ok ? r.blob() : null)).catch(() => null)));
      failed += results.filter((r) => r === null).length;
      const done = Math.min(pages, i + 8);
      onProgress(`দাগানো বই ডাউনলোড হচ্ছে — পৃষ্ঠা ${bn(done)}/${bn(pages)}`,
        20 + Math.round((done / pages) * 80));
    }
    if (failed > 0) throw new Error("book");
    markOfflineReady(true);
  }
  return { sent };
}

function OfflineDownloadCard() {
  const online = useOnline();
  const queryClient = useQueryClient();
  const [ready, setReady] = useState(readOfflineReady);
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState<{ label: string; pct: number } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void (async () => {
      const at = await bankCachedAt();
      if (at) setReady((r) => (r.bankAt ? r : { ...r, bankAt: at }));
    })();
  }, []);

  const start = async () => {
    setConfirming(false);
    setMsg(null);
    setProgress({ label: "ডাউনলোড হচ্ছে…", pct: 1 });
    try {
      await runOfflineDownload(true, (label, pct) => setProgress({ label, pct }));
      setReady(readOfflineReady());
      void queryClient.invalidateQueries({ queryKey: ["home"] });
      setMsg({ ok: true, text: "ডাউনলোড শেষ ✓" });
    } catch {
      setReady(readOfflineReady());
      setMsg({ ok: false, text: "ডাউনলোড হয়নি — আবার চেষ্টা করো।" });
    } finally {
      setProgress(null);
    }
  };

  const busy = progress !== null;
  const done = ready.fullAt !== null;

  return (
    <section aria-label="Download for Offline" className="card relative overflow-hidden p-4">
      <span aria-hidden className="pointer-events-none absolute inset-0"
        style={{ backgroundImage: "linear-gradient(150deg, rgba(14,165,164,0.14), transparent 60%)" }} />
      <div className="relative">
        <button type="button" disabled={!online || busy} onClick={() => setConfirming(true)}
          aria-label="Download for Offline — সবকিছু ডাউনলোড করো"
          className="flex w-full items-center gap-3 text-left disabled:opacity-50">
          <span className="icon-tile h-11 w-11 shrink-0">
            <Download size={21} className="text-[#2ee6a8]" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] font-bold">Download for Offline</span>
            <span className="block text-sm text-[var(--dim)]">
              {done
                ? `ডাউনলোড করা আছে · ${new Date(ready.fullAt as number).toLocaleDateString("bn-BD")}`
                : online ? "সবকিছু · বইসহ · প্রায় ৪৭ MB" : "অফলাইনে আছো"}
            </span>
          </span>
          {done && !busy
            ? <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#2ee6a8]/15 text-[#2ee6a8]"><Check size={17} /></span>
            : <ChevronRight className="shrink-0 text-[var(--dim)]" aria-hidden />}
        </button>

        {confirming && !busy && (
          <div className="pop-in mt-3 rounded-2xl bg-[var(--bg)] p-3.5" role="alertdialog" aria-label="ডাউনলোড নিশ্চিতকরণ">
            <p className="font-semibold">আপনি কি সত্যিই ডাউনলোড করতে চান? বইসহ প্রায় ৪৭ MB ডেটা লাগবে — Wi-Fi-তে ডাউনলোড করা ভালো।</p>
            <div className="mt-2.5 flex gap-2">
              <button type="button" onClick={() => void start()}
                className="btn-glow-teal flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-br from-[#0ea5a4] to-[#2ee6a8] px-4 py-3 font-bold text-white">
                <Download size={17} aria-hidden /> হ্যাঁ, ডাউনলোড করো
              </button>
              <button type="button" onClick={() => setConfirming(false)}
                className="card card-press rounded-xl px-5 py-3 font-bold">
                না
              </button>
            </div>
          </div>
        )}

        {progress && (
          <div className="mt-3">
            <p className="text-sm font-semibold">{progress.label} ({bn(progress.pct)}%)</p>
            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-[var(--surface2)]" role="progressbar"
              aria-valuenow={progress.pct} aria-valuemin={0} aria-valuemax={100} aria-label="ডাউনলোড অগ্রগতি">
              <div className="h-full rounded-full bg-gradient-to-r from-[#0ea5a4] to-[#2ee6a8] transition-all"
                style={{ width: `${progress.pct}%` }} />
            </div>
          </div>
        )}
        {msg && !busy && (
          <p className={`mt-2.5 text-sm font-medium ${msg.ok ? "text-[#2ee6a8]" : "text-[#ff8fa5]"}`}>{msg.text}</p>
        )}
      </div>
    </section>
  );
}

/* ---------------- Profile ---------------- */
function ProfileView({ open, settings, updateSettings }: {
  open: (v: View) => void;
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
}) {
  const home = useHome();
  const d = home.data;
  const [editing, setEditing] = useState(false);
  const [nameDraft, setNameDraft] = useState(settings.name);
  const [bioDraft, setBioDraft] = useState(settings.bio);
  const [classDraft, setClassDraft] = useState(settings.classLevel);
  const [batchDraft, setBatchDraft] = useState(settings.batch);
  const fileRef = useRef<HTMLInputElement>(null);
  const acc = d && d.practiced > 0 ? Math.round((d.practiceCorrect / d.practiced) * 100) : null;
  // Guest-first: profile editing (name/photo/class/batch/bio) works without
  // login; sign-in is optional (bottom of Profile) and only adds account
  // sync at publish (Supabase Auth) — see DATA-PLAN.
  const signedIn = settings.email.trim().length > 0;
  const xp = d ? d.practiceCorrect * 10 + d.mockCount * 25 + d.streak * 5 : 0;

  const startEdit = () => {
    setNameDraft(settings.name);
    setBioDraft(settings.bio);
    setClassDraft(settings.classLevel);
    setBatchDraft(settings.batch);
    setEditing(true);
  };
  const saveEdit = () => {
    updateSettings({
      name: nameDraft.trim(), bio: bioDraft.trim().slice(0, 120),
      classLevel: classDraft, batch: batchDraft,
    });
    setEditing(false);
  };

  const [photoError, setPhotoError] = useState<string | null>(null);
  const onPhoto = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setPhotoError("এটা ছবির ফাইল নয় — JPG/PNG ছবি বেছে নাও।");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setPhotoError("ছবিটা অনেক বড় (২০ MB-র বেশি) — ছোট ছবি বেছে নাও।");
      return;
    }
    setPhotoError(null);
    const reader = new FileReader();
    reader.onerror = () => setPhotoError("ছবিটা পড়া যায়নি — অন্য ছবি চেষ্টা করো।");
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => setPhotoError("এই ছবিটা খোলা যায়নি (HEIC হলে JPG করে নাও) — অন্য ছবি চেষ্টা করো।");
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement("canvas");
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const side = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
        updateSettings({ photo: canvas.toDataURL("image/jpeg", 0.85) });
        setPhotoError(null);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="stagger space-y-7">
      <div className="flex items-center gap-2.5">
        <LogoMark size={30} />
        <h1 className="flex-1 text-xl font-extrabold">প্রোফাইল</h1>
        <button type="button" onClick={() => open({ name: "settings" })} aria-label="সেটিংস"
          className="card card-press grid h-10 w-10 place-items-center rounded-full">
          <SettingsIcon size={19} aria-hidden />
        </button>
      </div>

      {/* Section 1 — the user's own account and collections */}
      <section aria-label="আমার অ্যাকাউন্ট" className="space-y-4">
      <ProfileSectionHeading>আমার অ্যাকাউন্ট</ProfileSectionHeading>
      <section className="hero-card relative rounded-[28px] bg-gradient-to-br from-[#2a2060] via-[#1a2145] to-[#0b2c42] p-5 text-white">
        <div className="flex flex-col items-center text-center">
          {/* Display only — photo/name change lives inside Edit */}
          <span className="dev-border shrink-0 rounded-full p-[2.5px] shadow-[0_10px_28px_rgba(56,189,248,0.18)]">
            {settings.photo ? (
              <img src={settings.photo} alt="তোমার প্রোফাইলের ছবি" decoding="async" className="h-24 w-24 rounded-full object-cover ring-2 ring-[#1a2145]" />
            ) : (
              <span aria-hidden className="grid h-24 w-24 place-items-center rounded-full bg-gradient-to-br from-[#7c5cff] to-[#38bdf8] text-white ring-2 ring-[#1a2145]">
                <GraduationCap size={44} />
              </span>
            )}
          </span>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" aria-label="ছবি বেছে নাও"
            onChange={(e) => { onPhoto(e.target.files?.[0]); e.target.value = ""; }} />
          <div className="mt-3.5 min-w-0 max-w-full">
            <h2 className="flex items-center justify-center gap-1.5 text-[28px] font-extrabold leading-tight">
              <span className="truncate">{settings.name || "HSC শিক্ষার্থী"}</span>
            </h2>
            <p className="mt-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.07] px-3 py-1 text-[13px] font-semibold text-[#b9c2e4] ring-1 ring-white/10">
                HSC {bn(settings.batch)} ব্যাচ · {settings.classLevel} শ্রেণি
                {!signedIn && (
                  <>
                    <span aria-hidden className="text-[#5f6a94]">·</span>
                    <User size={12} aria-hidden /> গেস্ট মোড
                  </>
                )}
              </span>
            </p>
            {settings.bio ? (
              <p className="mt-2 text-[15px] leading-snug text-[#dfe4ff]">{settings.bio}</p>
            ) : !editing ? (
              <button type="button" onClick={startEdit} className="mt-1.5 text-sm font-semibold text-[#a78bfa]">
                + ছোট্ট বায়ো যোগ করো
              </button>
            ) : null}
          </div>
          {/* Edit unlocks after the login/guest choice; before that the
              same spot offers login instead. */}
          {!editing && (settings.authChoice || settings.email || settings.name || settings.photo ? (
            <button type="button" onClick={startEdit}
              aria-label="প্রোফাইল এডিট করো"
              className="absolute right-4 top-4 z-10 flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-2 text-sm font-bold text-white ring-1 ring-white/15">
              <Pencil size={14} aria-hidden /> এডিট
            </button>
          ) : (
            <button type="button" onClick={() => open({ name: "signin" })}
              aria-label="লগইন অথবা গেস্ট মোড বাছো"
              className="absolute right-4 top-4 z-10 flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-2 text-sm font-bold text-white ring-1 ring-white/15">
              <User size={14} aria-hidden /> লগইন
            </button>
          ))}
        </div>

        {/* Quick stats chips */}
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          <button type="button" onClick={() => open({ name: "streak" })}
            aria-label="স্ট্রিক ক্যালেন্ডার দেখো"
            className="rounded-2xl bg-white/[0.06] px-1 py-2.5 ring-1 ring-white/10">
            <span className="display-num flex items-center justify-center gap-1 text-lg font-extrabold text-[#ffb020]">
              <Flame size={17} aria-hidden />{bn(d?.streak ?? 0)}
            </span>
            <span className="block text-[12px] text-[#9aa3c7]">দিনের স্ট্রিক</span>
          </button>
          <div className="rounded-2xl bg-white/[0.06] px-1 py-2.5 ring-1 ring-white/10">
            <span className="display-num flex items-center justify-center gap-1 text-lg font-extrabold text-[#a78bfa]">
              <Zap size={17} aria-hidden />{bn(xp)}
            </span>
            <span className="block text-[12px] text-[#9aa3c7]">XP পয়েন্ট</span>
          </div>
          <div className="rounded-2xl bg-white/[0.06] px-1 py-2.5 ring-1 ring-white/10">
            <span className="display-num flex items-center justify-center gap-1 text-lg font-extrabold text-[#2ee6a8]">
              <Target size={17} aria-hidden />{acc === null ? "—" : `${bn(acc)}%`}
            </span>
            <span className="block text-[12px] text-[#9aa3c7]">সঠিক হার</span>
          </div>
        </div>

        {photoError && (
          <p role="alert" className="mt-3 rounded-2xl bg-[#ff5c7a]/15 px-3.5 py-2.5 text-sm font-semibold text-[#ffb3c1]">{photoError}</p>
        )}
        {editing && (
          <div className="pop-in mt-4 rounded-3xl bg-white/[0.05] p-4 ring-1 ring-white/10">
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => fileRef.current?.click()}
                aria-label="প্রোফাইলের ছবি বদলাও"
                className="flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-2 text-sm font-bold ring-1 ring-white/15">
                <Camera size={15} aria-hidden /> ছবি বদলাও
              </button>
              {settings.photo && (
                <button type="button" onClick={() => updateSettings({ photo: "" })}
                  className="text-sm font-semibold text-[#9aa3c7] underline">
                  ছবি সরাও
                </button>
              )}
            </div>

            <label className="mt-4 block">
              <span className="mb-1 block text-sm font-bold">নাম</span>
              <input value={nameDraft} onChange={(e) => setNameDraft(e.target.value)}
                placeholder="তোমার নাম লেখো" aria-label="তোমার নাম" maxLength={60}
                className="w-full rounded-2xl border border-white/15 bg-white/5 px-4 py-2.5 text-white outline-none focus:border-[#a78bfa]" />
            </label>

            <label className="mt-3 block">
              <span className="mb-1 flex items-baseline justify-between text-sm font-bold">
                বায়ো
                <span className="text-xs font-semibold text-[#9aa3c7]">{bn(bioDraft.length)}/{bn(120)}</span>
              </span>
              <textarea value={bioDraft} onChange={(e) => setBioDraft(e.target.value.slice(0, 120))}
                placeholder="নিজের সম্পর্কে এক লাইনে লেখো…" aria-label="বায়ো" rows={2} maxLength={120}
                className="w-full resize-none rounded-2xl border border-white/15 bg-white/5 px-4 py-2.5 text-white outline-none focus:border-[#a78bfa]" />
            </label>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 block text-sm font-bold">শ্রেণি</span>
                <select value={classDraft} aria-label="শ্রেণি বাছো"
                  onChange={(e) => setClassDraft(e.target.value)}
                  className="w-full rounded-2xl border border-white/15 bg-[#1c2340] px-3.5 py-2.5 font-semibold text-white outline-none">
                  <option value="একাদশ">একাদশ শ্রেণি</option>
                  <option value="দ্বাদশ">দ্বাদশ শ্রেণি</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-bold">HSC ব্যাচ</span>
                <select value={batchDraft} aria-label="HSC ব্যাচ বাছো"
                  onChange={(e) => setBatchDraft(e.target.value)}
                  className="w-full rounded-2xl border border-white/15 bg-[#1c2340] px-3.5 py-2.5 font-semibold text-white outline-none">
                  {["2026", "2027", "2028", "2029"].map((y) => (
                    <option key={y} value={y}>HSC {bn(y)}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mt-4 flex gap-2">
              <button type="button" onClick={saveEdit}
                className="btn-glow flex-1 rounded-2xl bg-gradient-to-br from-[#7c5cff] to-[#5b8cff] py-3 text-[16px] font-bold text-white">
                সেভ করো
              </button>
              <button type="button" onClick={() => setEditing(false)}
                className="rounded-2xl bg-white/10 px-5 py-3 font-bold ring-1 ring-white/15">
                বাতিল
              </button>
            </div>
          </div>
        )}
      </section>

      {home.isPending && <LoadingSkeleton />}
      {d && (
        <section aria-label="তোমার পরিসংখ্যান" className="grid grid-cols-3 gap-2 text-center">
          {[
            [bn(d.mockCount), "মোট পরীক্ষা"],
            [bn(d.practiced), "মোট প্র্যাকটিস"],
            [d.mockCount > 0 ? `${bn(d.mockBestPct)}%` : "—", "সেরা স্কোর"],
          ].map(([v, l]) => (
            <div key={l} className="card px-1 py-3.5">
              <p className="display-num text-lg font-extrabold">{v}</p>
              <p className="text-[12px] text-[var(--dim)]">{l}</p>
            </div>
          ))}
        </section>
      )}

      <section className="grid gap-2" aria-label="আমার সংগ্রহ">
        {[
          {
            label: "সেভ করা প্রশ্ন", sub: d ? `${bn(d.bookmarkCount)}টি` : "বুকমার্ক",
            icon: Bookmark, color: "#38bdf8",
            onClick: () => open({ name: "set", title: "সেভ করা প্রশ্ন (বুকমার্ক)", kind: "bookmarks" }),
          },
          {
            label: "ভুলের খাতা", sub: d ? (d.revisionDue > 0 ? `${bn(d.wrongCount)}টি ভুল · রিভিশন ${bn(d.revisionDue)}টি বাকি` : `${bn(d.wrongCount)}টি ভুল`) : "ভুল ও রিভিশন",
            icon: RotateCcw, color: "#ffb020",
            onClick: () => open({ name: "set", title: "ভুলের খাতা", kind: "wrong" }),
          },
        ].map((row) => (
          <button key={row.label} type="button" onClick={row.onClick}
            className="card card-press flex items-center gap-3 p-4 text-left">
            <row.icon className="shrink-0" style={{ color: row.color }} aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block font-bold">{row.label}</span>
              <span className="block text-sm text-[var(--dim)]">{row.sub}</span>
            </span>
            <ChevronRight className="shrink-0 text-[var(--dim)]" aria-hidden />
          </button>
        ))}

      </section>

      {/* Optional sign-in, kept small — guest mode runs everything */}
      <button type="button" onClick={() => open({ name: "signin" })}
        className="card card-press flex w-full items-center gap-3 px-4 py-3 text-left">
        <span className="icon-tile h-9 w-9 shrink-0">
          <Mail size={17} className="text-[#a78bfa]" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-bold">{signedIn ? "অ্যাকাউন্ট" : "সাইন ইন"}</span>
          <span className="block truncate text-xs text-[var(--dim)]">
            {signedIn ? settings.email : "ঐচ্ছিক — গেস্ট মোডেই সব চলবে"}
          </span>
        </span>
        <ChevronRight size={18} className="shrink-0 text-[var(--dim)]" aria-hidden />
      </button>
      </section>

      {/* Section 2 — updates & downloads */}
      <section aria-label="আপডেট ও ডাউনলোড" className="space-y-3">
        <ProfileSectionHeading>আপডেট ও ডাউনলোড</ProfileSectionHeading>
        <a href="https://whatsapp.com/channel/0029Vb9hs0ZAInPjTiDNqH3X" target="_blank" rel="noreferrer"
          aria-label="WhatsApp চ্যানেল ফলো করো — Miskatul Miskat, অ্যাপ আপডেট পেতে"
          className="card card-press relative block overflow-hidden p-4">
          <span aria-hidden className="pointer-events-none absolute inset-0"
            style={{ backgroundImage: "linear-gradient(150deg, rgba(37,211,102,0.12), transparent 60%)" }} />
          <span className="relative flex items-center gap-3">
            <span className="icon-tile h-11 w-11 shrink-0">
              <MessageCircle size={21} className="text-[#25d366]" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">WhatsApp চ্যানেল</span>
              <span className="block text-sm text-[var(--dim)]">Miskatul Miskat⚡ · আপডেট পেতে ফলো করো</span>
            </span>
            <ChevronRight className="shrink-0 text-[var(--dim)]" aria-hidden />
          </span>
        </a>
        <OfflineDownloadCard />
      </section>

      {/* Section 3 — About Developer: compact entry; tapping opens the
          full-screen biography page (DeveloperView). */}
      <section aria-label="About Developer" className="space-y-3">
        <ProfileSectionHeading>About Developer</ProfileSectionHeading>
        <button type="button" onClick={() => open({ name: "developer" })}
          aria-label="About Developer — Miskatul Miskat সম্পর্কে জানো"
          className="card card-press flex w-full items-center gap-3.5 p-4 text-left">
          <span className="dev-border shrink-0 rounded-full p-[2px]">
            <img src={developerPhoto} alt="" aria-hidden loading="lazy" decoding="async"
              className="h-12 w-12 rounded-full object-cover object-[50%_18%]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[17px] font-bold">Miskatul Miskat</span>
            <span className="block text-sm text-[var(--dim)]">MCQix-এর নির্মাতা</span>
          </span>
          <ChevronRight className="shrink-0 text-[var(--dim)]" aria-hidden />
        </button>
      </section>

      {/* Install our other apps — on Profile, below About Developer */}
      <section aria-label="Install our other apps" className="space-y-3">
        <ProfileSectionHeading>Install our other apps</ProfileSectionHeading>
        <div className="hero-card relative overflow-hidden rounded-[24px] bg-gradient-to-br from-[#0a3527] via-[#14213d] to-[#1a2145] p-5 text-white">
          <div className="flex items-center gap-3.5">
            <img src={studyCrackerLogo} alt="Study Cracker লোগো" loading="lazy" decoding="async"
              className="h-12 w-12 shrink-0 rounded-2xl bg-white object-cover ring-1 ring-white/25" />
            <div className="min-w-0 flex-1">
              <h3 className="text-lg font-extrabold leading-tight">Study Cracker</h3>
              <p className="text-sm text-[#a9c6c0]">Track your study · ফ্রি স্টাডি টাইম ট্র্যাকার</p>
            </div>
          </div>
          <p className="mt-3 text-[15px] leading-relaxed text-[#c9d8e8]">
            পড়ার টাইমার, ডেইলি গোল, স্ট্রিক, পরীক্ষার কাউন্টডাউন আর বাংলায় রিমাইন্ডার —
            অফলাইনেও চলে, লগইন লাগে না।
          </p>
          <a href="https://miskatulmiskat.pages.dev/download/" target="_blank" rel="noreferrer"
            aria-label="Study Cracker ডাউনলোড করো"
            className="btn-glow-teal mt-4 flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-[#0ea5a4] to-[#2ee6a8] py-3.5 text-[16px] font-bold text-white transition-transform duration-200 hover:-translate-y-0.5 active:scale-[0.98]">
            <Download size={19} aria-hidden /> ডাউনলোড করো
          </a>
        </div>
      </section>

    </div>
  );
}

/* ---------------- About Developer (full-screen biography page) ----------------
   Personal-branding showcase opened from the compact Profile row.
   Social links hide behind icon buttons; raw URLs never show. */
function DeveloperView({ back }: { back: () => void }) {
  return (
    <div className="stagger space-y-6">
      <div className="flex items-center gap-2.5">
        <button type="button" onClick={back} aria-label="প্রোফাইলে ফিরে যাও"
          className="card card-press grid h-10 w-10 shrink-0 place-items-center rounded-full">
          <ChevronLeft aria-hidden />
        </button>
        <h1 className="text-xl font-extrabold">About Developer</h1>
      </div>

      {/* Profile pic + name, role and bio */}
      <div className="dev-border rounded-[29px] p-[1.5px] shadow-[0_18px_44px_rgba(4,6,26,0.45)]">
        <div className="hero-card relative overflow-hidden rounded-[28px] bg-gradient-to-b from-[#141a38] to-[#0b1026] text-white">
          <div className="relative aspect-[4/5] overflow-hidden sm:aspect-[16/10]">
            <img src={developerPhoto} alt="Miskatul Miskat-এর ছবি" decoding="async"
              className="dev-photo absolute inset-0 h-full w-full object-cover object-[50%_18%]" />
            <div aria-hidden className="absolute inset-0"
              style={{ backgroundImage: "linear-gradient(to top, rgba(9,12,30,0.94) 0%, rgba(9,12,30,0.45) 34%, transparent 58%)" }} />
            <div aria-hidden className="dev-sheen absolute inset-y-0 w-1/3"
              style={{ backgroundImage: "linear-gradient(90deg, transparent, rgba(255,255,255,0.14), transparent)" }} />
            <div className="absolute inset-x-0 bottom-0 p-5">
              <span className="dev-rise inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-[#c9d4ff] ring-1 ring-white/20 backdrop-blur-sm">
                <Sparkles size={13} className="text-[#2ee6a8]" aria-hidden /> MCQix-এর নির্মাতা
              </span>
              <h2 className="dev-rise mt-2.5 text-[32px] font-extrabold leading-tight" style={{ animationDelay: "0.12s" }}>
                Miskatul Miskat
              </h2>
              <p className="dev-rise mt-1 text-[15px] font-semibold text-[#a9c6ff]" style={{ animationDelay: "0.24s" }}>
                Student | Web Developer | Designer
              </p>
            </div>
          </div>
          <p className="dev-rise relative p-5 pt-4 text-[15px] leading-relaxed text-[#c3cbec]" style={{ animationDelay: "0.32s" }}>
            ওয়েব ডেভেলপমেন্ট, AI টুলস আর গ্রাফিক ডিজাইন নিয়ে কাজ করতে ভালোবাসি।
            HSC শিক্ষার্থীদের প্রস্তুতি সহজ করতেই MCQix বানিয়েছি — সাজেশন বা মতামত থাকলে মেসেজ দাও।
          </p>
        </div>
      </div>

      {/* Website / Facebook / Instagram / WhatsApp — one tidy row each,
          links hidden behind the rows */}
      <section aria-label="যোগাযোগ" className="space-y-3">
        <ProfileSectionHeading>যোগাযোগ</ProfileSectionHeading>
        <div className="grid gap-2">
          {DEVELOPER_SOCIALS.map((s, i) => (
            <a key={s.label} href={s.href} target="_blank" rel="noreferrer"
              aria-label={s.aria}
              className="card card-press dev-rise flex items-center gap-3.5 p-4"
              style={{ animationDelay: `${0.15 + i * 0.09}s` }}>
              <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl"
                style={{ background: s.bg, color: s.color, boxShadow: `inset 0 0 0 1px ${s.ring}` }}>
                <s.icon size={22} strokeWidth={1.9} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{s.label}</span>
                <span className="block text-sm text-[var(--dim)]">{s.sub}</span>
              </span>
              <ChevronRight className="shrink-0 text-[var(--dim)]" aria-hidden />
            </a>
          ))}
        </div>
      </section>

      {/* MCQix about — integrated here once */}
      <section aria-label="অ্যাপ সম্পর্কে" className="card flex items-center gap-3.5 p-4">
        <LogoMark size={42} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">{APP_NAME}</p>
          <p className="text-sm text-[var(--dim)]">{APP_TAGLINE} · সংস্করণ ৩.২</p>
        </div>
      </section>
    </div>
  );
}

function ProfileSectionHeading({ children }: { children: string }) {
  return (
    <h2 className="flex items-center gap-2.5 px-1 text-[15px] font-bold text-[var(--dim)]">
      <span aria-hidden className="h-4 w-1 rounded-full bg-gradient-to-b from-[#7c5cff] to-[#38bdf8]" />
      {children}
    </h2>
  );
}

// Developer socials (user-supplied 2026-12-20, links verified by Muse).
// Icon buttons only — the raw URLs/number stay hidden behind the taps.
const DEVELOPER_SOCIALS = [
  {
    label: "Website", sub: "আমার পোর্টফোলিও দেখো",
    aria: "Miskatul Miskat-এর ওয়েবসাইট",
    href: "https://miskatulmiskat.pages.dev/", icon: Globe,
    bg: "rgba(124,92,255,0.17)", color: "#a78bfa", ring: "rgba(124,92,255,0.42)",
  },
  {
    label: "Facebook", sub: "ফলো করো",
    aria: "Facebook-এ Miskatul Miskat",
    href: "https://www.facebook.com/miskatulmiskatt", icon: Facebook,
    bg: "rgba(24,119,242,0.16)", color: "#5ea3fa", ring: "rgba(24,119,242,0.4)",
  },
  {
    label: "Instagram", sub: "ফলো করো",
    aria: "Instagram-এ Miskatul Miskat",
    href: "https://www.instagram.com/miskat_insta", icon: Instagram,
    bg: "linear-gradient(45deg, rgba(240,148,51,0.22), rgba(220,39,67,0.22), rgba(188,24,136,0.22))",
    color: "#f472b6", ring: "rgba(220,39,67,0.4)",
  },
  {
    label: "WhatsApp", sub: "মেসেজ দাও · সাজেশন জানাও",
    aria: "WhatsApp-এ Miskatul Miskat-কে মেসেজ দাও",
    href: "https://wa.me/8801788576615", icon: MessageCircle,
    bg: "rgba(37,211,102,0.15)", color: "#3ddc84", ring: "rgba(37,211,102,0.4)",
  },
];


/* ---------------- Sign in (guest-first) ----------------
   Real auth ships at Cloudflare publish with Supabase Auth (free tier,
   Google OAuth + email). Until then nothing here fakes a login: the app
   runs fully as guest and an email is only saved on this device. */
/* First-entry gate: a new user is asked to log in (recommended) or
   continue as guest before anything else. Either choice unlocks the
   whole app and is remembered; existing profiles never see it. */
function AuthGate({ updateSettings }: {
  updateSettings: (patch: Partial<Settings>) => void;
}) {
  const [notice, setNotice] = useState<string | null>(null);
  // Guest step: name (required) + profile picture (optional) before unlock.
  const [step, setStep] = useState<"login" | "guest">("login");
  const [guestName, setGuestName] = useState("");
  const [guestPhoto, setGuestPhoto] = useState("");
  const guestFileRef = useRef<HTMLInputElement | null>(null);
  const onGuestPhoto = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 20 * 1024 * 1024) {
      setNotice("ছবিটা নেওয়া যায়নি — ছোট JPG/PNG ছবি বেছে নাও।");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => setNotice("এই ছবিটা খোলা যায়নি — অন্য ছবি চেষ্টা করো।");
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement("canvas");
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const side = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
        setGuestPhoto(canvas.toDataURL("image/jpeg", 0.85));
        setNotice(null);
      };
      img.src = String(reader.result ?? "");
    };
    reader.readAsDataURL(file);
  };
  // Name and photo are optional: saving empty (or skipping) still
  // unlocks every feature.
  const saveGuest = () => {
    const name = guestName.trim();
    updateSettings({
      authChoice: "guest",
      ...(name ? { name } : {}),
      ...(guestPhoto ? { photo: guestPhoto } : {}),
    });
  };
  return (
    <div role="dialog" aria-modal="true" aria-label="লগইন অথবা গেস্ট মোড বাছো"
      className="fixed inset-0 z-50 overflow-y-auto bg-[var(--bg)]">
      <div className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center px-5 py-10 pt-safe pb-safe">
        {step === "login" ? (
        <div className="stagger space-y-5">
          <section className="hero-card rounded-[28px] bg-gradient-to-br from-[#2a2060] via-[#1a2145] to-[#0b2c42] p-6 text-center text-white">
            <div className="flex justify-center"><LogoMark size={72} /></div>
            <h1 className="mt-3 text-[26px] font-extrabold leading-tight">MCQix-এ স্বাগতম</h1>
            <p className="mt-0.5 text-sm font-bold tracking-wide text-[#c4b5fd]">{APP_TAGLINE}</p>
            <p className="mx-auto mt-3 max-w-[300px] text-[15px] leading-relaxed text-[#dfe4ff]">
              গেস্ট মোডেই সব ফিচার চলবে। প্রোগ্রেস এই ফোনেই সেভ থাকে।
            </p>
          </section>

          <div className="space-y-3">
            <button type="button"
              onClick={() => { void signInWithGoogle().then((r) => { if (!r.ok) setNotice(r.message); }); }}
              className="flex w-full items-center justify-center gap-3 rounded-2xl bg-white py-3.5 text-[17px] font-bold text-[#1f1f1f] shadow-md">
              <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden>
                <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/>
                <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
                <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
                <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/>
              </svg>
              Google দিয়ে লগইন
            </button>


            {notice && (
              <p role="status" className="card pop-in p-4 text-sm leading-relaxed text-[var(--dim)]">{notice}</p>
            )}

            <p className="px-1 pt-1 text-center text-[13.5px] leading-relaxed text-[var(--dim)]">
              Gmail দিয়ে লগইন করতে না চাইলে
              <span className="font-bold text-[var(--text)]"> গেস্ট হিসেবে চালু করুন</span> —
              গেস্ট মোডেও সব ফিচার চলবে, কোনো ফিচার বন্ধ থাকবে না।
            </p>
            <button type="button"
              onClick={() => { setNotice(null); setStep("guest"); }}
              className="card card-press w-full py-3.5 text-[17px] font-bold">
              গেস্ট হিসেবে চালু করুন
            </button>
          </div>
        </div>
        ) : (
        <div className="stagger space-y-5">
          <section className="hero-card rounded-[28px] bg-gradient-to-br from-[#2a2060] via-[#1a2145] to-[#0b2c42] p-6 text-center text-white">
            <div className="flex justify-center">
              <button type="button" onClick={() => guestFileRef.current?.click()}
                aria-label="প্রোফাইল ছবি দাও"
                className="relative shrink-0 rounded-full">
                {guestPhoto ? (
                  <img src={guestPhoto} alt="তোমার প্রোফাইল ছবি" className="h-24 w-24 rounded-full object-cover ring-2 ring-white/30" />
                ) : (
                  <span aria-hidden className="grid h-24 w-24 place-items-center rounded-full bg-gradient-to-br from-[#7c5cff] to-[#38bdf8] text-white ring-2 ring-white/20">
                    <GraduationCap size={44} />
                  </span>
                )}
                <span aria-hidden className="absolute -bottom-1 -right-1 grid h-8 w-8 place-items-center rounded-full bg-[#ffb020] text-[#431407] ring-2 ring-[#1a2145]">
                  <Camera size={15} />
                </span>
              </button>
              <input ref={guestFileRef} type="file" accept="image/*" className="hidden" aria-label="ছবি বেছে নাও"
                onChange={(e) => { onGuestPhoto(e.target.files?.[0]); e.target.value = ""; }} />
            </div>
            <h1 className="mt-3 text-[24px] font-extrabold leading-tight">গেস্ট মোড</h1>
            <p className="mt-1 text-[15px] text-[#dfe4ff]">নাম আর ছবি দিলে প্রোফাইলটা সুন্দর হবে — না দিলেও সব ফিচার চলবে।</p>
          </section>

          <form onSubmit={(e) => { e.preventDefault(); saveGuest(); }} className="space-y-3">
            <label className="sr-only" htmlFor="guest-name">তোমার নাম</label>
            <div className="relative">
              <User size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]" aria-hidden />
              <input id="guest-name" type="text" autoComplete="name" maxLength={60}
                value={guestName} onChange={(e) => setGuestName(e.target.value)}
                placeholder="তোমার নাম লেখো"
                className="field w-full rounded-2xl py-3.5 pl-11 pr-3 outline-none" />
            </div>
            {notice && (
              <p role="status" className="card pop-in p-4 text-sm leading-relaxed text-[var(--dim)]">{notice}</p>
            )}
            <button type="submit" className="btn-glow w-full rounded-2xl bg-gradient-to-br from-[#7c5cff] to-[#5b8cff] py-3.5 text-[17px] font-bold text-white">
              সেভ করে শুরু করো
            </button>
            <button type="button" onClick={saveGuest}
              className="card card-press w-full py-3.5 text-[16px] font-bold">
              নাম/ছবি ছাড়াই শুরু করো
            </button>
            <button type="button" onClick={() => { setNotice(null); setStep("login"); }}
              className="w-full py-2 text-sm font-semibold text-[var(--dim)]">
              লগইনে ফিরো
            </button>
          </form>
        </div>
        )}
      </div>
    </div>
  );
}

function SignInView({ back, settings, updateSettings }: {
  back: () => void; settings: Settings; updateSettings: (patch: Partial<Settings>) => void;
}) {
  const [notice, setNotice] = useState<string | null>(null);


  return (
    <div className="stagger space-y-5">
      <div className="flex items-center gap-2">
        <button type="button" onClick={back} aria-label="ফিরে যাও" className="card card-press grid h-10 w-10 shrink-0 place-items-center rounded-full">
          <ChevronLeft aria-hidden />
        </button>
        <h1 className="text-[28px] font-extrabold">সাইন ইন</h1>
      </div>

      <section className="hero-card rounded-[28px] bg-gradient-to-br from-[#2a2060] via-[#1a2145] to-[#0b2c42] p-6 text-center text-white">
        <div className="flex justify-center"><LogoMark size={64} /></div>
        <h2 className="mt-3 text-2xl font-extrabold">MCQix-এ স্বাগতম</h2>
        <p className="mt-0.5 text-sm font-bold tracking-wide text-[#c4b5fd]">{APP_TAGLINE}</p>
        <p className="mt-3 inline-block max-w-full truncate rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-[#c4b5fd]">
          {settings.email ? settings.email : "গেস্ট মোড"}
        </p>
      </section>

      <div className="space-y-3">
        <button type="button"
          onClick={() => { void signInWithGoogle().then((r) => { if (!r.ok) setNotice(r.message); }); }}
          className="flex w-full items-center justify-center gap-3 rounded-2xl bg-white py-3.5 text-[17px] font-bold text-[#1f1f1f] shadow-md">
          <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden>
            <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/>
            <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
            <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
            <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/>
          </svg>
          Google দিয়ে সাইন ইন
        </button>


        {notice && (
          <p role="status" className="card pop-in p-4 text-sm leading-relaxed text-[var(--dim)]">{notice}</p>
        )}

        <p className="px-1 text-center text-[13.5px] leading-relaxed text-[var(--dim)]">
          Gmail দিয়ে লগইন করতে না চাইলে গেস্ট হিসেবে চালু করুন — সব ফিচারই চলবে।
        </p>
        <button type="button"
          onClick={() => { updateSettings({ email: "", authChoice: "guest" }); back(); }}
          className="card card-press w-full py-3.5 text-[17px] font-bold">
          গেস্ট হিসেবে চালু করুন
        </button>
      </div>
    </div>
  );
}

/* ---------------- Settings ---------------- */
function SettingsView({ back, settings, updateSettings }: {
  back: () => void;
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
}) {
  const queryClient = useQueryClient();
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetMsg, setResetMsg] = useState<string | null>(null);
  const [notifPerm, setNotifPerm] = useState<string>(
    typeof Notification !== "undefined" ? Notification.permission : "unsupported",
  );
  const [examNameDraft, setExamNameDraft] = useState(settings.examName);
  const [examDateDraft, setExamDateDraft] = useState(settings.examDate);

  const requestNotification = async () => {
    if (typeof Notification === "undefined") { setNotifPerm("unsupported"); return; }
    try {
      const perm = await Notification.requestPermission();
      setNotifPerm(perm);
      if (perm === "granted") {
        try {
          new Notification(APP_NAME, { body: "রিমাইন্ডার চালু হয়েছে।" });
        } catch { /* shell may block */ }
      }
    } catch {
      setNotifPerm(Notification.permission);
    }
  };

  const reset = useMutation({
    mutationFn: () => api.resetProgress({}),
    onSuccess: async () => {
      try { localStorage.removeItem("ict-kaj-outbox"); } catch { /* ignore */ }
      await idbSet("home", null);
      await idbSet("wrong", []);
      await idbSet("bookmarks", []);
      await idbSet("revision", null);
      try { localStorage.removeItem("ict-kaj-last-mock"); } catch { /* ignore */ }
      setConfirmReset(false);
      setResetMsg("সব ডেটা মুছে ফেলা হয়েছে।");
      void queryClient.invalidateQueries();
    },
    onError: () => setResetMsg("মুছতে পারিনি — আবার চেষ্টা করো।"),
  });

  const toggle = (on: boolean, label: string, onClick: () => void) => (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onClick}
      className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${on ? "bg-[#2ee6a8]" : "bg-[var(--surface2)]"}`}>
      <span aria-hidden className={`absolute top-1 h-6 w-6 rounded-full bg-white transition-all ${on ? "left-7" : "left-1"}`} />
    </button>
  );

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <button type="button" onClick={back} aria-label="পেছনে যাও" className="card card-press grid h-10 w-10 shrink-0 place-items-center rounded-full">
          <ChevronLeft aria-hidden />
        </button>
        <h1 className="flex items-center gap-2 text-2xl font-bold"><SettingsIcon className="text-[var(--dim)]" aria-hidden /> সেটিংস</h1>
      </div>

      {/* Appearance */}
      <section className="card p-4">
        <h2 className="flex items-center gap-2 text-lg font-bold">
          {settings.theme === "dark" ? <Moon className="text-[#a78bfa]" aria-hidden /> : <Sun className="text-[#ffb020]" aria-hidden />}
          থিম
        </h2>
        <div className="mt-3 flex items-center gap-3">
          <p className="min-w-0 flex-1 font-semibold">ডার্ক মোড</p>
          {toggle(settings.theme === "dark", "ডার্ক মোড চালু/বন্ধ",
            () => updateSettings({ theme: settings.theme === "dark" ? "light" : "dark" }))}
        </div>
      </section>

      {/* Exam countdown */}
      <section className="card p-4">
        <h2 className="flex items-center gap-2 text-lg font-bold"><CalendarDays className="text-[#38bdf8]" aria-hidden /> পরীক্ষার কাউন্টডাউন</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateSettings({ examName: examNameDraft.trim() || "পরীক্ষা", examDate: examDateDraft || settings.examDate });
          }}
          className="mt-3 space-y-2">
          <label className="block">
            <span className="mb-1 block text-sm font-bold">পরীক্ষার নাম</span>
            <input value={examNameDraft} onChange={(e) => setExamNameDraft(e.target.value)} aria-label="পরীক্ষার নাম"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3.5 py-2.5 outline-none focus:border-[var(--accent)]" />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-bold">পরীক্ষার তারিখ</span>
            <input type="date" value={examDateDraft} onChange={(e) => setExamDateDraft(e.target.value)} aria-label="পরীক্ষার তারিখ"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3.5 py-2.5 outline-none focus:border-[var(--accent)]" />
          </label>
          <button type="submit" className="btn-glow w-full rounded-xl bg-gradient-to-br from-[#7c5cff] to-[#5b8cff] py-2.5 font-bold text-white">
            সেভ করো
          </button>
        </form>
      </section>

      {/* Reminder */}
      <section className="card p-4">
        <h2 className="flex items-center gap-2 text-lg font-bold"><Bell className="text-[#ffb020]" aria-hidden /> প্র্যাকটিস রিমাইন্ডার</h2>
        <div className="mt-3 flex items-center gap-3">
          <p className="min-w-0 flex-1 font-semibold">প্রতিদিনের রিমাইন্ডার</p>
          {toggle(settings.reminderEnabled, "প্রতিদিনের রিমাইন্ডার চালু/বন্ধ",
            () => updateSettings({ reminderEnabled: !settings.reminderEnabled }))}
        </div>
        <p className="mt-2 text-sm text-[var(--dim)]">রিমাইন্ডার শুধু অ্যাপ খোলা থাকলেই কাজ করে।</p>
        <label className="mt-4 flex items-center gap-3">
          <span className="flex-1 font-semibold">রিমাইন্ডারের সময়</span>
          <input type="time" value={settings.reminderTime} aria-label="রিমাইন্ডারের সময়"
            onChange={(e) => updateSettings({ reminderTime: e.target.value || "20:00" })}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface2)] px-3 py-2 font-bold outline-none" />
        </label>
        {notifPerm === "default" ? (
          <button type="button" onClick={requestNotification}
            className="mt-4 flex items-center gap-2 rounded-full bg-[#ffb020] px-4 py-2 font-bold text-[#431407]">
            <BellRing size={16} aria-hidden /> ব্রাউজার নোটিফিকেশন চালু করো
          </button>
        ) : (
          <p className="mt-3 text-sm text-[var(--dim)]">
            {notifPerm === "granted" ? "ব্রাউজার নোটিফিকেশন চালু আছে ✓"
              : notifPerm === "denied" ? "ব্রাউজার নোটিফিকেশন বন্ধ আছে"
              : "ব্রাউজার নোটিফিকেশন সাপোর্ট করে না"}
          </p>
        )}
      </section>

      {/* Reset */}
      <section className="rounded-2xl border border-[#ff5c7a]/40 bg-[#ff5c7a]/5 p-4">
        <h2 className="flex items-center gap-2 font-bold text-[#ff8fa5]"><Trash2 size={18} aria-hidden /> ডেটা রিসেট</h2>
        <p className="mt-1.5 text-sm text-[var(--dim)]">সব প্র্যাকটিস ডেটা মুছে যাবে।</p>
        {resetMsg && <p className="mt-2 text-sm font-medium">{resetMsg}</p>}
        {!confirmReset ? (
          <button type="button" onClick={() => setConfirmReset(true)}
            className="mt-3 rounded-full border border-[#ff5c7a]/60 px-4 py-2.5 font-bold text-[#ff8fa5]">
            সব প্র্যাকটিস ডেটা মুছো
          </button>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={reset.isPending} onClick={() => reset.mutate()}
              className="rounded-full bg-[#ff5c7a] px-4 py-2.5 font-bold text-white disabled:opacity-60">
              {reset.isPending ? "মুছছি…" : "হ্যাঁ, নিশ্চিত মুছো"}
            </button>
            <button type="button" onClick={() => setConfirmReset(false)}
              className="card card-press rounded-full px-4 py-2.5 font-bold">
              বাতিল
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
