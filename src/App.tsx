import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
Bell, BookOpen, Bookmark, BookmarkCheck, Brain, CalendarDays, Camera, Check,
ChevronDown, ChevronLeft, ChevronRight, CircuitBoard, Clock, Database, Code2, Cpu, Download, Earth, Eye, EyeOff, Facebook, Flame, Globe, Instagram,
Flag, GraduationCap, Home, Layers, Library, Maximize, Minus, Moon, MoonStar, Network, Pencil, Play, Plus, RotateCcw, Scale, Search,
Settings as SettingsIcon, Sprout, Sun , MessageCircle, Repeat2, FlaskConical, BarChart3,
Shapes, Shuffle, Sparkles, Star, Target, Terminal, Timer, Trash2, Trophy, User, WifiOff,
Highlighter, LayoutGrid, Lightbulb, Undo2,
X, Zap
} from "lucide-react";
import { api } from "./api";
import {
bankCachedAt, cachePackUrls, clearOfflineFull, downloadBank, flushOutbox, idbGet, idbSet, loadCachedBank, requestPersistentStorage, verifyOfflinePack,
localBankIndex, localExam, localSet, markOfflineReady, queueOutbox, readOfflineReady, readOutbox,
type BankIndex, type HomeData, type Question,
} from "./offline";
import { C_EXAMPLES, runC } from "./cRunner";
import developerPhoto from "./assets/developer.jpg";
import studyCrackerLogo from "./assets/study-cracker-logo.jpg";
import { BOOK_PAGES, BOOK_LANDSCAPE_PAGES } from "./bookPages";
import logoPng from "./assets/mcqix-logo.png";
import { signInWithGoogle, signOutGoogle, currentGoogleUser, onGoogleAuthChange, supabaseConfigured, savedGoogleUser, saveGoogleUser } from "./supabase";
import { registerBackInterceptor, runBackInterceptors } from "./backGuard";
import { useNotifications, markNotificationRead, markAllNotificationsRead } from "./notifications";
import { useUpdateAvailable, applyUpdate } from "./update";
import { Q_IMAGES } from "./qImages";
import { loadUserData } from "./store";

// English Vocabulary (bundled word data) loads on demand so Home stays light.
const VocabView = lazy(() => import("./VocabView"));
const SqlPlayground = lazy(() => import("./SqlPlayground"));
const TopologyPlayground = lazy(() => import("./TopologyPlayground"));
import { NoteButton } from "./GuidePanel";

type Tab = "home" | "exam" | "memorizing" | "playground" | "profile";
type Tool = "html" | "gate" | "c" | "sql" | "topology";
type View =
  | { name: "tab" }
  | { name: "set"; title: string; kind: "board" | "college" | "chapter" | "search" | "bookmarks" | "wrong" | "important"; subject?: string; source?: string; year?: number; chapter?: number; paper?: number; chapterName?: string; query?: string }
  | { name: "subject"; subject: string }
  | { name: "cq"; title: string; subject: string; kind?: "board" | "college"; paper?: number; year?: number; board?: string; query?: string; chapter?: number }
  | { name: "exam"; title: string; scopeLabel: string; minutes: number; mode?: "exam" | "quick"; retryQuestions?: Question[]; fetchArgs: Parameters<typeof api.getExamQuestions>[0] }
  | { name: "bank"; mode?: "year" | "college" | "chapter" }
  | { name: "sbank"; subject: string; mode: "year" | "college" | "chapter" }
  | { name: "tool"; tool: Tool }
  | { name: "book" }
  | { name: "revision" }
  | { name: "notifications" }
  | { name: "streak" }
  | { name: "settings" }
  | { name: "developer" }
  | { name: "account" }
  | { name: "pick"; action: "important" | "book" }
  | { name: "vocab" }
  | { name: "exam-setup"; mode: "mock" | "quick" };

// Subject layer: ICT + Civics, Geography, Islamic History, Agriculture.
// Each subject's bank rows are tagged with its id; screens read
// name/colors from this config.
const SUBJECTS = [
  { id: "ict", name: "ICT", fullName: "তথ্য ও যোগাযোগ প্রযুক্তি", icon: Cpu, grad: "from-[#2A2118] to-[#2A2118]", ring: "ring-[#3A3358]", color: "#C97B3D", papers: false },
  { id: "civics", name: "পৌরনীতি", fullName: "পৌরনীতি ও সুশাসন", icon: Scale, grad: "from-[#2A2118] to-[#2A2118]", ring: "ring-[#3A3358]", color: "#A87C50", papers: true },
  { id: "geography", name: "ভূগোল", fullName: "ভূগোল ও পরিবেশ", icon: Earth, grad: "from-[#2A2118] to-[#2A2118]", ring: "ring-[#3A3358]", color: "#2FA37C", papers: true },
  { id: "islamic-history", name: "ইসলামের ইতিহাস", fullName: "ইসলামের ইতিহাস ও সংস্কৃতি", icon: MoonStar, grad: "from-[#2A2118] to-[#2A2118]", ring: "ring-[#3A3358]", color: "#E8A04C", papers: true },
  { id: "agriculture", name: "কৃষি শিক্ষা", fullName: "কৃষি শিক্ষা", icon: Sprout, grad: "from-[#2A2118] to-[#2A2118]", ring: "ring-[#3A3358]", color: "#4FA36B", papers: true },
] as const;
const subjectOf = (id: string) => SUBJECTS.find((x) => x.id === id) ?? SUBJECTS[0];
const paperLabel = (paper: number) => (paper === 1 ? "1ম পত্র" : paper === 2 ? "2য় পত্র" : "");

// App branding (renamed 2026-12-20; internal storage keys keep the old
// "ict-kaj-*" names so saved progress/settings survive the rename).
const APP_NAME = "MCQix – HSC Prep App";
const APP_TAGLINE = "Learn & Practice";
const APP_VERSION = "v4.13.0";

/* Never a black blank screen: any view crash shows retry/home. */
class ViewErrorBoundary extends Component<{ children: ReactNode; resetKey: string; onHome: () => void }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.failed) this.setState({ failed: false });
  }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="card space-y-3 p-4 text-center">
        <p className="text-lg font-extrabold">কিছু একটা সমস্যা হয়েছে</p>
        <p className="text-sm text-[var(--dim)]">আবার চেষ্টা করো, অথবা Home-এ ফিরে যাও।</p>
        <div className="flex justify-center gap-2">
          <button type="button" onClick={() => this.setState({ failed: false })}
            className="rounded-full bg-[#EA6A12] px-5 py-2.5 font-bold text-white">আবার চেষ্টা</button>
          <button type="button" onClick={this.props.onHome}
            className="card card-press rounded-full px-5 py-2.5 font-bold">Home</button>
        </div>
      </div>
    );
  }
}

// MCQix logo: final orange M-tick — the tick forms the middle
// of the M. Colour same-to-same, no filter, modest size everywhere.
function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <img src={logoPng} width={size} height={size} alt="MCQix লোগো"
      className="shrink-0 rounded-[24%]" style={{ width: size, height: size }} />
  );
}

function BurningFlame({ size = 17 }: { size?: number }) {
  return (
    <span aria-hidden className="burning-flame" style={{ width: size, height: size }}>
      <Flame size={size} fill="#ff7a45" className="flame-layer flame-outer text-[#ff7a45]" />
      <Flame size={size} fill="#E8A04C" className="flame-layer flame-mid text-[#E8A04C]" />
      <Flame size={Math.round(size*0.62)} fill="#F5E3D3" className="flame-layer flame-core text-[#F5E3D3]" />
      <span className="ember ember-a" /><span className="ember ember-b" /><span className="ember ember-c" />
    </span>
  );
}
const CHAPTERS = [
  { n: 1, name: "বিশ্ব ও বাংলাদেশ প্রেক্ষিত", color: "#C97B3D" },
  { n: 2, name: "কমিউনিকেশন সিস্টেম ও নেটওয়ার্কিং", color: "#A87C50" },
  { n: 3, name: "সংখ্যা পদ্ধতি ও ডিজিটাল ডিভাইস", color: "#C46A7A" },
  { n: 4, name: "ওয়েব ডিজাইন পরিচিতি ও HTML", color: "#2FA37C" },
  { n: 5, name: "প্রোগ্রামিং ভাষা", color: "#E8A04C" },
  { n: 6, name: "ডেটাবেজ ম্যানেজমেন্ট সিস্টেম", color: "#EA6A12" },
];
const OPT = ["ক", "খ", "গ", "ঘ"];

// Compact source codes for recurring questions: DB-25 = ঢাকা বোর্ড 2025.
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
  "নটর ডেম কলেজ": "NDC", "ভিকারুননিসা নূন কলেজ": "VNSC",
  "বিএএফ শাহীন কলেজ ঢাকা": "BAFSC", "ঢাকা রেসিডেনসিয়াল মডেল কলেজ": "DRMC",
  "আইডিয়াল কলেজ ধানমন্ডি": "ICD", "আইডিয়াল স্কুল এন্ড কলেজ মতিঝিল": "ISCM",
  "আজিমপুর সরকারি গার্লস স্কুল এন্ড কলেজ": "AGGSC", "মাইলস্টোন কলেজ": "MC",
  "সফিউদ্দিন সরকার একাডেমি এন্ড কলেজ": "SSAC", "শহীদ পুলিশ স্মৃতি কলেজ": "SPSC",
  "বীরশ্রেষ্ঠ নূর মোহাম্মদ পাবলিক কলেজ": "BNPC",
};
function sourceCode(src: { source: string; year: number }): string {
  const code = SOURCE_CODES[src.source] ?? src.source;
  return `${code}-${bn(String(src.year).slice(2))}`;
}

