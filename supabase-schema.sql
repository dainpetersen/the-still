-- ═══════════════════════════════════════════════════════════════
--  Common Cask — Full Database Schema
--  Run in your Supabase SQL editor
-- ═══════════════════════════════════════════════════════════════

-- ── Ratings ──────────────────────────────────────────────────────
create table if not exists public.ratings (
  id          uuid primary key default gen_random_uuid(),
  bottle_id   text        not null,
  rating      integer     not null check (rating between 1 and 10),
  nose        text,
  palate      text,
  finish      text,
  session_id  text        not null,
  created_at  timestamptz not null default now(),

  unique (bottle_id, session_id)
);

alter table public.ratings enable row level security;

create policy "Ratings are public"
  on public.ratings for select using (true);

create policy "Anyone can submit a rating"
  on public.ratings for insert with check (true);

create policy "Users can update own rating"
  on public.ratings for update using (true);


-- ── Community Submissions ─────────────────────────────────────────
create table if not exists public.submissions (
  id           uuid primary key default gen_random_uuid(),

  -- What kind of entity is being submitted
  type         text not null check (type in ('brand', 'sub_brand', 'bottle')),

  -- Full entity payload as JSON
  data         jsonb not null,

  -- Reference to parent entity (brand_id for sub_brand, sub_brand_id for bottle)
  parent_id    text,
  parent_name  text,  -- human-readable label shown to admin

  -- Who submitted it
  session_id   text not null,

  -- Moderation
  status       text not null default 'pending'
               check (status in ('pending', 'approved', 'rejected')),
  admin_note   text,
  submitted_at timestamptz not null default now(),
  reviewed_at  timestamptz
);

alter table public.submissions enable row level security;

-- Public: anyone can submit
create policy "Anyone can submit"
  on public.submissions for insert
  with check (true);

-- Public: approved submissions are readable by everyone
-- (so the treemap can load community data without auth)
create policy "Approved submissions are public"
  on public.submissions for select
  using (status = 'approved');

-- Admin: service role key bypasses RLS so no extra policy needed for admin reads/updates
-- If you want to use the anon key for admin (not recommended), add:
-- create policy "Admin reads all" on public.submissions for select using (auth.role() = 'authenticated');
-- create policy "Admin updates" on public.submissions for update using (auth.role() = 'authenticated');


-- ── Catalog: Brands ──────────────────────────────────────────────
create table if not exists public.brands (
  id          text        primary key,
  name        text        not null,
  country     text        default 'USA',
  region      text,
  is_ndp      boolean     default false,
  created_at  timestamptz default now()
);

alter table public.brands enable row level security;
create policy "Brands are public"    on public.brands for select using (true);
create policy "Admin write brands"   on public.brands for all   using (auth.role() = 'authenticated');


-- ── Catalog: Sub-Brands ───────────────────────────────────────────
create table if not exists public.sub_brands (
  id          text        primary key,
  brand_id    text        not null references public.brands(id) on delete cascade,
  name        text        not null,
  created_at  timestamptz default now()
);

alter table public.sub_brands enable row level security;
create policy "Sub-brands are public"    on public.sub_brands for select using (true);
create policy "Admin write sub_brands"   on public.sub_brands for all   using (auth.role() = 'authenticated');


-- ── Catalog: Bottles ──────────────────────────────────────────────
create table if not exists public.bottles (
  id                text        primary key,
  sub_brand_id      text        not null references public.sub_brands(id) on delete cascade,
  name              text        not null,
  price             numeric,
  abv               numeric,
  age               integer,
  rarity            text,
  rarity_score      integer,
  description       text,
  source_distillery text,
  entry_source      text        default 'official',
  availability      text        default 'current'
                    check (availability in ('current', 'limited_release', 'discontinued')),
  created_at        timestamptz default now()
);

-- Migration: add availability column if the table already exists
alter table public.bottles add column if not exists availability text
  default 'current'
  check (availability in ('current', 'limited_release', 'discontinued'));

alter table public.bottles enable row level security;
create policy "Bottles are public"    on public.bottles for select using (true);
create policy "Admin write bottles"   on public.bottles for all   using (auth.role() = 'authenticated');


-- ── User Profiles (extends auth.users) ───────────────────────────
create table if not exists public.profiles (
  id             uuid        primary key references auth.users(id) on delete cascade,
  display_name   text,
  location       text,
  favorite_style text,
  favorite_brand text,
  avatar_url     text,
  created_at     timestamptz default now()
);

alter table public.profiles enable row level security;

create policy "Profiles are public"
  on public.profiles for select using (true);

