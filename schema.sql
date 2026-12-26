-- WLS Elite — paste ALL of this into Supabase > SQL Editor > New query > Run.
-- Safe to re-run: tables/policies are created only if missing (policies are dropped/recreated).

create extension if not exists pgcrypto;

create table if not exists public.divisions (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  min_avg numeric,
  max_avg numeric,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  average numeric,
  division_id uuid references public.divisions(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.fixtures (
  id uuid primary key default gen_random_uuid(),
  division_id uuid references public.divisions(id) on delete cascade,
  home_player_id uuid not null references public.players(id) on delete cascade,
  away_player_id uuid not null references public.players(id) on delete cascade,
  home_legs int,
  away_legs int,
  played boolean not null default false,
  round_label text,
  notes text,
  created_at timestamptz not null default now(),
  constraint fixtures_different_players check (home_player_id <> away_player_id),
  constraint fixtures_legs_nonnegative check (
    (home_legs is null or home_legs >= 0) and (away_legs is null or away_legs >= 0)
  )
);

-- Only people listed here can write. Being logged in is NOT enough.
create table if not exists public.admins (
  user_id uuid primary key,
  email text,
  created_at timestamptz not null default now()
);

create table if not exists public.settings (
  key text primary key,
  value text,
  updated_at timestamptz not null default now()
);

insert into public.settings (key, value) values
  ('season_name', 'Season 3'),
  ('deadline', ''),
  ('points_win', '2'),
  ('points_draw', '1'),
  ('league_info', 'All averages welcome. Average-based divisions. No set times or dates — arrange games to suit you. You have 4 weeks to play all league games. Camera needed for all matches.')
on conflict (key) do nothing;

alter table public.divisions enable row level security;
alter table public.players   enable row level security;
alter table public.fixtures  enable row level security;
alter table public.admins    enable row level security;
alter table public.settings  enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- Public read-only
drop policy if exists "public read divisions" on public.divisions;
drop policy if exists "public read players" on public.players;
drop policy if exists "public read fixtures" on public.fixtures;
drop policy if exists "public read settings" on public.settings;
create policy "public read divisions" on public.divisions for select using (true);
create policy "public read players"   on public.players   for select using (true);
create policy "public read fixtures"  on public.fixtures  for select using (true);
create policy "public read settings"  on public.settings  for select using (true);

-- Admins can see the admins list (to check their own status); nobody else can.
drop policy if exists "admins read admins" on public.admins;
create policy "admins read admins" on public.admins for select using (public.is_admin());

-- Admin-only writes
drop policy if exists "admin write divisions" on public.divisions;
drop policy if exists "admin write players" on public.players;
drop policy if exists "admin write fixtures" on public.fixtures;
drop policy if exists "admin write settings" on public.settings;
create policy "admin write divisions" on public.divisions for all using (public.is_admin()) with check (public.is_admin());
create policy "admin write players"   on public.players   for all using (public.is_admin()) with check (public.is_admin());
create policy "admin write fixtures"  on public.fixtures  for all using (public.is_admin()) with check (public.is_admin());
create policy "admin write settings"  on public.settings  for all using (public.is_admin()) with check (public.is_admin());

grant select on public.divisions, public.players, public.fixtures, public.settings to anon, authenticated;
grant insert, update, delete on public.divisions, public.players, public.fixtures, public.settings to authenticated;
grant select on public.admins to authenticated;
grant execute on function public.is_admin() to anon, authenticated;

-- ============================================================
-- AFTER creating admin users in Supabase > Authentication > Users,
-- run ONE of these per admin (change the email), in a new SQL query:
--
-- insert into public.admins (user_id, email)
-- select id, email from auth.users where email = 'jay@example.com'
-- on conflict (user_id) do nothing;
--
-- Then in Authentication > Providers > Email, turn OFF public sign-ups
-- so strangers cannot create accounts.
-- ============================================================
