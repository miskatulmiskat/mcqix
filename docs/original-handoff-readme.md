# MCQix – HSC Prep App — Source + Data Handoff Package

**Tagline:** Learn & Practice
**Owner / Developer:** Miskatul Miskat
**Purpose of this package:** complete source code + data of the MCQix app, handed
over for GitHub + Cloudflare deployment by the owner's other Muse (Kavi).

> ## ⚠️ Owner instruction — read first
> **Do NOT start building/deploying until the owner (Miskatul Miskat) gives
> explicit permission.** First review this package, report what you received
> and your deploy plan, and wait for his go-ahead.
> He also asked: using his connected Canva, design/improve a best-level logo
> matching the app theme (deep navy, violet→cyan gradient, Q ring + mint
> check — see `assets/logo.svg` for the current mark), show it to him, and
> only use it after his approval.
> The app contains his personal branding (photo, social links) — keep it
> exactly as specified below; links stay hidden behind icon/label rows,
> never printed as raw URLs/numbers in the UI.

---

## 1. What the app is

A Bengali HSC ICT preparation app (phone-first, dark deep-navy theme, light
theme also supported). Four bottom tabs: **Home, Exam, Playground, Profile**,
plus a full-screen marked-book reader.

### Home
- Header: MCQix logo, 🔥 streak, notification bell (welcome notification for now)
- Streak calendar, customizable exam countdown (default target: 5 Jan 2027)
- Daily challenge (10 questions, same set for everyone that day, Asia/Dhaka)
- Question bank entry (year → board / college / chapter), recurring
  (বারবার আসা) questions, chapters with progress + weak badges
- Syllabus % finished / remaining at the bottom
- No saved/history or আজকের রিভিশন on Home (revision lives in ভুলের খাতা)

### Exam (declared complete by owner — do not redesign without asking)
- Only **Mock Test** and **Quick Test**; full-page setup, start button pinned
  at the bottom; results/history live only in Profile; **no negative marking**
- **No chapter is pre-selected** in either mode. The user picks chapters one
  by one (big rows, right-side tick, multi-select obvious at a glance);
  "সব অধ্যায়" is an explicit choice for the whole book. Starting with none
  selected shows "অনুগ্রহ করে অধ্যায় সিলেক্ট করুন" and opens the chapter list —
  never auto-start from the whole book.
- Mock: timed (auto 1 minute/question, default 30 questions), one scrolling
  question page (board-sheet style), sticky timer/answered/submit bar, flag
  per question, leave-confirm dialog. No chapter/source tags during the exam;
  they appear on the answer sheet after submit, with chapter breakdown and
  review filters.
- Quick: untimed, 10/20/30 questions (default 20), one question per screen,
  instant answer + explanation.
- Question types (Mock): মিশ্র / বোর্ড প্রশ্ন / কলেজভিত্তিক / বারবার আসা প্রশ্ন /
  বই থেকে বিশ্লেষণ (weighted pick: recurring + board + recent years favoured).
- Selected states are calm — clear but not glaring/over-lit (owner feedback).

### Question bank
- **1,542 verified HSC ICT MCQs** with answers + Bengali explanations
  (see §4 for the breakdown). Browse by year → board, by college, or by
  chapter (newest year first); text search; practice cards with
  bookmark (সেভ করা প্রশ্ন), source chips, defective badge, AI explain button.
- Recurring questions grouped across boards/colleges, strict frequency order
  (×4, then ×3, ×2), with every source listed.

### Playground (owner declined further upgrades — keep as-is)
- HTML runner (live preview), logic-gate simulator (AND/OR/NOT/NAND/NOR/XOR/
  XNOR), C runner (safe in-browser interpreter subset, `client/src/cRunner.ts`,
  no server code execution).
- HTML and C demos carry the owner's name "Miskatul Miskat" (owner request).

### Book (দাগানো বই)
- The owner's marked ICT book bundled in-app: **520 page images**
  (`client/src/assets/book/p001.webp` … `p520.webp`, 820px-wide WebP,
  ~46 MB total, lazy-loaded per page — not in the initial download).
- Full-screen reader: continuous vertical scroll, pinch/double-tap zoom + pan,
  swipe, slider, go-to-page, thumbnail grid, bookmarks, night mode,
  4-colour highlights that save (localStorage), last page restored.
  Pages 2 and 154 were sideways in the source scan and are already rotated
  upright (`BOOK_LANDSCAPE_PAGES` in `client/src/bookPages.ts`).