function SourceChips({ q }: { q: Question }) {
  const [expanded, setExpanded] = useState(false);
  if (!q.sources || q.sources.length === 0) {
    return (
      <>
        <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 font-semibold text-[var(--dim)]">{q.label}</span>
        {q.occ > 1 && <span className="rounded-full bg-[#D65A7A]/15 px-2 py-0.5 font-bold text-[#D98AA0]">×{bn(q.occ)}</span>}
      </>
    );
  }
  const shown = expanded ? q.sources : q.sources.slice(0, 3);
  const extra = q.sources.length - shown.length;
  return (
    <>
      <span className="rounded-full bg-[#D65A7A] px-2 py-0.5 font-bold text-white" aria-label={`মোট ${bn(q.occ)} বার এসেছে`}>×{bn(q.occ)}</span>
      {shown.map((src, i) => (
        <span key={i} title={`${src.source} ${bn(src.year)}`}
          className={`rounded-full px-2 py-0.5 font-bold ${src.kind === "board" ? "bg-[var(--accent)]/20 text-[#FBE3CC]" : "bg-[#D95D0B]/15 text-[#C97B3D]"}`}>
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
}
// English digits everywhere outside Memorizing (user, 2026-12-22).
const bn = (v: number | string) => String(v).replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
const toBn = (v: number | string) => String(v).replace(/[0-9]/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);

// Branded skeleton loading state (shimmer blocks + label) so a slow load
// never looks like a blank/broken page.
function LoadingSkeleton({ label = "লোড হচ্ছে…" }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-3 py-2">
      <div className="flex flex-col items-center gap-2 py-3" aria-hidden>
        <span className="loading-ring"><LogoMark size={40} /></span>
        <span className="font-display text-[18px] font-extrabold">MCQ<span className="text-[#EA6A12]">ix</span></span>
        <span className="loading-bar"><i /></span>
      </div>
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
/* Long breakdown sections stay a small bar; tap expands the full view. */
function CollapsibleBar({ title, summary, children }: { title: string; summary?: string; children: ReactNode }) {
  const [openBar, setOpenBar] = useState(false);
  return (
    <section className="card overflow-hidden" aria-label={title}>
      <button type="button" onClick={() => setOpenBar((v) => !v)} aria-expanded={openBar}
        aria-label={`${title} ${openBar ? "লুকাও" : "দেখাও"}`}
        className="flex w-full items-center gap-2 px-4 py-3 text-left">
        <span className="flex-1 font-bold">{title}</span>
        {summary && <span className="text-xs font-bold text-[var(--dim)]">{summary}</span>}
        <ChevronDown size={18} aria-hidden className={`shrink-0 text-[var(--dim)] transition-transform ${openBar ? "rotate-180" : ""}`} />
      </button>
      {openBar && <div className="px-4 pb-4">{children}</div>}
    </section>
  );
}
const chapterColor = (_c: number) => "#9BA2B5";
const todayKey = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });

function daysToExam(dateStr = "2027-06-06") {
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Dhaka" }));
  const [y = 2027, m = 1, d = 5] = dateStr.split("-").map(Number);
  const exam = new Date(y, (m || 1) - 1, d || 1);
  return Math.max(0, Math.ceil((exam.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86400000));
}
function formatBnDate(dateStr: string): string {
  const [y = 2027, m = 1, d = 5] = dateStr.split("-").map(Number);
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
  googleName: string;
  // First-entry login/guest choice: "" = not chosen yet (gate shows),
  // "guest" / "google" = chosen, everything unlocked, never nag again.
  // Legacy "email" values from older builds are treated as guest.
  authChoice: "" | "guest" | "google" | "email";
}
const SETTINGS_KEY = "ict-kaj-settings";
function loadSettings(): Settings {
  const fallback: Settings = {
    name: "", reminderEnabled: true, reminderTime: "20:00", lastNotified: "", dismissedDate: "",
    examName: "HSC পরীক্ষা", examDate: "2027-06-06", batch: "2027", classLevel: "দ্বাদশ",
    theme: "dark", photo: "", welcomeSeen: false, email: "", bio: "", googleName: "", authChoice: "",
  };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const merged = raw ? { ...fallback, ...(JSON.parse(raw) as Partial<Settings>) } : fallback;
    if (merged.examName === "HSC ICT পরীক্ষা") merged.examName = "HSC পরীক্ষা";
    // v4.2.0: old wrong default exam date stored on phones -> correct HSC date.
    if (merged.examDate === "2027-01-05") merged.examDate = "2027-06-06";
    // v4.13.0: near-black, low-blue theme becomes the app look once
    // (boss order). Light stays one tap away in Settings and is
    // never forced again after this.
    if (!localStorage.getItem("ict-kaj-theme-v4130")) {
      merged.theme = "dark";
      localStorage.setItem("ict-kaj-theme-v4130", "1");
      localStorage.setItem("ict-kaj-theme-v4120", "1");
      localStorage.setItem("ict-kaj-theme-v4110", "1");
      localStorage.setItem("ict-kaj-theme-v4100", "1");
      localStorage.setItem("ict-kaj-theme-v490", "1");
      localStorage.setItem("ict-kaj-theme-v460", "1");
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
    }
    // Countdown rollover: a past exam date rolls to next year.
    if (daysToExam(merged.examDate) === 0) {
      const [y = 2027, m = 1, d = 5] = merged.examDate.split("-").map(Number);
      const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Dhaka" }));
      const thisYear = new Date(now.getFullYear(), (m || 1) - 1, d || 1);
      const target = thisYear.getTime() >= new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
        ? thisYear : new Date(now.getFullYear() + 1, (m || 1) - 1, d || 1);
      void y;
      merged.examDate = `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, "0")}-${String(target.getDate()).padStart(2, "0")}`;
    }
    const gu = savedGoogleUser();
    if (gu?.email) { merged.authChoice = "google"; merged.email = gu.email;
      if (gu.name) { merged.name = gu.name; merged.googleName = gu.name; }
      if (gu.photo) merged.photo = gu.photo; }
    return merged;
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
  return useQuery({ queryKey: ["home"], queryFn: fetchHome });
}

async function fetchBankIndex(subject = "ict"): Promise<BankIndex> {
  try {
    const data = await api.getBankIndex({ subject });
    void idbSet(`bank-index-${subject}`, data);
    return data;
  } catch (e) {
    const cached = await idbGet<BankIndex>(`bank-index-${subject}`);
    if (cached) return cached;
    const bank = await loadCachedBank();
    if (bank) return localBankIndex(bank, subject);
    throw e;
  }
}

type SubjectStats = ApiResponseStats;
type ApiResponseStats = Awaited<ReturnType<typeof api.getSubjectStats>>;
async function fetchSubjectStats(): Promise<SubjectStats> {
  try {
    const data = await api.getSubjectStats({});
    void idbSet("subject-stats", data);
    return data;
  } catch (e) {
    const cached = await idbGet<SubjectStats>("subject-stats");
    if (cached) return cached;
    const bank = await loadCachedBank();
    if (bank) {
      return {
        subjects: SUBJECTS.map((sub) => {
          const mine = bank.filter((q) => q.subject === sub.id);
          return {
            id: sub.id, mcq: mine.length, cq: 0, collegeCq: 0,
            board: mine.filter((q) => q.kind === "board").length,
            college: mine.filter((q) => q.kind === "college").length,
            important: mine.filter((q) => q.occ >= 2).length,
            years: [...new Set(mine.map((q) => q.year))].sort((a, b) => b - a),
          };
        }),
      };
    }
    throw e;
  }
}

type SetViewT = Extract<View, { name: "set" }>;
async function fetchSet(view: SetViewT, limit: number, chapters?: number[]): Promise<{ questions: Question[]; total: number }> {
  try {
    const subject = view.subject ?? "ict";
    if (view.kind === "bookmarks") {
      const r = await api.listBookmarks({});
      void idbSet("bookmarks", r.questions);
      const questions = view.subject ? r.questions.filter((q) => q.subject === subject) : r.questions;
      return { questions, total: questions.length };
    }
    if (view.kind === "wrong") {
      const r = await api.getWrongList({});
      void idbSet("wrong", r.questions);
      const questions = view.subject ? r.questions.filter((q) => q.subject === subject) : r.questions;
      return { questions, total: questions.length };
    }
    if (view.kind === "important") {
      const r = await api.getExamQuestions({ subject, scope: "important", count: 1000, chapters, paper: view.paper });
      return { questions: r.questions, total: r.questions.length };
    }
    const r = await api.getQuestions({
      subject, kind: view.kind, source: view.source, year: view.year,
      chapter: view.chapter, paper: view.paper, chapterName: view.chapterName,
      query: view.query, limit, offset: 0,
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
      let questions = ids.flatMap((id) => { const q = byId.get(id); return q ? [q] : []; });
      if (view.subject) questions = questions.filter((q) => q.subject === view.subject);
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
    if (view.kind === "bookmarks" && view.subject) {
      local.questions = local.questions.filter((q) => q.subject === view.subject);
      local.total = local.questions.length;
    }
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

/* ---------------- App shell ---------------- */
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

export function App() {
  const [tab, setTab] = useState<Tab>("home");
  const [examMode, setExamMode] = useState<"mock" | "quick">("mock");
  const [view, setView] = useState<View>({ name: "tab" });
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [authError, setAuthError] = useState<string | null>(() => { try { const e = sessionStorage.getItem("mcqix-auth-error"); if (e) sessionStorage.removeItem("mcqix-auth-error"); return e; } catch { return null; } });
  const [vocabImmersive, setVocabImmersive] = useState(false);
  const online = useOnline();
  const keyboardOpen = useKeyboardOpen();
  const queryClient = useQueryClient();
  const home = useHome();
  const notif = useNotifications();

  /* Navigation history stack (Android/browser BACK): every tab switch
     and sub-page pushes a real history entry, so BACK walks back page
     by page and only exits from the Home root. Internal screens
     (Memorizing/Question Bank/dialogs) intercept first. */
  type NavEntry = { tab: Tab; view: View; examMode: "mock" | "quick"; scroll: number };
  const navStack = useRef<NavEntry[]>([{ tab: "home", view: { name: "tab" }, examMode: "mock", scroll: 0 }]);
  const navIndex = useRef(0);
  const [navDir, setNavDir] = useState<"fwd" | "back">("fwd");
  const applyEntry = useCallback((e: NavEntry, restoreScroll: boolean) => {
    setTab(e.tab); setView(e.view); setExamMode(e.examMode);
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
      try { window.history.pushState({ mcqix: navIndex.current }, ""); } catch { /* ignore */ }
    }
    setNavDir("fwd");
    applyEntry(navStack.current[navIndex.current] as NavEntry, false);
  }, [applyEntry]);
  const go = useCallback((t: Tab) => {
    const cur = navStack.current[navIndex.current] as NavEntry;
    navigate({ tab: t, view: t === "memorizing" ? { name: "vocab" } : { name: "tab" }, examMode: cur.examMode });
  }, [navigate]);
  const open = useCallback((v: View) => {
    const cur = navStack.current[navIndex.current] as NavEntry;
    const replace = cur.view.name === "exam" && v.name === "exam" && !!v.retryQuestions;
    navigate({ tab: v.name === "vocab" ? "memorizing" : cur.tab, view: v, examMode: cur.examMode }, replace);
  }, [navigate]);
  const goBack = useCallback(() => {
    if (navIndex.current > 0) window.history.back();
    else navigate({ tab: "home", view: { name: "tab" }, examMode: "mock" });
  }, [navigate]);
  useEffect(() => {
    try { window.history.replaceState({ mcqix: 0 }, ""); } catch { /* ignore */ }
    const onPop = (e: PopStateEvent) => {
      if (runBackInterceptors()) {
        try { window.history.pushState({ mcqix: navIndex.current }, ""); } catch { /* ignore */ }
        return;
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
      const p = { ...patch };
      // Never overwrite a Google sign-in back to guest (except real sign-out, which clears savedGoogleUser first).
      if (p.authChoice === "guest" && s.authChoice === "google" && savedGoogleUser()) { delete p.authChoice; delete p.email; delete p.googleName; }
      if (p.authChoice === "google" && p.email) saveGoogleUser({ email: p.email, name: p.googleName || p.name || s.googleName || "", photo: p.photo || s.photo || "" });
      const next = { ...s, ...p };
      saveSettings(next);
      return next;
    });
  }, []);

  // Supabase Google login return: adopt Google name/photo/email into
  // Profile automatically (guest mode never depends on this).
  useEffect(() => {
    if (!supabaseConfigured()) return;
    const adopt = (u: { email: string; name: string; photo: string } | null) => {
      if (!u) return;
      updateSettings({
        email: u.email, authChoice: "google",
        ...(u.name ? { name: u.name, googleName: u.name } : {}),
        ...(u.photo ? { photo: u.photo } : {}),
      });
      try { window.history.replaceState(window.history.state, "", window.location.pathname); } catch { /* ignore */ }
    };
    let unsub: (() => void) | undefined;
    void onGoogleAuthChange(adopt).then((f) => { unsub = f; }).catch(() => {});
    const timers = [0, 600, 1500, 3000, 6000].map((ms) => window.setTimeout(() => {
      void currentGoogleUser().then(adopt).catch(() => { /* guest/local continues */ });
    }, ms));
    return () => { unsub?.(); timers.forEach((t) => window.clearTimeout(t)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep focused field above keyboard.
  useEffect(() => {
    const onFocus = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el || !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      const type = (el as HTMLInputElement).type;
      if (["file", "checkbox", "radio", "date", "time"].includes(type)) return;
      window.setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 280);
    };
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    document.querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", settings.theme === "light" ? "#F7F7F7" : "#050505");
    document.querySelector('meta[name="color-scheme"]')
      ?.setAttribute("content", settings.theme);
  }, [settings.theme]);

  // First load: cache the whole question bank for offline practice and
  // flush anything queued while offline.
  useEffect(() => {
    void downloadBank();
    void flushOutbox().then((sent) => {
      if (sent > 0) void queryClient.invalidateQueries({ queryKey: ["home"] });
    });
  }, [queryClient]);

  useEffect(() => {
    if (!online) return;
    void flushOutbox().then((sent) => {
      if (sent > 0) void queryClient.invalidateQueries({ queryKey: ["home"] });
    });
    void downloadBank();
  }, [online, queryClient]);

  // If the question bank changed on the server, refresh the offline
  // copy automatically (otherwise it would stay stale forever).
  const homeTotal = home.data?.total;
  useEffect(() => {
    if (!online || !homeTotal) return;
    void (async () => {
      const cached = await loadCachedBank();
      // Older caches hold ICT only; refresh once so every subject works offline.
      if (cached && cached.length < 5000) void downloadBank(true);
    })();
  }, [online, homeTotal]);

  // Leaderboard deleted for now (user, 2026-12-20 — will return later).
  // XP/score data stays in getHome; design notes in DATA-PLAN.md.
  const navItems = [
    ["home", "Home", Home],
    ["exam", "Exam", GraduationCap],
    ["memorizing", "Memorizing", Layers],
    ["playground", "Playground", FlaskConical],
    ["profile", "Profile", User],
  ] as const;

  return (
    <div className="min-h-screen text-[var(--text)]">
      {/* Book reader is a true full-screen overlay: rendered outside the
          animated view wrapper so its fixed positioning fills the screen. */}
      {view.name === "book" && <BookView back={goBack} />}
      {/* First entry: login-or-guest gate. Existing profiles (name, photo
          or email already set) count as choice made and skip it. */}
      {authError && (
        <div role="alert" className="fixed inset-x-4 bottom-24 z-[60] mx-auto max-w-md rounded-2xl border border-[#D65A7A]/50 bg-[#2a1220] p-3.5 text-sm font-semibold text-[#ffd7de] shadow-xl">
          Google লগইন হয়নি: {authError}
          <button type="button" onClick={() => setAuthError(null)} className="ml-3 font-extrabold text-white">ঠিক আছে</button>
        </div>
      )}
      {!settings.authChoice && !settings.name && !settings.photo && (
        <AuthGate updateSettings={updateSettings} />
      )}
            {view.name === "tab" && tab === "home" && (
      <header className="app-header sticky top-0 z-20 pt-safe">
        <div className="header-bar mx-auto grid max-w-3xl grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="flex items-center gap-1.5 justify-self-start">
            <button type="button" onClick={() => open({ name: "streak" })}
              aria-label={`স্ট্রিক ${bn(home.data?.streak ?? 0)} দিন, ক্যালেন্ডার দেখো`}
              className="header-chip flex h-9 items-center gap-1.5 rounded-full px-3 text-[15px] font-extrabold text-[#EA6A12]">
              <BurningFlame size={18} /> {toBn(home.data?.streak ?? 0)}
            </button>
            {!online && (
              <span className="flex items-center gap-1 rounded-full bg-[#EA6A12]/10 px-2.5 py-1.5 text-xs font-bold text-[#EA6A12]">
                <WifiOff size={13} aria-hidden /> <span className="hidden min-[430px]:inline">অফলাইন</span>
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 justify-self-center" aria-label="MCQix">
            <LogoMark size={38} />
            <span className="font-display text-[21px] font-extrabold leading-none tracking-tight">MCQ<span className="text-[#EA6A12]">ix</span></span>
          </div>
          <div className="flex items-center gap-1.5 justify-self-end">
            <button type="button"
              onClick={() => open({ name: "notifications" })}
              aria-label={notif.unread > 0 ? `নোটিফিকেশন, ${bn(notif.unread)}টি নতুন` : "নোটিফিকেশন"}
              className="header-btn relative grid h-9 w-9 place-items-center rounded-full">
              <Bell size={19} aria-hidden />
              {notif.unread > 0 && (
                <span aria-hidden className="absolute -right-0.5 -top-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#D65A7A] px-1 text-[11px] font-extrabold text-white">{bn(notif.unread)}</span>
              )}
            </button>
            <button type="button" onClick={() => go("profile")} aria-label="Profile"
              className="header-profile grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full bg-[#EA6A12] text-[14px] font-extrabold text-white">
              {settings.photo
                ? <img src={settings.photo} alt="" className="h-full w-full object-cover" />
                : <span aria-hidden>{(settings.name || "M").trim().charAt(0).toUpperCase()}</span>}
            </button>
          </div>
        </div>
      </header>
      )}

      <main className="mx-auto max-w-3xl px-3.5 pb-[7.5rem] pt-2">
        <UpdateBanner />
        <div key={view.name === "tab" ? tab : view.name} className={navDir === "back" ? "view-enter-back" : "view-enter"}>
        <ViewErrorBoundary resetKey={view.name === "tab" ? tab : view.name} onHome={() => go("home")}>
        {view.name === "subject" ? (
          <SubjectHubView subjectId={view.subject} back={goBack} open={open} />
        ) : view.name === "cq" ? (
          <CqSetView view={view} back={goBack} open={open} />
        ) : view.name === "sbank" ? (
          <SubjectBankView subjectId={view.subject} mode={view.mode}
            back={goBack} open={open} />
        ) : view.name === "set" ? (
          <SetView view={view} back={goBack} openExam={open} />
        ) : view.name === "exam" ? (
          <ExamRunner key={view.title + view.scopeLabel + String(view.retryQuestions?.length ?? 0)} view={view} back={goBack} open={open} />
        ) : view.name === "bank" ? (
          <div className="space-y-3">
            <button type="button" onClick={goBack} className="card card-press flex items-center gap-1 rounded-full py-2 pl-2 pr-4 font-bold">
              <ChevronLeft aria-hidden /> ICT
            </button>
            <BankView open={open} initialMode={view.mode ?? "year"} />
          </div>
        ) : view.name === "tool" ? (
          <ToolView tool={view.tool} back={goBack} />
        ) : view.name === "book" ? null
        : view.name === "revision" ? (
          <RevisionView back={goBack} />
        ) : view.name === "notifications" ? (
          <NotificationsView back={goBack} open={open} />
        ) : view.name === "streak" ? (
          <StreakView back={goBack} />
        ) : view.name === "account" ? (
          <AccountView back={goBack} settings={settings} updateSettings={updateSettings} />
        ) : view.name === "settings" ? (
          <SettingsView back={goBack} settings={settings} updateSettings={updateSettings} open={open} />
        ) : view.name === "developer" ? (
          <DeveloperView back={goBack} />
        ) : view.name === "pick" ? (
          <PickView action={view.action} open={open} back={goBack} />
        ) : view.name === "vocab" ? (
          <Suspense fallback={<LoadingSkeleton label="Memorizing লোড হচ্ছে…" />}>
            <VocabView back={goBack} setImmersive={setVocabImmersive} />
          </Suspense>
        ) : tab === "home" ? (
          <HomeView open={open} settings={settings} updateSettings={updateSettings} openExamTab={(m) => navigate({ tab: "exam", view: { name: "exam-setup", mode: m }, examMode: m })} />
        ) : view.name === "exam-setup" ? (
          <ExamView mode={view.mode} setMode={setExamMode} open={open} solo back={goBack} />
        ) : tab === "exam" ? (
          <ExamView mode={examMode} setMode={setExamMode} open={open} />
        ) : tab === "playground" ? (
          <PlaygroundView open={open} />
        ) : (
          <ProfileView open={open} settings={settings} updateSettings={updateSettings} />
        )}
        </ViewErrorBoundary>
        </div>
      </main>

      {/* Hidden in the full-screen book reader and during an exam, where
          it overlapped the reader controls / invited accidental exits. */}
      {view.name !== "book" && view.name !== "exam" && !vocabImmersive && !keyboardOpen && (
      <nav aria-label="Main menu" className="fixed inset-x-0 bottom-0 z-20 pb-safe">
        <div className="bottom-nav-bar mx-auto grid w-full max-w-3xl grid-cols-5 gap-1 px-2 pb-1.5 pt-2">
          {navItems.map(([t, label, Icon]) => {
            const isMemo = t === "memorizing";
            // Sub-pages keep their parent tab highlighted: Playground
            // tools, Profile/Settings/Account/Developer, and subject /
            // bank / book pages (opened from Home) alike.
            const viewName: string = view.name;
            const activeTab: Tab =
              viewName === "vocab" ? "memorizing"
              : viewName === "tool" ? "playground"
              : viewName === "settings" || viewName === "account" || viewName === "developer" ? "profile"
              : viewName === "subject" || viewName === "sbank" || viewName === "bank" || viewName === "book" || viewName === "pick" ? "home"
              : view.name === "set" || view.name === "cq"
                ? (view.kind === "bookmarks" || view.kind === "wrong" ? "profile" : tab)
              : tab;
            const active = t === activeTab;
            return (
              <button key={t} type="button"
                onClick={() => (isMemo ? open({ name: "vocab" }) : go(t))}
                aria-label={isMemo ? "Memorizing — Flashcard, Quick Test, Matching, Spelling" : label}
                aria-current={active ? "page" : undefined}
                className={isMemo
                  ? `nav-memo flex min-w-0 flex-col items-center gap-0.5 px-0.5 text-[11px] font-extrabold leading-tight ${active ? "nav-memo-active" : ""}`
                  : `flex min-w-0 flex-col items-center gap-1 overflow-hidden rounded-[16px] px-0.5 py-1.5 text-[11px] font-bold leading-tight transition-all ${active ? "bg-[#2A1B10] text-[#EA6A12]" : "text-[#8B93AD]"}`}>
                {isMemo ? (
                  <span aria-hidden className="nav-memo-btn"><Icon size={25} strokeWidth={2.3} /></span>
                ) : (
                  <Icon size={22} aria-hidden strokeWidth={active ? 2.4 : 2} />
                )}
                <span className="block w-full truncate text-center">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
      )}
    </div>
  );
}

function UpdateBanner() {
  const available = useUpdateAvailable(APP_VERSION);
  const [busy, setBusy] = useState(false);
  if (!available) return null;
  return (
    <div className="card mb-3 flex items-center gap-3 p-3" role="alert">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#EA6A12] text-white">
        <Download size={19} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-extrabold leading-snug">নতুন আপডেট এসেছে!</span>
        <span className="block text-sm text-[var(--dim)]">এক ট্যাপেই অটো আপডেট হয়ে যাবে।</span>
      </span>
      <button type="button" disabled={busy}
        onClick={() => { setBusy(true); void applyUpdate(); }}
        className="shrink-0 rounded-full bg-[#EA6A12] px-4 py-2.5 font-bold text-white disabled:opacity-60">
        {busy ? "আপডেট হচ্ছে…" : "আপডেট করো"}
      </button>
    </div>
  );
}

/* ---------------- Home ---------------- */

/* Home bottom report card: fully visible premium summary — overall %
   ring, totals, streak, best subject, grade and per-subject bars. */
function CountdownFace({ examName, examDate }: { examName: string; examDate: string }) {
  const [y = 2027, m = 6, d = 6] = examDate.split("-").map(Number);
  const months = ["জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন", "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর"];
  const days = daysToExam(examDate);
  return (
    <span className="flex items-center gap-3.5">
      <span aria-hidden className="countdown-icon grid h-[54px] w-[54px] shrink-0 place-items-center rounded-[16px]">
        <CalendarDays size={28} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-[18px] font-extrabold leading-tight text-white">{examName} <Pencil size={12} className="text-white/70" aria-hidden /></span>
        <span className="mt-1 block text-[13px] font-semibold text-white/75">{toBn(d || 1)} {months[(m || 1) - 1]}, {toBn(y)}</span>
      </span>
      <span className="shrink-0 text-right">
        {days > 0 ? (<>
          <span className="display-num countdown-days block text-[38px] font-extrabold leading-none text-white">{toBn(days)}</span>
          <span className="mt-1 block text-[12px] font-semibold text-white/75">দিন বাকি</span>
        </>) : (<span className="display-num block text-[18px] font-extrabold leading-tight text-white">পরীক্ষার<br />দিন এসে গেছে</span>)}
      </span>
    </span>
  );
}

function HomeView({ open, settings, updateSettings, openExamTab }: {
  open: (v: View) => void;
  settings: Settings; updateSettings: (patch: Partial<Settings>) => void;
  openExamTab: (mode: "mock" | "quick") => void;
}) {
  useHome();
  const [editingExam, setEditingExam] = useState(false);
  const [examNameDraft, setExamNameDraft] = useState(settings.examName);
  const [examDateDraft, setExamDateDraft] = useState(settings.examDate);
  return (
    <div className="stagger space-y-3.5 pt-1">
      {/* Exam countdown — tap to customize */}
      <section className="hero-card countdown-card wm-card overflow-hidden p-4">
        <CalendarDays aria-hidden className="space-watermark countdown-watermark" size={110} strokeWidth={1.2} />
        <button type="button" onClick={() => { setExamNameDraft(settings.examName); setExamDateDraft(settings.examDate); setEditingExam((e) => !e); }}
          aria-expanded={editingExam} aria-label="পরীক্ষার কাউন্টডাউন বদলাও"
          className="block w-full text-left">
          <CountdownFace examName={settings.examName} examDate={settings.examDate} />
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
                aria-label="পরীক্ষার নাম" placeholder="যেমন: HSC পরীক্ষা"
                className="w-full rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-white outline-none focus:border-[#D95D0B]" />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-bold">পরীক্ষার তারিখ</span>
              <input type="date" value={examDateDraft} onChange={(e) => setExamDateDraft(e.target.value)}
                aria-label="পরীক্ষার তারিখ"
                className="w-full rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-white outline-none focus:border-[#D95D0B] [color-scheme:dark]" />
            </label>
            <div className="flex gap-2">
              <button type="submit" className="btn-glow flex-1 rounded-xl bg-[#EA6A12] py-2.5 font-bold text-white">সেভ করো</button>
              <button type="button" onClick={() => setEditingExam(false)} className="flex-1 rounded-xl bg-white/10 py-2.5 font-bold">বাতিল</button>
            </div>
          </form>
        )}

      </section>

      {/* 1) Daily challenge first */}
      <button type="button"
        onClick={() => open({ name: "exam", title: "আজকের চ্যালেঞ্জ", scopeLabel: "সব বিষয় মিশিয়ে", minutes: 10, fetchArgs: { scope: "daily", count: 10 } })}
        style={{ "--tile": "#EA6A12" } as CSSProperties} className="tile-color wm-card card-press relative flex w-full items-center gap-3.5 rounded-[22px] p-4 text-left">
        <Trophy aria-hidden className="space-watermark" size={92} strokeWidth={1.3} />
        <span aria-hidden className="icon-tile grid h-[58px] w-[58px] shrink-0 place-items-center">
          <Trophy size={28} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] font-extrabold leading-tight">আজকের চ্যালেঞ্জ</span>
          <span className="mt-1 block text-[13px] font-semibold text-[var(--dim)]">১০টি প্রশ্ন</span>
        </span>
        <span aria-hidden className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#EA6A12] px-4 py-3 text-[14px] font-extrabold text-white">
          <Play size={15} fill="currentColor" /> শুরু করো
        </span>
      </button>

      {/* Mock / Quick / বারবার আসা / দাগানো বই — subject is picked inside */}
      <section aria-label="পরীক্ষা" className="section-card">
        <h2 className="section-head"><span className="section-head-icon exam-head-icon"><Timer size={17} aria-hidden /></span>পরীক্ষা<span className="section-head-line" aria-hidden /></h2>
        <div className="grid grid-cols-2 gap-3">
          {([
            { label: "Mock Test", sub: "সময় ধরে পরীক্ষা", color: "#EA6A12", Icon: GraduationCap, act: () => openExamTab("mock") },
            { label: "Quick Test", sub: "সাথে সাথে উত্তর", color: "#EA6A12", Icon: Zap, act: () => openExamTab("quick") },
            { label: "বারবার আসা প্রশ্ন", sub: "গুরুত্বপূর্ণ প্রশ্ন", color: "#A87C50", Icon: Repeat2, act: () => open({ name: "pick", action: "important" }) },
            { label: "দাগানো বই", sub: "বই পড়ে শেখো", color: "#2FA37C", Icon: BookOpen, act: () => open({ name: "book" }) },
          ] as const).map(({ label, sub, color, Icon, act }) => (
            <button key={label} type="button" onClick={act} aria-label={label}
              style={{ "--tile": color } as CSSProperties}
              className="tile-color exam-tile space-grid-tile card-press text-left">
              <Icon aria-hidden className="space-watermark" size={96} strokeWidth={1.4} />
              <span className="icon-tile"><Icon size={27} aria-hidden /></span>
              <span className="relative z-[1] block"><span className="block text-[16px] font-extrabold leading-snug">{label}</span><span className="mt-0.5 block text-[12px] font-semibold text-[var(--dim)]">{sub}</span></span>
            </button>
          ))}
        </div>
      </section>

      {/* Subjects — big cards, main entry to every subject hub */}
      <SubjectCards open={open} />


    </div>
  );
}


/* ---------------- Subjects (Civics / Geography / Islamic History / Agriculture) ---------------- */
function QuestionImages({ images }: { images: string[] }) {
  const urls = images.map((name) => Q_IMAGES[name]).filter(Boolean) as string[];
  if (urls.length === 0) return null;
  return (
    <div className="mt-2.5 space-y-2">
      {urls.map((src, i) => (
        <img key={i} src={src} alt="প্রশ্নের ছবি" loading="lazy"
          className="mx-auto max-h-[360px] w-auto max-w-full rounded-2xl border border-[var(--card-border)] bg-white object-contain p-1.5" />
      ))}
    </div>
  );
}

/* ICT hub — same place as every other subject hub; the ICT-only blocks
   that used to sit on Home live here now. */
/* Unified subject hub — every subject (ICT included) has the exact same
   structure: "{name} প্রশ্ন ব্যাংক" 3 tiles, weakest chapter, chapter
   practice cards with % ring + progress, syllabus progress. */
const CHAPTER_COLORS = ["#C97B3D","#A87C50","#C46A7A","#2FA37C","#E8A04C","#EA6A12"];
function SubjectHubView({ subjectId, back, open }: {
  subjectId: string; back: () => void; open: (v: View) => void;
}) {
  const sub = subjectOf(subjectId);
  const [hubPaper, setHubPaper] = useState<1 | 2>(1);
  const home = useQuery({
    queryKey: ["home", subjectId],
    queryFn: async () => {
      try {
        const data = await api.getHome({ subject: subjectId });
        void idbSet(`home-${subjectId}`, data);
        return data;
      } catch (e) {
        const cached = await idbGet<HomeData>(`home-${subjectId}`);
        if (cached) return cached;
        throw e;
      }
    },
  });
  const d = home.data;
  const overallPct = d && d.total > 0 ? Math.round((d.uniquePracticed / d.total) * 100) : 0;
  const chapterCount = subjectId === "ict" ? CHAPTERS.length : (d?.chapters.length ?? 0);
  const years = d ? "" : "";
  void years;

  const chapterCard = (c: { paper: number; chapter: number; name: string; total: number; cq?: number }, color: string) => {
    const st = d?.chapterStats.find((x) => x.paper === c.paper && x.chapter === c.chapter);
    const attempted = st?.attempted ?? 0;
    const unique = st?.uniqueAttempted ?? 0;
    const pct = attempted > 0 ? Math.round(((st?.correct ?? 0) / attempted) * 100) : null;
    const progressPct = c.total > 0 ? Math.min(100, Math.round((unique / c.total) * 100)) : 0;
    const isStrong = pct !== null && attempted >= 8 && pct >= 80;
    return (
      <button key={`${c.paper}:${c.chapter}`} type="button"
        onClick={() => open({
          name: "set",
          title: subjectId === "ict" ? `অধ্যায় ${bn(c.chapter)}: ${bn(c.name)}` : `${sub.name} ${paperLabel(c.paper)} · অধ্যায় ${bn(c.chapter)}: ${c.name}`,
          kind: "chapter", subject: subjectId, chapter: c.chapter,
          paper: subjectId === "ict" ? undefined : c.paper,
          chapterName: subjectId === "ict" ? undefined : c.name,
        })}
        aria-label={`${paperLabel(c.paper)} অধ্যায় ${bn(c.chapter)}: ${c.name}, ${bn(c.total)}টি প্রশ্ন`}
        className="card card-press p-3.5 text-left">
        <span className="flex items-start justify-between gap-2">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="inline-block rounded-full px-2.5 py-0.5 text-xs font-bold text-[#17102E]" style={{ background: color }}>
              অধ্যায় {bn(c.chapter)}
            </span>
            {isStrong && <span className="rounded-full bg-[#2FA37C]/20 px-2 py-0.5 text-xs font-bold text-[#2FA37C]">ভালো হচ্ছে</span>}
          </span>
          <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full"
            style={{ background: `conic-gradient(${color} ${progressPct * 3.6}deg, var(--surface2) 0deg)` }}>
            <span className="grid h-7 w-7 place-items-center rounded-full bg-[var(--surface)] text-[11px] font-extrabold" style={{ color }}>
              {bn(progressPct)}%
            </span>
          </span>
        </span>
        <span className="mt-2 block font-semibold leading-snug">{bn(c.name)}</span>
        <span className="mt-1 block text-sm text-[var(--dim)]">
          {bn(c.total)} MCQ{(c.cq ?? 0) > 0 ? ` · ${bn(c.cq ?? 0)} CQ` : ""} · প্র্যাকটিস {bn(unique)}/{bn(c.total)}
        </span>
        <span className="mt-2 block h-2 overflow-hidden rounded-full bg-[var(--surface2)]" role="progressbar"
          aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}
          aria-label={`অধ্যায় ${bn(c.chapter)} অগ্রগতি ${bn(progressPct)} শতাংশ`}>
          <span className="block h-full rounded-full transition-all" style={{ width: `${progressPct}%`, background: color }} />
        </span>
      </button>
    );
  };

  return (
    <div className="stagger space-y-5">
      <div className="flex items-center gap-2">
        <button type="button" onClick={back} aria-label="পেছনে যাও" className="card card-press grid h-10 w-10 shrink-0 place-items-center rounded-full">
          <ChevronLeft aria-hidden />
        </button>
        <h1 className="text-xl font-bold leading-snug">
          {subjectId === "ict" ? "তথ্য ও যোগাযোগ প্রযুক্তি (ICT)" : sub.fullName}
        </h1>
      </div>

      <section aria-label={`${sub.name} প্রশ্ন ব্যাংক`}>
        <h2 className="mb-2.5 flex items-center gap-2.5 text-xl font-extrabold">
          <span className="icon-tile h-9 w-9"><Library size={18} className="text-[#D95D0B]" aria-hidden /></span>
          {sub.name} প্রশ্ন ব্যাংক
        </h2>
        <div className="grid grid-cols-3 gap-2">
          {([
            ["year", "বোর্ড প্রশ্ন", subjectId === "ict" ? "2026 → 2017" : "সালভিত্তিক", CalendarDays, "#EA6A12"],
            ["college", "কলেজভিত্তিক", "কলেজের টেস্ট প্রশ্ন", GraduationCap, "#2FA37C"],
            ["chapter", "অধ্যায়ভিত্তিক", chapterCount > 0 ? `${bn(chapterCount)}টি অধ্যায়` : "অধ্যায় ধরে", Layers, "#A87C50"],
          ] as const).map(([mode, label, sub2, Icon, color]) => (
            <button key={mode} type="button"
              onClick={() => subjectId === "ict"
                ? open({ name: "bank", mode })
                : open({ name: "sbank", subject: subjectId, mode })}
              aria-label={`${sub.name} ${label}`}
              style={{ "--tile": color } as CSSProperties}
              className="tile-color card-press rounded-[16px] p-2.5 text-left">
              <span className="icon-tile mb-1.5 h-8 w-8"><Icon size={20} aria-hidden /></span>
              <span className="block whitespace-nowrap text-[13px] font-bold leading-snug tracking-tight min-[430px]:text-[15px]">{label}</span>
              <span className="block break-keep text-xs leading-snug text-[var(--dim)]">{sub2}</span>
            </button>
          ))}
        </div>
      </section>


      {home.isPending && <LoadingSkeleton label="প্রশ্ন ব্যাংক লোড হচ্ছে…" />}
      {home.isError && (
        <p className="py-6 text-center">লোড করা যায়নি। <button type="button" className="font-bold text-[#D95D0B]" onClick={() => home.refetch()}>আবার চেষ্টা করো</button></p>
      )}

      {d && (
        <section>
          <h2 className="mb-2.5 text-xl font-extrabold">{sub.name} অধ্যায়ভিত্তিক প্র্যাকটিস</h2>
          {subjectId === "ict" ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {CHAPTERS.map((c) => chapterCard(
                { paper: 0, chapter: c.n, name: c.name, total: d.chapters.find((x) => x.chapter === c.n)?.total ?? 0 },
                c.color,
              ))}
            </div>
          ) : (
            <>
              <div role="tablist" aria-label="পত্র বাছো" className="card mb-3 grid grid-cols-2 gap-1 p-1">
                {([1, 2] as const).map((paper) => (
                  <button key={paper} type="button" role="tab" aria-selected={hubPaper === paper}
                    onClick={() => setHubPaper(paper)}
                    aria-label={`${paperLabel(paper)} অধ্যায় দেখাও`}
                    className={`rounded-2xl px-1 py-3 text-[16px] font-bold ${hubPaper === paper ? "btn-glow bg-[#EA6A12] text-white" : "text-[var(--dim)]"}`}>
                    {paperLabel(paper)}
                  </button>
                ))}
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {d.chapters.filter((c) => c.paper === hubPaper).map((c) =>
                  chapterCard(c, CHAPTER_COLORS[(c.chapter - 1) % CHAPTER_COLORS.length] ?? sub.color))}
              </div>
            </>
          )}
        </section>
      )}

      {d && (
        <CollapsibleBar title={`${sub.name} সিলেবাস অগ্রগতি`} summary={`${bn(overallPct)}%`}>
          <div className="flex items-center gap-3.5">
            <div className="relative grid h-24 w-24 shrink-0 place-items-center" role="progressbar"
              aria-valuenow={overallPct} aria-valuemin={0} aria-valuemax={100}
              aria-label={`সিলেবাস ${bn(overallPct)} শতাংশ শেষ`}>
              <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden>
                <circle cx="50" cy="50" r="42" fill="none" stroke="var(--surface2)" strokeWidth="10" />
                <circle cx="50" cy="50" r="42" fill="none" stroke="#2FA37C" strokeWidth="10" strokeLinecap="round"
                  strokeDasharray={`${(overallPct / 100) * 264} 264`} />
              </svg>
              <span className="display-num text-[26px] font-extrabold">{bn(overallPct)}%</span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-[var(--dim)]">
                প্র্যাকটিস <b className="text-[var(--text)]">{bn(d.uniquePracticed)}/{bn(d.total)}</b>টি
                {d.cqTotal > 0 && <> · {bn(d.cqTotal)} CQ</>}
              </p>
            </div>
          </div>
        </CollapsibleBar>
      )}
    </div>
  );
}

/* Bank browser for two-paper subjects: opened from the hub tiles.
   MCQ | CQ toggle + paper tabs + search inside; the tile picks which
   list (board years / colleges / chapters) shows first. */
function SubjectBankView({ subjectId, mode: initialMode, back, open }: {
  subjectId: string; mode: "year" | "college" | "chapter";
  back: () => void; open: (v: View) => void;
}) {
  const sub = subjectOf(subjectId);
  const [mode, setMode] = useState<"year" | "college" | "chapter">(initialMode);
  const [tab, setTab] = useState<"mcq" | "cq">("mcq");
  const [paper, setPaper] = useState<1 | 2>(1);
  const [query, setQuery] = useState("");
  const [openYear, setOpenYear] = useState<number | null>(null);
  const idx = useQuery({ queryKey: ["bank-index", subjectId], queryFn: () => fetchBankIndex(subjectId) });
  const cqIdx = useQuery({ queryKey: ["cq-index", subjectId], queryFn: () => fetchCqIndex(subjectId) });
  const mcqPaper = idx.data?.papers.find((p) => p.paper === paper);
  const cqPaper = cqIdx.data?.papers.find((p) => p.paper === paper);
  const chapters = (idx.data?.chapters ?? []).filter((c) => c.paper === paper);
  const cqChapterCount = (chapter: number) =>
    (cqIdx.data?.chapters ?? []).find((c) => c.paper === paper && c.chapter === chapter)?.total ?? 0;
  const cqUndetermined = cqChapterCount(0);
  const collegeMcq = (idx.data?.colleges ?? [])
    .map((c) => ({ source: c.source, years: c.sets.filter((x) => x.paper === paper) }))
    .filter((c) => c.years.length > 0);
  const cqCollegePaper = cqIdx.data?.collegePapers.find((p) => p.paper === paper);
  const collegeCq = (() => {
    const map = new Map<string, { year: number; total: number }[]>();
    for (const y of cqCollegePaper?.years ?? []) {
      for (const b of y.boards) {
        const list = map.get(b.board) ?? [];
        list.push({ year: y.year, total: b.total });
        map.set(b.board, list);
      }
    }
    return [...map.entries()].map(([source, years]) => ({ source, years }))
      .sort((a, b) => b.years.reduce((n, y) => n + y.total, 0) - a.years.reduce((n, y) => n + y.total, 0));
  })();
  const title = mode === "year" ? "বোর্ড প্রশ্ন" : mode === "college" ? "কলেজভিত্তিক" : "অধ্যায়ভিত্তিক";

  const yearSection = (
    years: { year: number; total: number; boards: { source?: string; board?: string; total: number }[] }[],
    onBoard: (year: number, board: string) => void,
  ) => (
    <div className="space-y-2">
      {years.map((y, yi) => {
        const expanded = openYear === y.year || (openYear === null && yi === 0);
        return (
          <section key={y.year} className="card overflow-hidden">
            <button type="button" aria-expanded={expanded}
              onClick={() => setOpenYear(expanded ? -1 : y.year)}
              aria-label={`${bn(y.year)} সাল, ${bn(y.total)}টি প্রশ্ন`}
              className="flex w-full items-center gap-2.5 px-4 py-3.5 text-left">
              <CalendarDays size={18} className="shrink-0" style={{ color: sub.color }} aria-hidden />
              <span className="text-lg font-bold">{bn(y.year)} সাল</span>
              <span className="text-sm text-[var(--dim)]">{bn(y.total)}টি</span>
              <ChevronDown size={18} aria-hidden className={`ml-auto shrink-0 text-[var(--dim)] transition-transform ${expanded ? "rotate-180" : ""}`} />
            </button>
            {expanded && (
              <div className="grid gap-2 px-3 pb-3 sm:grid-cols-2">
                {y.boards.map((b) => {
                  const name = b.source ?? b.board ?? "";
                  return (
                    <button key={name} type="button" onClick={() => onBoard(y.year, name)}
                      className="flex items-center gap-2 rounded-xl bg-[var(--surface2)] px-3.5 py-3 text-left font-semibold leading-snug">
                      <span className="min-w-0 flex-1">{name}</span>
                      <span className="shrink-0 rounded-full bg-[var(--bg)] px-2 py-0.5 text-xs text-[var(--dim)]">{bn(b.total)}টি</span>
                      <ChevronRight size={16} className="shrink-0 text-[var(--dim)]" aria-hidden />
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );

  const collegeSection = (
    colleges: { source: string; years: { year: number; total: number }[] }[],
    onPick: (source: string, year: number, total: number) => void,
  ) => (
    <div className="grid gap-2 sm:grid-cols-2">
      {colleges.map((c) => (
        <div key={c.source} className="card p-3.5">
          <div className="flex items-center gap-2.5">
            <GraduationCap className="shrink-0 text-[#2FA37C]" aria-hidden />
            <span className="min-w-0 flex-1 font-semibold leading-snug">{c.source}</span>
            <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-xs text-[var(--dim)]">
              {bn(c.years.reduce((n, y) => n + y.total, 0))}টি
            </span>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {c.years.map((y) => (
              <button key={y.year} type="button" onClick={() => onPick(c.source, y.year, y.total)}
                aria-label={`${c.source} ${bn(y.year)} সালের ${paperLabel(paper)} ${tab === "mcq" ? "MCQ" : "CQ"}, ${bn(y.total)}টি`}
                className="card-press rounded-full bg-[#2FA37C]/15 px-3.5 py-2 text-sm font-bold text-[#2FA37C]">
                {bn(y.year)} · {bn(y.total)}টি
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="stagger space-y-3">
      <div className="flex items-center gap-2">
        <button type="button" onClick={back} aria-label="পেছনে যাও" className="card card-press grid h-10 w-10 shrink-0 place-items-center rounded-full">
          <ChevronLeft aria-hidden />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-xl font-extrabold">{sub.name} · {title}</h1>
      </div>

      <div role="tablist" aria-label="প্রশ্ন ব্যাংকের ভাগ" className="card grid grid-cols-3 gap-1 p-1">
        {([["year", "বোর্ড প্রশ্ন"], ["college", "কলেজভিত্তিক"], ["chapter", "অধ্যায়ভিত্তিক"]] as const).map(([m, label]) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
            aria-label={`${sub.name} ${label} দেখাও`}
            className={`rounded-2xl px-1 py-2.5 text-[15px] font-bold leading-tight ${mode === m ? "btn-glow bg-[#EA6A12] text-white" : "text-[var(--dim)]"}`}>
            {label}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!query.trim()) return;
          if (tab === "mcq") open({ name: "set", title: `${sub.name} — খোঁজা: ${query.trim()}`, kind: "search", subject: subjectId, query: query.trim() });
          else open({ name: "cq", title: `${sub.name} CQ — খোঁজা: ${query.trim()}`, subject: subjectId, query: query.trim() });
        }}
        className="flex gap-2">
        <label className="sr-only" htmlFor="sbank-search">{sub.name} প্রশ্ন খোঁজো</label>
        <div className="relative flex-1">
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" aria-hidden />
          <input id="sbank-search" value={query} onChange={(e) => setQuery(e.target.value)}
            placeholder={`${sub.name} প্রশ্ন খোঁজো…`}
            className="field w-full rounded-2xl py-3 pl-10 pr-3 outline-none" />
        </div>
        <button type="submit" className="btn-glow rounded-2xl bg-[#EA6A12] px-4 font-bold text-white">খোঁজো</button>
      </form>

      <div role="tablist" aria-label="প্রশ্নের ধরন" className="card grid grid-cols-2 gap-1 p-1">
        {([["mcq", "MCQ"], ["cq", "CQ"]] as const).map(([m, label]) => (
          <button key={m} type="button" role="tab" aria-selected={tab === m} onClick={() => setTab(m)}
            aria-label={`${label} দেখাও`}
            className={`rounded-2xl px-1 py-3 text-[16px] font-bold ${tab === m ? "btn-glow bg-[#EA6A12] text-white" : "text-[var(--dim)]"}`}>
            {label}
          </button>
        ))}
      </div>

      <div role="tablist" aria-label="পত্র বাছো" className="card grid grid-cols-2 gap-1 p-1">
        {([1, 2] as const).map((p) => (
          <button key={p} type="button" role="tab" aria-selected={paper === p}
            onClick={() => { setPaper(p); setOpenYear(null); }}
            className={`rounded-2xl px-1 py-3 text-[16px] font-bold ${paper === p ? "btn-glow bg-[#EA6A12] text-white" : "text-[var(--dim)]"}`}>
            {paperLabel(p)}
          </button>
        ))}
      </div>

      {(idx.isPending || cqIdx.isPending) && <LoadingSkeleton label="প্রশ্ন ব্যাংক লোড হচ্ছে…" />}
      {(idx.isError && tab === "mcq") && (
        <p className="py-6 text-center">লোড করা যায়নি। <button type="button" className="font-bold text-[#D95D0B]" onClick={() => idx.refetch()}>আবার চেষ্টা করো</button></p>
      )}

      {tab === "mcq" && idx.data && mode === "year" && (
        <section aria-label={`${paperLabel(paper)} সালভিত্তিক বোর্ড প্রশ্ন`}>
          {mcqPaper
            ? yearSection(mcqPaper.years, (year, board) =>
                open({ name: "set", title: `${sub.name} ${paperLabel(paper)} · ${board} ${bn(year)}`, kind: "board", subject: subjectId, source: board, year, paper }))
            : <div className="card p-4 text-center text-[var(--dim)]">এই পত্রের প্রশ্ন নেই।</div>}
        </section>
      )}
      {tab === "mcq" && idx.data && mode === "college" && (
        <section aria-label={`${paperLabel(paper)} গুরুত্বপূর্ণ কলেজের MCQ`}>
          {collegeMcq.length > 0
            ? collegeSection(collegeMcq, (source, year) =>
                open({ name: "set", title: `${sub.name} ${paperLabel(paper)} · ${source} ${bn(year)}`, kind: "college", subject: subjectId, source, paper, year }))
            : <div className="card p-4 text-center text-[var(--dim)]">এই পত্রের কলেজ প্রশ্ন নেই।</div>}
        </section>
      )}
      {idx.data && mode === "chapter" && (
        <section aria-label={`${paperLabel(paper)} অধ্যায়ভিত্তিক ${tab === "mcq" ? "MCQ" : "CQ"}`}>
          <div className="grid gap-2 sm:grid-cols-2">
            {chapters.map((c) => (
              <button key={`${c.paper}:${c.chapter}`} type="button"
                onClick={() => tab === "mcq"
                  ? open({ name: "set", title: `${sub.name} ${paperLabel(paper)} · অধ্যায় ${bn(c.chapter)}: ${c.name}`, kind: "chapter", subject: subjectId, chapter: c.chapter, paper, chapterName: c.name })
                  : open({ name: "cq", title: `${sub.name} CQ ${paperLabel(paper)} · অধ্যায় ${bn(c.chapter)}: ${c.name}`, subject: subjectId, paper, chapter: c.chapter })}
                aria-label={`অধ্যায় ${bn(c.chapter)} ${c.name}, ${bn(c.total)} MCQ, ${bn(cqChapterCount(c.chapter))} CQ`}
                className="card card-press p-3.5 text-left">
                <span className="inline-block rounded-full px-2.5 py-0.5 text-xs font-bold text-[#17102E]"
                  style={{ background: CHAPTER_COLORS[(c.chapter - 1) % CHAPTER_COLORS.length] }}>
                  অধ্যায় {bn(c.chapter)}
                </span>
                <span className="mt-2 block font-semibold leading-snug">{bn(c.name)}</span>
                <span className="mt-1 block text-sm text-[var(--dim)]">
                  {bn(c.total)} MCQ · {bn(cqChapterCount(c.chapter))} CQ
                </span>
              </button>
            ))}
            {tab === "cq" && cqUndetermined > 0 && (
              <button type="button"
                onClick={() => open({ name: "cq", title: `${sub.name} CQ ${paperLabel(paper)} · অধ্যায় অনির্ধারিত`, subject: subjectId, paper, chapter: 0 })}
                aria-label={`অধ্যায় অনির্ধারিত CQ, ${bn(cqUndetermined)}টি`}
                className="card card-press p-3.5 text-left">
                <span className="inline-block rounded-full bg-[var(--surface2)] px-2.5 py-0.5 text-xs font-bold text-[var(--dim)]">
                  অধ্যায় অনির্ধারিত
                </span>
                <span className="mt-2 block font-semibold leading-snug">অন্যান্য CQ</span>
                <span className="mt-1 block text-sm text-[var(--dim)]">{bn(cqUndetermined)} CQ</span>
              </button>
            )}
          </div>
        </section>
      )}

      {tab === "cq" && cqIdx.data && mode === "year" && (
        <section aria-label={`${paperLabel(paper)} সালভিত্তিক বোর্ড CQ`}>
          {cqPaper
            ? yearSection(cqPaper.years.map((y) => ({ ...y, boards: y.boards })), (year, board) =>
                open({ name: "cq", title: `${sub.name} CQ ${paperLabel(paper)} · ${board} ${bn(year)}`, subject: subjectId, kind: "board", paper, year, board }))
            : <div className="card p-4 text-center text-[var(--dim)]">এই পত্রের CQ নেই।</div>}
        </section>
      )}
      {tab === "cq" && cqIdx.data && mode === "college" && (
        <section aria-label={`${paperLabel(paper)} গুরুত্বপূর্ণ কলেজের CQ`}>
          {collegeCq.length > 0
            ? collegeSection(collegeCq, (source, year) =>
                open({ name: "cq", title: `${sub.name} CQ ${paperLabel(paper)} · ${source} ${bn(year)}`, subject: subjectId, kind: "college", paper, year, board: source }))
            : <div className="card p-4 text-center text-[var(--dim)]">এই পত্রের কলেজ CQ নেই।</div>}
        </section>
      )}
    </div>
  );
}

/* Subject picker for বারবার আসা / দাগানো বই: subject is chosen inside
   (never on Home). Mock/Quick go straight to the Exam tab instead. */
const PICK_TITLES: Record<string, string> = {
  important: "বারবার আসা প্রশ্ন", book: "দাগানো বই",
};
function PickView({ action, back, open }: {
  action: "important" | "book";
  back: () => void; open: (v: View) => void;
}) {
  const title = PICK_TITLES[action] ?? "";
  const choose = (id: string) => {
    const sub = subjectOf(id);
    if (action === "important") open({ name: "set", title: `${sub.name} — বারবার আসা প্রশ্ন`, kind: "important", subject: id });
    else if (id === "ict") open({ name: "book" });
  };
  return (
    <div className="stagger flex min-h-[calc(100dvh-9.5rem)] flex-col gap-3.5">
      <div className="flex items-center gap-2">
        <button type="button" onClick={back} aria-label="পেছনে যাও"
          className="card card-press grid h-10 w-10 shrink-0 place-items-center rounded-full">
          <ChevronLeft aria-hidden />
        </button>
        <LogoMark size={32} /><h1 className="min-w-0 flex-1 truncate text-[17px] font-extrabold">{title}</h1>
      </div>
      <section aria-label="বিষয় বাছো" className="grid gap-2.5">
        {(action === "book" ? SUBJECTS.filter((x) => x.id === "ict") : SUBJECTS).map((sub) => {
          const soon = false;
          return (
            <button key={sub.id} type="button" disabled={soon} onClick={() => choose(sub.id)}
              aria-label={soon ? `${sub.fullName} দাগানো বই — শীঘ্রই আসছে` : `${sub.fullName} — ${title}`}
              className={`card card-press flex h-[58px] items-center gap-2.5 px-3 text-left ${soon ? "opacity-50" : ""}`}>
              <span className="icon-tile h-10 w-10 shrink-0">
                <sub.icon size={22} className="text-[#D95D0B]" aria-hidden />
              </span>
              <span className="min-w-0 flex-1 text-[15px] font-extrabold leading-snug">{sub.name}</span>
              {!soon && <ChevronRight className="shrink-0" aria-hidden />}
            </button>
          );
        })}
      </section>
    </div>
  );
}

function SubjectCards({ open }: { open: (v: View) => void }) {
  const stats = useQuery({ queryKey: ["subject-stats"], queryFn: fetchSubjectStats });
  const byId = new Map((stats.data?.subjects ?? []).map((x) => [x.id, x]));
  return (
    <section aria-label="বিষয়সমূহ" className="section-card">
      <h2 className="section-head"><span className="section-head-icon subject-head-icon"><BookOpen size={17} aria-hidden /></span>বিষয়<span className="section-head-line" aria-hidden /></h2>
      <div className="grid grid-cols-2 gap-3">
        {SUBJECTS.map((sub, si) => {
          const st = byId.get(sub.id);
          return (
            <button key={sub.id} type="button"
              onClick={() => open({ name: "subject", subject: sub.id })}
              aria-label={`${sub.fullName}${st ? ` — ${bn(st.mcq)}টি MCQ${st.cq ? `, ${bn(st.cq)}টি CQ` : ""}` : ""}`}
              style={{ "--tile": sub.color } as CSSProperties}
              className={`tile-color subject-tile space-grid-tile card-press text-left ${si === SUBJECTS.length - 1 ? "col-span-2 subject-tile-wide" : ""}`}>
              <sub.icon aria-hidden className="space-watermark" size={96} strokeWidth={1.4} />
              <span className="icon-tile"><sub.icon size={27} aria-hidden /></span>
              <span className="relative z-[1] block">
                <span className="block text-[16px] font-extrabold leading-snug">{sub.name}</span>
                {st && <span className="mt-0.5 block text-[12px] font-semibold text-[var(--dim)]">{bn(st.mcq)} MCQ{st.cq ? ` · ${bn(st.cq)} CQ` : ""}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

type CqIndex = Awaited<ReturnType<typeof api.getCqIndex>>;
type CqQuestion = Awaited<ReturnType<typeof api.getCqQuestions>>["questions"][number];

async function fetchCqIndex(subject: string): Promise<CqIndex> {
  try {
    const data = await api.getCqIndex({ subject });
    void idbSet(`cq-index-${subject}`, data);
    return data;
  } catch (e) {
    const cached = await idbGet<CqIndex>(`cq-index-${subject}`);
    if (cached) return cached;
    throw e;
  }
}

type CqViewT = Extract<View, { name: "cq" }>;
async function fetchCq(view: CqViewT, limit: number): Promise<{ questions: CqQuestion[]; total: number }> {
  const key = `cq3-${view.subject}-${view.kind ?? "all"}-${view.paper ?? 0}-${view.year ?? 0}-${view.board ?? ""}-${view.query ?? ""}-${view.chapter ?? ""}`;
  try {
    const r = await api.getCqQuestions({
      subject: view.subject, kind: view.kind, paper: view.paper, year: view.year,
      board: view.board, query: view.query, chapter: view.chapter, limit, offset: 0,
    });
    void idbSet(key, r);
    return r;
  } catch (e) {
    const cached = await idbGet<{ questions: CqQuestion[]; total: number }>(key);
    if (cached) return { questions: cached.questions.slice(0, limit), total: cached.total };
    const bank = await idbGet<CqQuestion[]>("cq-bank");
    if (bank) {
      const rows = bank.filter((q) =>
        q.subject === view.subject &&
        (!view.kind || q.kind === view.kind) &&
        (!view.paper || q.paper === view.paper) &&
        (!view.year || q.year === view.year) &&
        (!view.board || q.board === view.board) &&
        (view.chapter === undefined || (q as { chapter?: number }).chapter === view.chapter) &&
        (!view.query || q.stimulus.includes(view.query) || q.board.includes(view.query)));
      return { questions: rows.slice(0, limit), total: rows.length };
    }
    throw e;
  }
}

/* CQ model answer standard format: ক = 1 প্যারাগ্রাফ, খ = 2, গ = 3,
   ঘ = 4। Content unchanged — sentences are only regrouped evenly. */
const CQ_PARAGRAPHS: Record<string, number> = { "ক": 1, "খ": 2, "গ": 3, "ঘ": 4 };
function cqParagraphs(text: string, key: string): string[] {
  const target = CQ_PARAGRAPHS[key] ?? 1;
  const clean = text.replace(/\s*\n\s*/g, " ").trim();
  if (target <= 1 || !clean) return clean ? [clean] : [];
  const sentences = clean.match(/[^।!?]+[।!?]+["'”)]?\s*|[^।!?]+$/g)?.map((x) => x.trim()).filter(Boolean) ?? [clean];
  // Fewer sentences than the standard paragraph count: split the
  // longest sentence at a clause mark (, ; :) until the count fits.
  while (sentences.length < target) {
    let best = -1, bestAt = -1;
    sentences.forEach((sent, i) => {
      const marks = [...sent.matchAll(/[,;:—]\s+/g)];
      const mid = marks[Math.floor(marks.length / 2)];
      if (mid && sent.length > (sentences[best]?.length ?? 0)) { best = i; bestAt = (mid.index ?? 0) + mid[0].length; }
    });
    if (best < 0 || bestAt <= 0) {
      // No clause mark left: split the longest unit at its middle word
      // boundary so the standard paragraph count always holds.
      let li = 0;
      sentences.forEach((sent, i) => { if (sent.length > (sentences[li]?.length ?? 0)) li = i; });
      const sent = sentences[li] ?? "";
      const words = sent.split(" ");
      if (words.length < 2) break;
      const half = Math.ceil(words.length / 2);
      sentences.splice(li, 1, words.slice(0, half).join(" "), words.slice(half).join(" "));
      continue;
    }
    const sent = sentences[best] ?? "";
    sentences.splice(best, 1, sent.slice(0, bestAt).trim(), sent.slice(bestAt).trim());
  }
  if (sentences.length <= target) return sentences;
  const totalLen = sentences.reduce((a, x) => a + x.length, 0);
  const paras: string[] = [];
  let cur: string[] = [], curLen = 0;
  sentences.forEach((sent, i) => {
    cur.push(sent); curLen += sent.length;
    const remaining = sentences.length - i - 1;
    const groupsLeft = target - paras.length - 1;
    if (groupsLeft > 0 && remaining >= groupsLeft && curLen >= totalLen / target) {
      paras.push(cur.join(" ")); cur = []; curLen = 0;
    }
  });
  if (cur.length) paras.push(cur.join(" "));
  return paras;
}

function CqCard({ q, index }: { q: CqQuestion; index: number }) {
  const [showAnswer, setShowAnswer] = useState(false);
  const sub = subjectOf(q.subject);
  const marks: Record<string, string> = { "ক": "1", "খ": "2", "গ": "3", "ঘ": "4" };
  return (
    <article className="card p-3.5">
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="rounded-full px-2 py-0.5 font-bold text-[#17102E]" style={{ background: sub.color }}>
          {paperLabel(q.paper)} · CQ {bn(q.qno)}
        </span>
        <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 font-semibold text-[var(--dim)]">
          {q.board} {bn(q.year)}
        </span>
        {q.doubtful && <span className="rounded-full bg-[#D65A7A]/15 px-2 py-0.5 font-bold text-[#D98AA0]">সন্দেহজনক</span>}
      </div>
      <h3 className="mt-2.5 text-[17px] font-bold">প্রশ্ন {bn(index + 1)}</h3>
      {q.stimulus && (
        <p className="mt-1.5 whitespace-pre-line leading-relaxed text-[var(--dim)]">{q.stimulus}</p>
      )}
      <QuestionImages images={q.images} />
      <div className="mt-3 space-y-2">
        {q.subparts.map((part) => (
          <p key={part.key} className="rounded-2xl bg-[var(--surface2)] px-3.5 py-3 leading-relaxed">
            <b>{part.key}.</b> {part.text}
            <span className="float-right text-sm font-bold text-[var(--dim)]">{marks[part.key] ?? ""}</span>
          </p>
        ))}
      </div>
      {!showAnswer ? (
        <button type="button" onClick={() => setShowAnswer(true)} aria-expanded={false}
          className="btn-glow mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#EA6A12] px-4 py-3 font-bold text-white">
          <Eye size={18} aria-hidden /> মডেল উত্তর
        </button>
      ) : (
        <div className="mt-3 rounded-2xl border border-[#2FA37C]/30 bg-[#2FA37C]/5 p-3.5">
          <p className="font-bold text-[#2FA37C]">মডেল উত্তর</p>
          <div className="mt-2.5 space-y-3.5">
            {(q.modelAnswer ?? []).map((part) => (
              <div key={part.key}>
                <p className="flex items-center gap-2 font-bold">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#2FA37C]/15 text-sm text-[#2FA37C]">{part.key}</span>
                  <span className="text-sm text-[var(--dim)]">{marks[part.key] ?? ""} নম্বর</span>
                </p>
                {cqParagraphs(part.text, part.key).map((para, i) => (
                  <p key={i} className="mt-1.5 leading-relaxed">{para}</p>
                ))}
              </div>
            ))}
          </div>
          <button type="button" onClick={() => setShowAnswer(false)} aria-expanded={true}
            className="mt-3 text-sm font-bold text-[var(--dim)]">উত্তর লুকাও</button>
        </div>
      )}
    </article>
  );
}

function CqSetView({ view, back, open }: { view: CqViewT; back: () => void; open: (v: View) => void }) {
  const [limit, setLimit] = useState(20);
  const q = useQuery({
    queryKey: ["cq", view.subject, view.kind, view.paper, view.year, view.board, view.query, view.chapter, limit],
    queryFn: () => fetchCq(view, limit),
  });
  const questions = q.data?.questions ?? [];
  const total = q.data?.total ?? 0;
  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2">
        <button type="button" onClick={back} aria-label="পেছনে যাও" className="card card-press grid h-10 w-10 shrink-0 place-items-center rounded-full">
          <ChevronLeft aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold leading-snug">{view.title}</h1>
          <p className="text-sm text-[var(--dim)]">{q.isPending ? "লোড হচ্ছে…" : `${bn(total)}টি CQ`}</p>
        </div>
      </div>
      {view.chapter !== undefined && view.chapter > 0 && (
        <div role="tablist" aria-label="MCQ নাকি CQ" className="card grid grid-cols-2 gap-1 p-1">
          <button type="button" role="tab" aria-selected={false}
            onClick={() => open({ name: "set", title: view.title.replace(/ — CQ$/, ""), kind: "chapter", subject: view.subject, chapter: view.chapter, paper: view.paper })}
            aria-label="এই অধ্যায়ের MCQ দেখাও"
            className="rounded-2xl px-1 py-3 text-[16px] font-bold text-[var(--dim)]">
            MCQ
          </button>
          <button type="button" role="tab" aria-selected
            className="btn-glow rounded-2xl bg-[#EA6A12] px-1 py-3 text-[16px] font-bold text-white">
            CQ
          </button>
        </div>
      )}
      {q.isPending && <LoadingSkeleton label="CQ লোড হচ্ছে…" />}
      {q.isError && <p className="py-8 text-center">CQ লোড করা যায়নি। <button type="button" className="font-bold text-[#D95D0B]" onClick={() => q.refetch()}>আবার চেষ্টা করো</button></p>}
      {!q.isPending && questions.length === 0 && (
        <div className="card p-6 text-center text-[var(--dim)]">কোনো CQ নেই।</div>
      )}
      <div className="space-y-3">
        {questions.map((question, i) => (
          <CqCard key={question.id} q={question} index={i} />
        ))}
      </div>
      {total > questions.length && (
        <button type="button" onClick={() => setLimit((l) => l + 20)}
          className="card card-press w-full py-3.5 font-bold">
          আরো CQ দেখাও ({bn(questions.length)}/{bn(total)})
        </button>
      )}
    </div>
  );
}

/* প্রশ্নের ধরন: ছোট এক লাইন — ALL | Board | College | বই (58px tile,
   label কখনো clip হবে না). */
type QuestionType = "all" | "board" | "college" | "analysis";
function QuestionTypeSelect({ scope, setScope, subject }: {
  scope: QuestionType; setScope: (s: QuestionType) => void; subject?: string | null;
}) {
  const options = [
    ["all", "ALL", Shuffle],
    ["board", "Board", CalendarDays],
    ["college", "College", GraduationCap],
    ["analysis", subject === "ict" || !subject ? "বই" : "গুরুত্বপূর্ণ", Sparkles],
  ] as const;
  return (
    <section aria-label="প্রশ্নের ধরন" className="card p-3">
      <p className="mb-2 text-[13px] font-bold text-[var(--dim)]">প্রশ্নের ধরন</p>
      <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="প্রশ্নের ধরন বাছো">
        {options.map(([value, label, Icon]) => {
          const active = scope === value;
          return (
            <button key={value} type="button" aria-pressed={active} onClick={() => setScope(value)}
              aria-label={`প্রশ্নের ধরন: ${label === "বই" ? "বই থেকে বিশ্লেষণ" : label}${active ? " (বাছা হয়েছে)" : ""}`}
              className={`exam-type-tile flex flex-col items-center justify-center gap-1 rounded-2xl border px-1 py-2 text-[13px] font-bold transition-all ${active ? "border-transparent bg-[#EA6A12] text-white" : "border-[var(--card-border)] bg-[var(--surface2)] text-[var(--dim)]"}`}>
              <Icon size={16} aria-hidden className="shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/* Exam setup v2.9.0 — order: Mock/Quick switch (ExamView) →
   Speed/Fast/Board/Custom → প্রশ্নের ধরন → বিষয় (multi-select).
   No hero, no extra text, Start full-width in normal flow. */
function TestSetup({ mode, open }: {
  mode: "mock" | "quick"; open: (v: View) => void;
}) {
  const quick = mode === "quick";
  const [preset, setPreset] = useState<"speed" | "fast" | "board" | "custom">(quick ? "fast" : "board");
  const [count, setCount] = useState(quick ? 20 : 30);
  const [minutes, setMinutes] = useState(quick ? 20 : 30);
  const [scope, setScope] = useState<QuestionType>("all");
  const [subjects, setSubjects] = useState<string[]>([]);
  const [needSubject, setNeedSubject] = useState(false);
  const [paper, setPaper] = useState<1 | 2>(1);
  const [selChapters, setSelChapters] = useState<number[]>([]);
  const single = subjects.length === 1 ? subjectOf(subjects[0] as string) : null;
  const idx = useQuery({
    queryKey: ["bank-index", single?.id],
    queryFn: () => fetchBankIndex(single?.id ?? "ict"),
    enabled: !!single?.papers,
  });
  const chapterList = single?.papers
    ? (idx.data?.chapters ?? []).filter((c) => c.paper === paper)
        .map((c, i) => ({ n: c.chapter, name: bn(c.name), color: CHAPTER_COLORS[i % CHAPTER_COLORS.length] ?? "#EA6A12" }))
    : CHAPTERS;
  const countValid = Number.isInteger(count) && count >= 1 && count <= 200;
  const minutesValid = quick || (Number.isInteger(minutes) && minutes >= 1 && minutes <= 600);
  const typeLabel = scope === "board" ? "Board" : scope === "college" ? "College"
    : scope === "analysis" ? (single?.id === "ict" || !single ? "বই" : "গুরুত্বপূর্ণ") : "ALL";
  const subjectLabel = subjects.length === 0 ? ""
    : subjects.length === SUBJECTS.length ? "সব বিষয়"
    : subjects.map((id) => subjectOf(id).name).join(" + ");
  const chapterLabel = selChapters.length === 0
    ? (single?.papers ? `${paperLabel(paper)}ের সব অধ্যায়` : "সব অধ্যায়")
    : chapterSummary(selChapters, chapterList.length);
  const scopeLabel = subjects.length === 0 ? ""
    : `${subjectLabel}${single?.papers ? ` · ${paperLabel(paper)}` : ""}${single ? ` · ${chapterLabel}` : ""} · ${typeLabel}`;
  const pickPreset = (p: "speed" | "fast" | "board" | "custom", n?: number) => {
    setPreset(p);
    if (n) { setCount(n); setMinutes(n); }
  };
  const toggleSubject = (id: string) => {
    setNeedSubject(false);
    if (preset === "board") { const next = subjects.includes(id) ? subjects.filter((x) => x !== id) : [...subjects, id];
      const n = next.length === 1 && ["ict", "geography", "agriculture"].includes(next[0] as string) ? 25 : 30; setCount(n); setMinutes(n); }
    setSelChapters([]); setPaper(1);
    setSubjects((cur) => cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
  };
  const boardN = single && ["ict", "geography", "agriculture"].includes(single.id) ? 25 : 30;
  const presets = [
    ["speed", "Speed", 10],
    ["fast", "Fast", 20],
    ["board", "Board", boardN],
    ["custom", "Custom", 0],
  ] as const;
  return (
    <div className="flex flex-1 flex-col gap-2.5">
      {/* 1) কয়টি প্রশ্ন — Speed / Fast / Board / Custom */}
      <section aria-label="কয়টি প্রশ্ন" className="card p-3">
        <p className="mb-2 text-[13px] font-bold text-[var(--dim)]">কয়টি প্রশ্ন</p>
        <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="প্রশ্নের সংখ্যা বাছো">
          {presets.map(([key, label, n]) => {
            const active = preset === key;
            return (
              <button key={key} type="button" aria-pressed={active}
                onClick={() => pickPreset(key, n || undefined)}
                aria-label={n ? `${label} — ${bn(n)}টি প্রশ্ন${active ? " (বাছা হয়েছে)" : ""}` : `Custom — নিজের মতো${active ? " (বাছা হয়েছে)" : ""}`}
                className={`exam-preset-tile flex flex-col items-center justify-center gap-0.5 rounded-2xl border px-1 py-2 transition-all ${active ? quick ? "border-transparent bg-[#EA6A12] text-white" : "border-transparent bg-[#EA6A12] text-white" : "border-[var(--card-border)] bg-[var(--surface2)] text-[var(--dim)]"}`}>
                <span className="text-[13px] font-bold">{label}</span>
                <span className={`display-num text-[12px] font-semibold ${active ? "text-white/85" : "text-[var(--dim)]"}`}>
                  {n ? `${bn(n)}টি` : "নিজের মতো"}
                </span>
              </button>
            );
          })}
        </div>
        {preset === "custom" && (
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <label className="num-field flex items-center justify-between gap-1 rounded-2xl border border-[var(--card-border)] bg-[var(--surface2)] px-2 py-1.5">
              <span className="text-[13px] font-bold text-[var(--dim)]">প্রশ্ন</span>
              <span className="flex items-center gap-1">
                <button type="button" aria-label="একটি প্রশ্ন কমাও"
                  onClick={() => { const v = Math.max(1, (Number.isFinite(count) ? count : 20) - 1); setCount(v); if (!quick) setMinutes(v); }}
                  className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--surface)]"><Minus size={14} aria-hidden /></button>
                <input type="number" inputMode="numeric" aria-label="নিজের মতো প্রশ্নের সংখ্যা"
                  value={Number.isFinite(count) ? count : ""} placeholder="20"
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => { const v = e.target.value === "" ? NaN : Number(e.target.value); setCount(v); if (!quick && Number.isFinite(v)) setMinutes(v); }}
                  onBlur={() => { if (!Number.isFinite(count) || count < 1) { setCount(20); setMinutes(20); } else if (count > 200) { setCount(200); setMinutes(200); } }}
                  className="display-num w-[3.4ch] bg-transparent text-center text-[16px] font-extrabold text-[var(--text)] outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
                <button type="button" aria-label="একটি প্রশ্ন বাড়াও"
                  onClick={() => { const v = Math.min(200, (Number.isFinite(count) ? count : 20) + 1); setCount(v); if (!quick) setMinutes(v); }}
                  className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--surface)]"><Plus size={14} aria-hidden /></button>
              </span>
            </label>
            {!quick ? (
              <label className="num-field flex items-center justify-between gap-1 rounded-2xl border border-[var(--card-border)] bg-[var(--surface2)] px-2 py-1.5">
                <span className="text-[13px] font-bold text-[var(--dim)]">সময় (মিনিট)</span>
                <span className="flex items-center gap-1">
                  <button type="button" aria-label="সময় এক মিনিট কমাও"
                    onClick={() => setMinutes(Math.max(1, (Number.isFinite(minutes) ? minutes : 20) - 1))}
                    className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--surface)]"><Minus size={14} aria-hidden /></button>
                  <input type="number" inputMode="numeric" aria-label="সময় মিনিটে লেখো"
                    value={Number.isFinite(minutes) ? minutes : ""} placeholder="20"
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setMinutes(e.target.value === "" ? NaN : Number(e.target.value))}
                    onBlur={() => { if (!Number.isFinite(minutes) || minutes < 1) setMinutes(Number.isFinite(count) ? count : 20); else if (minutes > 600) setMinutes(600); }}
                    className="display-num w-[3.4ch] bg-transparent text-center text-[16px] font-extrabold text-[var(--text)] outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
                  <button type="button" aria-label="সময় এক মিনিট বাড়াও"
                    onClick={() => setMinutes(Math.min(600, (Number.isFinite(minutes) ? minutes : 20) + 1))}
                    className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--surface)]"><Plus size={14} aria-hidden /></button>
                </span>
              </label>
            ) : (
              <div className="flex items-center justify-center rounded-2xl border border-[var(--card-border)] bg-[var(--surface2)] px-2 py-1.5 text-[13px] font-bold text-[var(--dim)]">
                টাইমার ছাড়া
              </div>
            )}
          </div>
        )}
        {!countValid && <p className="mt-2 px-1 text-sm font-semibold text-[#D98AA0]">প্রশ্নের সংখ্যা 1 থেকে 200-এর মধ্যে লেখো।</p>}
        {!minutesValid && <p className="mt-2 px-1 text-sm font-semibold text-[#D98AA0]">সময় অন্তত 1 মিনিট লেখো।</p>}
      </section>

      {/* 2) প্রশ্নের ধরন */}
      <QuestionTypeSelect scope={scope} setScope={setScope} subject={single?.id ?? null} />

      {/* 3) বিষয় — একটা বা অনেকগুলো, নিজের মতো */}
      <section aria-label="বিষয় বাছো" className="card p-3">
        <p className="mb-2 flex items-center justify-between text-[13px] font-bold text-[var(--dim)]">
          <span>বিষয় বাছো</span>
          {subjects.length > 1 && <span className="font-semibold">প্রতিটা বিষয় থেকে সমান প্রশ্ন</span>}
        </p>
        <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="বিষয় বাছো">
          <button type="button" aria-pressed={subjects.length === SUBJECTS.length}
            onClick={() => { setNeedSubject(false); setSelChapters([]); setSubjects(subjects.length === SUBJECTS.length ? [] : SUBJECTS.map((x) => x.id)); }}
            aria-label={`সব বিষয়${subjects.length === SUBJECTS.length ? " (বাছা হয়েছে)" : ""}`}
            className={`flex h-[48px] items-center gap-2 rounded-2xl border px-2.5 text-left transition-all ${subjects.length === SUBJECTS.length ? "border-transparent bg-[#EA6A12] text-white" : "border-[var(--card-border)] bg-[var(--surface2)]"}`}>
            <Layers size={18} aria-hidden className="shrink-0" />
            <span className="min-w-0 flex-1 text-[14px] font-bold leading-snug">সব বিষয়</span>
            {subjects.length === SUBJECTS.length && <Check size={16} strokeWidth={3} aria-hidden className="shrink-0" />}
          </button>
          {SUBJECTS.map((x) => {
            const active = subjects.includes(x.id);
            return (
              <button key={x.id} type="button" aria-pressed={active}
                onClick={() => toggleSubject(x.id)}
                aria-label={`বিষয়: ${x.fullName}${active ? " (বাছা হয়েছে)" : ""}`}
                className={`flex h-[48px] items-center gap-2 rounded-2xl border px-2.5 text-left transition-all ${active ? "border-transparent bg-[#EA6A12] text-white" : "border-[var(--card-border)] bg-[var(--surface2)]"}`}>
                <x.icon size={18} aria-hidden className="shrink-0" style={{ color: active ? "#ffffff" : x.color }} />
                <span className="min-w-0 flex-1 text-[14px] font-bold leading-snug">{x.name}</span>
                {active && <Check size={16} strokeWidth={3} aria-hidden className="shrink-0" />}
              </button>
            );
          })}
        </div>
        {needSubject && subjects.length === 0 && (
          <p role="alert" className="mt-2 px-1 text-sm font-bold text-[#D98AA0]">আগে বিষয় বাছো</p>
        )}
      </section>

      {/* একটাই বিষয় হলে পত্র + অধ্যায় */}
      {single?.papers && (
        <section aria-label="কোন পত্র" className="card p-3">
          <div role="tablist" aria-label="পত্র বাছো" className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--surface2)] p-1">
            {([1, 2] as const).map((pp) => (
              <button key={pp} type="button" role="tab" aria-selected={paper === pp}
                onClick={() => { setPaper(pp); setSelChapters([]); }}
                aria-label={`${paperLabel(pp)} বাছো`}
                className={`rounded-xl px-1 py-2 text-[15px] font-bold ${paper === pp ? "bg-[#EA6A12] text-white" : "text-[var(--dim)]"}`}>
                {paperLabel(pp)}
              </button>
            ))}
          </div>
        </section>
      )}
      {single && (
        <ChapterMultiSelect chapters={chapterList} selected={selChapters}
          allLabel={single.papers ? `${paperLabel(paper)}ের সব অধ্যায়` : undefined}
          setSelected={setSelChapters} />
      )}

      {/* শুরু — normal flow, sticky নয়, overlap হবে না */}
      <button type="button" disabled={!countValid || !minutesValid}
        onClick={() => {
          if (subjects.length === 0) {
            setNeedSubject(true);
            window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
            return;
          }
          open({
            name: "exam",
            title: `${subjectLabel} ${quick ? "Quick Test" : "Mock Test"}`,
            scopeLabel,
            minutes: quick ? count : minutes,
            mode: quick ? "quick" : "exam",
            fetchArgs: {
              subject: single ? single.id : "all",
              subjects: subjects.length > 1 ? subjects : undefined,
              scope,
              paper: single?.papers ? paper : undefined,
              chapters: single && selChapters.length > 0 && selChapters.length < chapterList.length
                ? selChapters : undefined,
              count,
            },
          });
        }}
        className="exam-start-btn mt-auto flex w-full items-center justify-center gap-2 rounded-2xl bg-[#EA6A12] py-3.5 text-[15px] font-bold text-white disabled:opacity-40">
        <Play size={20} aria-hidden /> {quick ? "Quick Test শুরু করো" : "Mock Test শুরু করো"}
      </button>
    </div>
  );
}

/* ---------------- Exam tab (Mock Test + Quick Test) ---------------- */
function chapterSummary(selected: number[], total = 6): string {
  if (selected.length === 0) return "অধ্যায় সিলেক্ট করুন";
  if (selected.length === total) return "সব অধ্যায় (পুরো বই)";
  return `অধ্যায় ${selected.map((c) => bn(c)).join(", ")}`;
}

/* Compact chapter select: one summary row; tap to open the chapter list
   (multi-select). Keeps setup screens clean — no chip clutter. */
function ChapterMultiSelect({ selected, setSelected, prominent = false, promptKey = 0, chapters = CHAPTERS, allLabel }: {
  selected: number[]; setSelected: (next: number[]) => void; prominent?: boolean;
  chapters?: { n: number; name: string; color: string }[];
  /* Summary when every listed chapter is selected (paper lists are not
     the whole book). */
  allLabel?: string;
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
  const allSelected = selected.length === chapters.length;
  const check = (active: boolean) => (
    <span aria-hidden className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg border-2 transition-colors ${active ? "border-transparent bg-[#EA6A12] text-white" : "border-[var(--border)] bg-[var(--surface2)] text-transparent"}`}>
      <Check size={17} strokeWidth={3} />
    </span>
  );
  const rowCls = (active: boolean) =>
    `flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition-colors ${active ? "bg-[#EA6A12]/10 ring-1 ring-[#EA6A12]/35" : "bg-[var(--surface2)]/50"}`;
  return (
    <section ref={sectionRef} aria-label="অধ্যায় বাছো" className={`card scroll-mt-4 overflow-hidden ${prominent ? "ring-1 ring-[#3FA08A]/45" : ""}`}>
      {prominent ? (
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
          aria-label={`অধ্যায় সিলেক্ট করো — এখন ${(allSelected && allLabel ? allLabel : chapterSummary(selected, chapters.length))}`}
          className="flex w-full items-center gap-3 px-3.5 py-3 text-left">
          <span className="icon-tile h-10 w-10 shrink-0">
            <Layers size={22} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-extrabold leading-snug">অধ্যায় সিলেক্ট করো</span>
            <span className="block truncate text-[13px] font-semibold text-[var(--dim)]">{selected.length === 0 ? "সিলেক্ট না করলে সব অধ্যায়" : (allSelected && allLabel ? allLabel : chapterSummary(selected, chapters.length))}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-white/12 px-3 py-1.5 text-[13px] font-extrabold ring-1 ring-white/20">{selected.length ? "বদলাও" : "বাছো"} <ChevronDown size={15} aria-hidden className={`transition-transform ${open ? "rotate-180" : ""}`} />
          </span>
        </button>
      ) : (
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
          aria-label={`অধ্যায় বাছো — এখন ${(allSelected && allLabel ? allLabel : chapterSummary(selected, chapters.length))}`}
          className="flex w-full items-center gap-2.5 px-3.5 py-3 text-left">
          <Layers size={18} className="shrink-0 text-[#D95D0B]" aria-hidden />
          <span className="text-[15px] font-bold">অধ্যায়</span>
          <span className="min-w-0 flex-1 truncate text-right text-[14px] font-semibold text-[var(--dim)]">{selected.length === 0 ? (allLabel ?? "সব অধ্যায়") : (allSelected && allLabel ? allLabel : chapterSummary(selected, chapters.length))}</span>
          <ChevronDown size={18} aria-hidden className={`shrink-0 text-[var(--dim)] transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      )}
      {selected.length === 0 && promptKey > 0 && (
        <p role="alert" className="mx-2 mt-2 rounded-xl bg-[#E8A04C]/12 px-3.5 py-2.5 text-sm font-bold text-[#E8A04C]">
          অনুগ্রহ করে অধ্যায় সিলেক্ট করুন
        </p>
      )}
      {open && (
        <div className="flex flex-col gap-1.5 border-t border-[var(--card-border)] px-2 py-2">
          <button type="button" onClick={() => setSelected(allSelected ? [] : chapters.map((c) => c.n))} aria-pressed={allSelected}
            aria-label={`${allLabel ?? "সব অধ্যায় (পুরো বই)"}${allSelected ? " (বাছা হয়েছে)" : ""}`}
            className={rowCls(allSelected)}>
            <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#EA6A12] text-white">
              <Layers size={18} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-extrabold leading-snug">সব অধ্যায়</span>
              <span className="block text-[13px] leading-snug text-[var(--dim)]">{allLabel ? allLabel.replace("সব অধ্যায়", "সবগুলো") : "পুরো বই"}</span>
            </span>
            {check(allSelected)}
          </button>
          {chapters.map((c) => {
            const active = selected.includes(c.n);
            return (
              <button key={c.n} type="button" onClick={() => toggle(c.n)} aria-pressed={active}
                aria-label={`অধ্যায় ${bn(c.n)}: ${bn(c.name)}${active ? " (বাছা হয়েছে)" : ""}`}
                className={rowCls(active)}>
                <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[15px] font-extrabold text-[#17102E]" style={{ background: c.color }}>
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

function ExamView({ mode, setMode, open, solo = false, back }: {
  mode: "mock" | "quick"; setMode: (m: "mock" | "quick") => void;
  open: (v: View) => void; solo?: boolean; back?: () => void;
}) {
  const cards = [
    { m: "mock" as const, title: "Mock Test", sub: "সময় ধরে", icon: Target, color: "#EA6A12" },
    { m: "quick" as const, title: "Quick Test", sub: "সাথে সাথে উত্তর", icon: Zap, color: "#EA6A12" },
  ];
  return (
    <div className="flex min-h-[calc(100dvh-12rem)] flex-col gap-2.5">
      {solo ? (
        <div className="flex items-center gap-2">
          <button type="button" onClick={back} aria-label="পেছনে যাও"
            className="card card-press grid h-9 w-9 shrink-0 place-items-center rounded-full">
            <ChevronLeft size={19} aria-hidden />
          </button>
          <h1 className="flex items-center gap-2 text-[19px] font-extrabold leading-tight">
            {mode === "mock"
              ? <Target size={20} className="text-[#EA6A12]" aria-hidden />
              : <Zap size={20} className="text-[#EA6A12]" aria-hidden />}
            {mode === "mock" ? "Mock Test" : "Quick Test"}
          </h1>
        </div>
      ) : (<>
        <h1 className="section-head page-title"><span className="section-head-icon exam-head-icon"><Target size={17} aria-hidden /></span>Exam<span className="section-head-line" aria-hidden /></h1>
        <div role="tablist" aria-label="পরীক্ষার ধরন" className="section-card grid grid-cols-2 gap-2.5">
          {cards.map((c) => {
            const active = mode === c.m;
            return (
              <button key={c.m} type="button" role="tab" aria-selected={active}
                onClick={() => setMode(c.m)}
                aria-label={`${c.title} — ${c.sub}`}
                style={{ "--tile": c.color } as CSSProperties}
                className={`exam-mode-card wm-card card-press relative flex items-center gap-3 overflow-hidden rounded-[18px] border px-3.5 py-3 text-left transition-all ${active ? "exam-mode-active" : "card text-[var(--dim)]"}`}>
                <c.icon aria-hidden className="space-watermark" size={84} strokeWidth={1.3} />
                <span className="exam-mode-icon relative z-[1]" aria-hidden><c.icon size={23} strokeWidth={2.2} /></span>
                <span className="min-w-0">
                  <span className="flex items-center gap-2 text-[16px] font-extrabold leading-tight">{c.title}{active && <Check size={15} strokeWidth={3} aria-hidden />}</span>
                  <span className={`mt-1 block text-[12px] font-semibold ${active ? "text-white/85" : "text-[var(--dim)]"}`}>{c.sub}</span>
                </span>
              </button>
            );
          })}
        </div>
      </>)}
      <TestSetup key={mode} mode={mode} open={open} />
    </div>
  );
}

/* ---------------- Question Bank ---------------- */
function BankView({ open, initialMode = "year" }: { open: (v: View) => void; initialMode?: "year" | "college" | "chapter" }) {
  const [mode, setMode] = useState<"year" | "college" | "chapter">(initialMode);
  const [query, setQuery] = useState("");
  const idx = useQuery({ queryKey: ["bank-index", "ict"], queryFn: () => fetchBankIndex("ict") });
  const d = idx.data;
  return (
    <div className="space-y-3">
      <h1 className="text-[19px] font-extrabold">প্রশ্ন ব্যাংক</h1>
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
        <button type="submit" className="btn-glow rounded-2xl bg-[#EA6A12] px-4 font-bold text-white">খোঁজো</button>
      </form>

      <div role="tablist" aria-label="প্রশ্ন ব্যাংকের ভাগ" className="card grid grid-cols-3 gap-1 p-1">
        {([["year", "বোর্ড প্রশ্ন"], ["college", "কলেজভিত্তিক"], ["chapter", "অধ্যায়ভিত্তিক"]] as const).map(([m, label]) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
            className={`rounded-2xl px-1 py-2.5 text-[15px] font-bold leading-tight ${mode === m ? "btn-glow bg-[#EA6A12] text-white" : "text-[var(--dim)]"}`}>
            {label}
          </button>
        ))}
      </div>

      {idx.isPending && <LoadingSkeleton label="প্রশ্ন ব্যাংক লোড হচ্ছে…" />}
      {idx.isError && <p className="py-8 text-center">লোড করা যায়নি। <button type="button" className="font-bold text-[#D95D0B]" onClick={() => idx.refetch()}>আবার চেষ্টা করো</button></p>}

      {d && mode === "year" && (
        <div className="space-y-3">
          {d.years.map((y) => (
            <section key={y.year} className="card p-3.5">
              <h2 className="flex items-baseline gap-2 text-lg font-bold">
                <CalendarDays size={18} className="self-center text-[#D95D0B]" aria-hidden />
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
              className="card card-press flex items-center gap-3 p-3.5 text-left">
              <GraduationCap className="shrink-0 text-[#2FA37C]" aria-hidden />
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
              className="card card-press p-3.5 text-left">
              <span className="inline-block rounded-full px-2.5 py-0.5 text-xs font-bold text-[#17102E]" style={{ background: c.color }}>অধ্যায় {bn(c.n)}</span>
              <span className="mt-2 block font-semibold leading-snug">{bn(c.name)}</span>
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
  const [limit, setLimit] = useState(view.kind === "chapter" ? 2000 : 50);
  const [revealAll, setRevealAll] = useState(false);
  const [chapTab, setChapTab] = useState<"board" | "college" | "important">("board");
  const [chapShow, setChapShow] = useState(50);
  const [impChapters, setImpChapters] = useState<number[]>([1, 2, 3, 4, 5, 6]);
  const impSubject = view.subject ?? "ict";
  const impTwoPaper = view.kind === "important" && impSubject !== "ict";
  const [impPaper, setImpPaper] = useState<1 | 2>(1);
  const [impPaperChapters, setImpPaperChapters] = useState<number[] | null>(null);
  const impIdx = useQuery({
    queryKey: ["bank-index", impSubject],
    queryFn: () => fetchBankIndex(impSubject),
    enabled: impTwoPaper,
  });
  const impChapterList = (impIdx.data?.chapters ?? [])
    .filter((c) => c.paper === impPaper)
    .map((c) => ({ n: c.chapter, name: bn(c.name), color: CHAPTER_COLORS[(c.chapter - 1) % CHAPTER_COLORS.length] ?? "#D95D0B" }));
  const impSelected = impPaperChapters ?? impChapterList.map((c) => c.n);
  const isSpecial = view.kind === "bookmarks" || view.kind === "wrong" || view.kind === "important";
  // আমার খাতা (ভুলের খাতা / সেভ করা): সব প্রশ্ন একসাথে, উপরে বিষয়
  // ফিল্টার, দুই-পত্রের বিষয়ে 1ম/2য় পত্র ফিল্টার।
  const isNotebook = view.kind === "wrong" || view.kind === "bookmarks";
  const [nbSubject, setNbSubject] = useState<string>(view.subject ?? "all");
  const [nbPaper, setNbPaper] = useState<0 | 1 | 2>(0);
  const homeQ = useHome();
  const q = useQuery({
    queryKey: ["set", view.subject, view.kind, view.source, view.year, view.chapter, view.paper, view.chapterName, view.query, limit,
      view.kind === "important" ? (impTwoPaper ? `${impPaper}:${impSelected.join(",")}` : impChapters.join(",")) : ""],
    queryFn: () => impTwoPaper
      ? (impSelected.length === 0
          ? Promise.resolve({ questions: [] as Question[], total: 0 })
          : fetchSet({ ...view, paper: impPaper }, limit,
          impSelected.length < impChapterList.length ? impSelected : undefined))
      : fetchSet(view, limit, view.kind === "important" && impChapters.length < 6 ? impChapters : undefined),
  });
  const questions = q.data?.questions ?? [];
  const total = q.data?.total ?? 0;
  // Chapter lists: বোর্ড | কলেজ | বারবার আসা tabs. Board first, then
  // college; years descending (2026 → oldest) inside each group.
  const byYearDesc = (a: Question, b: Question) => b.year - a.year || a.qno - b.qno || a.id - b.id;
  const chapBoard = view.kind === "chapter" ? questions.filter((x) => x.kind === "board").sort(byYearDesc) : [];
  const chapCollege = view.kind === "chapter" ? questions.filter((x) => x.kind === "college").sort(byYearDesc) : [];
  const chapImportant = (() => {
    if (view.kind !== "chapter") return [] as Question[];
    const groups = new Map<string, Question[]>();
    for (const x of questions) {
      const k = x.question.trim();
      const g = groups.get(k); if (g) g.push(x); else groups.set(k, [x]);
    }
    return [...groups.values()].flatMap((grp) => {
      const count = Math.max(grp.length, ...grp.map((x) => x.occ));
      if (count < 2) return [];
      const rep = [...grp].sort(byYearDesc)[0];
      return rep ? [{ ...rep, occ: count }] : [];
    }).sort((a, b) => b.occ - a.occ || byYearDesc(a, b));
  })();
  const chapList = chapTab === "board" ? chapBoard : chapTab === "college" ? chapCollege : chapImportant;
  const nbFiltered = isNotebook
    ? questions.filter((x) => (nbSubject === "all" || x.subject === nbSubject) && (nbPaper === 0 || x.paper === nbPaper))
    : questions;
  const shown = view.kind === "chapter" ? chapList.slice(0, chapShow) : nbFiltered;
  const examArgs = (): Extract<View, { name: "exam" }> | null => {
    const subject = view.subject ?? "ict";
    if (view.kind === "board") return { name: "exam", title: `${view.title} — পরীক্ষা`, scopeLabel: view.title, minutes: Math.max(5, questions.length), fetchArgs: { subject, scope: "set", setKind: "board", source: view.source, year: view.year, paper: view.paper, count: 30 } };
    if (view.kind === "college") return { name: "exam", title: `${view.title} — পরীক্ষা`, scopeLabel: view.title, minutes: Math.max(5, Math.min(25, questions.length || 25)), fetchArgs: { subject, scope: "set", setKind: "college", source: view.source, paper: view.paper, year: view.year, count: 25 } };
    if (view.kind === "chapter") return { name: "exam", title: `${view.title} — পরীক্ষা`, scopeLabel: view.title, minutes: 25, fetchArgs: { subject, scope: "chapters", chapters: view.chapter ? [view.chapter] : undefined, paper: view.paper, count: 25 } };
    if (view.kind === "important") return { name: "exam", title: "বারবার আসা প্রশ্ন — পরীক্ষা", scopeLabel: `${subjectOf(subject).name} · বারবার আসা প্রশ্ন${impTwoPaper ? ` · ${paperLabel(impPaper)}` : ""}`, minutes: 25, fetchArgs: { subject, scope: "important", paper: impTwoPaper ? impPaper : view.paper, chapters: impTwoPaper && impSelected.length > 0 && impSelected.length < impChapterList.length ? impSelected : undefined, count: 25 } };
    return null;
  };
  const exam = examArgs();

  return (
    <div className="space-y-3">
      <div className="flex items-start gap-2">
        <button type="button" onClick={back} aria-label="পেছনে যাও" className="card card-press grid h-10 w-10 shrink-0 place-items-center rounded-full">
          <ChevronLeft aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold leading-snug">{view.title}</h1>
          <p className="text-sm text-[var(--dim)]">
            {q.isPending ? "লোড হচ্ছে…" : `${bn(view.kind === "chapter" ? chapList.length : isNotebook ? nbFiltered.length : total)}টি প্রশ্ন`}
          </p>
        </div>
        <button type="button" onClick={() => setRevealAll((v) => !v)} aria-pressed={revealAll}
          aria-label={revealAll ? "সব উত্তর লুকাও" : "সব উত্তর একসাথে দেখাও"}
          title={revealAll ? "সব উত্তর লুকাও" : "সব উত্তর একসাথে দেখাও"}
          className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${revealAll ? "bg-[#2FA37C] text-[#06281c]" : "bg-[var(--surface)]"}`}>
          {revealAll ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
        </button>
      </div>

      {view.kind === "wrong" && (
        <section aria-label="আজকের রিভিশন" className="hero-card rounded-[24px]  p-3.5 text-white">
          <div className="flex items-center gap-3">
            <span className="icon-tile h-11 w-11 shrink-0"><Brain size={21} className="text-[#D98AA0]" aria-hidden /></span>
            <div className="min-w-0 flex-1">
              <h2 className="flex flex-wrap items-center gap-2 text-lg font-extrabold">
                আজকের রিভিশন
                {(homeQ.data?.revisionDue ?? 0) > 0 && (
                  <span className="rounded-full bg-[#D65A7A] px-2 py-0.5 text-xs font-bold">{bn(homeQ.data?.revisionDue ?? 0)}টি বাকি</span>
                )}
              </h2>
              <p className="text-sm leading-snug text-[#C9CEDE]">
                {(homeQ.data?.revisionDue ?? 0) > 0
                  ? `${bn(homeQ.data?.revisionDue ?? 0)}টি বাকি`
                  : (homeQ.data?.revisionTotal ?? 0) > 0
                    ? homeQ.data?.revisionNextDue
                      ? `আজ শেষ। পরেরটা ${new Date(homeQ.data.revisionNextDue).toLocaleDateString("bn-BD-u-nu-latn", { day: "numeric", month: "long" })}`
                      : "আজ শেষ।"
                    : "ভুল প্রশ্ন এখানে রিভিশনে আসবে"}
              </p>
            </div>
          </div>
          <button type="button" onClick={() => openExam({ name: "revision" })}
            className="btn-glow mt-3.5 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#EA6A12] py-3 font-bold text-white">
            <RotateCcw size={18} aria-hidden />
            {(homeQ.data?.revisionDue ?? 0) > 0 ? "রিভিশন শুরু করো" : (homeQ.data?.revisionTotal ?? 0) > 0 ? "আগেভাগেই রিভিশন করো" : "রিভিশন কুইজ দেখো"}
          </button>
        </section>
      )}

      {isNotebook && (
        <div className="space-y-2">
          <div role="tablist" aria-label="বিষয় ফিল্টার" className="flex flex-wrap gap-1.5">
            {[{ id: "all", name: "সব বিষয়", color: "#D95D0B" }, ...SUBJECTS].map((x) => {
              const active = nbSubject === x.id;
              const count = x.id === "all" ? questions.length : questions.filter((qq) => qq.subject === x.id).length;
              return (
                <button key={x.id} type="button" role="tab" aria-selected={active}
                  onClick={() => { setNbSubject(x.id); setNbPaper(0); }}
                  aria-label={`${x.name} — ${bn(count)}টি প্রশ্ন`}
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-2 text-[13px] font-bold leading-none transition-all ${active ? "border-transparent text-[#17102E]" : "border-[var(--card-border)] bg-[var(--surface2)] text-[var(--dim)]"}`}
                  style={active ? { background: x.color } : undefined}>
                  <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: active ? "#17102E" : x.color }} />
                  {x.name} · {bn(count)}
                </button>
              );
            })}
          </div>
          {nbSubject !== "all" && subjectOf(nbSubject).papers && (
            <div role="tablist" aria-label="পত্র ফিল্টার" className="card grid grid-cols-3 gap-1 p-1">
              {([[0, "সব পত্র"], [1, "1ম পত্র"], [2, "2য় পত্র"]] as const).map(([pp, label]) => (
                <button key={pp} type="button" role="tab" aria-selected={nbPaper === pp}
                  onClick={() => setNbPaper(pp)}
                  aria-label={`${label} দেখাও`}
                  className={`rounded-2xl px-1 py-2.5 text-[15px] font-bold ${nbPaper === pp ? "btn-glow bg-[#EA6A12] text-white" : "text-[var(--dim)]"}`}>
                  <span className="block w-full truncate text-center">{label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {view.kind === "important" && (
        <>
          {impTwoPaper ? (
            <>
              <ChapterMultiSelect chapters={impChapterList} selected={impSelected}
                allLabel={`${paperLabel(impPaper)}ের সব অধ্যায়`}
                setSelected={(next) => setImpPaperChapters(next)} />
              <div role="tablist" aria-label="পত্র বাছো" className="card grid grid-cols-2 gap-1 p-1">
                {([1, 2] as const).map((paper) => (
                  <button key={paper} type="button" role="tab" aria-selected={impPaper === paper}
                    onClick={() => { setImpPaper(paper); setImpPaperChapters(null); }}
                    aria-label={`${paperLabel(paper)} বারবার আসা প্রশ্ন দেখাও`}
                    className={`rounded-2xl px-1 py-3 text-[16px] font-bold ${impPaper === paper ? "btn-glow bg-[#EA6A12] text-white" : "text-[var(--dim)]"}`}>
                    {paperLabel(paper)}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <ChapterMultiSelect selected={impChapters} setSelected={setImpChapters} />
          )}
        </>
      )}

      {view.kind === "chapter" && (view.subject ?? "ict") !== "ict" && (
        <div role="tablist" aria-label="MCQ নাকি CQ" className="card grid grid-cols-2 gap-1 p-1">
          <button type="button" role="tab" aria-selected
            className="btn-glow rounded-2xl bg-[#EA6A12] px-1 py-3 text-[16px] font-bold text-white">
            MCQ
          </button>
          <button type="button" role="tab" aria-selected={false}
            onClick={() => openExam({ name: "cq", title: `${view.title} — CQ`, subject: view.subject ?? "ict", paper: view.paper, chapter: view.chapter })}
            aria-label="এই অধ্যায়ের CQ দেখাও"
            className="rounded-2xl px-1 py-3 text-[16px] font-bold text-[var(--dim)]">
            CQ
          </button>
        </div>
      )}

      {view.kind === "chapter" && (
        <div role="tablist" aria-label="প্রশ্নের ধরন বাছো" className="card grid grid-cols-3 gap-1 p-1">
          {([["board", "বোর্ড", chapBoard.length], ["college", "কলেজ", chapCollege.length], ["important", "বারবার আসা", chapImportant.length]] as const).map(([tab, label, count]) => (
            <button key={tab} type="button" role="tab" aria-selected={chapTab === tab}
              onClick={() => { setChapTab(tab); setChapShow(50); }}
              aria-label={`${label} প্রশ্ন দেখাও`}
              className={`rounded-2xl px-1 py-3 text-[15px] font-bold leading-tight ${chapTab === tab ? "btn-glow bg-[#EA6A12] text-white" : "text-[var(--dim)]"}`}>
              {label}
              <span className={`block text-xs font-semibold ${chapTab === tab ? "text-white/85" : "text-[var(--dim)]"}`}>{bn(count)}টি</span>
            </button>
          ))}
        </div>
      )}

      {exam && questions.length > 0 && (
        <button type="button" onClick={() => openExam(exam)}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#3FA08A] px-4 py-3.5 font-bold text-white shadow-lg shadow-[#3FA08A]/25">
          <Timer aria-hidden /> সময় ধরে পরীক্ষা দাও ({bn(exam.minutes)} মিনিট)
        </button>
      )}

      {q.isError && <p className="py-8 text-center">প্রশ্ন লোড করা যায়নি। <button type="button" className="font-bold text-[#D95D0B]" onClick={() => q.refetch()}>আবার চেষ্টা করো</button></p>}
      {!q.isPending && shown.length === 0 && (
        <div className="card p-6 text-center text-[var(--dim)]">
          {view.kind === "bookmarks" ? (questions.length > 0 ? "এই ফিল্টারে সেভ করা প্রশ্ন নেই।" : "সেভ করা প্রশ্ন নেই।")
            : view.kind === "wrong" ? (questions.length > 0 ? "এই ফিল্টারে ভুল প্রশ্ন নেই।" : "ভুলের খাতা খালি।")
            : view.kind === "important" && (impTwoPaper ? impSelected.length === 0 : impChapters.length === 0) ? "অন্তত একটা অধ্যায় বাছো।"
            : view.kind === "chapter" && chapTab === "important" ? "এই অধ্যায়ে বারবার আসা প্রশ্ন নেই।"
            : view.kind === "chapter" && chapTab === "college" ? "এই অধ্যায়ে কলেজের প্রশ্ন নেই।"
            : "কোনো প্রশ্ন নেই।"}
        </div>
      )}

      <div className="space-y-3">
        {shown.map((question, i) => (
          <PracticeCard key={question.id} q={question} index={i} showAnswer={revealAll} bookmarked={view.kind === "bookmarks" || (homeQ.data?.bookmarkIds.includes(question.id) ?? false)} />
        ))}
      </div>

      {view.kind === "chapter" ? (
        chapList.length > shown.length && (
          <button type="button" onClick={() => setChapShow((n) => n + 50)}
            className="card card-press w-full py-3.5 font-bold">
            আরো প্রশ্ন দেখাও ({bn(shown.length)}/{bn(chapList.length)})
          </button>
        )
      ) : !isSpecial && total > questions.length && (
        <button type="button" onClick={() => setLimit((l) => l + 50)}
          className="card card-press w-full py-3.5 font-bold">
          আরো প্রশ্ন দেখাও ({bn(questions.length)}/{bn(total)})
        </button>
      )}
    </div>
  );
}

function PracticeCard({ q, index, bookmarked = false, showAnswer = false }: { q: Question; index: number; bookmarked?: boolean; showAnswer?: boolean }) {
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
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["home"] });
      void queryClient.invalidateQueries({ queryKey: ["progress-insights"] });
    },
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
      void queryClient.invalidateQueries({ queryKey: ["home"] });
      void queryClient.invalidateQueries({ queryKey: ["set"] });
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
    <article className="card p-3.5">
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="rounded-full px-2 py-0.5 font-bold text-[#17102E]" style={{ background: q.subject === "ict" ? chapterColor(q.chapter) : subjectOf(q.subject).color }}>
          {q.paper ? `${paperLabel(q.paper)} · ` : ""}অধ্যায় {bn(q.chapter)}
        </span>
        <SourceChips q={q} />
        {q.defective && <span className="rounded-full bg-[#E8A04C]/15 px-2 py-0.5 font-bold text-[#E8A04C]">ত্রুটিপূর্ণ প্রশ্ন</span>}
        {q.doubtful && <span className="rounded-full bg-[#D65A7A]/15 px-2 py-0.5 font-bold text-[#D98AA0]">সন্দেহজনক</span>}
        <button type="button" aria-label={saved ? "বুকমার্ক সরাও" : "বুকমার্ক করো"}
          onClick={() => { const next = !saved; setSaved(next); bookmark.mutate(next); }}
          className="ml-auto grid h-9 w-9 place-items-center rounded-full bg-[var(--surface2)]">
          {saved ? <BookmarkCheck size={18} className="text-[#D95D0B]" aria-hidden /> : <Bookmark size={18} aria-hidden />}
        </button>
      </div>
      {q.chapterName && <p className="mt-1.5 text-xs font-semibold text-[var(--dim)]">{bn(q.chapterName)}</p>}
      <h3 className="mt-2 whitespace-pre-line text-[17px] font-semibold leading-relaxed">
        {bn(index + 1)}. {q.question}
      </h3>
      <QuestionImages images={q.images} />
      <div className="mt-3 grid gap-2">
        {q.options.map((opt, i) => {
          const isAnswer = i === q.answer;
          const isPicked = i === picked;
          const revealed = picked !== null || showAnswer;
          return (
            <button key={i} type="button" onClick={() => pick(i)}
              aria-label={`অপশন ${OPT[i]}: ${opt}`}
              className={`flex items-center gap-3 rounded-2xl border px-3.5 py-3 text-left text-[16px] font-medium transition-all ${
                revealed && isAnswer ? "border-[#2FA37C] bg-[#2FA37C]/12"
                : revealed && isPicked ? "border-[#D65A7A] bg-[#D65A7A]/12"
                : "border-[var(--border)] bg-[var(--surface2)] active:border-[var(--accent)]"
              }`}>
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-bold ${
                revealed && isAnswer ? "bg-[#2FA37C] text-[#06281c]"
                : revealed && isPicked ? "bg-[#D65A7A] text-white"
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
            <p className={`font-bold ${picked === q.answer ? "text-[#2FA37C]" : "text-[#D98AA0]"}`}>
              {picked === q.answer ? "ঠিক উত্তর!" : `ভুল হয়েছে — সঠিক উত্তর: ${OPT[q.answer]}) ${q.options[q.answer] ?? ""}`}
            </p>
          ) : (
            <p className="font-bold text-[#2FA37C]">সঠিক উত্তর: {OPT[q.answer]}) {q.options[q.answer] ?? ""}</p>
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
            <p className="mt-2 whitespace-pre-line rounded-lg bg-[#EA6A12]/10 p-3 leading-relaxed">
              <Sparkles size={15} className="mr-1 inline text-[#D95D0B]" aria-hidden />{aiText}
            </p>
          ) : (
            <button type="button" disabled={ai.isPending} onClick={() => ai.mutate()}
              className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#EA6A12]/20 px-3.5 py-2 text-sm font-bold text-[#FBE3CC] disabled:opacity-60">
              <Brain size={16} aria-hidden /> {ai.isPending ? "AI বুঝিয়ে দিচ্ছে…" : "AI দিয়ে বোঝাও"}
            </button>
          )}
        </div>
      )}
    </article>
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
  const [reviewFilter, setReviewFilter] = useState<"all" | "correct" | "wrong" | "skip">("all");
  const [showChapterBreak, setShowChapterBreak] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [timeTaken, setTimeTaken] = useState(0);
  const startedAt = useRef(Date.now());
  const deadlineRef = useRef<number | null>(null);
  const clockStarted = useRef(false);
  const savedRef = useRef(false);
  const [leaving, setLeaving] = useState(false);
  /* Quick Test mastery queue: wrong questions repeat later in the same
     session until answered correctly (10 chosen can take 11+ attempts). */
  const [queue, setQueue] = useState<number[]>([]);
  const [mastered, setMastered] = useState<Set<number>>(new Set());
  const [tries, setTries] = useState<Record<number, number>>({});
  const [attemptLog, setAttemptLog] = useState<{ id: number; correct: boolean }[]>([]);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [xp, setXp] = useState(0);
  const [lastAnsweredId, setLastAnsweredId] = useState<number | null>(null);
  useEffect(() => {
    if (quick && questions.length > 0 && queue.length === 0) {
      setQueue(questions.map((x) => x.id));
    }
  }, [quick, questions, queue.length]);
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
      const rows = quick && attemptLog.length > 0
        ? attemptLog.map((t) => ({ questionId: t.id, correct: t.correct }))
        : questions.flatMap((question) => {
            const a = answers[question.id];
            return a === undefined ? [] : [{ questionId: question.id, correct: a === question.answer }];
          });
      for (const row of rows) {
        try {
          await api.recordAttempt(row);
        } catch {
          queueOutbox({ type: "attempt", ...row });
        }
      }
    },
    onError: () => {},
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["home"] });
      void queryClient.invalidateQueries({ queryKey: ["progress-insights"] });
    },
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
      const correct = quick
        ? questions.filter((x) => attemptLog.find((t) => t.id === x.id)?.correct).length
        : questions.filter((x) => answers[x.id] === x.answer).length;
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
        <button type="button" onClick={back} className="btn-glow mt-3 rounded-full bg-[#EA6A12] px-5 py-2.5 font-bold text-white">ফিরে যাও</button>
      </div>
    );
  }

  const correct = questions.filter((x) => answers[x.id] === x.answer).length;
  const answered = Object.keys(answers).length;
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
    /* Quick score = first-try correct rate (mastery repeats don't inflate
       it); Mock score = correct answers. */
    const firstTryCorrect = quick
      ? questions.filter((x) => attemptLog.find((t) => t.id === x.id)?.correct).length
      : correct;
    const scoreCorrect = quick ? firstTryCorrect : correct;
    const pct = Math.round((scoreCorrect / questions.length) * 100);
    const accuracy = quick
      ? (attemptLog.length > 0 ? Math.round((attemptLog.filter((t) => t.correct).length / attemptLog.length) * 100) : 0)
      : answered > 0 ? Math.round((correct / answered) * 100) : 0;
    const mixedSubjects = new Set(questions.map((x) => x.subject)).size > 1;
    const firstTry = new Map<number, boolean>();
    for (const t of attemptLog) if (!firstTry.has(t.id)) firstTry.set(t.id, t.correct);
    const isCorrect = (x: Question) => quick ? firstTry.get(x.id) === true : answers[x.id] === x.answer;
    const resultWrong = questions.length - scoreCorrect - (quick ? 0 : unanswered);
    const chapterMap = new Map<string, { key: string; label: string; chapter: number; total: number; correct: number }>();
    for (const x of questions) {
      const key = `${x.subject}-${x.paper}-${x.chapter}`;
      const label = `${mixedSubjects ? `${subjectOf(x.subject).name} · ` : ""}${x.paper ? `${paperLabel(x.paper)} · ` : ""}${x.chapterName ? bn(x.chapterName) : `অধ্যায় ${bn(x.chapter)}`}`;
      const row = chapterMap.get(key) ?? { key, label, chapter: x.chapter, total: 0, correct: 0 };
      row.total += 1;
      if (isCorrect(x)) row.correct += 1;
      chapterMap.set(key, row);
    }
    const chapterBreak = [...chapterMap.values()];
    const subjectMap = new Map<string, { id: string; label: string; total: number; correct: number }>();
    for (const x of questions) {
      const row = subjectMap.get(x.subject) ?? { id: x.subject, label: subjectOf(x.subject).name, total: 0, correct: 0 };
      row.total += 1;
      if (isCorrect(x)) row.correct += 1;
      subjectMap.set(x.subject, row);
    }
    const subjectBreak = [...subjectMap.values()];
    const passed = pct >= 33;
    const wrongQs = questions.filter((x) => !isCorrect(x) && (quick || answers[x.id] !== undefined));
    const prevMocks = (home.data?.mocks ?? []).slice(0, 6);
    const R = 52; const CIRC = 2 * Math.PI * R;
    const reviewList = questions.map((question, i) => ({ question, i })).filter(({ question }) => {
      const a = answers[question.id];
      if (reviewFilter === "wrong") return quick ? !isCorrect(question) : a !== undefined && a !== question.answer;
      if (reviewFilter === "correct") return isCorrect(question);
      if (reviewFilter === "skip") return a === undefined;
      return true;
    });
    return (
      <div className="space-y-3">
        <section className="hero-card rounded-[20px] p-4 text-center text-white">
          {passed && (
            <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
              {Array.from({ length: 42 }, (_, i) => (
                <span key={i} className="confetti-piece" style={{
                  left: `${(i * 37) % 100}%`,
                  background: ["#2FA37C", "#D95D0B", "#E8A04C", "#D65A7A", "#D95D0B"][i % 5],
                  animationDelay: `${(i % 14) * 0.14}s`,
                  width: i % 3 === 0 ? 7 : 9, height: i % 4 === 0 ? 7 : 13,
                  borderRadius: i % 4 === 0 ? "50%" : 2,
                }} />
              ))}
            </div>
          )}
          {passed ? (
            <div className="congrats-pop relative mb-3">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[#2FA37C]/15"><Trophy size={28} className="text-[#2FA37C]" aria-hidden /></span>
              <h2 className="mt-1 text-[26px] font-extrabold leading-tight">Congratulations!</h2>
              <p className="text-sm font-semibold text-[#C9CEDE]">
                {pct >= 80 ? "অসাধারণ ফল! তুমি একদম টপ ফর্মে।" : pct >= 60 ? "দারুণ করেছো! এভাবেই এগিয়ে যাও।" : "পাস করেছো! আরেকটু চর্চায় আরো ভালো হবে।"}
              </p>
            </div>
          ) : (
            <div className="relative mb-3">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[#E8A04C]/15"><Target size={28} className="text-[#E8A04C]" aria-hidden /></span>
              <h2 className="mt-1 text-[22px] font-extrabold leading-tight">হাল ছেড়ো না!</h2>
              <p className="text-sm font-semibold text-[#C9CEDE]">ভুলগুলো দেখে আবার চেষ্টা করলেই পাস নিশ্চিত।</p>
            </div>
          )}
          <div className="relative mx-auto h-32 w-32">
            <svg viewBox="0 0 128 128" className="h-32 w-32 -rotate-90" role="img" aria-label={`স্কোর ${bn(pct)} শতাংশ`}>
              <circle cx="64" cy="64" r={R} fill="none" stroke="#ffffff22" strokeWidth="11" />
              <circle cx="64" cy="64" r={R} fill="none" stroke={pct >= 60 ? "#2FA37C" : "#E8A04C"} strokeWidth="11"
                strokeLinecap="round" strokeDasharray={CIRC} strokeDashoffset={CIRC * (1 - pct / 100)} />
            </svg>
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <div>
                <p className="display-num text-4xl font-extrabold">{bn(scoreCorrect)}/{bn(questions.length)}</p>
                <p className="text-sm text-[#9BA2B5]">{bn(pct)}% সঠিক</p>
              </div>
            </div>
          </div>
          <p className="mt-2 font-semibold">{view.scopeLabel}</p>
          <div className="mx-auto mt-3 grid max-w-md grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl bg-white/5 px-1 py-2.5">
              <p className="font-bold text-[#2FA37C]">{bn(accuracy)}%</p>
              <p className="text-[11px] leading-snug text-[#C9CEDE]">চেষ্টা করা প্রশ্নের মধ্যে অ্যাকুরেসি</p>
            </div>
            <div className="rounded-2xl bg-white/5 px-1 py-2.5">
              <p className="font-bold">{bn(Math.floor(timeTaken / 60))}:{bn(String(timeTaken % 60).padStart(2, "0"))}</p>
              <p className="text-[11px] text-[#9BA2B5]">সময় লেগেছে</p>
            </div>
            <div className="rounded-2xl bg-white/5 px-1 py-2.5">
              <p className="font-bold text-[#D98AA0]">{bn(resultWrong)}</p>
              <p className="text-[11px] text-[#9BA2B5]">ভুল হয়েছে</p>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {wrongQs.length > 0 && (
              <button type="button"
                onClick={() => open({
                  name: "exam", title: "ভুলগুলো আবার দাও", scopeLabel: `${view.scopeLabel} — ভুলের রিট্রাই`,
                  minutes: Math.max(5, wrongQs.length),
                  retryQuestions: wrongQs, fetchArgs: { scope: "all", count: wrongQs.length },
                })}
                className="flex items-center gap-1.5 rounded-full bg-[#EA6A12] px-5 py-3 font-bold text-white shadow-md shadow-[#D65A7A]/20">
                <RotateCcw size={17} aria-hidden /> ভুলগুলো আবার দাও ({bn(wrongQs.length)}টি)
              </button>
            )}
            <button type="button" onClick={back} className="btn-glow rounded-full bg-[#EA6A12] px-6 py-3 font-bold text-white">শেষ করো</button>
          </div>
        </section>

        {subjectBreak.length > 1 && (
          <section className="card px-4 py-3" aria-label="বিষয়ভিত্তিক ফল">
            <h3 className="mb-2 font-bold">বিষয়ভিত্তিক ফল</h3>
            <div className="grid gap-2">
              {subjectBreak.map((c) => (
                <div key={c.id} className="flex items-center gap-2.5 text-sm">
                  <span className="w-28 shrink-0 truncate font-semibold" title={c.label}>{c.label}</span>
                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-[var(--surface2)]">
                    <div className="h-full rounded-full bg-[#EA6A12]" style={{ width: `${(c.correct / c.total) * 100}%` }} />
                  </div>
                  <span className="w-14 shrink-0 text-right font-bold tabular-nums">{bn(c.correct)}/{bn(c.total)}</span>
                </div>
              ))}
            </div>
          </section>
        )}
        <section className="card overflow-hidden">
          <button type="button" onClick={() => setShowChapterBreak((v) => !v)}
            aria-expanded={showChapterBreak}
            aria-label={`অধ্যায়ভিত্তিক ফল ${showChapterBreak ? "লুকাও" : "দেখাও"}`}
            className="flex w-full items-center gap-2 px-4 py-3 text-left">
            <span className="flex-1 font-bold">অধ্যায়ভিত্তিক ফল</span>
            <span className="text-xs font-bold text-[var(--dim)]">{bn(chapterBreak.length)}টি অধ্যায়</span>
            <ChevronDown size={18} aria-hidden className={`shrink-0 text-[var(--dim)] transition-transform ${showChapterBreak ? "rotate-180" : ""}`} />
          </button>
          {showChapterBreak && (
          <div className="px-4 pb-4">
          <div className="grid gap-2">
            {chapterBreak.map((c) => (
              <div key={c.key} className="flex items-center gap-2.5 text-sm">
                <span className="w-36 shrink-0 truncate font-semibold" title={c.label}>{c.label}</span>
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
                      <span className="text-[11px] font-bold text-[var(--dim)]">{bn(p)}%</span>
                      <div className="w-full max-w-10 rounded-t-lg bg-[var(--accent)]/60" style={{ height: `${Math.max(8, p * 0.7)}px` }} />
                      <span className="text-[10px] text-[var(--dim)]">{new Date(m.created_at).toLocaleDateString("bn-BD-u-nu-latn", { day: "numeric", month: "short" })}</span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
          </div>
          )}
        </section>

        <div>
          <h2 className="text-lg font-bold">উত্তরপত্র ও ব্যাখ্যা</h2>
          <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="রিভিউ ফিল্টার">
            {([["all", "সব", questions.length], ["correct", "সঠিক", scoreCorrect], ["wrong", "ভুল", resultWrong], ["skip", "স্কিপ", quick ? 0 : unanswered]] as const).map(([key, label, n]) => (
              <button key={key} type="button" onClick={() => setReviewFilter(key)} aria-pressed={reviewFilter === key}
                aria-label={`${label} প্রশ্ন ${bn(n)}টি${reviewFilter === key ? " (বাছা হয়েছে)" : ""}`}
                className={`rounded-full border px-4 py-2 text-sm font-bold ${reviewFilter === key
                  ? key === "correct" ? "border-transparent bg-[#EA6A12] text-white"
                    : key === "wrong" ? "border-transparent bg-[#EA6A12] text-white"
                    : key === "skip" ? "border-transparent bg-[#EA6A12] text-white"
                    : "btn-glow border-transparent bg-[#EA6A12] text-white"
                  : "border-[var(--card-border)] bg-[var(--surface)] text-[var(--dim)]"}`}>
                {label} · {bn(n)}
              </button>
            ))}
          </div>
        </div>
        {reviewList.length === 0 && <p className="py-6 text-center text-[var(--dim)]">এই ফিল্টারে কোনো প্রশ্ন নেই।</p>}
        <div className="space-y-3">
          {reviewList.map(({ question, i }) => {
            const a = answers[question.id];
            const ok = isCorrect(question);
            const skipped = a === undefined;
            return (
              <article key={question.id} className={`card p-3.5 ${skipped ? "ring-1 ring-[#E8A04C]/50" : ok ? "ring-1 ring-[#2FA37C]/40" : "ring-1 ring-[#D65A7A]/40"}`}>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className={`rounded-full px-2 py-0.5 font-bold ${skipped ? "bg-[#E8A04C]/15 text-[#E8A04C]" : ok ? "bg-[#2FA37C]/15 text-[#2FA37C]" : "bg-[#D65A7A]/15 text-[#D98AA0]"}`}>
                    {skipped ? "স্কিপ করেছো" : ok ? "✓ সঠিক" : quick ? "✗ প্রথম চেষ্টায় ভুল" : "✗ ভুল"}
                  </span>
                  {flags.has(question.id) && <span className="rounded-full bg-[#E8A04C]/15 px-2 py-0.5 font-bold text-[#E8A04C]">ফ্ল্যাগ করা</span>}
                  {quick && (tries[question.id] ?? 0) > 1 && <span className="rounded-full bg-[#E8A04C]/15 px-2 py-0.5 font-bold text-[#E8A04C]">{bn(tries[question.id] ?? 0)} বার চেষ্টা</span>}
                  {mixedSubjects && <span className="rounded-full bg-[#EA6A12]/15 px-2 py-0.5 font-bold text-[#D95D0B]">{subjectOf(question.subject).name}</span>}
                  <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 font-bold text-[var(--dim)]">অধ্যায় {bn(question.chapter)}</span>
                  <SourceChips q={question} />
                </div>
                <h3 className="mt-2 whitespace-pre-line font-semibold leading-relaxed">{bn(i + 1)}. {question.question}</h3>
                <QuestionImages images={question.images} />
                <div className="mt-2 grid gap-1.5">
                  {question.options.map((opt, oi) => (
                    <p key={oi} className={`rounded-lg border px-3 py-2 ${
                      oi === question.answer ? "border-[#2FA37C]/60 bg-[#2FA37C]/15 font-bold text-[#2FA37C]"
                      : oi === a ? "border-[#D65A7A]/60 bg-[#D65A7A]/15 font-bold text-[#D98AA0]"
                      : skipped ? "border-[#E8A04C]/25 bg-[#E8A04C]/5 text-[var(--dim)]"
                      : "border-transparent bg-[var(--surface2)] text-[var(--dim)]"}`}>
                      {OPT[oi]}) {opt}{oi === question.answer ? " ✓ সঠিক উত্তর" : oi === a ? " ✗ তোমার উত্তর" : ""}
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
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-3.5" role="dialog" aria-modal="true" aria-label="পরীক্ষা ছেড়ে যাওয়ার নিশ্চিতকরণ">
          <div className="card pop-in w-full max-w-sm p-6 text-center">
            <h2 className="text-xl font-bold">পরীক্ষা ছেড়ে যাবে?</h2>
            <p className="mt-2 leading-relaxed text-[var(--dim)]">
              {bn(answered)}টি উত্তর দিয়েছো — এখন বের হলে এই পরীক্ষার রেজাল্ট সেভ হবে না।
            </p>
            <div className="mt-4 grid gap-2">
              <button type="button" onClick={() => setLeaving(false)} className="btn-glow rounded-2xl bg-[#EA6A12] py-3.5 font-bold text-white">না, পরীক্ষা চালিয়ে যাই</button>
              <button type="button" onClick={back} className="rounded-2xl bg-[var(--surface2)] py-3.5 font-bold text-[#D98AA0]">হ্যাঁ, ছেড়ে যাও</button>
            </div>
          </div>
        </div>
      )}

      {confirming && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-3.5" role="dialog" aria-modal="true" aria-label="জমা দেওয়ার নিশ্চিতকরণ">
          <div className="card pop-in w-full max-w-sm p-6 text-center">
            <h2 className="text-xl font-bold">পরীক্ষা জমা দেবে?</h2>
            <p className="mt-2 leading-relaxed text-[var(--dim)]">
              উত্তর দিয়েছো {bn(answered)}টি, বাকি আছে <b className="text-[#E8A04C]">{bn(unanswered)}টি</b>
              {flags.size > 0 ? <>, ফ্ল্যাগ করা আছে <b className="text-[#E8A04C]">{bn(flags.size)}টি</b></> : null}।
              জমা দিলে আর উত্তর বদলানো যাবে না।
            </p>
            <div className="mt-4 grid gap-2">
              <button type="button" onClick={submit} className="btn-glow rounded-2xl bg-[#EA6A12] py-3.5 font-bold text-white">হ্যাঁ, জমা দাও</button>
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
        flags.has(question.id) ? "bg-[#E8A04C] text-[#3a2a05]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
      <Flag size={15} aria-hidden />
    </button>
  );

  /* Quick Test (teal, energetic): one question at a time, instant
     feedback, wrong questions repeat later until mastered, consecutive-
     correct streak + XP on the side. Distinct from Mock's exam feel. */
  if (quick) {
    const curId = queue[current];
    const qcur = questions.find((x) => x.id === curId) ?? cur;
    const picked = answers[qcur.id];
    const revealed = picked !== undefined && (tries[qcur.id] ?? 0) > 0 && lastAnsweredId === qcur.id;
    const done = mastered.size >= questions.length;
    const answerQuick = (i: number) => {
      if (revealed || done) return;
      const ok = i === qcur.answer;
      setAnswers((a) => ({ ...a, [qcur.id]: i }));
      setLastAnsweredId(qcur.id);
      setTries((t) => ({ ...t, [qcur.id]: (t[qcur.id] ?? 0) + 1 }));
      setAttemptLog((log) => [...log, { id: qcur.id, correct: ok }]);
      if (ok) {
        setMastered((m) => new Set(m).add(qcur.id));
        const ns = streak + 1;
        setStreak(ns);
        setBestStreak((b) => Math.max(b, ns));
        setXp((x) => x + 10 + Math.min(ns, 5) * 2);
      } else {
        setStreak(0);
        setQueue((qq) => [...qq, qcur.id]);
      }
    };
    const nextQuick = () => {
      setLastAnsweredId(null);
      if (current < queue.length - 1) setCurrent((c) => c + 1);
      else submit();
    };
    return (
      <div className="flex min-h-[calc(100dvh-10.5rem)] flex-col gap-3">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => (attemptLog.length > 0 ? setLeaving(true) : back())} aria-label="পরীক্ষা ছেড়ে যাও" className="card card-press grid h-9 w-9 shrink-0 place-items-center rounded-full">
            <ChevronLeft size={19} aria-hidden />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="flex items-center gap-1.5 truncate text-[17px] font-extrabold leading-tight"><Zap size={17} className="shrink-0 text-[#2FA37C]" aria-hidden /> {view.title}</h1>
            <p className="text-xs text-[var(--dim)]">আয়ত্ত হয়েছে {bn(mastered.size)}/{bn(questions.length)} · চেষ্টা {bn(attemptLog.length)} বার</p>
          </div>
          <div aria-label={`টানা সঠিক ${bn(streak)}টি, সেরা স্ট্রিক ${bn(bestStreak)}টি`}
            className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1.5 text-sm font-extrabold tabular-nums transition-all ${streak >= 3 ? "border-[#E8A04C]/60 bg-[#E8A04C]/20 text-[#E8A04C]" : "border-[var(--card-border)] bg-[var(--surface)] text-[var(--dim)]"}`}>
            <Flame size={15} aria-hidden /> {bn(streak)}
          </div>
          <div aria-label={`XP ${bn(xp)}`}
            className="flex shrink-0 items-center gap-1 rounded-full border border-[#3FA08A]/40 bg-[#3FA08A]/15 px-2.5 py-1.5 text-sm font-extrabold tabular-nums text-[#2FA37C]">
            <Star size={15} aria-hidden /> {bn(xp)}
          </div>
        </div>

        <div className="h-2 overflow-hidden rounded-full bg-[var(--surface2)]" role="progressbar"
          aria-valuenow={mastered.size} aria-valuemin={0} aria-valuemax={questions.length} aria-label="আয়ত্তের অগ্রগতি">
          <div className="h-full rounded-full bg-[#EA6A12] transition-all duration-500" style={{ width: `${(mastered.size / questions.length) * 100}%` }} />
        </div>

        <article key={`${qcur.id}-${current}`} className="card card-next p-3.5 ring-1 ring-[#3FA08A]/30">
          <div className="flex items-center gap-1.5 text-xs">
            {new Set(questions.map((x) => x.subject)).size > 1 && (
              <span className="rounded-full bg-[#EA6A12]/15 px-2 py-0.5 font-bold text-[#D95D0B]">{subjectOf(qcur.subject).name}</span>
            )}
            {(tries[qcur.id] ?? 0) > 0 && !revealed && (
              <span className="flex items-center gap-1 rounded-full bg-[#E8A04C]/15 px-2 py-0.5 font-bold text-[#E8A04C]"><RotateCcw size={12} aria-hidden /> আবার এসেছে</span>
            )}
            {flagBtn(qcur)}
          </div>
          <h2 className="mt-2 whitespace-pre-line text-[16px] font-semibold leading-relaxed">
            {qcur.question}
          </h2>
          <QuestionImages images={qcur.images} />
          <div className="mt-2.5 grid gap-1.5">
            {qcur.options.map((opt, i) => {
              const isAnswer = i === qcur.answer;
              const isPicked = picked === i;
              return (
                <button key={i} type="button" aria-label={`অপশন ${OPT[i]}: ${opt}`} aria-pressed={revealed && isPicked}
                  onClick={() => answerQuick(i)}
                  className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-[15px] font-medium transition-all ${
                    revealed && isAnswer ? "border-[#2FA37C] bg-[#2FA37C]/12"
                    : revealed && isPicked ? "border-[#D65A7A] bg-[#D65A7A]/12"
                    : "border-[var(--border)] bg-[var(--surface2)]"}`}>
                  <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[13px] font-bold ${
                    revealed && isAnswer ? "bg-[#2FA37C] text-[#06281c]"
                    : revealed && isPicked ? "bg-[#D65A7A] text-white"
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
              <p className={`font-bold ${picked === qcur.answer ? "text-[#2FA37C]" : "text-[#D98AA0]"}`}>
                {picked === qcur.answer
                  ? streak >= 5 ? `টানা ${bn(streak)}টি ঠিক! অসাধারণ!`
                    : streak >= 3 ? `টানা ${bn(streak)}টি ঠিক!`
                    : "ঠিক উত্তর!"
                  : `ভুল হয়েছে — সঠিক উত্তর: ${OPT[qcur.answer]}) ${qcur.options[qcur.answer] ?? ""} · প্রশ্নটা আবার আসবে`}
              </p>
              <p className="mt-0.5 leading-relaxed text-[var(--dim)]"><b className="text-[var(--text)]">ব্যাখ্যা:</b> {qcur.explanation}</p>
              <p className="mt-1.5 text-xs font-semibold text-[var(--dim)]">{qcur.label} · অধ্যায় {bn(qcur.chapter)}{qcur.chapterName ? ` · ${bn(qcur.chapterName)}` : ""}</p>
            </div>
          )}
        </article>

        <div className="sticky bottom-24 z-10 mt-auto">
          <button type="button" disabled={!revealed} onClick={nextQuick}
            className="btn-glow w-full rounded-2xl bg-[#EA6A12] py-3.5 text-base font-bold text-white disabled:opacity-40">
            {done ? "রেজাল্ট দেখো" : revealed ? "পরের প্রশ্ন →" : "আগে উত্তর দাও"}
          </button>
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
              secondsLeft <= 60 ? "animate-pulse bg-[#D65A7A]/25 text-[#D98AA0]"
              : secondsLeft <= 300 ? "bg-[#E8A04C]/20 text-[#E8A04C]" : "bg-[var(--surface2)]"}`}>
            <Clock size={14} aria-hidden /> {bn(String(mm).padStart(2, "0"))}:{bn(String(ss).padStart(2, "0"))}
          </div>
          <button type="button" onClick={() => setPaletteOpen((o) => !o)} aria-expanded={paletteOpen}
            aria-label="প্রশ্নের তালিকা — নম্বরে ট্যাপ করে সেই প্রশ্নে যাও"
            className="card card-press grid h-9 w-9 shrink-0 place-items-center rounded-full">
            <LayoutGrid size={17} aria-hidden />
          </button>
          <button type="button" onClick={() => setConfirming(true)}
            className="shrink-0 rounded-full bg-[#EA6A12] px-3.5 py-2 text-sm font-bold text-white">
            জমা দাও
          </button>
        </div>
        {paletteOpen && (
          <div className="mt-2.5 grid grid-cols-6 gap-1.5" role="group" aria-label="প্রশ্নে যাও">
            {questions.map((question, i) => (
              <button key={question.id} type="button"
                aria-label={`প্রশ্ন ${bn(i + 1)}${answers[question.id] !== undefined ? " — উত্তর দেওয়া" : ""}${flags.has(question.id) ? " — ফ্ল্যাগ করা" : ""}`}
                onClick={() => {
                  setPaletteOpen(false);
                  document.getElementById(`mock-q-${question.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                className={`relative grid h-9 place-items-center rounded-xl text-[13px] font-bold tabular-nums ${answers[question.id] !== undefined ? "bg-[#EA6A12] text-white" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
                {bn(i + 1)}
                {flags.has(question.id) && <span aria-hidden className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[#E8A04C]" />}
              </button>
            ))}
          </div>
        )}
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--surface2)]" role="progressbar"
          aria-valuenow={answered} aria-valuemin={0} aria-valuemax={questions.length} aria-label="উত্তর দেওয়ার অগ্রগতি">
          <div className="h-full rounded-full bg-[#EA6A12] transition-all" style={{ width: `${(answered / questions.length) * 100}%` }} />
        </div>
      </div>

      {questions.map((question, i) => {
        const picked = answers[question.id];
        return (
          <article key={question.id} id={`mock-q-${question.id}`} className="card scroll-mt-28 p-3.5">
            <div className="flex items-center gap-1.5 text-xs">
              {new Set(questions.map((x) => x.subject)).size > 1 && (
                <span className="rounded-full bg-[#EA6A12]/15 px-2 py-0.5 font-bold text-[#D95D0B]">{subjectOf(question.subject).name}</span>
              )}
              {picked !== undefined && <span className="rounded-full bg-[#2FA37C]/15 px-2 py-0.5 font-bold text-[#2FA37C]">উত্তর দেওয়া</span>}
              {flagBtn(question)}
            </div>
            <h2 className="mt-2 whitespace-pre-line text-[16px] font-semibold leading-relaxed">
              {bn(i + 1)}. {question.question}
            </h2>
            <QuestionImages images={question.images} />
            <div className="mt-2.5 grid gap-1.5">
              {question.options.map((opt, oi) => {
                const isPicked = picked === oi;
                return (
                  <button key={oi} type="button" aria-label={`প্রশ্ন ${bn(i + 1)} অপশন ${OPT[oi]}: ${opt}`} aria-pressed={isPicked}
                    onClick={() => setAnswers((a) => ({ ...a, [question.id]: oi }))}
                    className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-[15px] font-medium transition-all ${
                      isPicked ? "border-[var(--accent)] bg-[#EA6A12]/15" : "border-[var(--border)] bg-[var(--surface2)]"}`}>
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
        className="btn-glow w-full rounded-2xl bg-[#EA6A12] py-3.5 font-bold text-white">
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
/* ---------------- HTML Runner ---------------- */
const HTML_EXAMPLES: { name: string; code: string }[] = [
  { name: "হেডিং ও প্যারাগ্রাফ", code: `<!DOCTYPE html>\n<html>\n<head><title>Miskatul Miskat</title></head>\n<body>\n  <h1>আসসালামু আলাইকুম!</h1>\n  <h2>আমি Miskatul Miskat</h2>\n  <p>এটা আমার প্রথম <b>HTML</b> পেজ।</p>\n  <p>HSC ICT অধ্যায় 4 প্র্যাকটিস করছি।</p>\n</body>\n</html>` },
  { name: "টেবিল", code: `<!DOCTYPE html>\n<html>\n<body>\n  <h2>Miskatul Miskat-এর রেজাল্ট শিট</h2>\n  <table border="1" cellpadding="8">\n    <tr><th>বিষয়</th><th>নম্বর</th></tr>\n    <tr><td>ICT</td><td>95</td></tr>\n    <tr><td>বাংলা</td><td>88</td></tr>\n  </table>\n</body>\n</html>` },
  { name: "লিস্ট", code: `<!DOCTYPE html>\n<html>\n<body>\n  <h2>ICT অধ্যায়সমূহ</h2>\n  <ol>\n    <li>বিশ্ব ও বাংলাদেশ প্রেক্ষিত</li>\n    <li>কমিউনিকেশন ও নেটওয়ার্কিং</li>\n    <li>সংখ্যা পদ্ধতি ও ডিজিটাল ডিভাইস</li>\n  </ol>\n  <ul>\n    <li>HTML ট্যাগ</li>\n    <li>হাইপারলিংক</li>\n  </ul>\n</body>\n</html>` },
  { name: "লিংক ও ছবি", code: `<!DOCTYPE html>\n<html>\n<body>\n  <h2>Miskatul Miskat-এর কলেজ</h2>\n  <a href="https://www.google.com" target="_blank">Google-এ যাও</a>\n  <br><br>\n  <img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='150'%3E%3Crect width='300' height='150' fill='%23FF831D'/%3E%3Ctext x='150' y='80' font-size='20' text-anchor='middle' fill='white'%3EMy College%3C/text%3E%3C/svg%3E" alt="নমুনা ছবি" width="300">\n</body>\n</html>` },
  { name: "ফর্ম", code: `<!DOCTYPE html>\n<html>\n<body>\n  <h2>শিক্ষার্থী ফর্ম</h2>\n  <form>\n    নাম: <input type="text" value="Miskatul Miskat"><br><br>\n    রোল: <input type="number"><br><br>\n    লিঙ্গ:\n    <input type="radio" name="g"> ছেলে\n    <input type="radio" name="g"> মেয়ে<br><br>\n    <input type="submit" value="জমা দাও">\n  </form>\n</body>\n</html>` },
];

function HtmlRunner() {
  const [code, setCode] = useState(HTML_EXAMPLES[0]?.code ?? "");
  const [preview, setPreview] = useState(HTML_EXAMPLES[0]?.code ?? "");
  const [active, setActive] = useState(HTML_EXAMPLES[0]?.name ?? "");
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1.5" aria-label="নমুনা কোড">
        {HTML_EXAMPLES.map((ex, i) => (
          <button key={ex.name} type="button" aria-pressed={active === ex.name}
            onClick={() => { setCode(ex.code); setPreview(ex.code); setActive(ex.name); }}
            className={`h-9 truncate rounded-xl px-2 text-[13px] font-bold ${i === HTML_EXAMPLES.length - 1 ? "col-span-2 " : ""}${active === ex.name
              ? "bg-[#2FA37C] text-white"
              : "bg-[var(--surface)] text-[var(--dim)]"}`}>
            {ex.name}
          </button>
        ))}
      </div>
      <label className="block">
        <span className="mb-1.5 block text-sm font-bold">কোড</span>
        <textarea value={code} onChange={(e) => setCode(e.target.value)} rows={10} spellCheck={false}
          aria-label="HTML কোড এডিটর"
          className="w-full rounded-2xl border border-[var(--border)] bg-[#0d1226] p-3.5 font-mono text-[13px] leading-relaxed text-[#a5f3c4] outline-none focus:border-[#2FA37C]" />
      </label>
      <button type="button"
        onClick={() => setPreview(code)}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#2FA37C] py-3 font-bold text-white shadow-lg shadow-[#2FA37C]/25">
        <Play aria-hidden /> রান করো
      </button>
      <div>
        <h2 className="mb-1.5 flex items-center gap-2 font-extrabold">
          <Eye size={18} className="text-[#2FA37C]" aria-hidden /> আউটপুট
        </h2>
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
      className={`flex flex-col items-center justify-center rounded-2xl border-2 px-1 py-3 text-center transition-colors ${val ? "border-[#2FA37C] bg-[#2FA37C]/12" : "border-[var(--border)] bg-[var(--surface)]"}`}>
      <span className="block text-[13px] font-bold text-[var(--dim)]">ইনপুট {label}</span>
      <span className={`display-num my-1 block text-[32px] font-bold leading-none ${val ? "text-[#2FA37C]" : "text-[var(--dim)]"}`}>{bn(val)}</span>
      <span className="block text-[11px] leading-tight text-[var(--dim)]">ট্যাপ করে বদলাও</span>
    </button>
  );

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-12 gap-1.5" aria-label="গেট বেছে নাও">
        {GATES.map((g, i) => (
          <button key={g} type="button" aria-pressed={gate === g}
            onClick={() => setGate(g)}
            className={`h-9 truncate rounded-xl px-0.5 font-mono text-sm font-bold ${i < 4 ? "col-span-3" : "col-span-4"} ${gate === g
              ? "bg-[#C44A68] text-white"
              : "bg-[var(--surface)] text-[var(--dim)]"}`}>
            {g}
          </button>
        ))}
      </div>
      <p className="card p-3.5 font-medium">{GATE_INFO[gate]}</p>

      <div className={`grid items-stretch gap-2 ${gate === "NOT" ? "grid-cols-3" : "grid-cols-4"}`}>
        {toggleBtn("A", a, setA)}
        {gate !== "NOT" && toggleBtn("B", b, setB)}
        <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-[#C44A68]/60 bg-[#C44A68]/12 px-1 py-3 text-center" aria-hidden>
          <span className="block text-[13px] font-bold text-[var(--dim)]">গেট</span>
          <span className="my-1 block font-mono text-[19px] font-bold leading-none text-[#D65A7A]">{gate}</span>
          <ChevronRight size={15} className="text-[var(--dim)]" />
        </div>
        <div aria-label={`আউটপুট Y এখন ${bn(out)}`}
          className={`flex flex-col items-center justify-center rounded-2xl border-2 px-1 py-3 text-center ${out ? "border-[#E8A04C] bg-[#E8A04C]/15" : "border-[var(--border)] bg-[var(--surface)]"}`}>
          <span className="block text-[13px] font-bold text-[var(--dim)]">আউটপুট Y</span>
          <span className={`display-num my-1 block text-[32px] font-bold leading-none ${out ? "text-[#E8A04C]" : "text-[var(--dim)]"}`}>{bn(out)}</span>
          <span className="block text-[11px] leading-tight text-[var(--dim)]">{out ? "বাতি জ্বলছে" : "বাতি নিভে আছে"}</span>
        </div>
      </div>

      <CollapsibleBar title="সত্যক সারণি (Truth Table)">
        <div className="overflow-hidden rounded-2xl border border-[var(--card-border)] bg-[var(--bg)]">
          <table className="display-num w-full table-fixed border-collapse text-center">
            <colgroup>
              <col className={gate === "NOT" ? "w-[40%]" : "w-[26%]"} />
              {gate !== "NOT" && <col className="w-[26%]" />}
              <col />
            </colgroup>
            <thead>
              <tr className="bg-[var(--surface2)] text-sm text-[var(--dim)]">
                <th className="px-2 py-2.5 align-middle font-bold">A</th>
                {gate !== "NOT" && <th className="px-2 py-2.5 align-middle font-bold">B</th>}
                <th className="px-2 py-2.5 align-middle font-bold">Y = {gate}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([ra, rb]) => {
                const active = ra === a && (gate === "NOT" || rb === b);
                return (
                  <tr key={`${ra}-${rb}`} className={`border-t border-[var(--border)]/60 ${active ? "bg-[#E8A04C]/15 font-bold" : ""}`}>
                    <td className="px-2 py-2.5 align-middle">{bn(ra ?? 0)}</td>
                    {gate !== "NOT" && <td className="px-2 py-2.5 align-middle">{bn(rb ?? 0)}</td>}
                    <td className="px-2 py-2.5 align-middle">
                      <span className="inline-flex items-center justify-center gap-1.5">
                        {bn(gateOut(gate, ra ?? 0, rb ?? 0))}
                        {active && <span className="rounded-full bg-[#E8A04C] px-1.5 py-px text-[10px] font-bold leading-tight text-[#17102E]">এখন</span>}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CollapsibleBar>

      <CollapsibleBar title="অ্যাডার (যোগকারী বর্তনী)" summary={`Sum ${bn(sum)} · Carry ${bn(carry)}`}>
        <div className="flex gap-2">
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
            <p className="text-3xl font-bold text-[#D95D0B]">{bn(sum)}</p>
          </div>
          <div className="rounded-xl bg-[var(--bg)] py-3">
            <p className="text-sm text-[var(--dim)]">Carry (হাতে থাকা)</p>
            <p className="text-3xl font-bold text-[#E8A04C]">{bn(carry)}</p>
          </div>
        </div>
      </CollapsibleBar>
    </div>
  );
}


/* ---------------- Playground ---------------- */
/* Level tasks inside every tool (boss, 2026-12-29): no MCQ options —
   the learner writes the syntax themselves in a box and submits.
   Correct/wrong shows at once; 3 hints step by step, the last hint
   gives the full answer. Stars: 3 = no hint, 2 = one hint, 1 = more.
   Solved levels stay ticked on-device (same storage key as before). */
interface LevelTask {
  id: string; title: string; task: string; placeholder: string;
  accept: RegExp[]; hints: [string, string, string]; keys?: string[];
}
const LEVEL_TASKS: Record<Tool, LevelTask[]> = {
  topology: [
    { id: "topo-1", title: "Star-এর কেন্দ্র", task: "Star topology-তে সব কম্পিউটার মাঝখানের কোন ডিভাইসের সাথে যুক্ত থাকে? নামটা লেখো।", placeholder: "ডিভাইসের নাম লেখো…",
      accept: [/^(switch|hub|switch\/hub|hub\/switch|সুইচ|হাব)$/],
      hints: ["মাঝখানের ডিভাইসটা সবাইকে একসাথে জোড়া দেয়।", "নামটা S দিয়ে শুরু — নেটওয়ার্কের কেন্দ্র।", "পুরা উত্তর: Switch / Hub — Star topology-তে সব node কেন্দ্রের Switch বা Hub-এর সাথে যুক্ত থাকে।"] },
    { id: "topo-2", title: "Bus-এর মূল ক্যাবল", task: "Bus topology-তে সব কম্পিউটার যে একটা মূল ক্যাবলের সাথে যুক্ত থাকে, তাকে কী বলে? লেখো।", placeholder: "নামটা লেখো…",
      accept: [/^(backbone|backbone cable|ব্যাকবোন)$/],
      hints: ["শরীরের মেরুদণ্ডের ইংরেজি নামটা ভাবো।", "B দিয়ে শুরু, মানে মূল ভিত্তি।", "পুরা উত্তর: Backbone — Bus topology-র মূল ক্যাবলকেই backbone বলে।"] },
    { id: "topo-3", title: "Ring-এ ডেটা", task: "Ring topology-তে ডেটা একদিকে ঘোরে, নাকি দুইদিকে? লেখো।", placeholder: "একদিকে / দুইদিকে…",
      accept: [/^(একদিকে|এক দিকে|one direction|unidirectional|single direction)$/],
      hints: ["বৃত্ত ধরে ডেটা একটা নির্দিষ্ট পথে এগোয়।", "উল্টো পথে যাওয়ার সুযোগ নেই।", "পুরা উত্তর: একদিকে — Ring topology-তে ডেটা একদিকেই ঘোরে।"] },
    { id: "topo-4", title: "সবাই সবার সাথে", task: "যে topology-তে প্রতিটা কম্পিউটার একে অপরের সাথে সরাসরি যুক্ত থাকে, তার নাম লেখো।", placeholder: "Topology-র নাম লেখো…",
      accept: [/^(mesh|mesh topology|মেশ)$/],
      hints: ["জালের মতো ছড়ানো সংযোগ ভাবো।", "M দিয়ে শুরু।", "পুরা উত্তর: Mesh — প্রতিটা node একে অপরের সাথে যুক্ত থাকে।"] },
    { id: "topo-5", title: "গাছের মতো", task: "গাছের ডালপালার মতো স্তরে স্তরে সাজানো topology-র নাম লেখো।", placeholder: "Topology-র নাম লেখো…",
      accept: [/^(tree|tree topology|ট্রি)$/],
      hints: ["ইংরেজিতে গাছকে কী বলে ভাবো।", "T দিয়ে শুরু।", "পুরা উত্তর: Tree — স্তরে স্তরে ডালপালার মতো সাজানো থাকে।"] },
    { id: "topo-6", title: "দুই নেটওয়ার্ক জোড়া", task: "দুটি আলাদা নেটওয়ার্ককে জোড়া দিতে কোন ডিভাইস লাগে? নামটা লেখো।", placeholder: "ডিভাইসের নাম লেখো…",
      accept: [/^(router|রাউটার)$/],
      hints: ["IP ঠিকানা দেখে পথ বেছে নেয়।", "R দিয়ে শুরু, বাসায় Wi-Fi-এর জন্য যেটা থাকে।", "পুরা উত্তর: Router — দুটি আলাদা নেটওয়ার্ক জোড়া দেয়।"] },
  ],
  gate: [
    { id: "gate-1", title: "AND-এর expression", task: "A ও B-এর AND-এর Boolean expression লেখো।", placeholder: "যেমন: A.B", keys: ["A", "B", ".", "+", "⊕", "'"],
      accept: [/^(a\.b|ab|a∧b|a and b|a&b)$/],
      hints: ["AND বোঝাতে গুণের চিহ্নের মতো একটা চিহ্ন বসে।", "A আর B-এর মাঝে একটা ডট দাও।", "পুরা উত্তর: A.B — দুটোই 1 হলেই output 1।"] },
    { id: "gate-2", title: "OR-এর expression", task: "A ও B-এর OR-এর Boolean expression লেখো।", placeholder: "যেমন: A+B", keys: ["A", "B", ".", "+", "⊕", "'"],
      accept: [/^(a\+b|a∨b|a or b|a\|b)$/],
      hints: ["OR বোঝাতে যোগের চিহ্ন বসে।", "A আর B-এর মাঝে + দাও।", "পুরা উত্তর: A+B — যেকোনো একটা 1 হলেই output 1।"] },
    { id: "gate-3", title: "NOT লেখো", task: "A-এর NOT (উল্টো) Boolean-এ লেখো।", placeholder: "যেমন: A'", keys: ["A", "'", "¬"],
      accept: [/^(a'|ā|¬a|not a|a̅|~a)$/],
      hints: ["NOT বোঝাতে A-এর উপরে দাগ বা পাশে একটা চিহ্ন বসে।", "A-এর পরে ' চিহ্নটা দাও।", "পুরা উত্তর: A' — A = 1 হলে A' = 0, A = 0 হলে A' = 1।"] },
    { id: "gate-4", title: "XOR-এর output", task: "XOR gate-এ দুটো ইনপুটই 1 দিলে output কত? সংখ্যাটা লেখো।", placeholder: "0 / 1…",
      accept: [/^0$/],
      hints: ["XOR মানে ইনপুট দুটো আলাদা হলেই 1।", "এখানে দুটোই একই (1 আর 1)।", "পুরা উত্তর: 0 — XOR-এ ইনপুট একই হলে output 0, আলাদা হলে 1।"] },
    { id: "gate-5", title: "AND-এর উল্টো gate", task: "AND gate-এর output উল্টে দিলে যে gate হয়, তার নাম লেখো।", placeholder: "Gate-এর নাম লেখো…",
      accept: [/^(nand|nand gate)$/],
      hints: ["নামের আগে NOT-এর N যোগ হয়।", "N + AND মিলিয়ে ভাবো।", "পুরা উত্তর: NAND — AND-এর উল্টো output দেয়।"] },
    { id: "gate-6", title: "Half adder-এর Sum", task: "Half adder-এ Sum-এর Boolean expression লেখো।", placeholder: "যেমন: A⊕B", keys: ["A", "B", "⊕", ".", "+"],
      accept: [/^(a⊕b|a xor b|a⊕ b)$/],
      hints: ["Sum আসে XOR gate থেকে।", "XOR-এর চিহ্নটা A আর B-এর মাঝে বসাও।", "পুরা উত্তর: Sum = A⊕B, আর Carry = A.B।"] },
  ],
  html: [
    { id: "html-1", title: "বড় heading", task: "সবচেয়ে বড় heading-এ “আমার নাম” লেখো — পুরা tag-সহ লেখো।", placeholder: "<h1>আমার নাম</h1>", keys: ["<h1>", "</h1>", "<p>", "</p>"],
      accept: [/^<h1>.+<\/h1>$/],
      hints: ["Heading tag h দিয়ে শুরু, সাথে নম্বর।", "নম্বর যত ছোট, লেখা তত বড় — সবচেয়ে ছোট নম্বরটা নাও।", "পুরা উত্তর: <h1>আমার নাম</h1>"] },
    { id: "html-2", title: "Link বানাও", task: "“ক্লিক করো” লেখায় link বানাও — tag আর attribute-সহ লেখো।", placeholder: "<a href=\"...\">ক্লিক করো</a>", keys: ["<a href=\"\">", "</a>", "<img src=\"\">"],
      accept: [/^<a href=("[^"]*"|'[^']*')>.+<\/a>$/],
      hints: ["Anchor শব্দটা মনে করো — tag এক অক্ষরের।", "ঠিকানা থাকে href attribute-এ।", "পুরা উত্তর: <a href=\"https://example.com\">ক্লিক করো</a>"] },
    { id: "html-3", title: "ছবি বসাও", task: "photo.jpg ছবিটা পেজে বসানোর tag লেখো।", placeholder: "<img src=\"photo.jpg\">", keys: ["<img src=\"\">", "<a href=\"\">", "</a>"],
      accept: [/^<img src=("[^"]*photo\.jpg"|'[^']*photo\.jpg')\s*\/?>$/],
      hints: ["Image-এর ছোট রূপটা tag-এর নাম।", "ছবির ঠিকানা থাকে src attribute-এ, এই tag-এর closing tag নেই।", "পুরা উত্তর: <img src=\"photo.jpg\">"] },
    { id: "html-4", title: "অনুচ্ছেদ", task: "“আমি ছাত্র” — এটা একটা অনুচ্ছেদ (paragraph) হিসেবে tag-সহ লেখো।", placeholder: "<p>আমি ছাত্র</p>", keys: ["<p>", "</p>", "<h1>", "</h1>"],
      accept: [/^<p>.+<\/p>$/],
      hints: ["Paragraph-এর প্রথম অক্ষরটাই tag।", "শুরু আর শেষ — দুটো tag লাগবে।", "পুরা উত্তর: <p>আমি ছাত্র</p>"] },
    { id: "html-5", title: "তালিকা", task: "একটা তালিকার আইটেম “বাংলা” — list tag-সহ লেখো।", placeholder: "<ul><li>বাংলা</li></ul>", keys: ["<ul>", "<li>", "</li>", "</ul>"],
      accept: [/^<ul>\s*<li>.+<\/li>\s*<\/ul>$/, /^<ol>\s*<li>.+<\/li>\s*<\/ol>$/, /^<li>.+<\/li>$/],
      hints: ["তালিকা শুরু হয় ul দিয়ে, প্রতিটা আইটেম li দিয়ে।", "li-কে ul-এর ভিতরে রাখো।", "পুরা উত্তর: <ul><li>বাংলা</li></ul>"] },
    { id: "html-6", title: "মোটা লেখা", task: "“গুরুত্বপূর্ণ” শব্দটা মোটা (bold) করে tag-সহ লেখো।", placeholder: "<b>গুরুত্বপূর্ণ</b>", keys: ["<b>", "</b>", "<strong>", "</strong>"],
      accept: [/^<b>.+<\/b>$/, /^<strong>.+<\/strong>$/],
      hints: ["Bold-এর প্রথম অক্ষরটাই tag হতে পারে।", "অথবা strong tag ব্যবহার করো।", "পুরা উত্তর: <b>গুরুত্বপূর্ণ</b> অথবা <strong>গুরুত্বপূর্ণ</strong>"] },
  ],
  c: [
    { id: "c-1", title: "Hello ছাপাও", task: "C-তে Hello লেখাটা ছাপানোর লাইনটা লেখো।", placeholder: "printf(\"Hello\");", keys: ["printf(\"\");", "scanf(\"\");", ";"],
      accept: [/^printf\("hello"\);?$/],
      hints: ["ছাপানোর function-এর নাম printf।", "লেখাটা ডাবল কোটেশনের ভিতরে, শেষে সেমিকোলন।", "পুরা উত্তর: printf(\"Hello\");"] },
    { id: "c-2", title: "ভেরিয়েবল বানাও", task: "a নামের int ভেরিয়েবল বানিয়ে তাতে 5 রাখো — লাইনটা লেখো।", placeholder: "int a = 5;", keys: ["int", "=", ";"],
      accept: [/^int a\s*=\s*5;?$/],
      hints: ["আগে ডেটা টাইপ, তারপর নাম।", "মান বসাতে = চিহ্ন, শেষে সেমিকোলন।", "পুরা উত্তর: int a = 5;"] },
    { id: "c-3", title: "ইনপুট নাও", task: "কীবোর্ড থেকে একটা পূর্ণসংখ্যা a-তে নেওয়ার লাইনটা লেখো।", placeholder: "scanf(\"%d\", &a);", keys: ["scanf(\"\");", "%d", "&a", ";"],
      accept: [/^scanf\("%d",\s*&a\);?$/],
      hints: ["ইনপুট নেওয়ার function scanf, পূর্ণসংখ্যার format %d।", "a-এর আগে & চিহ্নটা ভুলো না।", "পুরা উত্তর: scanf(\"%d\", &a);"] },
    { id: "c-4", title: "শর্ত লেখো", task: "a যদি 5-এর বেশি হয় — এই শর্তটা if দিয়ে লেখো।", placeholder: "if (a > 5)", keys: ["if ()", ">", "<"],
      accept: [/^if\s*\(\s*a\s*>\s*5\s*\)\s*\{?$/],
      hints: ["শর্তটা বন্ধনীর ভিতরে থাকে।", "“বেশি” বোঝাতে > চিহ্ন।", "পুরা উত্তর: if (a > 5)"] },
    { id: "c-5", title: "Loop চালাও", task: "i = 1 থেকে 5 পর্যন্ত চলবে — for loop-এর প্রথম লাইনটা লেখো।", placeholder: "for (i = 1; i <= 5; i++)", keys: ["for ()", "i++", "<=", ";"],
      accept: [/^for\s*\(\s*(int\s+)?i\s*=\s*1;\s*i\s*<=\s*5;\s*i\+\+\s*\)\s*\{?$/],
      hints: ["for-এর ভিতরে তিনটা অংশ: শুরু, শর্ত, বাড়ানো।", "5 পর্যন্ত মানে শর্ত i <= 5, বাড়াতে i++।", "পুরা উত্তর: for (i = 1; i <= 5; i++)"] },
    { id: "c-6", title: "প্রোগ্রাম শেষ", task: "main function ঠিকমতো শেষ হয়েছে বোঝাতে শেষ লাইনটা লেখো।", placeholder: "return 0;", keys: ["return", ";"],
      accept: [/^return 0;?$/],
      hints: ["ফেরত দেওয়ার ইংরেজি শব্দটা ভাবো।", "সফল হলে 0 ফেরত যায়।", "পুরা উত্তর: return 0;"] },
  ],
  sql: [
    { id: "sql-1", title: "সব রেকর্ড দেখা", task: "student টেবিলের সব রেকর্ড দেখাও — query লেখো।", placeholder: "SELECT * FROM student;", keys: ["SELECT", "FROM", "WHERE", "*", ";"],
      accept: [/^select \* from student;?$/],
      hints: ["Data বেছে নেওয়ার keyword SELECT।", "* মানে সব column, টেবিলের নাম FROM-এর পরে।", "পুরা উত্তর: SELECT * FROM student;"] },
    { id: "sql-2", title: "নির্দিষ্ট কলাম", task: "সব ছাত্রের শুধু name ও district দেখাও — query লেখো।", placeholder: "SELECT name, district FROM student;", keys: ["SELECT", "FROM", ",", ";"],
      accept: [/^select (name, ?district|district, ?name) from student;?$/],
      hints: ["* না দিয়ে কলামের নামগুলো লেখো।", "দুই কলামের মাঝে কমা।", "পুরা উত্তর: SELECT name, district FROM student;"] },
    { id: "sql-3", title: "শর্ত দিয়ে খোঁজা", task: "যাদের district হলো Dhaka, তাদের name দেখাও — query লেখো।", placeholder: "SELECT name FROM student WHERE district = 'Dhaka';", keys: ["SELECT", "FROM", "WHERE", "=", ";"],
      accept: [/^select (name|\*) from student where district\s*=\s*'dhaka';?$/],
      hints: ["শর্ত দিতে WHERE লাগে।", "লেখা (text) মান একক কোটেশনের ভিতরে থাকে।", "পুরা উত্তর: SELECT name FROM student WHERE district = 'Dhaka';"] },
    { id: "sql-4", title: "ক্রমে সাজানো", task: "result টেবিলে marks বেশি থেকে কম ক্রমে সাজিয়ে দেখাও — query লেখো।", placeholder: "SELECT * FROM result ORDER BY marks DESC;", keys: ["SELECT", "FROM", "ORDER BY", "DESC", ";"],
      accept: [/^select .+ from result order by marks desc;?$/],
      hints: ["সাজাতে ORDER BY লাগে।", "বেশি থেকে কম মানে DESC (descending)।", "পুরা উত্তর: SELECT * FROM result ORDER BY marks DESC;"] },
    { id: "sql-5", title: "দুই টেবিল জোড়া", task: "প্রতিটি ছাত্রের name আর তার subject ও marks দেখাও (student ও result জোড়া লাগিয়ে) — query লেখো।", placeholder: "SELECT student.name, result.subject, result.marks FROM student JOIN result ON student.roll = result.roll;", keys: ["SELECT", "FROM", "JOIN", "ON", ";"],
      accept: [/^select .+ from student join result on student\.roll\s*=\s*result\.roll;?$/, /^select .+ from result join student on result\.roll\s*=\s*student\.roll;?$/],
      hints: ["দুই টেবিল জোড়া দিতে JOIN লাগে।", "কোন কলামে মিলবে সেটা ON দিয়ে বলতে হয় — দুই টেবিলেই roll আছে।", "পুরা উত্তর: SELECT student.name, result.subject, result.marks FROM student JOIN result ON student.roll = result.roll;"] },
    { id: "sql-6", title: "টেবিল তৈরি", task: "teachers নামে একটি টেবিল বানাও — id (INTEGER, PRIMARY KEY) আর name (TEXT, NOT NULL)। query লেখো।", placeholder: "CREATE TABLE teachers (id INTEGER PRIMARY KEY, name TEXT NOT NULL);", keys: ["CREATE TABLE", "PRIMARY KEY", "NOT NULL", "(", ")", ";"],
      accept: [/^create table teachers\s*\(\s*id integer primary key,\s*name text not null\s*\);?$/],
      hints: ["টেবিল বানাতে CREATE TABLE ব্যবহার করো।", "বন্ধনীর ভিতরে কলাম, টাইপ আর শর্ত — মাঝে কমা।", "পুরা উত্তর: CREATE TABLE teachers (id INTEGER PRIMARY KEY, name TEXT NOT NULL);"] },
  ],
};
const PLAY_TASK_KEY = "ict-kaj-play-tasks";
function loadLevelStars(): Record<string, number> {
  try {
    const raw = JSON.parse(localStorage.getItem(PLAY_TASK_KEY) ?? "{}") as unknown;
    if (Array.isArray(raw)) return Object.fromEntries(raw.filter((x): x is string => typeof x === "string").map((id) => [id, 3]));
    if (raw && typeof raw === "object") return raw as Record<string, number>;
    return {};
  } catch { return {}; }
}
const normAnswer = (v: string) => v.trim().toLowerCase().replace(/\s+/g, " ").replace(/[\u09e6-\u09ef]/g, (c) => String("০১২৩৪৫৬৭৮৯".indexOf(c)));
function ToolLevelTasks({ tool }: { tool: Tool }) {
  const tasks = LEVEL_TASKS[tool];
  const [stars, setStars] = useState<Record<string, number>>(loadLevelStars);
  const [openId, setOpenId] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [checked, setChecked] = useState<null | boolean>(null);
  const [hintCount, setHintCount] = useState(0);
  const task = tasks.find((t) => t.id === openId) ?? null;
  const solvedCount = tasks.filter((t) => (stars[t.id] ?? 0) > 0).length;
  const openTask = (id: string | null) => {
    setOpenId(id); setAnswer(""); setChecked(null); setHintCount(0);
  };
  const check = () => {
    if (!task || !answer.trim()) return;
    const v = normAnswer(answer);
    const ok = task.accept.some((re) => re.test(v));
    setChecked(ok);
    if (ok) {
      const earned = hintCount === 0 ? 3 : hintCount === 1 ? 2 : 1;
      const next = { ...stars, [task.id]: Math.max(stars[task.id] ?? 0, earned) };
      setStars(next);
      try { localStorage.setItem(PLAY_TASK_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    }
  };
  if (!task) {
    return (
      <section aria-label="Level Task">
        <h2 className="section-head">
          <span aria-hidden className="section-head-icon"><Target size={16} /></span>
          Level Task
          <span className="task-count">{bn(solvedCount)}/{bn(tasks.length)} সঠিক</span>
          <span aria-hidden className="section-head-line" />
        </h2>
        <div className="grid gap-2.5">
          {tasks.map((t, i) => {
            const st = stars[t.id] ?? 0;
            return (
              <button key={t.id} type="button" onClick={() => openTask(t.id)}
                aria-label={`Level ${bn(i + 1)}: ${t.title}${st > 0 ? ", সঠিক হয়েছে" : ""}`}
                className="level-row card card-press">
                <span aria-hidden className={`level-badge ${st > 0 ? "level-badge-done" : ""}`}>
                  {st > 0 ? <Check size={17} strokeWidth={3.2} /> : bn(i + 1)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15.5px] font-extrabold leading-snug">{t.title}</span>
                  <span className="mt-0.5 block text-[13px] font-semibold leading-snug text-[var(--dim)]">{t.task}</span>
                </span>
                <span aria-hidden className="level-stars">
                  {[1, 2, 3].map((n) => (
                    <Star key={n} size={16} className={n <= st ? "level-star-on" : "level-star-off"} fill={n <= st ? "currentColor" : "none"} />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    );
  }
  const idx = tasks.indexOf(task);
  const nextTask = tasks[idx + 1];
  return (
    <section aria-label={`${task.title} level task`} className="pop-in">
      <button type="button" onClick={() => openTask(null)}
        className="mb-2.5 flex items-center gap-1 text-sm font-extrabold text-[var(--dim)]">
        <ChevronLeft size={17} aria-hidden /> সব Level
      </button>
      <div className="task-panel">
        <p className="text-[12px] font-extrabold uppercase tracking-wide text-[var(--accent2)]">Level {bn(idx + 1)} · {task.title}</p>
        <p className="task-problem mt-1.5">{task.task}</p>
        <label className="mt-3 block">
          <span className="sr-only">নিজে লিখে উত্তর দাও</span>
          <textarea value={answer} rows={3} spellCheck={false} autoCapitalize="off" autoCorrect="off"
            onChange={(e) => { setAnswer(e.target.value); setChecked(null); }}
            placeholder={task.placeholder} aria-label="নিজে লিখে উত্তর দাও"
            className="level-answer" />
        </label>
        {task.keys && task.keys.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5" aria-label="শব্দ বসাও">
            {task.keys.map((k) => (
              <button key={k} type="button" aria-label={`${k} বসাও`}
                onClick={() => { setAnswer((a) => (a && !a.endsWith(" ") && !a.endsWith("(") ? `${a} ${k}` : `${a}${k}`)); setChecked(null); }}
                className="level-key">{k}</button>
            ))}
          </div>
        )}
        {checked === true && <p role="status" className="task-result task-result-ok">✅ সঠিক হয়েছে!</p>}
        {checked === false && <p role="status" className="task-result task-result-bad">হয়নি — আবার চেষ্টা করো, দরকার হলে ইঙ্গিত নাও।</p>}
        {hintCount > 0 && (
          <div className="task-hints" aria-label="ইঙ্গিত">
            {task.hints.slice(0, hintCount).map((h, i) => (
              <p key={i} className={i === 2 ? "task-hint task-hint-final" : "task-hint"}>
                <b>ইঙ্গিত {bn(i + 1)}:</b> {h}
              </p>
            ))}
          </div>
        )}
        <button type="button" onClick={check} disabled={!answer.trim()} className="task-check-btn mt-3 w-full">
          ✓ জমা দাও
        </button>
        <div className="mt-2.5 flex items-center justify-between gap-2">
          {hintCount < 3 ? (
            <button type="button" onClick={() => setHintCount((c) => Math.min(3, c + 1))}
              aria-label={`ইঙ্গিত দেখাও, ${bn(hintCount)}/${bn(3)} নেওয়া হয়েছে`}
              className="task-hint-btn">
              <Lightbulb size={16} aria-hidden /> ইঙ্গিত দেখাও ({bn(hintCount)}/{bn(3)})
            </button>
          ) : <span />}
          {checked === true && nextTask && (
            <button type="button" onClick={() => openTask(nextTask.id)}
              className="flex items-center gap-1 rounded-[13px] px-3 py-2.5 text-[15px] font-extrabold text-[var(--accent2)]">
              পরের Level <ChevronRight size={17} aria-hidden />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

function PlaygroundView({ open }: { open: (v: View) => void }) {
  const groups: { chapter: number; tools: { tool: Tool; title: string; icon: typeof Code2; color: string; bg: string }[] }[] = [
    {
      chapter: 2,
      tools: [{
        tool: "topology", title: "Topology Playground",
        icon: Network, color: "#C97B3D", bg: "from-[#2A2118] to-[#2A2118]",
      }],
    },
    {
      chapter: 3,
      tools: [{
        tool: "gate", title: "লজিক গেট সিমুলেটর",
        icon: CircuitBoard, color: "#C46A7A", bg: "from-[#2A2118] to-[#2A2118]",
      }],
    },
    {
      chapter: 4,
      tools: [{
        tool: "html", title: "HTML রানার",
        icon: Code2, color: "#2FA37C", bg: "from-[#2A2118] to-[#2A2118]",
      }],
    },
    {
      chapter: 5,
      tools: [{
        tool: "c", title: "C প্রোগ্রামিং রানার",
        icon: Terminal, color: "#E8A04C", bg: "from-[#2A2118] to-[#2A2118]",
      }],
    },
    {
      chapter: 6,
      tools: [{
        tool: "sql", title: "SQLite Playground",
        icon: Database, color: "#A87C50", bg: "from-[#33241A] to-[#2A2118]",
      }],
    },
  ];
  return (
    <div className="stagger space-y-3">
      <h1 className="section-head page-title"><span className="section-head-icon play-head-icon"><FlaskConical size={17} aria-hidden /></span>Playground<span className="section-head-line" aria-hidden /></h1>
      <div className="grid grid-cols-2 gap-3">
        {groups.flatMap((g) => g.tools.map((t) => ({ ...t, chapter: g.chapter }))).map((t, i, all) => (
          <button key={t.tool} type="button" onClick={() => open({ name: "tool", tool: t.tool })}
            aria-label={`${t.title} খোলো, অধ্যায় ${bn(t.chapter)}`}
            style={{ "--tile": t.color } as CSSProperties}
            className={`tile-color play-tile space-grid-tile wm-card card-press relative text-left ${i === all.length - 1 ? "col-span-2 play-tile-wide" : ""}`}>
            <t.icon aria-hidden className="space-watermark" size={96} strokeWidth={1.3} />
            <span className="icon-tile shrink-0">
              <t.icon size={27} aria-hidden />
            </span>
            <span className="relative z-[1] block">
              <span className="block text-[15px] font-extrabold leading-snug">{t.title}</span>
              <span className="chapter-badge mt-2 inline-block">অধ্যায় {bn(t.chapter)}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

const TOOL_META: Record<Tool, { title: string; sub: string; color: string; bg: string; icon: typeof Code2 }> = {
  topology: { title: "Topology Playground", sub: "অধ্যায় 2 · নেটওয়ার্কিং", color: "#C97B3D", bg: "from-[#2A2118] to-[#2A2118]", icon: Network },
  gate: { title: "লজিক গেট সিমুলেটর", sub: "অধ্যায় 3 · ডিজিটাল ডিভাইস", color: "#C46A7A", bg: "from-[#2A2118] to-[#2A2118]", icon: CircuitBoard },
  html: { title: "HTML রানার", sub: "অধ্যায় 4 · ওয়েব ডিজাইন ও HTML", color: "#2FA37C", bg: "from-[#2A2118] to-[#2A2118]", icon: Code2 },
  c: { title: "C প্রোগ্রামিং রানার", sub: "অধ্যায় 5 · প্রোগ্রামিং ভাষা", color: "#E8A04C", bg: "from-[#2A2118] to-[#2A2118]", icon: Terminal },
  sql: { title: "SQLite Playground", sub: "অধ্যায় 6 · ডেটাবেজ", color: "#A87C50", bg: "from-[#33241A] via-[#2A2118] to-[#2A2118]", icon: Database },
};

function ToolView({ tool, back }: { tool: Tool; back: () => void }) {
  const meta = TOOL_META[tool];
  const Icon = meta.icon;
  const [pane, setPane] = useState<"practice" | "task">("practice");
  return (
    <div className="view-enter space-y-3">
      <div className="flex items-stretch gap-2">
        <button type="button" onClick={back} aria-label="Playground-এ ফিরে যাও"
          className="card card-press grid w-11 shrink-0 place-items-center rounded-[20px]">
          <ChevronLeft size={21} aria-hidden />
        </button>
        <header className="card flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden px-3 py-2">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-white/10">
            <Icon size={19} style={{ color: meta.color }} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <h1 className="truncate text-[15px] font-bold leading-tight">{meta.title}</h1>
            <span className="mt-0.5 block truncate text-[11px] font-semibold leading-tight" style={{ color: meta.color }}>
              {meta.sub}
            </span>
          </span>
          <NoteButton tool={tool} color={meta.color} sub={meta.sub} />
        </header>
      </div>
      <div role="tablist" aria-label="প্র্যাকটিস ও Level Task" className="tool-tabs">
        <button type="button" role="tab" aria-selected={pane === "practice"} onClick={() => setPane("practice")}
          className={`tool-tab ${pane === "practice" ? "tool-tab-active" : ""}`}>প্র্যাকটিস</button>
        <button type="button" role="tab" aria-selected={pane === "task"} onClick={() => setPane("task")}
          className={`tool-tab ${pane === "task" ? "tool-tab-active" : ""}`}>Level Task</button>
      </div>
      {pane === "task" ? <ToolLevelTasks tool={tool} /> :
        tool === "html" ? <HtmlRunner /> : tool === "gate" ? <LogicGate /> : tool === "c" ? <CRunner /> : tool === "sql" ? (
        <Suspense fallback={<LoadingSkeleton label="SQLite লোড হচ্ছে…" />}><SqlPlayground /></Suspense>
      ) : (
        <Suspense fallback={<LoadingSkeleton label="Topology লোড হচ্ছে…" />}><TopologyPlayground /></Suspense>
      )}
    </div>
  );
}

/* ---------------- C programming runner ---------------- */
function CRunner() {
  const [code, setCode] = useState(C_EXAMPLES[0]?.code ?? "");
  const [input, setInput] = useState(C_EXAMPLES[0]?.input ?? "");
  const [output, setOutput] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeExample, setActiveExample] = useState(C_EXAMPLES[0]?.name ?? "");

  const run = () => {
    const r = runC(code, input);
    setOutput(r.output);
    setError(r.error);
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1.5" aria-label="নমুনা C প্রোগ্রাম">
        {C_EXAMPLES.map((ex) => (
          <button key={ex.name} type="button"
            onClick={() => { setCode(ex.code); setInput(ex.input); setActiveExample(ex.name); setOutput(null); setError(null); }}
            aria-pressed={activeExample === ex.name}
            className={`h-9 truncate rounded-xl px-2 text-[13px] font-bold ${activeExample === ex.name ? "bg-[#d97706] text-white" : "bg-[var(--surface)] text-[var(--dim)]"}`}>
            {ex.name}
          </button>
        ))}
      </div>
      <label className="block">
        <span className="mb-1.5 block text-sm font-bold">কোড</span>
        <textarea value={code} onChange={(e) => setCode(e.target.value)} rows={11} spellCheck={false}
          aria-label="C কোড এডিটর"
          className="w-full rounded-2xl border border-[var(--border)] bg-[#0d1226] p-3.5 font-mono text-[13px] leading-relaxed text-[#F0C9A0] outline-none focus:border-[#E8A04C]" />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm font-bold">ইনপুট</span>
        <input value={input} onChange={(e) => setInput(e.target.value)}
          aria-label="scanf ইনপুট"
          placeholder="যেমন: 15 7"
          className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 font-mono outline-none focus:border-[#E8A04C]" />
      </label>
      <button type="button" onClick={run}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#d97706] py-3 font-bold text-white shadow-lg shadow-[#d97706]/25">
        <Play aria-hidden /> রান করো
      </button>
      {(output !== null || error) && (
        <div>
          <h2 className="mb-1.5 font-bold">আউটপুট</h2>
          <pre aria-label="প্রোগ্রামের আউটপুট" className="min-h-20 overflow-x-auto whitespace-pre-wrap rounded-2xl border border-[var(--border)] bg-[#05070f] p-3.5 font-mono text-[14px] leading-relaxed text-[#a5f3c4]">
            {output ? output : error ? "" : "(কোনো আউটপুট নেই — printf আছে তো?)"}
          </pre>
          {error && (
            <p role="alert" className="mt-2 rounded-2xl border border-[#D65A7A]/50 bg-[#D65A7A]/10 p-3.5 font-medium text-[#ffb3c1]">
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
const HL_COLORS = ["#E8A04C", "#5FA87C", "#D65A7A", "#D95D0B"];

/* v1.5.0: duplicate book page removed (old p144 = p145, 520 -> 519).
   One-time shift of saved page/marks/highlights so nothing is lost:
   old 144/145 -> 144, old >145 -> -1. */
try {
  if (!localStorage.getItem("ict-kaj-book-dedup-v15")) {
    const shift = (n: number) => (n > 145 ? n - 1 : n === 145 ? 144 : n);
    const savedPage = parseInt(localStorage.getItem(BOOK_PAGE_KEY) ?? "", 10);
    if (Number.isFinite(savedPage)) localStorage.setItem(BOOK_PAGE_KEY, String(shift(savedPage)));
    const rawMarks = JSON.parse(localStorage.getItem("ict-kaj-book-marks") ?? "[]") as number[];
    if (Array.isArray(rawMarks)) {
      localStorage.setItem("ict-kaj-book-marks",
        JSON.stringify([...new Set(rawMarks.map(shift))].sort((a, b) => a - b)));
    }
    const rawHl = JSON.parse(localStorage.getItem(HL_KEY) ?? "{}") as Record<string, HlStroke[]>;
    const outHl: Record<number, HlStroke[]> = {};
    for (const [k, v] of Object.entries(rawHl)) {
      const page = parseInt(k, 10);
      if (!Number.isFinite(page) || !Array.isArray(v)) continue;
      const np = shift(page);
      outHl[np] = [...(outHl[np] ?? []), ...v];
    }
    localStorage.setItem(HL_KEY, JSON.stringify(outHl));
    localStorage.setItem("ict-kaj-book-dedup-v15", "1");
  }
} catch { /* fresh install */ }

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
  const [loaded, setLoaded] = useState(false);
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
      { rootMargin: "150% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className="absolute inset-0 bg-white">
      {show && (
        <img src={src} alt={alt} draggable={false} style={{ filter }}
          onLoad={() => setLoaded(true)} onError={() => setLoaded(true)}
          className="block h-full w-full select-none" />
      )}
      {!loaded && (
        <div className="absolute inset-0 grid place-items-center" role="status" aria-label="পৃষ্ঠা লোড হচ্ছে">
          <span aria-hidden className="h-9 w-9 animate-spin rounded-full border-[3px] border-[#EA6A12]/25 border-t-[#EA6A12]" />
        </div>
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
  useEffect(() => registerBackInterceptor(() => {
    if (showGrid) { setShowGrid(false); return true; }
    if (jumpOpen) { setJumpOpen(false); return true; }
    if (highlight) { setHighlight(false); return true; }
    if (zoomRef.current > 1) { setZoom(1); zoomRef.current = 1; return true; }
    return false;
  }), [showGrid, jumpOpen, highlight]);
  const [marks, setMarks] = useState<number[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("ict-kaj-book-marks") ?? "[]") as number[];
      return Array.isArray(raw) ? raw.filter((n) => n >= 1 && n <= total).sort((a, b) => a - b) : [];
    } catch { return []; }
  });
  const rootRef = useRef<HTMLDivElement | null>(null);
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
            className={`${toolBtn} ${highlight ? "!bg-[#E8A04C] text-[#3a2a05]" : ""}`}>
            <Highlighter size={19} aria-hidden />
          </button>
          <button type="button" onClick={toggleMark} aria-pressed={marks.includes(page)}
            aria-label={marks.includes(page) ? "বুকমার্ক সরাও" : "পৃষ্ঠা বুকমার্ক করো"} className={toolBtn}>
            {marks.includes(page) ? <BookmarkCheck size={19} className="text-[#E8A04C]" aria-hidden /> : <Bookmark size={19} aria-hidden />}
          </button>
          <button type="button" onClick={() => setShowGrid(true)} aria-label="সব পৃষ্ঠা দেখো" className={toolBtn}>
            <LayoutGrid size={19} aria-hidden />
          </button>
          <button type="button" onClick={() => setNight((v) => !v)} aria-pressed={night}
            aria-label={night ? "নাইট মোড বন্ধ" : "নাইট মোড"} className={toolBtn}>
            <Moon size={19} className={night ? "text-[#E8A04C]" : ""} aria-hidden />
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
              className="rounded-full bg-[#E8A04C] px-4 py-2 text-sm font-bold text-[#3a2a05]">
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
              className="min-w-0 flex-1 accent-[#E8A04C]" />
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
                <button type="submit" className="rounded-full bg-[#E8A04C] px-3 py-2 text-sm font-bold text-[#3a2a05]">যাও</button>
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
        <div className="absolute inset-0 z-[60] flex flex-col bg-[#FAF7F1]" role="dialog" aria-modal="true" aria-label="সব পৃষ্ঠা">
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
                  className="flex items-center gap-1 rounded-full bg-[#E8A04C]/15 px-2.5 py-1 text-xs font-bold text-[#E8A04C]">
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
                    className={`relative overflow-hidden rounded-lg bg-white ${p === page ? "ring-2 ring-[#E8A04C]" : ""}`}>
                    <img src={src} alt="" loading="lazy" draggable={false}
                      className="block aspect-[820/1159] w-full object-contain" />
                    <span className="absolute bottom-1 left-1 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {bn(p)}
                    </span>
                    {marks.includes(p) && (
                      <span aria-hidden className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-[#E8A04C] text-[#3a2a05]">
                        <Bookmark size={11} />
                      </span>
                    )}
                    {(strokes[p]?.length ?? 0) > 0 && (
                      <span aria-hidden className="absolute left-1 top-1 h-2.5 w-2.5 rounded-full bg-[#E8A04C] ring-1 ring-black/40" />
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
  const [subjectFilter, setSubjectFilter] = useState<string>("all");
  const allQuestions = q.data?.questions ?? [];
  const allStages = q.data?.stages ?? [];
  const keep = allQuestions.map((_, i) => i).filter((i) => subjectFilter === "all" || allQuestions[i]?.subject === subjectFilter);
  const questions = keep.map((i) => allQuestions[i] as Question);
  const stages = keep.map((i) => allStages[i] ?? 0);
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
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button type="button" onClick={back} aria-label="পেছনে যাও" className="card card-press grid h-10 w-10 shrink-0 place-items-center rounded-full">
          <ChevronLeft aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-2 text-xl font-bold">
            <RotateCcw className="text-[#D98AA0]" aria-hidden /> আজকের রিভিশন
          </h1>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label="বিষয় বাছো">
        {[{ id: "all", name: "সব বিষয়" }, ...SUBJECTS].map((sub) => {
          const active = subjectFilter === sub.id;
          return (
            <button key={sub.id} type="button" aria-pressed={active}
              aria-label={`রিভিশন বিষয়: ${sub.name}`}
              onClick={() => { setSubjectFilter(sub.id); setIdx(0); setPicked(null); setResults([]); setDone(false); }}
              className={`rounded-full border px-3.5 py-2.5 text-sm font-bold leading-none transition-all ${active ? "border-transparent bg-[#EA6A12] text-white" : "border-[var(--card-border)] bg-[var(--surface2)] text-[var(--dim)]"}`}>
              {sub.name}
            </button>
          );
        })}
      </div>
      {q.isPending && <LoadingSkeleton label="রিভিশনের প্রশ্ন লোড হচ্ছে…" />}
      {q.isError && <p className="py-10 text-center">লোড করা যায়নি। <button type="button" className="font-bold text-[#D95D0B]" onClick={() => q.refetch()}>আবার চেষ্টা করো</button></p>}

      {!q.isPending && !done && questions.length === 0 && (
        <div className="card p-6 text-center">
          <p className="text-lg font-bold">{(q.data?.total ?? 0) > 0 ? "আজকের রিভিশন শেষ!" : "রিভিশনের লাইনে এখনো কিছু নেই"}</p>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--dim)]">
            {(q.data?.total ?? 0) > 0
              ? q.data?.nextDue
                ? `পরের রিভিশন ${new Date(q.data.nextDue).toLocaleDateString("bn-BD-u-nu-latn", { day: "numeric", month: "long" })}`
                : "সব প্রশ্ন আয়ত্তে এসেছে।"
              : "ভুল প্রশ্ন এখানে রিভিশনে আসবে।"}
          </p>
          {(q.data?.total ?? 0) > 0 && !early && (
            <button type="button" onClick={() => setEarly(true)}
              className="btn-glow mt-4 rounded-full bg-[#EA6A12] px-5 py-2.5 font-bold text-white">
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
              <span className="text-[#2FA37C]">ঠিক {bn(correctCount)}টি</span>
            </div>
            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-[var(--surface2)]" role="progressbar"
              aria-valuenow={idx + 1} aria-valuemin={1} aria-valuemax={questions.length} aria-label="রিভিশনের অগ্রগতি">
              <div className="h-full rounded-full bg-[#D65A7A] transition-all" style={{ width: `${((idx + 1) / questions.length) * 100}%` }} />
            </div>
          </div>

          <article className="card p-3.5">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="rounded-full px-2 py-0.5 font-bold text-[#17102E]" style={{ background: chapterColor(current.chapter) }}>
                অধ্যায় {bn(current.chapter)}
              </span>
              <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 font-semibold text-[var(--dim)]">{current.label}</span>
              <span className="rounded-full bg-[#D65A7A]/15 px-2 py-0.5 font-bold text-[#D98AA0]">
                {(stages[idx] ?? 0) >= 2 ? "শেষ ধাপ — ঠিক হলেই আয়ত্তে" : (stages[idx] ?? 0) === 1 ? "দ্বিতীয় ধাপ" : "প্রথম রিভিশন"}
              </span>
            </div>
            <h2 className="mt-2.5 whitespace-pre-line text-[17px] font-semibold leading-relaxed">{current.question}</h2>
            <QuestionImages images={current.images} />
            <div className="mt-3 grid gap-2">
              {current.options.map((opt, i) => {
                const isAnswer = i === current.answer;
                const isPicked = i === picked;
                const revealed = picked !== null;
                return (
                  <button key={i} type="button" onClick={() => pick(i)}
                    aria-label={`অপশন ${OPT[i]}: ${opt}`}
                    className={`flex items-center gap-3 rounded-2xl border px-3.5 py-3 text-left text-[16px] font-medium transition-all ${
                      revealed && isAnswer ? "border-[#2FA37C] bg-[#2FA37C]/12"
                      : revealed && isPicked ? "border-[#D65A7A] bg-[#D65A7A]/12"
                      : "border-[var(--border)] bg-[var(--surface2)] active:border-[var(--accent)]"
                    }`}>
                    <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-bold ${
                      revealed && isAnswer ? "bg-[#2FA37C] text-[#06281c]"
                      : revealed && isPicked ? "bg-[#D65A7A] text-white"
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
                <p className={`font-bold ${picked === current.answer ? "text-[#2FA37C]" : "text-[#D98AA0]"}`}>
                  {picked === current.answer
                    ? (stages[idx] ?? 0) >= 2 ? "ঠিক উত্তর — এই প্রশ্নটা আয়ত্তে এসেছে!" : "ঠিক উত্তর! পরের রিভিশন আরো পরে আসবে।"
                    : `ভুল হয়েছে — সঠিক উত্তর: ${OPT[current.answer]}) ${current.options[current.answer] ?? ""}। কাল আবার আসবে।`}
                </p>
                <p className="mt-1 leading-relaxed text-[var(--dim)]"><b className="text-[var(--text)]">ব্যাখ্যা:</b> {current.explanation}</p>
              </div>
            )}
          </article>

          <button type="button" disabled={picked === null} onClick={next}
            className="btn-glow w-full rounded-2xl bg-[#EA6A12] py-3.5 font-bold text-white disabled:opacity-40">
            {idx + 1 >= questions.length ? "রেজাল্ট দেখো" : "পরের প্রশ্ন →"}
          </button>
        </>
      )}

      {done && (
        <div className="card p-6 text-center">
          <Trophy className="mx-auto text-[#E8A04C]" size={44} aria-hidden />
          <h2 className="mt-2 text-2xl font-bold">রিভিশন শেষ!</h2>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl bg-[var(--bg)] px-1 py-3.5">
              <p className="text-xl font-bold text-[#2FA37C]">{bn(correctCount)}/{bn(results.length)}</p>
              <p className="text-[11px] text-[var(--dim)]">ঠিক হয়েছে</p>
            </div>
            <div className="rounded-2xl bg-[var(--bg)] px-1 py-3.5">
              <p className="text-xl font-bold text-[#E8A04C]">{bn(masteredCount)}টি</p>
              <p className="text-[11px] text-[var(--dim)]">আয়ত্তে এসেছে</p>
            </div>
            <div className="rounded-2xl bg-[var(--bg)] px-1 py-3.5">
              <p className="text-xl font-bold text-[#D98AA0]">{bn(returnCount)}টি</p>
              <p className="text-[11px] text-[var(--dim)]">আবার আসবে</p>
            </div>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-[var(--dim)]">
            {returnCount === 0 ? "সব প্রশ্ন আয়ত্তে!" : "বাকিগুলো আবার রিভিশনে আসবে।"}
          </p>
          <button type="button" onClick={back}
            className="btn-glow mt-4 rounded-full bg-[#EA6A12] px-6 py-3 font-bold text-white">
            ফিরে যাও
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------------- Notifications ---------------- */
function NotificationBody({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return (
    <p className="whitespace-pre-line break-words leading-relaxed text-[var(--dim)] [overflow-wrap:anywhere]">
      {parts.map((part, i) =>
        /^https?:\/\//.test(part) ? (
          <a key={i} href={part} target="_blank" rel="noreferrer" className="break-all font-bold text-[#D95D0B] underline">{part}</a>
        ) : <span key={i}>{part}</span>)}
    </p>
  );
}

function NotificationsView({ back, open }: {
  back: () => void; open: (v: View) => void;
}) {
  const { items, unread, readIds } = useNotifications();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = items.find((n) => n.id === selectedId) ?? null;
  useEffect(() => {
    if (!selected) return;
    return registerBackInterceptor(() => { setSelectedId(null); return true; });
  }, [selected]);
  void open;
  if (selected) {
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setSelectedId(null)} aria-label="পেছনে যাও" className="card card-press grid h-10 w-10 shrink-0 place-items-center rounded-full">
            <ChevronLeft aria-hidden />
          </button>
          <LogoMark size={32} /><h1 className="flex items-center gap-2 text-[17px] font-extrabold">নোটিফিকেশন</h1>
        </div>
        <article className="card space-y-3 p-4">
          <div className="flex items-start gap-3">
            <LogoMark size={40} />
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-extrabold leading-snug">{selected.title}</h2>
              <p className="text-xs font-semibold text-[var(--dim)]">{selected.date}</p>
            </div>
          </div>
          <NotificationBody text={selected.body} />
          {selected.action === "update" && (
            <button type="button" onClick={() => void applyUpdate()}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#EA6A12] py-3.5 font-bold text-white">
              <Download size={18} aria-hidden /> Update করুন — অটো আপডেট
            </button>
          )}
          {selected.link && (
            <a href={selected.link} target="_blank" rel="noreferrer"
              className="card card-press flex items-center justify-center gap-2 rounded-2xl py-3.5 font-bold">
              {selected.linkText ?? "লিংক খোলো"}
            </a>
          )}
        </article>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button type="button" onClick={back} aria-label="পেছনে যাও" className="card card-press grid h-10 w-10 shrink-0 place-items-center rounded-full">
          <ChevronLeft aria-hidden />
        </button>
        <LogoMark size={32} /><h1 className="flex flex-1 items-center gap-2 text-[17px] font-extrabold">নোটিফিকেশন</h1>
        {unread > 0 && (
          <button type="button" onClick={() => markAllNotificationsRead(items.map((n) => n.id))}
            className="card card-press rounded-full px-3.5 py-2 text-sm font-bold">
            সব পড়েছি
          </button>
        )}
      </div>
      <div className="grid gap-2.5">
        {items.map((n) => {
          const isRead = readIds.has(n.id);
          return (
            <button key={n.id} type="button"
              onClick={() => { markNotificationRead(n.id); setSelectedId(n.id); }}
              aria-label={`${n.title}${isRead ? "" : " — নতুন"}`}
              className="card card-press flex w-full min-w-0 items-start gap-3 overflow-hidden p-3.5 text-left">
              <LogoMark size={40} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate font-bold">{n.title}</span>
                  {!isRead && <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#D65A7A]" />}
                </span>
                <span className="mt-0.5 line-clamp-2 block break-words text-sm leading-snug text-[var(--dim)] [overflow-wrap:anywhere]">{n.body}</span>
                <span className="mt-1 block text-xs font-semibold text-[var(--dim)]">{n.date}</span>
              </span>
              <ChevronRight className="mt-1 shrink-0 text-[var(--dim)]" aria-hidden />
            </button>
          );
        })}
      </div>
      {items.length === 0 && <p className="px-1 text-center text-sm text-[var(--dim)]">কোনো নোটিফিকেশন নেই।</p>}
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
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button type="button" onClick={back} aria-label="পেছনে যাও" className="card card-press grid h-10 w-10 shrink-0 place-items-center rounded-full">
          <ChevronLeft aria-hidden />
        </button>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Flame className="text-[#E8A04C]" aria-hidden /> স্ট্রিক ক্যালেন্ডার
        </h1>
      </div>

      <section className="rounded-3xl  p-4 text-center text-white">
        <p className="flex items-center justify-center gap-2 text-5xl font-bold"><Flame size={40} className="text-[#E8A04C]" aria-hidden /> {bn(d?.streak ?? 0)}</p>
        <p className="mt-1 text-sm text-[#9BA2B5]">
          দিনের ধারাবাহিক প্র্যাকটিস{d && d.todayCount > 0 ? ` · আজ ${bn(d.todayCount)}টি প্রশ্ন হয়েছে` : " · আজ এখনো প্র্যাকটিস হয়নি"}
        </p>
      </section>

      <section className="card p-3.5">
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
                  count > 0 ? "bg-[#E8A04C]/25 text-[#E8A04C]"
                  : isFuture ? "text-[var(--dim)] opacity-40"
                  : "bg-[var(--surface2)] text-[var(--dim)]"
                } ${isToday ? "ring-2 ring-[#EA6A12]" : ""}`}>
                {count > 0 ? <Flame size={15} aria-hidden /> : null}
                <span className="leading-none">{bn(day)}</span>
                {count > 0 && <span className="text-[10px] leading-none opacity-80">{bn(count)}টি</span>}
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
/* Every file the one-click pack must hold: marked book pages +
   question pictures. App shell + subject chunks are precached /
   runtime-cached by the service worker and warmed by downloadBank. */
const PACK_URLS = [...BOOK_PAGES, ...Object.values(Q_IMAGES)];

async function runOfflineDownload(
  onProgress: (label: string, pct: number) => void,
): Promise<void> {
  if (!navigator.onLine) throw new Error("offline");
  void requestPersistentStorage();
  onProgress("অফলাইন রেজাল্ট সিঙ্ক হচ্ছে…", 2);
  await flushOutbox();
  onProgress("সব MCQ + CQ ডাউনলোড হচ্ছে…", 5);
  const bank = await downloadBank(true, (done, totalSub) =>
    onProgress(
      `সব MCQ + CQ ডাউনলোড হচ্ছে — বিষয় ${bn(done)}/${bn(totalSub)}`,
      5 + Math.round((done / totalSub) * 20),
    ));
  if (!bank || bank.length === 0) throw new Error("bank");
  markOfflineReady(false);
  // Book pages + question pictures in one package. Already-cached
  // files are skipped, so resuming an interrupted download is fast
  // and a second tap never re-downloads everything.
  const { failed } = await cachePackUrls(PACK_URLS, (done, total) =>
    onProgress(
      `দাগানো বই + ছবি ডাউনলোড হচ্ছে — ${bn(done)}/${bn(total)}`,
      25 + Math.round((done / total) * 70),
    ));
  if (failed.length > 0) throw new Error("pack");
  // Tick only after proof: both banks in IndexedDB and every file
  // really present in Cache Storage.
  onProgress("সব ঠিক আছে কিনা যাচাই হচ্ছে…", 97);
  const status = await verifyOfflinePack(PACK_URLS);
  if (!status.complete) throw new Error("verify");
  markOfflineReady(true, APP_VERSION);
  onProgress("ডাউনলোড শেষ ✓", 100);
}

function OfflineDownloadCard() {
  const online = useOnline();
  const queryClient = useQueryClient();
  const [ready, setReady] = useState(readOfflineReady);
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState<{ label: string; pct: number } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [justDone, setJustDone] = useState(false);

  // Honest tick: if the browser evicted the cache or the pack is
  // from an older app version, drop the tick so one tap re-fills
  // only what is missing.
  useEffect(() => {
    void (async () => {
      const at = await bankCachedAt();
      if (at) setReady((r) => (r.bankAt ? r : { ...r, bankAt: at }));
      const current = readOfflineReady();
      if (current.fullAt && current.packVersion !== APP_VERSION) {
        setReady(clearOfflineFull());
      } else if (current.fullAt) {
        const status = await verifyOfflinePack(PACK_URLS);
        if (!status.complete) setReady(clearOfflineFull());
      }
    })();
  }, []);

  const start = async () => {
    setConfirming(false);
    setMsg(null);
    setJustDone(false);
    setProgress({ label: "ডাউনলোড হচ্ছে…", pct: 1 });
    try {
      await runOfflineDownload((label, pct) => setProgress({ label, pct }));
      setReady(readOfflineReady());
      setJustDone(true);
      void queryClient.invalidateQueries({ queryKey: ["home"] });
      setMsg({ ok: true, text: "সব ডাউনলোড হয়ে গেছে ✓ এখন ইন্টারনেট ছাড়াই চলবে।" });
    } catch {
      setReady(readOfflineReady());
      setMsg({ ok: false, text: "ডাউনলোড শেষ হয়নি — আবার ট্যাপ করলেই বাকিটা থেকে শুরু হবে।" });
    } finally {
      setProgress(null);
    }
  };

  const busy = progress !== null;
  const done = ready.fullAt !== null && ready.packVersion === APP_VERSION;
  const ring = 2 * Math.PI * 15.5;

  return (
    <section aria-label="Download everything" className="card relative overflow-hidden p-3.5">
      <span aria-hidden className="pointer-events-none absolute inset-0"
        style={{}} />
      <div className="relative">
        <button type="button" disabled={done || !online || busy}
          onClick={() => setConfirming(true)}
          aria-label={done ? "Download everything — সব ডাউনলোড করা আছে" : "Download everything — সবকিছু ডাউনলোড করো"}
          className="flex w-full items-center gap-3 text-left disabled:opacity-100">
          <span className="icon-tile h-11 w-11 shrink-0">
            {done
              ? <Check size={22} className="tick-pop text-[#2FA37C]" aria-hidden strokeWidth={3} />
              : <Download size={21} className="text-[#2FA37C]" aria-hidden />}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] font-bold">Download everything</span>
            <span className="block text-sm text-[var(--dim)]">
              {done
                ? `সব ডাউনলোড করা আছে ✓ · ${new Date(ready.fullAt as number).toLocaleDateString("bn-BD-u-nu-latn")} · আর ডাউনলোড লাগবে না`
                : online ? "এক ক্লিকে সব MCQ, CQ, বই, ছবি · প্রায় 75 MB · একবারই" : "অফলাইনে আছো — অনলাইন হলে ডাউনলোড করো"}
            </span>
          </span>
          {busy && progress ? (
            <span className="relative grid h-11 w-11 shrink-0 place-items-center" aria-hidden>
              <svg viewBox="0 0 36 36" className="h-11 w-11 -rotate-90">
                <circle cx="18" cy="18" r="15.5" fill="none" stroke="rgba(40,201,154,0.18)" strokeWidth="3.5" />
                <circle cx="18" cy="18" r="15.5" fill="none" stroke="#2FA37C" strokeWidth="3.5"
                  strokeLinecap="round" strokeDasharray={ring}
                  strokeDashoffset={ring - (ring * progress.pct) / 100}
                  style={{ transition: "stroke-dashoffset 0.35s ease" }} />
              </svg>
              <span className="absolute text-[11px] font-extrabold tabular-nums">{bn(progress.pct)}%</span>
            </span>
          ) : done ? (
            <span aria-hidden className={`grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#2FA37C] text-[#04241a] shadow-[0_0_18px_rgba(40,201,154,0.55)] ${justDone ? "tick-pop" : ""}`}>
              <Check size={19} strokeWidth={3.2} />
            </span>
          ) : (
            <ChevronRight className="shrink-0 text-[var(--dim)]" aria-hidden />
          )}
        </button>

        {confirming && !busy && !done && (
          <div className="pop-in mt-3 rounded-2xl bg-[var(--bg)] p-3.5" role="alertdialog" aria-label="ডাউনলোড নিশ্চিতকরণ">
            <p className="font-semibold">আপনি কি ডাউনলোড করতে চান?</p>
            <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">এক প্যাকেজে সব MCQ, CQ, দাগানো বই আর প্রশ্নের ছবি — প্রায় 75 MB। একবার ডাউনলোড করলেই হবে, পরে আর লাগবে না। Wi-Fi-তে ডাউনলোড করাই ভালো।</p>
            <div className="mt-2.5 flex gap-2">
              <button type="button" onClick={() => void start()}
                className="btn-glow flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#EA6A12] px-4 py-3 font-bold text-white">
                <Download size={17} aria-hidden /> Yes, ডাউনলোড করো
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
              <div className="dl-bar h-full rounded-full bg-[#EA6A12]"
                style={{ width: `${progress.pct}%` }} />
            </div>
          </div>
        )}
        {msg && !busy && (
          <p className={`mt-2.5 text-sm font-medium ${msg.ok ? "text-[#2FA37C]" : "text-[#D98AA0]"}`}>{msg.text}</p>
        )}
      </div>
    </section>
  );
}

/* ---------------- Profile ---------------- */
/* Weekly / monthly progress from real saved activity only:
   attempts (MCQ) + vocab sessions (Memorizing), mock count apart.
   No activity = honest zero, never invented numbers. */
function ProgressPeriods() {
  const [period, setPeriod] = useState<"week" | "month">("week");
  const stats = useMemo(() => {
    const data = loadUserData();
    const dayKey = (ms: number) =>
      new Date(ms).toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
    const today = new Date(`${dayKey(Date.now())}T12:00:00`);
    const keyOf = (offset: number) => {
      const d = new Date(today); d.setDate(d.getDate() - offset);
      return d.toLocaleDateString("en-CA");
    };
    type Day = { total: number; correct: number; mocks: number };
    const byDay = new Map<string, Day>();
    const add = (ms: number, total: number, correct: number, mocks = 0) => {
      if (!Number.isFinite(ms)) return;
      const k = dayKey(ms);
      const d = byDay.get(k) ?? { total: 0, correct: 0, mocks: 0 };
      d.total += total; d.correct += correct; d.mocks += mocks;
      byDay.set(k, d);
    };
    for (const a of data.attempts) add(a.createdAt, 1, a.correct ? 1 : 0);
    for (const v of data.vocab) add(v.createdAt, v.total, v.correct);
    for (const m of data.mocks) add(m.createdAt, 0, 0, 1);
    const range = (from: number, to: number) => {
      let total = 0, correct = 0, mocks = 0, active = 0;
      for (let i = from; i <= to; i++) {
        const d = byDay.get(keyOf(i));
        if (!d) continue;
        total += d.total; correct += d.correct; mocks += d.mocks;
        if (d.total > 0 || d.mocks > 0) active++;
      }
      return { total, correct, mocks, active,
        acc: total > 0 ? Math.round((correct / total) * 100) : null };
    };
    const days7 = Array.from({ length: 7 }, (_, i) => {
      const offset = 6 - i;
      const d = new Date(today); d.setDate(d.getDate() - offset);
      return { label: ["রবি", "সোম", "মঙ্গল", "বুধ", "বৃহ", "শুক্র", "শনি"][d.getDay()],
        count: byDay.get(keyOf(offset))?.total ?? 0, today: offset === 0 };
    });
    return { week: range(0, 6), prevWeek: range(7, 13),
      month: range(0, 29), prevMonth: range(30, 59), days7 };
  }, []);
  const cur = period === "week" ? stats.week : stats.month;
  const prev = period === "week" ? stats.prevWeek : stats.prevMonth;
  const diff = cur.total - prev.total;
  const maxDay = Math.max(1, ...stats.days7.map((d) => d.count));
  return (
    <section aria-label="সাপ্তাহিক ও মাসিক অগ্রগতি" className="card p-3.5">
      <div className="flex items-center gap-2.5">
        <span aria-hidden className="icon-tile h-10 w-10 shrink-0">
          <BarChart3 size={20} className="text-[#D95D0B]" />
        </span>
        <h3 className="min-w-0 flex-1 text-[17px] font-extrabold">অগ্রগতি</h3>
        <div className="flex shrink-0 rounded-full bg-[var(--surface2)] p-1" role="tablist" aria-label="সময় বাছো">
          {([["week", "সাপ্তাহিক"], ["month", "মাসিক"]] as const).map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={period === k}
              onClick={() => setPeriod(k)}
              className={`rounded-full px-3 py-1.5 text-[13px] font-extrabold transition-colors ${period === k ? "bg-[#EA6A12] text-white" : "text-[var(--dim)]"}`}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-1 text-[13px] text-[var(--dim)]">
        {period === "week" ? "শেষ ৭ দিন" : "শেষ ৩০ দিন"} · আগের {period === "week" ? "৭" : "৩০"} দিনের তুলনায়{" "}
        <span className={`font-extrabold ${diff > 0 ? "text-[#2FA37C]" : diff < 0 ? "text-[#C46A7A]" : ""}`}>
          {diff > 0 ? `+${bn(diff)}` : bn(diff)}
        </span>
      </p>
      <div className="mt-3 grid grid-cols-4 gap-2 text-center">
        {[
          [`${bn(cur.total)}`, "প্র্যাকটিস"],
          [cur.acc === null ? "—" : `${bn(cur.acc)}%`, "সঠিক হার"],
          [`${bn(cur.active)} দিন`, "সক্রিয়"],
          [`${bn(cur.mocks)}টি`, "পরীক্ষা"],
        ].map(([value, label]) => (
          <div key={label} className="profile-stat rounded-2xl px-1 py-2.5">
            <span className="display-num block text-[16px] font-extrabold">{value}</span>
            <span className="block text-[12px] text-[var(--dim)]">{label}</span>
          </div>
        ))}
      </div>
      <div className="mt-3 flex h-[76px] items-end gap-2" aria-label="শেষ ৭ দিনের প্র্যাকটিস">
        {stats.days7.map((d, i) => (
          <div key={i} className="flex min-w-0 flex-1 flex-col items-center gap-1">
            <span className="text-[11px] font-bold text-[var(--dim)]">{d.count > 0 ? bn(d.count) : ""}</span>
            <span aria-hidden className={`w-full max-w-[26px] rounded-t-lg ${d.today ? "bg-[#EA6A12]" : "bg-[#EA6A12]/35"}`}
              style={{ height: `${Math.max(5, Math.round((d.count / maxDay) * 42))}px` }} />
            <span className={`text-[11px] font-bold ${d.today ? "text-[#D95D0B]" : "text-[var(--dim)]"}`}>{d.label}</span>
          </div>
        ))}
      </div>
      {cur.total === 0 && (
        <p className="mt-2 text-center text-[13px] text-[var(--dim)]">
          এই সময়ে প্র্যাকটিস হয়নি — শুরু করলেই এখানে হিসাব আসবে।
        </p>
      )}
    </section>
  );
}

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
  const allPracticed = d?.allPracticed ?? d?.practiced ?? 0;
  const allCorrect = d?.allPracticeCorrect ?? d?.practiceCorrect ?? 0;
  const acc = allPracticed > 0 ? Math.round((allCorrect / allPracticed) * 100) : null;
  // Guest-first: profile editing (name/photo/class/batch/bio) works without
  // login; sign-in is optional (bottom of Profile) and only adds account
  // sync at publish (Supabase Auth) — see DATA-PLAN.
  const signedIn = settings.authChoice === "google" && settings.email.trim().length > 0;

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
      setPhotoError("ছবিটা অনেক বড় (20 MB-র বেশি) — ছোট ছবি বেছে নাও।");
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
    <div className="stagger space-y-3 profile-view">

      {/* Section 1 — the user's own account, history and collections */}
      <section aria-label="আমার অ্যাকাউন্ট" className="space-y-3">
      <div className="flex items-center gap-2">
        <h1 className="section-head page-title min-w-0 flex-1"><span className="section-head-icon"><User size={17} aria-hidden /></span>Profile<span className="section-head-line" aria-hidden /></h1>
        <button type="button" onClick={() => open({ name: "settings" })} aria-label="সেটিংস খোলো"
          className="profile-settings-btn">
          <SettingsIcon size={19} aria-hidden />
        </button>
      </div>
      <section className="hero-card profile-hero profile-compact relative rounded-[22px] p-3.5">
        <div className="flex items-center gap-3 text-left">
          {/* Display only — photo/name change lives inside Edit */}
          <span className="dev-border shrink-0 rounded-full p-[2.5px] shadow-[0_10px_28px_rgba(234,106,18,0.18)]">
            {settings.photo ? (
              <img src={settings.photo} alt="তোমার প্রোফাইলের ছবি" className="h-[54px] w-[54px] rounded-full object-cover ring-2 ring-[var(--surface)]" />
            ) : (
              <span aria-hidden className="grid h-[54px] w-[54px] place-items-center rounded-full bg-[#EA6A12] text-white ring-2 ring-[var(--surface)]">
                <GraduationCap size={26} />
              </span>
            )}
          </span>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" aria-label="ছবি বেছে নাও"
            onChange={(e) => { onPhoto(e.target.files?.[0]); e.target.value = ""; }} />
          <div className="min-w-0 flex-1">
            <h2 className="profile-name flex items-center gap-1.5 text-[19px] font-extrabold leading-tight">
              <span className="truncate">{settings.name || "HSC শিক্ষার্থী"}</span>
              {signedIn && (
                <span role="img" aria-label="ভেরিফাইড অ্যাকাউন্ট" title="ভেরিফাইড"
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#D95D0B] text-white shadow-[0_4px_12px_rgba(234,106,18,0.35)]">
                  <Check size={14} strokeWidth={3.2} aria-hidden />
                </span>
              )}
            </h2>
            <p className="mt-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface2)] px-3 py-1 text-[13px] font-semibold text-[var(--dim)] ring-1 ring-[var(--border)]">
                HSC {bn(settings.batch)} ব্যাচ · {settings.classLevel} শ্রেণি
              </span>
            </p>
            {settings.bio ? (
              <p className="mt-2 text-[15px] leading-snug text-[var(--dim)]">{settings.bio}</p>
            ) : !editing ? (
              <button type="button" onClick={startEdit} className="mt-1.5 text-sm font-semibold text-[#D95D0B]">
                + ছোট্ট বায়ো যোগ করো
              </button>
            ) : null}
          </div>
          {!editing && (
            <button type="button" onClick={startEdit}
              aria-label="প্রোফাইল এডিট করো"
              className="z-10 flex shrink-0 items-center gap-1.5 self-start rounded-full bg-[var(--surface2)] px-3 py-1.5 text-[13px] font-bold text-[var(--text)] ring-1 ring-[var(--border)]">
              <Pencil size={14} aria-hidden /> এডিট
            </button>
          )}
        </div>

        {/* Quick stats chips */}
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <button type="button" onClick={() => open({ name: "streak" })}
            aria-label="স্ট্রিক ক্যালেন্ডার দেখো"
            className="profile-stat rounded-2xl px-1 py-2.5">
            <span className="display-num flex items-center justify-center gap-1 text-[16px] font-extrabold text-[#E8A04C]">
              <BurningFlame size={18} />{bn(d?.streak ?? 0)}
            </span>
            <span className="block text-[12px] text-[var(--dim)]">দিনের স্ট্রিক</span>
          </button>
          <div className="profile-stat rounded-2xl px-1 py-2.5">
            <span className="display-num flex items-center justify-center gap-1 text-[16px] font-extrabold text-[#2FA37C]">
              <Target size={17} aria-hidden />{acc === null ? "—" : `${bn(acc)}%`}
            </span>
            <span className="block text-[12px] text-[var(--dim)]">সঠিক হার</span>
          </div>
          <div className="profile-stat rounded-2xl px-1 py-2.5">
            <span className="display-num flex items-center justify-center gap-1 text-[16px] font-extrabold text-[#D95D0B]">
              <BookOpen size={17} aria-hidden />{bn(allPracticed)}
            </span>
            <span className="block text-[12px] text-[var(--dim)]">মোট প্র্যাকটিস</span>
          </div>
        </div>

        {photoError && (
          <p role="alert" className="mt-3 rounded-2xl bg-[#D65A7A]/15 px-3.5 py-2.5 text-sm font-semibold text-[#ffb3c1]">{photoError}</p>
        )}
        {editing && (
          <div className="pop-in mt-4 rounded-3xl bg-[var(--surface2)] p-3.5 ring-1 ring-[var(--border)]">
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => fileRef.current?.click()}
                aria-label="প্রোফাইলের ছবি বদলাও"
                className="flex items-center gap-2 rounded-full bg-[var(--surface)] px-3.5 py-2 text-sm font-bold ring-1 ring-[var(--border)]">
                <Camera size={15} aria-hidden /> ছবি বদলাও
              </button>
              {settings.photo && (
                <button type="button" onClick={() => updateSettings({ photo: "" })}
                  className="text-sm font-semibold text-[var(--dim)] underline">
                  ছবি সরাও
                </button>
              )}
            </div>

            <label className="mt-4 block">
              <span className="mb-1 block text-sm font-bold">নাম</span>
              <input value={nameDraft} onChange={(e) => setNameDraft(e.target.value)}
                placeholder="তোমার নাম লেখো" aria-label="তোমার নাম" maxLength={60}
                className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-[var(--text)] outline-none focus:border-[#D95D0B]" />
            </label>

            <label className="mt-3 block">
              <span className="mb-1 flex items-baseline justify-between text-sm font-bold">
                বায়ো
                <span className="text-xs font-semibold text-[var(--dim)]">{bn(bioDraft.length)}/{bn(120)}</span>
              </span>
              <textarea value={bioDraft} onChange={(e) => setBioDraft(e.target.value.slice(0, 120))}
                placeholder="নিজের সম্পর্কে এক লাইনে লেখো…" aria-label="বায়ো" rows={2} maxLength={120}
                className="w-full resize-none rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-[var(--text)] outline-none focus:border-[#D95D0B]" />
            </label>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 block text-sm font-bold">শ্রেণি</span>
                <select value={classDraft} aria-label="শ্রেণি বাছো"
                  onChange={(e) => setClassDraft(e.target.value)}
                  className="w-full rounded-2xl border border-white/15 bg-[var(--surface)] px-3.5 py-2.5 font-semibold text-[var(--text)] outline-none">
                  <option value="একাদশ">একাদশ শ্রেণি</option>
                  <option value="দ্বাদশ">দ্বাদশ শ্রেণি</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-bold">HSC ব্যাচ</span>
                <select value={batchDraft} aria-label="HSC ব্যাচ বাছো"
                  onChange={(e) => setBatchDraft(e.target.value)}
                  className="w-full rounded-2xl border border-white/15 bg-[var(--surface)] px-3.5 py-2.5 font-semibold text-[var(--text)] outline-none">
                  {["2026", "2027", "2028", "2029"].map((y) => (
                    <option key={y} value={y}>HSC {bn(y)}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mt-4 flex gap-2">
              <button type="button" onClick={saveEdit}
                className="btn-glow flex-1 rounded-2xl bg-[#EA6A12] py-3 text-[16px] font-bold text-white">
                সেভ করো
              </button>
              <button type="button" onClick={() => setEditing(false)}
                className="rounded-2xl bg-[var(--surface)] px-5 py-3 font-bold ring-1 ring-[var(--border)]">
                বাতিল
              </button>
            </div>
          </div>
        )}
      </section>

      {home.isPending && <LoadingSkeleton />}

      <section className="section-card grid grid-cols-2 gap-2" aria-label="আমার সংগ্রহ">
        {[
          {
            label: "সেভ করা প্রশ্ন", sub: d ? `${bn(d.bookmarkCount)}টি` : "বুকমার্ক",
            icon: Bookmark, color: "#D95D0B", grad: "from-[#2A2118] to-[#2A2118]", ring: "ring-[#3A3358]",
            onClick: () => open({ name: "set", title: "সেভ করা প্রশ্ন", kind: "bookmarks" }),
          },
          {
            label: "ভুলের খাতা", sub: d ? `${bn(d.allWrongCount ?? d.wrongCount)}টি ভুল` : "ভুল প্রশ্ন",
            icon: RotateCcw, color: "#D95D0B", grad: "from-[#2A2118] to-[#2A2118]", ring: "ring-[#3A3358]",
            onClick: () => open({ name: "set", title: "ভুলের খাতা", kind: "wrong" }),
          },
        ].map((row) => (
          <button key={row.label} type="button" onClick={row.onClick}
            style={{ "--tile": row.color } as CSSProperties}
            className="card profile-collection wm-card card-press relative flex h-[76px] items-center gap-2.5 overflow-hidden p-3 text-left"
>
            <row.icon aria-hidden className="space-watermark" size={76} strokeWidth={1.3} />
            <span className="icon-tile h-10 w-10 shrink-0">
              <row.icon size={22} className="text-[#D95D0B]" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-bold leading-snug">{row.label}</span>
              <span className="block text-[12px] text-[var(--dim)]">{row.sub}</span>
            </span>
          </button>
        ))}

      </section>

      </section>

      <ProgressPeriods />

      {/* One tidy list: settings, channel, developer, other app */}
      <section aria-label="আরও" className="space-y-2.5">
        <button type="button" onClick={() => open({ name: "settings" })} className="card card-press flex w-full items-center gap-3 p-3.5 text-left"><span className="icon-tile h-11 w-11 shrink-0"><SettingsIcon size={21} className="text-[#D95D0B]" aria-hidden /></span><span className="min-w-0 flex-1"><span className="block font-bold">সেটিংস</span><span className="block text-sm text-[var(--dim)]">Account, countdown, Download everything</span></span><ChevronRight className="shrink-0 text-[var(--dim)]" aria-hidden /></button>
        <a href="https://whatsapp.com/channel/0029Vb9hs0ZAInPjTiDNqH3X" target="_blank" rel="noreferrer"
          aria-label="WhatsApp চ্যানেল ফলো করো — Miskatul Miskat, অ্যাপ আপডেট পেতে"
          className="card card-press relative block overflow-hidden p-3.5">
          <span aria-hidden className="pointer-events-none absolute inset-0"
            style={{}} />
          <span className="relative flex items-center gap-3">
            <span className="icon-tile h-11 w-11 shrink-0">
              <MessageCircle size={21} className="text-[#3FA36B]" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">WhatsApp চ্যানেল</span>
              <span className="block text-sm text-[var(--dim)]">Miskatul Miskat · আপডেট পেতে ফলো করো</span>
            </span>
            <ChevronRight className="shrink-0 text-[var(--dim)]" aria-hidden />
          </span>
        </a>
        <button type="button" onClick={() => open({ name: "developer" })}
          aria-label="About Developer — Miskatul Miskat সম্পর্কে জানো"
          className="card card-press flex w-full items-center gap-3.5 p-3.5 text-left">
          <span className="dev-border shrink-0 rounded-full p-[2px]">
            <img src={developerPhoto} alt="" aria-hidden
              className="h-12 w-12 rounded-full object-cover object-[50%_18%]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[17px] font-bold">Miskatul Miskat</span>
            <span className="block text-sm text-[var(--dim)]">MCQix-এর নির্মাতা</span>
          </span>
          <ChevronRight className="shrink-0 text-[var(--dim)]" aria-hidden />
        </button>
        <div className="card flex items-center gap-3.5 p-3.5">
          <img src={studyCrackerLogo} alt="Study Cracker লোগো"
            className="h-11 w-11 shrink-0 rounded-2xl bg-white object-cover" />
          <span className="min-w-0 flex-1">
            <span className="block font-bold">Study Cracker</span>
            <span className="block text-sm text-[var(--dim)]">ফ্রি স্টাডি টাইম ট্র্যাকার</span>
          </span>
          <a href="https://miskatulmiskat.pages.dev/download/" target="_blank" rel="noreferrer"
            aria-label="Study Cracker ডাউনলোড করো"
            className="flex shrink-0 items-center gap-1.5 rounded-full bg-[#EA6A12] px-3.5 py-2 text-[13px] font-extrabold text-white">
            <Download size={15} aria-hidden /> ডাউনলোড
          </a>
        </div>
      </section>

      <p className="brand-footer" aria-label="MCQix তৈরি করেছেন Miskatul Miskat">
        <LogoMark size={22} />
        <span><b>MCQix</b> · তৈরি করেছেন <b>Miskatul Miskat</b></span>
      </p>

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
        <div className="hero-card relative overflow-hidden rounded-[28px]  text-white">
          <div className="relative aspect-[4/5] overflow-hidden sm:aspect-[16/10]">
            <img src={developerPhoto} alt="Miskatul Miskat-এর ছবি"
              className="dev-photo absolute inset-0 h-full w-full object-cover object-[50%_18%]" />
            <div aria-hidden className="absolute inset-0"
              style={{ backgroundImage: "linear-gradient(to top, rgba(9,12,30,0.94) 0%, rgba(9,12,30,0.45) 34%, transparent 58%)" }} />
            <div aria-hidden className="dev-sheen absolute inset-y-0 w-1/3"
              style={{ backgroundImage: "linear-gradient(90deg, transparent, rgba(255,255,255,0.14), transparent)" }} />
            <div className="absolute inset-x-0 bottom-0 p-4">
              <span className="dev-rise inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-[#c9d4ff] ring-1 ring-white/20 backdrop-blur-sm">
                <Sparkles size={13} className="text-[#2FA37C]" aria-hidden /> MCQix-এর নির্মাতা
              </span>
              <h2 className="dev-rise mt-2.5 text-[32px] font-extrabold leading-tight" style={{ animationDelay: "0.12s" }}>
                Miskatul Miskat
              </h2>
              <p className="dev-rise mt-1 text-[15px] font-semibold text-[#a9c6ff]" style={{ animationDelay: "0.24s" }}>
                Student | Web Developer | Designer
              </p>
            </div>
          </div>
          <p className="dev-rise relative p-4 pt-4 text-[15px] leading-relaxed text-[#c3cbec]" style={{ animationDelay: "0.32s" }}>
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
              className="card card-press dev-rise flex items-center gap-3.5 p-3.5"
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
      <section aria-label="অ্যাপ সম্পর্কে" className="card flex items-center gap-3.5 p-3.5">
        <LogoMark size={38} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">{APP_NAME}</p>
          <p className="text-sm text-[var(--dim)]">{APP_TAGLINE} · {APP_VERSION}</p>
        </div>
      </section>
    </div>
  );
}

function ProfileSectionHeading({ children }: { children: string }) {
  return (
    <h2 className="flex items-center gap-2.5 px-1 text-[15px] font-bold text-[var(--dim)]">
      <span aria-hidden className="h-4 w-1 rounded-full bg-[#EA6A12]" />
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
    bg: "rgba(234,106,18,0.17)", color: "#D95D0B", ring: "rgba(234,106,18,0.42)",
  },
  {
    label: "Facebook", sub: "ফলো করো",
    aria: "Facebook-এ Miskatul Miskat",
    href: "https://www.facebook.com/miskatulmiskatt", icon: Facebook,
    bg: "rgba(24,119,242,0.16)", color: "#C97B3D", ring: "rgba(24,119,242,0.4)",
  },
  {
    label: "Instagram", sub: "ফলো করো",
    aria: "Instagram-এ Miskatul Miskat",
    href: "https://www.instagram.com/miskat_insta", icon: Instagram,
    bg: "linear-gradient(45deg, rgba(240,148,51,0.22), rgba(220,39,67,0.22), rgba(188,24,136,0.22))",
    color: "#D65A7A", ring: "rgba(220,39,67,0.4)",
  },
  {
    label: "WhatsApp", sub: "মেসেজ দাও · সাজেশন জানাও",
    aria: "WhatsApp-এ Miskatul Miskat-কে মেসেজ দাও",
    href: "https://wa.me/8801788576615", icon: MessageCircle,
    bg: "rgba(37,211,102,0.15)", color: "#4FA36B", ring: "rgba(37,211,102,0.4)",
  },
];


/* ---------------- Account (Google + Guest only) ----------------
   Real Google login via Supabase; guest mode unlocks everything.
   No email option (user decision 2026-12-20 — do not re-add). */
function GoogleButton({ label, onNotice }: { label: string; onNotice: (m: string) => void }) {
  return (
    <button type="button"
      onClick={() => { void signInWithGoogle().then((r) => { if (!r.ok) onNotice(r.message); }); }}
      className="flex w-full items-center justify-center gap-3 rounded-2xl bg-white py-3.5 text-[17px] font-bold text-[#1f1f1f] shadow-md">
      <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden>
        <path fill="#E8A04C" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/>
        <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
        <path fill="#4FA36B" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
        <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/>
      </svg>
      {label}
    </button>
  );
}

function AuthGate({ updateSettings }: {
  updateSettings: (patch: Partial<Settings>) => void;
}) {
  const [notice, setNotice] = useState<string | null>(null);
  const [step, setStep] = useState<"welcome" | "guest">("welcome");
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
  const saveGuest = () => {
    const name = guestName.trim();
    updateSettings({
      authChoice: "guest",
      ...(name ? { name } : {}),
      ...(guestPhoto ? { photo: guestPhoto } : {}),
    });
  };
  return (
    <div role="dialog" aria-modal="true" aria-label="Welcome"
      className="fixed inset-0 z-50 overflow-y-auto bg-[var(--bg)]">
      <div className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center px-5 py-10 pt-safe pb-safe">
        {step === "welcome" ? (
        <div className="stagger space-y-5">
          <section className="hero-card rounded-[20px] p-4 text-center text-white">
            <div className="flex justify-center"><LogoMark size={56} /></div>
            <h1 className="mt-3 text-[24px] font-extrabold leading-tight">Welcome</h1>
            <p className="mt-1 text-sm font-bold tracking-wide text-[#FBE3CC]">MCQix – HSC Prep App · {APP_TAGLINE}</p>
          </section>
          <button type="button" onClick={() => setStep("guest")}
            className="btn-glow w-full rounded-2xl bg-[#EA6A12] py-3 text-[16px] font-extrabold text-white">
            Start now
          </button>
        </div>
        ) : (
        <div className="stagger space-y-5">
          <section className="hero-card rounded-[20px] p-4 text-center text-white">
            <div className="flex justify-center">
              <button type="button" onClick={() => guestFileRef.current?.click()}
                aria-label="প্রোফাইল ছবি দাও"
                className="relative shrink-0 rounded-full">
                {guestPhoto ? (
                  <img src={guestPhoto} alt="তোমার প্রোফাইল ছবি" className="h-24 w-24 rounded-full object-cover ring-2 ring-white/30" />
                ) : (
                  <span aria-hidden className="grid h-[72px] w-[72px] place-items-center rounded-full bg-[#EA6A12] text-white ring-2 ring-white/20">
                    <GraduationCap size={34} />
                  </span>
                )}
                <span aria-hidden className="absolute -bottom-1 -right-1 grid h-8 w-8 place-items-center rounded-full bg-[#E8A04C] text-[#431407] ring-2 ring-[#2A2118]">
                  <Camera size={15} />
                </span>
              </button>
              <input ref={guestFileRef} type="file" accept="image/*" className="hidden" aria-label="ছবি বেছে নাও"
                onChange={(e) => { onGuestPhoto(e.target.files?.[0]); e.target.value = ""; }} />
            </div>
            <h1 className="mt-2.5 text-[20px] font-extrabold leading-tight">প্রোফাইল সাজাও</h1>
          </section>
          <form onSubmit={(e) => { e.preventDefault(); saveGuest(); }} className="space-y-3">
            <label className="sr-only" htmlFor="guest-name">তোমার নাম</label>
            <div className="relative">
              <User size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]" aria-hidden />
              <input id="guest-name" type="text" autoComplete="name" maxLength={60}
                value={guestName} onChange={(e) => setGuestName(e.target.value)}
                placeholder="তোমার নাম লেখো (ঐচ্ছিক)"
                className="field w-full rounded-2xl py-3.5 pl-11 pr-3 outline-none" />
            </div>
            {notice && (
              <p role="status" className="card pop-in p-3.5 text-sm leading-relaxed text-[var(--dim)]">{notice}</p>
            )}
            <button type="submit" className="btn-glow w-full rounded-2xl bg-[#EA6A12] py-3.5 text-[17px] font-bold text-white">
              শুরু করো
            </button>
            <button type="button" onClick={saveGuest}
              className="w-full py-2 text-sm font-bold text-[var(--dim)]">
              Skip
            </button>
          </form>
        </div>
        )}
      </div>
    </div>
  );
}

function AccountView({ back, settings, updateSettings }: {
  back: () => void; settings: Settings; updateSettings: (patch: Partial<Settings>) => void;
}) {
  const [notice, setNotice] = useState<string | null>(null);
  const signedIn = settings.authChoice === "google" && settings.email.trim().length > 0;
  return (
    <div className="stagger space-y-5">
      <div className="flex items-center gap-2">
        <button type="button" onClick={back} aria-label="ফিরে যাও" className="card card-press grid h-10 w-10 shrink-0 place-items-center rounded-full">
          <ChevronLeft aria-hidden />
        </button>
        <h1 className="text-[19px] font-extrabold">Account</h1>
      </div>
      {signedIn ? (
        <>
          <section className="hero-card rounded-[20px] p-4 text-center text-white">
            {settings.photo ? (
              <img src={settings.photo} alt="তোমার প্রোফাইলের ছবি" className="mx-auto h-20 w-20 rounded-full object-cover ring-2 ring-white/30" />
            ) : (
              <div className="flex justify-center"><LogoMark size={56} /></div>
            )}
            <h2 className="mt-2.5 text-[20px] font-extrabold">{settings.googleName || settings.name || "MCQix শিক্ষার্থী"}</h2>
            <p className="mt-1 text-sm font-semibold text-[#FBE3CC]">You signed in with Gmail</p>
            <p className="mt-2 inline-block max-w-full truncate rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-[#FBE3CC]">
              {settings.email}
            </p>
          </section>
          {notice && <p role="status" className="card pop-in p-3.5 text-sm text-[var(--dim)]">{notice}</p>}
          <button type="button"
            onClick={() => {
              void signOutGoogle().finally(() => {
                updateSettings({ email: "", googleName: "", authChoice: "guest" });
                setNotice("Sign out হয়েছে — গেস্ট মোডে সব ফিচার চলবে।");
              });
            }}
            className="card card-press w-full py-3.5 text-[17px] font-bold text-[#D98AA0]">
            Sign out
          </button>
        </>
      ) : (
        <>
          <section className="hero-card rounded-[20px] p-4 text-center text-white">
            <div className="flex justify-center"><LogoMark size={56} /></div>
            <h2 className="mt-2.5 text-[20px] font-extrabold">You are a guest, please sign up</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#C9CEDE]">
              Google দিয়ে sign up করলে তোমার নাম আর ছবি Profile-এ অটো-সেট হয়ে যাবে। গেস্ট মোডেও সব ফিচার চলবে।
            </p>
          </section>
          <GoogleButton label="Sign up with Google" onNotice={setNotice} />
          {notice && <p role="status" className="card pop-in p-3.5 text-sm leading-relaxed text-[var(--dim)]">{notice}</p>}
          <button type="button" onClick={back}
            className="card card-press w-full py-3.5 text-[17px] font-bold">
            গেস্ট হিসেবে চালু করুন
          </button>
        </>
      )}
    </div>
  );
}

/* ---------------- Settings ----------------
   Order (user, 2026-12-22): ডার্ক মোড → পরীক্ষার কাউন্টডাউন (click =
   live preview) → Download for Offline → ছোট ডেটা রিসেট → Account
   (highlighted, last) → plain text version. No About section, no
   reminder option. Icon + label + subtext show what is inside. */
function SettingsView({ back, settings, updateSettings, open }: {
  back: () => void;
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  open: (v: View) => void;
}) {
  const queryClient = useQueryClient();
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetMsg, setResetMsg] = useState<string | null>(null);
  const [countdownOpen, setCountdownOpen] = useState(false);
  const [examNameDraft, setExamNameDraft] = useState(settings.examName);
  const [examDateDraft, setExamDateDraft] = useState(settings.examDate);
  const signedIn = settings.authChoice === "google" && settings.email.trim().length > 0;

  const reset = useMutation({
    mutationFn: () => api.resetProgress({}),
    onSuccess: async () => {
      const keys = [
        "ict-kaj-outbox", "ict-kaj-last-mock", "ict-kaj-vocab-progress",
        "mcqix-exam-seen", "ict-kaj-book-page", "ict-kaj-book-marks",
        "ict-kaj-book-highlights", "ict-kaj-notifications-read", "ict-kaj-play-tasks",
      ];
      for (const k of keys) { try { localStorage.removeItem(k); } catch { /* ignore */ } }
      try {
        for (const k of Object.keys(localStorage)) {
          if (k.startsWith("ict-kaj-qbank") || k.startsWith("ict-kaj-vocab") || k.startsWith("ict-kaj-memorizing-rotation") || k.startsWith("ict-kaj-notifications-cache")) {
            localStorage.removeItem(k);
          }
        }
      } catch { /* ignore */ }
      await idbSet("home", null);
      await idbSet("wrong", []);
      await idbSet("bookmarks", []);
      await idbSet("revision", null);
      await idbSet("progress-insights", null);
      window.dispatchEvent(new Event("vocab-progress-changed"));
      setConfirmReset(false);
      setResetMsg("সব ডেটা মুছে ফেলা হয়েছে।");
      void queryClient.invalidateQueries();
    },
    onError: () => setResetMsg("মুছতে পারিনি — আবার চেষ্টা করো।"),
  });

  const rowIcon = (bg: string, node: ReactNode) => (
    <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl" style={{ background: bg }}>
      {node}
    </span>
  );

  return (
    <div className="stagger space-y-3 settings-view">
      <div className="settings-top flex items-center gap-2.5">
        <button type="button" onClick={back} aria-label="পেছনে যাও" className="card card-press grid h-10 w-10 shrink-0 place-items-center rounded-full">
          <ChevronLeft aria-hidden />
        </button>
        <span aria-hidden className="header-logo grid shrink-0 place-items-center"><LogoMark size={32} /></span>
        <div className="min-w-0">
          <h1 className="text-[20px] font-extrabold leading-tight">সেটিংস</h1>
          <p className="text-[13px] text-[var(--dim)]">থিম, পরীক্ষা, অফলাইন আর অ্যাকাউন্ট</p>
        </div>
      </div>

      <h2 className="section-head"><span aria-hidden className="section-head-icon exam-head-icon"><Moon size={17} /></span>দেখতে কেমন<span aria-hidden className="section-head-line" /></h2>

      {/* ডার্ক মোড */}
      <section className="card flex items-center gap-3 p-3.5" aria-label="ডার্ক মোড">
        {rowIcon("rgba(234,106,18,0.18)", settings.theme === "dark"
          ? <Moon size={21} className="text-[#D95D0B]" aria-hidden />
          : <Sun size={21} className="text-[#E8A04C]" aria-hidden />)}
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] font-bold">ডার্ক মোড</span>
          <span className="block text-sm text-[var(--dim)]">{settings.theme === "dark" ? "চালু আছে · অন্ধকার থিম" : "বন্ধ আছে · হালকা থিম"}</span>
        </span>
        <button type="button" role="switch" aria-checked={settings.theme === "dark"}
          aria-label="ডার্ক মোড চালু/বন্ধ"
          onClick={() => updateSettings({ theme: settings.theme === "dark" ? "light" : "dark" })}
          className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${settings.theme === "dark" ? "bg-[#2FA37C]" : "bg-[var(--surface2)]"}`}>
          <span aria-hidden className={`absolute top-1 h-6 w-6 rounded-full bg-white transition-all ${settings.theme === "dark" ? "left-7" : "left-1"}`} />
        </button>
      </section>

      <h2 className="section-head"><span aria-hidden className="section-head-icon subject-head-icon"><Timer size={17} /></span>পড়াশোনা<span aria-hidden className="section-head-line" /></h2>
      {/* পরীক্ষার কাউন্টডাউন — click করলে live preview */}
      <section className="card overflow-hidden" aria-label="পরীক্ষার কাউন্টডাউন">
        <button type="button" aria-expanded={countdownOpen}
          aria-label={`পরীক্ষার কাউন্টডাউন — ${settings.examName}, ${bn(daysToExam(settings.examDate))} দিন বাকি`}
          onClick={() => { setExamNameDraft(settings.examName); setExamDateDraft(settings.examDate); setCountdownOpen((o) => !o); }}
          className="flex w-full items-center gap-3 p-3.5 text-left">
          {rowIcon("rgba(234,106,18,0.16)", <Timer size={21} className="text-[#D95D0B]" aria-hidden />)}
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] font-bold">পরীক্ষার কাউন্টডাউন</span>
            <span className="block truncate text-sm text-[var(--dim)]">
              {settings.examName} · {bn(daysToExam(settings.examDate))} দিন বাকি · {formatBnDate(settings.examDate)}
            </span>
          </span>
          <ChevronDown size={19} aria-hidden className={`shrink-0 text-[var(--dim)] transition-transform ${countdownOpen ? "rotate-180" : ""}`} />
        </button>
        {countdownOpen && (
          <div className="space-y-3 border-t border-[var(--card-border)] p-3.5">
            <div className="hero-card rounded-[20px] p-3.5 text-white" aria-label="কাউন্টডাউন প্রিভিউ">
              <CountdownFace examName={examNameDraft.trim() || "পরীক্ষা"} examDate={examDateDraft || settings.examDate} />
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateSettings({ examName: examNameDraft.trim() || "পরীক্ষা", examDate: examDateDraft || settings.examDate });
                setCountdownOpen(false);
              }}
              className="space-y-2">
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
              <div className="flex gap-2">
                <button type="submit" className="btn-glow flex-1 rounded-xl bg-[#EA6A12] py-2.5 font-bold text-white">সেভ করো</button>
                <button type="button" onClick={() => setCountdownOpen(false)} className="card card-press flex-1 rounded-xl py-2.5 font-bold">বাতিল</button>
              </div>
            </form>
          </div>
        )}
      </section>

      <h2 className="section-head"><span aria-hidden className="section-head-icon play-head-icon"><Download size={17} /></span>অফলাইন<span aria-hidden className="section-head-line" /></h2>
      <OfflineDownloadCard />

      <h2 className="section-head"><span aria-hidden className="section-head-icon"><Database size={17} /></span>ডেটা<span aria-hidden className="section-head-line" /></h2>
      {/* ছোট ডেটা রিসেট */}
      <section className="card p-3.5" aria-label="ডেটা রিসেট">
        <div className="flex items-center gap-3">
          {rowIcon("rgba(255,92,122,0.14)", <Trash2 size={20} className="text-[#D98AA0]" aria-hidden />)}
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] font-bold">ডেটা রিসেট</span>
            <span className="block text-sm text-[var(--dim)]">প্র্যাকটিস, স্ট্রিক, Memorizing, বইয়ের দাগ — সব মুছে যাবে</span>
          </span>
          {!confirmReset && (
            <button type="button" onClick={() => setConfirmReset(true)}
              className="shrink-0 rounded-full border border-[#D65A7A]/60 px-3.5 py-1.5 text-sm font-bold text-[#D98AA0]">
              মুছো
            </button>
          )}
        </div>
        {resetMsg && <p className="mt-2 text-sm font-medium">{resetMsg}</p>}
        {confirmReset && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={reset.isPending} onClick={() => reset.mutate()}
              className="rounded-full bg-[#D65A7A] px-4 py-2.5 font-bold text-white disabled:opacity-60">
              {reset.isPending ? "মুছছি…" : "হ্যাঁ, নিশ্চিত মুছো"}
            </button>
            <button type="button" onClick={() => setConfirmReset(false)}
              className="card card-press rounded-full px-4 py-2.5 font-bold">
              বাতিল
            </button>
          </div>
        )}
      </section>

      <h2 className="section-head"><span aria-hidden className="section-head-icon exam-head-icon"><User size={17} /></span>অ্যাকাউন্ট<span aria-hidden className="section-head-line" /></h2>
      {/* Account — highlighted, সবার শেষে */}
      <button type="button" onClick={() => open({ name: "account" })}
        aria-label={signedIn ? `Account — ${settings.googleName || settings.name}` : "Account — You are a guest, sign up করো"}
        className="card-press relative flex w-full items-center gap-3 overflow-hidden rounded-[24px] p-3.5 text-left ring-1 ring-[#EA6A12]/60"
        style={{ backgroundImage: "linear-gradient(120deg, rgba(234,106,18,0.28), rgba(234,106,18,0.16) 60%, transparent)", boxShadow: "0 10px 28px rgba(234,106,18,0.28)" }}>
        <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#EA6A12] text-white">
          <User size={21} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] font-extrabold">Account</span>
          <span className="block truncate text-sm text-[var(--dim)]">
            {signedIn ? `You signed in with Gmail · ${settings.googleName || settings.name}` : "You are a guest — sign up করো"}
          </span>
        </span>
        {!signedIn && (
          <span aria-hidden className="shrink-0 rounded-full bg-[#EA6A12] px-3 py-1.5 text-[13px] font-extrabold text-white">Sign up</span>
        )}
        <ChevronRight className="shrink-0 text-[var(--dim)]" aria-hidden />
      </button>

      <p className="pt-1 text-center text-[13px] font-semibold text-[var(--dim)]">MCQix {APP_VERSION}</p>
    </div>
  );
}
