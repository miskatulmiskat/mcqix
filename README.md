# MCQix – HSC Prep App

Learn & Practice — HSC ICT প্রস্তুতি অ্যাপ: ১,৫৪২টি যাচাই করা বোর্ড ও কলেজ MCQ,
মক/কুইক টেস্ট, HTML/C রানার, লজিক গেট সিমুলেটর আর ৫২০ পৃষ্ঠার দাগানো বই।
Guest mode-এ সব ফিচার unlock; লগইন ঐচ্ছিক।

Client-only static build for **Cloudflare Pages** (project/domain: `mcqix`
→ https://mcqix.pages.dev/ if available). No server: the question bank is
bundled client-side (lazy chunk), per-user data lives in
localStorage/IndexedDB on the device, book pages are static files under
`/book/` loaded lazily and runtime-cached by the service worker.

## Deploy (GitHub → Cloudflare Pages)

1. Push this folder to a GitHub repo (e.g. `miskatulmiskat/mcqix`).
2. Cloudflare dashboard → Workers & Pages → Create → Pages →
   Connect to Git → select the repo.
3. Project name: **mcqix** (gives `mcqix.pages.dev`).
4. Build settings:
   - Framework preset: None (or Vite)
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Root directory: `/` (repo root = this folder)
5. Deploy. `public/_redirects` provides the SPA fallback;
   `/download/` is a static page (not linked from the app homepage).

Local: `npm install && npm run build` → `dist/`; `npm run preview` to check.

## PWA / offline

Installable PWA (`public/manifest.webmanifest`, icons 192/512/maskable,
service worker via vite-plugin-pwa). App shell + question bank precache;
book pages (~47 MB total) are **not** precached — they cache on demand,
and Profile → Download for Offline (with ~47 MB warning) warms the full
book for offline reading.

## Google login (Supabase, optional)

Guest mode needs nothing. To enable real Google login:

1. Create a Supabase project; enable Auth → Google provider.
2. Run `supabase-schema.sql` (per-user tables + RLS).
3. Add `https://mcqix.pages.dev/` to Auth redirect URLs.
4. Set build env vars on Cloudflare Pages (see `.env.example`):
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, then redeploy.

Until then the Google button honestly says login is not switched on yet;
email entry only saves on-device. No fake verified badge.

## APK / download page

`/download/` mirrors the Study Cracker download-page style in MCQix theme.
The APK button is a placeholder: set `APK_URL` in
`public/download/index.html` (or point it at a GitHub Release asset) once
a signed APK exists. The web-install button works today.

## Rules kept from the final review

Guest all-unlock · no negative marking · no chapter pre-selected ·
no test-history section anywhere · final Q-ring logo ·
links hidden behind icon/label rows (no raw URLs/number in UI) ·
honest login UI · offline size warning · Playground autosave ·
countdown rolls to next year · reminder note in Settings.

Known gap carried over: book pages p144/p145 are the same image in the
source scan (one page duplicated/missing) — needs the original book page
to fix. AI explain has no backend in the static build and falls back to
the stored Bengali explanation.