### Profile (personal branding — 3 sections)
1. **আমার অ্যাকাউন্ট** — profile (guest can edit incl. photo/bio; camera/name
   change only inside Edit), stats (streak/XP/accuracy, totals), সেভ করা প্রশ্ন,
   ভুলের খাতা (আজকের রিভিশন inside it, spaced repetition 1/3/7 days),
   টেস্টের ইতিহাস (compact row → own page), small optional sign-in
   (guest mode must always keep working), settings.
   Verified blue tick beside the name when Gmail/email is connected.
2. **আপডেট ও ডাউনলোড** — WhatsApp channel follow card + single
   "Download for Offline" (tap → confirmation → downloads everything incl. book).
3. **About Developer** — compact row (photo + name) → full-screen animated
   biography page: profile pic first, name, "Student | Web Developer |
   Designer", bio, then section-by-section Website / Facebook / Instagram /
   WhatsApp rows (links hidden), MCQix info once at the end.
- Directly below About Developer on Profile: **Study Cracker** card
  ("Track your study", owner's real logo `study-cracker-logo.jpg`) with
  download button.
- Tab bar hidden inside the book reader and during exams.

### Login / guest gate (important behaviour)
- **No automatic guest mode.** A new user first sees a welcome login page;
  until they choose login **or** guest, **no feature is clickable**
  (exam/playground/book/profile all locked).
- Login page: Google login, email login, and clearly written below:
  OTP/login trouble or not wanting to log in → tap **"গেস্ট মোডে চালাবো"**;
  guest mode unlocks **every** feature (stated plainly, no extra text).
- Guest step asks name + profile picture, but **both are optional** —
  "নাম/ছবি ছাড়াই শুরু করো" also unlocks everything.
- The choice is remembered (`settings.authChoice`); returning users and
  existing profiles never see the gate again. Guests can log in later from
  Profile. Profile Edit appears only after the choice.
- Current state: Google button honestly says "শীঘ্রই আসছে" (coming soon);
  email is saved on-device only. **Real auth is a publish-time task (§6).**

### Design rules (owner-set, keep them)
- No extra or repeated explanatory text anywhere — clean sections, small
  labels, each thing in one place only (how-to-use will be explained by
  video, not in the app).
- Clean thin font: Hind Siliguri, light weights (semibold only for headings).
  Bengali digits render in Noto Sans Bengali (Hind Siliguri's ১ is unreadable)
  via a Google Fonts `text=` subset — see `client/index.html`.
- Deep-navy ambient canvas, glass surfaces, violet→cyan brand gradient
  (`client/src/theme.css` holds the whole design system + light theme).
- Selected states: obvious but calm, never glaring.
- Personal links hidden behind icons/labels; raw URL/number never shown.

---

## 2. Package contents

```
mcqix/
├── README.md                  ← this file
├── MANIFEST.txt               ← file inventory + verified counts + checksums
├── package.json               ← ORIGINAL (Muse Space) deps — see §5, not portable as-is
├── space.json                 ← Muse Space metadata (name/slug/entry)
├── bunfig.toml, tsconfig.base.json
├── icon.webp                  ← MCQix app icon
├── assets/
│   ├── logo.svg / favicon.svg ← MCQix logo (Q ring + mint check, violet→cyan)
│   ├── developer.jpg          ← owner's photo (About Developer)
│   └── study-cracker-logo.jpg ← Study Cracker real logo
├── client/
│   ├── index.html             ← splash, favicon, async font loading, meta/PWA tags
│   ├── build.mjs              ← Muse SDK client bundler (replace at port, §5)
│   ├── tsconfig.json
│   └── src/
│       ├── App.tsx            ← entire UI (~4,300 lines, all views)
│       ├── api.ts             ← typed RPC client (Muse SDK — replace at port)
│       ├── offline.ts         ← IndexedDB bank cache + localStorage outbox sync
│       ├── bookPages.ts       ← 520 book page imports (lazy)
│       ├── cRunner.ts         ← in-browser C interpreter subset
│       ├── theme.css          ← design system (Tailwind v4 + tokens, dark/light)
│       ├── main.tsx, globals.d.ts
│       └── assets/
│           ├── developer.jpg, study-cracker-logo.jpg
│           └── book/p001.webp … p520.webp   ← 520 marked-book pages (~46 MB)
├── server/
│   ├── tsconfig.json
│   └── src/
│       ├── actions.ts         ← all server actions (see §3)
│       ├── schema.ts          ← Drizzle schema (SQLite)
│       ├── json.d.ts
│       └── data/questions.json ← ★ THE 1,542 MCQ BANK (see §4)
├── drizzle/                   ← SQLite migrations 0001–0005 + meta/_journal.json
├── deploy/                    ← EXAMPLES to adapt (not wired up):
│   ├── package.json.example   ← Vite-based portable deps
│   ├── vite.config.ts.example
│   ├── manifest.webmanifest.example
│   ├── supabase-schema.sql.example
│   └── _redirects.example     ← SPA fallback for Cloudflare Pages
├── .env.example               ← Supabase env placeholders (no real secrets)
├── .gitignore
└── docs/
    ├── DATA-PLAN.md           ← full build history, decisions, provenance
    └── MUSE-SPACE-AGENTS.md  ← original Muse Space build notes
```

**Excluded on purpose:** `node_modules`, build output/caches, audits,
the live `app.db` (owner's personal progress: attempts/bookmarks/mock
results/review queue), and any secrets/credentials (there are none in the
source; `.env.example` contains placeholders only). `bun.lock` was also
excluded — it pins Muse-local `file:` paths and is useless outside Muse.

A second, smaller zip (`mcqix-source-no-book.zip`) is identical except the
520 book pages are omitted — handy for email (Gmail caps attachments at
25 MB; the full zip with the book is ~46 MB and will NOT attach — send it
via Google Drive link instead).

---

## 3. Architecture today (Muse Space runtime)

- **Client:** React 19 + TypeScript + Tailwind CSS v4, TanStack Query,
  lucide-react icons, Recharts. Single-page app; `App.tsx` holds all views.
- **Server:** typed actions in `server/src/actions.ts` via
  `@hatch/space-sdk` (`defineAction`, Zod request/response schemas).
  The client calls them through `client/src/api.ts` (`createActionClient`,
  POSTs `{action, args}` to `./actions`).
- **Database:** SQLite via Drizzle (`server/src/schema.ts`,
  migrations in `drizzle/`). Tables: `questions` (seeded from
  `questions.json`, idempotent — `ensureSeeded`), `attempts`, `bookmarks`,
  `mock_results`, `review_items` (spaced-repetition queue).
  A `subject` column already exists on questions (`"ict"` today) so Bangla/
  English can be added later by seeding more rows; actions accept a
  `subject` argument defaulting to `"ict"`.
- **AI explain:** `explainWithAI` uses Muse's `ctx.inference.complete`
  (Bengali explanation + memory trick). Needs a replacement at port (§5).
- **Offline (current):** question bank cached in IndexedDB after first online
  open / "Download for Offline"; attempts/bookmarks/mock results queue in a
  localStorage outbox (`client/src/offline.ts`) and sync when back online.
  Settings/profile/book highlights live in localStorage under `ict-kaj-*`
  keys (kept from the app's original name so saved progress survives —
  do not rename casually). **No service worker yet** (couldn't run inside
  the Muse iframe) — add one at publish (§6).
- **Spaced repetition:** wrong answer → review next day (stage 0); correct
  recall advances +3 days (stage 1), +7 days (stage 2), then mastered
  (removed). Wrong again resets to stage 0.

### Server actions (`server/src/actions.ts`)
| Action | What it does |
|---|---|
| `seedQuestions` | Seeds the 1,542-question bank into DB (idempotent) |
| `getHome` | Bank totals, per-chapter counts, practice stats, streak, revision due, recent mocks |
| `getBankIndex` | Year→board sets, college sets, chapter counts |
| `getQuestions` | Board set / college / chapter list (newest first) / text search |
| `getExamQuestions` | Shuffled non-defective set: all/chapter(s)/board/college/important/set/daily/analysis |
| `recordAttempt` | Records one practice answer + schedules review |
| `saveMockResult` | Saves a finished mock/quick result to history |
| `toggleBookmark` / `setBookmark` / `listBookmarks` | সেভ করা প্রশ্ন |
| `getWrongList` | ভুলের খাতা (last answered wrong) |
| `getRevisionQuestions` | Due spaced-repetition questions |
| `explainWithAI` | Bengali AI explanation (Muse inference — replace) |
| `resetProgress` | Clears attempts/bookmarks/mocks/review (bank stays) |

---

## 4. Question bank data (`server/src/data/questions.json`)

Verified count: **1,542 questions** — board **1,142** + college **400**
(11 colleges). Every item has 4 options, a correct answer index, and a
Bengali explanation.

- Years: 2017: 211 · 2018: 44 · 2019: 146 · 2023: 322 · 2024: 253 ·
  2025: 334 · 2026: 232 (2022 had no ICT exam)
- Chapters: 1: 283 · 2: 314 · 3: 325 · 4: 252 · 5: 269 · 6: 99
- Boards: ঢাকা, রাজশাহী, কুমিল্লা, চট্টগ্রাম, যশোর, সিলেট, বরিশাল, দিনাজপুর,
  ময়মনসিংহ, মাদ্রাসা, সকল বোর্ড (অভিন্ন)
- **101 defective questions** are flagged (`defective: true`): shown badged
  in practice, **excluded from all scored exams/mocks** — keep that rule.
- `occ` = how many boards/colleges the question recurred in (drives the
  বারবার আসা / important ordering).

Item shape:
```json
{
  "id": 1, "kind": "board | college", "source": "ঢাকা বোর্ড",
  "year": 2025, "qno": 1, "chapter": 1,
  "question": "…", "options": ["…","…","…","…"],
  "answer": 0, "explanation": "…",
  "defective": false, "occ": 1, "label": "ঢাকা বোর্ড ২০২৫"
}
```

Provenance: collected and answer-verified from public sources at the
owner's request (board papers 2017–2019, 2023–2026 + 400 college test
questions). Known gap: 2023 is partial, especially Dinajpur and Madrasa
boards. Full history in `docs/DATA-PLAN.md`. Do not invent questions.

---

## 5. Porting off Muse (what must change)

The UI, data, book assets and design system port as-is. The Muse-specific
glue does not:

1. **`package.json`** — `@hatch/space-sdk` and `lucide-react` are pinned to
   Muse-local `file:` tarballs. Use `deploy/package.json.example`
   (Vite + React + TS + Tailwind v4; lucide-react from npm) and
   `deploy/vite.config.ts.example`. `client/build.mjs` (SDK bundler) is
   replaced by Vite; `client/index.html` needs the usual Vite entry script
   adjustment (`/src/main.tsx`) — keep the splash, favicon and async font
   links exactly as they are.
2. **`client/src/api.ts`** — `createActionClient` is Muse-only. Replace
   with your transport while keeping the same call signatures
   (`api.getHome({...})`, etc.) so `App.tsx`/`offline.ts` barely change.
   Options, in order of least work:
   - **Client-only + Supabase:** bundle `questions.json` with the client
     (it's ~1 MB; the offline cache already works this way), reimplement
     the read actions (`getHome`, `getBankIndex`, `getQuestions`,
     `getExamQuestions`, …) as pure functions over the JSON — the logic in
     `actions.ts` ports directly — and store per-user data
     (attempts/bookmarks/mocks/review) in Supabase (logged-in) +
     localStorage/IndexedDB (guest), reusing the existing outbox sync.
   - **Cloudflare Pages Functions / Workers + D1:** keep `actions.ts`
     logic server-side; D1 is SQLite so `schema.ts` + `drizzle/` migrations
     carry over with minimal change. One Function route dispatching
     `{action, args}` mirrors the current RPC shape.
3. **`explainWithAI`** — Muse inference won't exist. Either call an LLM
   API from a server function (key server-side only, never in the client
   bundle) with the same Bengali prompt, or hide the button until wired.
   Offline it already falls back gracefully in Bengali.
4. **`ctx.invalidateQueries()`** calls — drop them; TanStack Query
   invalidation already happens client-side.
5. **Fonts** load from Google Fonts (async, non-blocking). Optionally
   self-host Hind Siliguri + the Noto Sans Bengali digit subset for full
   offline/PWA reliability.

Suggested repo layout after port: keep `client/src` as `src/`, move
`questions.json` to `src/data/` (client-only route) or keep `server/`
(Functions route), book pages under `public/book/` or imported assets
(lazy per page either way — never bundle all 520 into the initial JS).

---

## 6. Publish checklist (GitHub → Cloudflare Pages)

> Reminder: only after the owner's permission.

1. **GitHub:** create repo, push source. The 520 book pages are ~46 MB of
   binaries (largest file ~141 KB — fine for GitHub, no LFS strictly
   needed; consider Git LFS or Cloudflare R2 if the repo gets heavy).
   `.gitignore` is included; never commit real `.env` files.
2. **Cloudflare Pages:** connect the repo. Build command `npm run build`
   (Vite), output `dist`. Add SPA fallback (`deploy/_redirects.example` →
   `public/_redirects`). Book pages: 520 files, each ≪ 25 MiB Pages limit —
   fine. Set long cache headers for `/book/*` / hashed assets.
   Alternative for the book: host pages on **Cloudflare R2** and point
   `bookPages.ts` at the R2 URLs — keeps the Pages deploy small and lets
   the service worker runtime-cache pages on demand.
3. **PWA (installable + true offline):** add
   `deploy/manifest.webmanifest.example` (adapt icons: export
   `assets/logo.svg` to 192/512 PNG + maskable) and a service worker
   (e.g. `vite-plugin-pwa`/Workbox): precache app shell + `questions.json`,
   runtime-cache book pages (CacheFirst) so "Download for Offline" becomes
   a real full download. Meta tags (theme-color, mobile-web-app-capable,
   apple-touch title) are already in `index.html`.
4. **Supabase Auth (real login):** Google OAuth + email OTP/magic link.
   Bind the existing gate to the real session: login **or** guest choice
   still required before any feature unlocks; guest keeps working fully
   (local data), logging in syncs to Supabase and shows the verified tick.
   Starter schema + RLS sketch: `deploy/supabase-schema.sql.example`
   (`profiles`, `attempts`, `bookmarks`, `mock_results`, `review_items`).
   Env vars: see `.env.example` (`VITE_SUPABASE_URL`,
   `VITE_SUPABASE_ANON_KEY` — anon key is public by design, RLS protects
   the data; service-role key must never ship to the client).
5. **Leaderboard:** removed for now by owner decision; XP data/formulas are
   kept (correct×10 + tests×25 + streak×5). Restore only if he asks,
   backed by Supabase `profiles`/`scores` — never invent rival users.
6. **Verify on a real phone** before announcing: pinch zoom in the book,
   offline download + airplane-mode practice/exam, guest gate, chapter
   select prompt, mock timer, install prompt.

---

## 7. Owner's public links (already wired in the UI — keep hidden behind rows)

- Website: https://miskatulmiskat.pages.dev/
- Apps download page (Study Cracker card): https://miskatulmiskat.pages.dev/download/
- Facebook: https://www.facebook.com/miskatulmiskatt
- Instagram: https://www.instagram.com/miskat_insta
- WhatsApp: https://wa.me/8801788576615
- WhatsApp channel (updates): https://whatsapp.com/channel/0029Vb9hs0ZAInPjTiDNqH3X
- Study Cracker (reference only, not linked in-app): https://studycracker.netlify.app/

App identity: **MCQix – HSC Prep App**, tagline **Learn & Practice**
(owner-finalized 2026-12-20; name checked then — no conflicting app/site found).

---

## 8. Known gaps / honest limitations

- Real Google/email login not wired yet (Supabase at publish, §6.4);
  current email sign-in is device-local only, Google button says "শীঘ্রই".
- No service worker yet → offline shell needs the PWA step (§6.3);
  bank/book caching already works after first online load/download.
- AI explain needs internet + a replacement backend (§5.3).
- 2023 question collection partial (esp. Dinajpur/Madrasa); 101 defective
  questions flagged and excluded from scored exams.
- Notifications are in-app reminder banner only (no push server).
- Leaderboard removed; XP kept.
- Pinch zoom + true offline download final check must happen on the
  owner's phone.
- Internal storage keys still say `ict-kaj-*` (pre-rename) on purpose.

---

*Package prepared 2026-12-20 from the live MCQix Muse Space
(slug `ict-kaj`). App behaviour was not changed for this export;
owner's personal progress data and all secrets were excluded.*
