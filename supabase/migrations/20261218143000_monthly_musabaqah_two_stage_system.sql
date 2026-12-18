-- Monthly Musabaqah: two-stage Qur'an and Hadith competition orchestration.
-- This is additive: existing recitation and subject competition records remain untouched.

create table if not exists public.monthly_musabaqah_cycles (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'Monthly Musābaqah',
  month_label text not null,
  announcement text,
  registration_opens_at timestamptz not null,
  registration_closes_at timestamptz not null,
  preliminary_starts_at timestamptz,
  final_starts_at timestamptz,
  categories text[] not null default array['quran','hadith']::text[],
  quran_scope jsonb not null default '{"surahs":["Al-‘Ankabūt"],"juz":["Tabārak to An-Nās"],"tajwid":true,"tafsir":true}'::jsonb,
  hadith_scope jsonb not null default '{"collection":"Imām An-Nawawī’s Forty Hadith","from":1,"to":10,"narrators":true}'::jsonb,
  qualifiers_per_level integer not null default 1 check (qualifiers_per_level between 1 and 10),
  status text not null default 'draft' check (status in ('draft','registration_open','preliminary','final','completed','cancelled')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint monthly_musabaqah_registration_window check (registration_closes_at > registration_opens_at),
  constraint monthly_musabaqah_final_after_preliminary check (final_starts_at is null or preliminary_starts_at is null or final_starts_at > preliminary_starts_at)
);

create table if not exists public.monthly_musabaqah_registrations (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references public.monthly_musabaqah_cycles(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in ('quran','hadith')),
  student_name text not null,
  class_level text not null,
  status text not null default 'registered' check (status in ('registered','approved','withdrawn','disqualified')),
  preliminary_score numeric(8,2),
  preliminary_rank integer,
  qualified_for_final boolean not null default false,
  final_score numeric(8,2),
  final_rank integer,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(cycle_id,user_id,category)
);

create table if not exists public.monthly_musabaqah_fixtures (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references public.monthly_musabaqah_cycles(id) on delete cascade,
  category text not null check (category in ('quran','hadith')),
  stage text not null check (stage in ('preliminary','final')),
  class_level text,
  fixture_number integer not null,
  scheduled_at timestamptz,
  judge_id uuid references auth.users(id) on delete set null,
  status text not null default 'draft' check (status in ('draft','published','in_progress','completed','cancelled')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique(cycle_id,category,stage,class_level,fixture_number)
);

create table if not exists public.monthly_musabaqah_fixture_entries (
  id uuid primary key default gen_random_uuid(),
  fixture_id uuid not null references public.monthly_musabaqah_fixtures(id) on delete cascade,
  registration_id uuid not null references public.monthly_musabaqah_registrations(id) on delete cascade,
  position integer not null default 1,
  score numeric(8,2),
  rank integer,
  qualified boolean not null default false,
  unique(fixture_id,registration_id),
  unique(fixture_id,position)
);

create index if not exists monthly_musabaqah_cycles_status_dates_idx on public.monthly_musabaqah_cycles(status, registration_opens_at, registration_closes_at);
create index if not exists monthly_musabaqah_registrations_cycle_category_level_idx on public.monthly_musabaqah_registrations(cycle_id, category, class_level);
create index if not exists monthly_musabaqah_fixtures_cycle_stage_idx on public.monthly_musabaqah_fixtures(cycle_id, stage, category);

create or replace function public.monthly_musabaqah_is_staff()
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.user_id = (select auth.uid())
      and lower(coalesce(p.role,'')) in ('admin','teacher')
  );
$$;

alter table public.monthly_musabaqah_cycles enable row level security;
alter table public.monthly_musabaqah_registrations enable row level security;
alter table public.monthly_musabaqah_fixtures enable row level security;
alter table public.monthly_musabaqah_fixture_entries enable row level security;

create policy "monthly cycles visible to signed-in users"
on public.monthly_musabaqah_cycles for select to authenticated
using (status <> 'draft' or created_by = (select auth.uid()) or public.monthly_musabaqah_is_staff());

create policy "monthly cycles staff manage"
on public.monthly_musabaqah_cycles for all to authenticated
using (public.monthly_musabaqah_is_staff())
with check (public.monthly_musabaqah_is_staff() and created_by = (select auth.uid()));

create policy "monthly registration own or staff read"
on public.monthly_musabaqah_registrations for select to authenticated
using (user_id = (select auth.uid()) or public.monthly_musabaqah_is_staff());

create policy "monthly registration during open window"
on public.monthly_musabaqah_registrations for insert to authenticated
with check (
  user_id = (select auth.uid())
  and status = 'registered'
  and exists (
    select 1 from public.monthly_musabaqah_cycles c
    where c.id = cycle_id
      and c.status = 'registration_open'
      and now() >= c.registration_opens_at
      and now() < c.registration_closes_at
      and category = any(c.categories)
  )
);

create policy "monthly registration staff manage"
on public.monthly_musabaqah_registrations for all to authenticated
using (public.monthly_musabaqah_is_staff())
with check (public.monthly_musabaqah_is_staff());

create policy "monthly fixtures staff or published read"
on public.monthly_musabaqah_fixtures for select to authenticated
using (status = 'published' or public.monthly_musabaqah_is_staff());

create policy "monthly fixtures staff manage"
on public.monthly_musabaqah_fixtures for all to authenticated
using (public.monthly_musabaqah_is_staff())
with check (public.monthly_musabaqah_is_staff() and created_by = (select auth.uid()));

create policy "monthly fixture entries staff or own published read"
on public.monthly_musabaqah_fixture_entries for select to authenticated
using (
  public.monthly_musabaqah_is_staff()
  or exists (
    select 1 from public.monthly_musabaqah_registrations r
    join public.monthly_musabaqah_fixtures f on f.id = fixture_id
    where r.id = registration_id and r.user_id = (select auth.uid()) and f.status = 'published'
  )
);

create policy "monthly fixture entries staff manage"
on public.monthly_musabaqah_fixture_entries for all to authenticated
using (public.monthly_musabaqah_is_staff())
with check (public.monthly_musabaqah_is_staff());

grant select, insert, update, delete on public.monthly_musabaqah_cycles to authenticated;
grant select, insert, update, delete on public.monthly_musabaqah_registrations to authenticated;
grant select, insert, update, delete on public.monthly_musabaqah_fixtures to authenticated;
grant select, insert, update, delete on public.monthly_musabaqah_fixture_entries to authenticated;
