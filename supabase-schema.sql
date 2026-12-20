-- MCQix publish-time Supabase schema (example — adapt before running).
-- Real login: Supabase Auth (Google OAuth + email OTP/magic link).
-- Guest mode stays fully local; these tables only sync logged-in users.
-- Enable RLS on every table: users read/write only their own rows.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  photo_url text,
  batch text,
  class_level text,
  bio text,
  created_at timestamptz not null default now()
);

create table public.attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  question_id int not null,
  correct boolean not null,
  created_at timestamptz not null default now()
);

create table public.bookmarks (
  user_id uuid not null references auth.users (id) on delete cascade,
  question_id int not null,
  created_at timestamptz not null default now(),
  primary key (user_id, question_id)
);

create table public.mock_results (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  scope text not null,
  total int not null,
  correct int not null check (correct <= total),
  seconds int not null,
  created_at timestamptz not null default now()
);

create table public.review_items (
  user_id uuid not null references auth.users (id) on delete cascade,
  question_id int not null,
  stage int not null default 0,          -- 0: +1d, 1: +3d, 2: +7d, then delete (mastered)
  due_at timestamptz not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, question_id)
);

alter table public.profiles enable row level security;
alter table public.attempts enable row level security;
alter table public.bookmarks enable row level security;
alter table public.mock_results enable row level security;
alter table public.review_items enable row level security;

-- Own-rows-only policies (repeat pattern per table)
create policy "own profile" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);
create policy "own attempts" on public.attempts
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own bookmarks" on public.bookmarks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own mock results" on public.mock_results
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own review items" on public.review_items
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Leaderboard (only if owner asks to restore it): XP = correct*10 + tests*25
-- + streak*5, exposed through a read-only view; never invent rival users.
