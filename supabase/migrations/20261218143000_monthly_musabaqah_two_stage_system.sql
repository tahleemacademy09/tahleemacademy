-- Monthly Musabaqah coordinator: registration, class-based preliminaries and finals.
-- Existing recitation and subject competition tables remain unchanged.

create table if not exists public.monthly_musabaqah_events (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'Monthly Musābaqah',
  month_label text not null,
  description text,
  status text not null default 'draft' check (status in ('draft','registration_open','registration_closed','preliminary','qualification_review','final','completed','archived')),
  registration_opens_at timestamptz,
  registration_closes_at timestamptz,
  preliminary_starts_at timestamptz,
  final_starts_at timestamptz,
  qualifiers_per_level integer not null default 1 check (qualifiers_per_level between 1 and 10),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint monthly_musabaqah_registration_dates check (
    registration_opens_at is null or registration_closes_at is null or registration_closes_at > registration_opens_at
  ),
  constraint monthly_musabaqah_stage_dates check (
    preliminary_starts_at is null or final_starts_at is null or final_starts_at > preliminary_starts_at
  )
);

create table if not exists public.monthly_musabaqah_categories (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.monthly_musabaqah_events(id) on delete cascade,
  category text not null check (category in ('quran','hadith')),
  enabled boolean not null default true,
  scope jsonb not null default '{}'::jsonb,
  scoring_criteria jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(event_id, category)
);

create table if not exists public.monthly_musabaqah_entries (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.monthly_musabaqah_events(id) on delete cascade,
  category_id uuid not null references public.monthly_musabaqah_categories(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  student_name text not null,
  class_name text not null,
  level_name text not null,
  status text not null default 'pending' check (status in ('pending','approved','withdrawn','disqualified')),
  preliminary_score numeric(8,2),
  preliminary_rank integer,
  qualified_for_final boolean not null default false,
  final_score numeric(8,2),
  final_rank integer,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(event_id, category_id, student_id)
);

create table if not exists public.monthly_musabaqah_fixtures (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.monthly_musabaqah_events(id) on delete cascade,
  category_id uuid not null references public.monthly_musabaqah_categories(id) on delete cascade,
  stage text not null check (stage in ('preliminary','final')),
  class_name text,
  level_name text,
  fixture_number integer not null default 1,
  scheduled_at timestamptz,
  judge_id uuid references auth.users(id) on delete set null,
  status text not null default 'draft' check (status in ('draft','published','in_progress','completed','cancelled')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique(event_id, category_id, stage, class_name, level_name, fixture_number)
);

create table if not exists public.monthly_musabaqah_fixture_entries (
  id uuid primary key default gen_random_uuid(),
  fixture_id uuid not null references public.monthly_musabaqah_fixtures(id) on delete cascade,
  entry_id uuid not null references public.monthly_musabaqah_entries(id) on delete cascade,
  position integer not null default 1,
  score numeric(8,2),
  rank integer,
  qualified boolean not null default false,
  unique(fixture_id, entry_id),
  unique(fixture_id, position)
);

create index if not exists monthly_musabaqah_events_status_idx on public.monthly_musabaqah_events(status, created_at desc);
create index if not exists monthly_musabaqah_entries_event_category_idx on public.monthly_musabaqah_entries(event_id, category_id, class_name, level_name);
create index if not exists monthly_musabaqah_fixtures_event_stage_idx on public.monthly_musabaqah_fixtures(event_id, stage, category_id);

create or replace function public.monthly_musabaqah_is_staff()
returns boolean language sql stable security invoker set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.user_id = (select auth.uid())
      and lower(coalesce(p.role,'')) in ('admin','teacher')
  );
$$;

alter table public.monthly_musabaqah_events enable row level security;
alter table public.monthly_musabaqah_categories enable row level security;
alter table public.monthly_musabaqah_entries enable row level security;
alter table public.monthly_musabaqah_fixtures enable row level security;
alter table public.monthly_musabaqah_fixture_entries enable row level security;

create policy "monthly events visible to members"
on public.monthly_musabaqah_events for select to authenticated
using (status <> 'draft' or created_by = (select auth.uid()) or public.monthly_musabaqah_is_staff());
create policy "monthly events staff manage"
on public.monthly_musabaqah_events for all to authenticated
using (public.monthly_musabaqah_is_staff())
with check (public.monthly_musabaqah_is_staff() and created_by = (select auth.uid()));

create policy "monthly categories visible to members"
on public.monthly_musabaqah_categories for select to authenticated
using (enabled or public.monthly_musabaqah_is_staff());
create policy "monthly categories staff manage"
on public.monthly_musabaqah_categories for all to authenticated
using (public.monthly_musabaqah_is_staff())
with check (public.monthly_musabaqah_is_staff());

create policy "monthly entries own or staff read"
on public.monthly_musabaqah_entries for select to authenticated
using (student_id = (select auth.uid()) or public.monthly_musabaqah_is_staff());
create policy "monthly entries register within open window"
on public.monthly_musabaqah_entries for insert to authenticated
with check (
  student_id = (select auth.uid()) and status = 'pending'
  and exists (
    select 1 from public.monthly_musabaqah_events e
    join public.monthly_musabaqah_categories c on c.event_id = e.id
    where e.id = event_id and c.id = category_id and c.enabled
      and e.status = 'registration_open'
      and (e.registration_opens_at is null or now() >= e.registration_opens_at)
      and (e.registration_closes_at is null or now() < e.registration_closes_at)
  )
);
create policy "monthly entries staff manage"
on public.monthly_musabaqah_entries for all to authenticated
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
    select 1 from public.monthly_musabaqah_entries e
    join public.monthly_musabaqah_fixtures f on f.id = fixture_id
    where e.id = entry_id and e.student_id = (select auth.uid()) and f.status = 'published'
  )
);
create policy "monthly fixture entries staff manage"
on public.monthly_musabaqah_fixture_entries for all to authenticated
using (public.monthly_musabaqah_is_staff())
with check (public.monthly_musabaqah_is_staff());

grant select, insert, update, delete on public.monthly_musabaqah_events to authenticated;
grant select, insert, update, delete on public.monthly_musabaqah_categories to authenticated;
grant select, insert, update, delete on public.monthly_musabaqah_entries to authenticated;
grant select, insert, update, delete on public.monthly_musabaqah_fixtures to authenticated;
grant select, insert, update, delete on public.monthly_musabaqah_fixture_entries to authenticated;