create policy "Users insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "Users update own profile"
  on public.profiles for update
  using (auth.uid() = id);

-- Auto-create a profile row whenever a new user signs up
create or replace function handle_new_user()
returns trigger language plpgsql security definer as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Drop trigger first so re-running the script is idempotent
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure handle_new_user();

-- Link ratings to users (nullable — keeps existing anonymous ratings intact)
alter table public.ratings add column if not exists user_id uuid references auth.users(id);

-- Link submissions to users (nullable — keeps backward-compat; submissions are auth-gated in the UI)
alter table public.submissions add column if not exists user_id uuid references auth.users(id) on delete set null;


-- ── Error report (correction) migration ──────────────────────────
-- Adds 'correction' as a valid submission type so users can flag
-- incorrect bottle data from the rating modal.
alter table public.submissions drop constraint if exists submissions_type_check;
alter table public.submissions add constraint submissions_type_check
  check (type in ('brand', 'sub_brand', 'bottle', 'correction'));


-- ── Group By feature migrations ───────────────────────────────────
-- Add style column to bottles (whiskey style taxonomy)
alter table public.bottles add column if not exists style text
  check (style in (
    'Bourbon', 'Wheated Bourbon', 'High Rye Bourbon',
    'Rye Whiskey', 'Wheat Whiskey', 'Tennessee Whiskey', 'Blended American'
  ));

-- Add state column to brands (US state for State grouping mode)
alter table public.brands add column if not exists state text;


-- ── Supabase Auth — Site URL config ──────────────────────────────
-- In your Supabase dashboard → Authentication → URL Configuration:
--   Site URL:        http://localhost:3000 (or your prod URL)
--   Redirect URLs:   http://localhost:3000/admin/callback
--                    http://localhost:3000/auth/callback
--                    https://commoncask.com/auth/callback
--                    https://www.commoncask.com/auth/callback
--
-- Google OAuth setup:
--   1. console.cloud.google.com → APIs & Services → Credentials
--   2. Create OAuth 2.0 Client ID (Web application)
--   3. Authorized redirect URI: https://<your-supabase-project>.supabase.co/auth/v1/callback
--   4. Paste Client ID + Secret into Supabase Dashboard → Auth → Providers → Google


-- ── Rating aggregate RPC ──────────────────────────────────────────
-- The home page used to page the entire ratings table (~17k rows across ~21
-- requests) on every load just to average scores per bottle. This function
-- does the grouping in the database and returns one row per rated bottle in a
-- single request. The client keeps its 0.1 rounding, so the numbers are
-- identical to the old path. Idempotent — safe to re-run.
create or replace function public.bottle_rating_summary()
returns table (bottle_id text, rating_sum bigint, rating_count bigint)
language sql
stable
as $$
  select bottle_id, sum(rating), count(*)
  from public.ratings
  group by bottle_id
$$;

-- The explorer's anonymous client (no JWT) calls this over PostgREST; make
-- sure the public read roles can execute it.
grant execute on function public.bottle_rating_summary() to anon, authenticated;


-- ── Reviews ───────────────────────────────────────────────────────
-- Common Cask's own bottle reviews, written in /admin/reviews. One per
-- bottle. Scores are 1–10 in half points; flavor holds seven 0–5 intensities
-- ({"sweet":4,"fruit":2,"spice":3,"oak":4,"grain":2,"floral":1,"heat":3}).
-- Drafts are only readable with the service role key; the public can read
-- a review once it is published.
create table if not exists public.reviews (
  id               uuid primary key default gen_random_uuid(),
  bottle_id        text        not null unique,
  status           text        not null default 'draft'
                   check (status in ('draft', 'published')),
  headline         text        not null default '',
  body             text        not null default '',
  nose_notes       text        not null default '',
  palate_notes     text        not null default '',
  finish_notes     text        not null default '',
  nose_score       numeric(3,1) check (nose_score between 1 and 10),
  palate_score     numeric(3,1) check (palate_score between 1 and 10),
  finish_score     numeric(3,1) check (finish_score between 1 and 10),
  complexity_score numeric(3,1) check (complexity_score between 1 and 10),
  value_score      numeric(3,1) check (value_score between 1 and 10),
  flavor           jsonb       not null default '{}'::jsonb,
  price_paid       numeric,
  batch            text        not null default '',
  tasted_on        date,
  published_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

alter table public.reviews enable row level security;

drop policy if exists "Published reviews are public" on public.reviews;
create policy "Published reviews are public"
  on public.reviews for select using (status = 'published');

notify pgrst, 'reload schema';
