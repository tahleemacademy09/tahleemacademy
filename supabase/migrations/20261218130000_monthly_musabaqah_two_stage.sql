-- Monthly Musābaqah: two-stage Qur'an and Hadith competition workflow.
-- Existing competition tables are intentionally untouched; this is an organiser layer
-- that links monthly events to the existing recitation and subject competition arenas.

create table if not exists public.monthly_musabaqah_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  month_label text not null,
  description text,
  status text not null default 'draft'
    check (status in ('draft','registration_open','registration_closed','preliminary','qualification_review','final','completed','archived')),
  registration_opens_at timestamptz,
  registration_closes_at timestamptz,
  preliminary_starts_at timestamptz,
  final_starts_at timestamptz,
  timezone text not null default 'Africa/Lagos',
  qualifiers_per_level integer not null default 1 check (qualifiers_per_level between 1 and 10),
  created_by uuid references auth.users(id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (registration_opens_at is null or registration_closes_at is null or registration_opens_at < registration_closes_at),
  check (registration_closes_at is null or preliminary_starts_at is null or registration_closes_at <= preliminary_starts_at),
  check (preliminary_starts_at is null or final_starts_at is null or preliminary_starts_at < final_starts_at)
);

create table if not exists public.monthly_musabaqah_categories (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.monthly_musabaqah_events(id) on delete cascade,
  category text not null check (category in ('quran','hadith')),
  scope jsonb not null default '{}'::jsonb,
  scoring_criteria jsonb not null default '{}'::jsonb,
  enabled boolean not null default true,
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
  status text not null default 'registered'
    check (status in ('registered','withdrawn','disqualified','qualified','not_qualified')),
  preliminary_score numeric(9,2),
  final_score numeric(9,2),
  preliminary_rank integer,
  final_rank integer,
  approved_qualifier boolean not null default false,
  registered_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(category_id, student_id)
);

create table if not exists public.monthly_musabaqah_fixtures (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.monthly_musabaqah_events(id) on delete cascade,
  category_id uuid not null references public.monthly_musabaqah_categories(id) on delete cascade,
  stage text not null check (stage in ('preliminary','final')),
  entry_id uuid not null references public.monthly_musabaqah_entries(id) on delete cascade,
  fixture_number integer not null,
  group_label text,
  scheduled_at timestamptz,
  judge_id uuid references auth.users(id) on delete set null,
  status text not null default 'scheduled'
    check (status in ('scheduled','in_progress','completed','absent','disqualified')),
  score numeric(9,2),
  score_breakdown jsonb not null default '{}'::jsonb,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(category_id, stage, fixture_number),
  unique(category_id, stage, entry_id)
);

create table if not exists public.monthly_musabaqah_audit (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.monthly_musabaqah_events(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists monthly_musabaqah_entries_event_idx
  on public.monthly_musabaqah_entries(event_id, category_id, level_name);
create index if not exists monthly_musabaqah_fixtures_event_idx
  on public.monthly_musabaqah_fixtures(event_id, category_id, stage, fixture_number);

alter table public.monthly_musabaqah_events enable row level security;
alter table public.monthly_musabaqah_categories enable row level security;
alter table public.monthly_musabaqah_entries enable row level security;
alter table public.monthly_musabaqah_fixtures enable row level security;
alter table public.monthly_musabaqah_audit enable row level security;

drop policy if exists "monthly events visible when published" on public.monthly_musabaqah_events;
create policy "monthly events visible when published" on public.monthly_musabaqah_events
for select to authenticated using (
  status <> 'draft' or created_by = auth.uid()
  or coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false)
  or coalesce(public.has_role(auth.uid(), 'teacher'::public.app_role), false)
);

drop policy if exists "monthly events admin manage" on public.monthly_musabaqah_events;
create policy "monthly events admin manage" on public.monthly_musabaqah_events
for all to authenticated using (
  coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false)
) with check (
  coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false)
);

drop policy if exists "monthly categories visible" on public.monthly_musabaqah_categories;
create policy "monthly categories visible" on public.monthly_musabaqah_categories
for select to authenticated using (
  exists (select 1 from public.monthly_musabaqah_events e where e.id = event_id and e.status <> 'draft')
  or coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false)
  or coalesce(public.has_role(auth.uid(), 'teacher'::public.app_role), false)
);
drop policy if exists "monthly categories admin manage" on public.monthly_musabaqah_categories;
create policy "monthly categories admin manage" on public.monthly_musabaqah_categories
for all to authenticated using (coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false))
with check (coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false));

drop policy if exists "monthly entries own or staff read" on public.monthly_musabaqah_entries;
create policy "monthly entries own or staff read" on public.monthly_musabaqah_entries
for select to authenticated using (
  student_id = auth.uid()
  or coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false)
  or coalesce(public.has_role(auth.uid(), 'teacher'::public.app_role), false)
);
drop policy if exists "monthly entries own registration" on public.monthly_musabaqah_entries;
create policy "monthly entries own registration" on public.monthly_musabaqah_entries
for insert to authenticated with check (
  student_id = auth.uid()
  and status = 'registered'
  and preliminary_score is null
  and final_score is null
  and approved_qualifier = false
  and exists (
    select 1 from public.monthly_musabaqah_events e
    join public.monthly_musabaqah_categories c on c.event_id = e.id
    where e.id = monthly_musabaqah_entries.event_id and c.id = monthly_musabaqah_entries.category_id and c.enabled = true
      and e.status = 'registration_open'
      and (e.registration_opens_at is null or e.registration_opens_at <= now())
      and (e.registration_closes_at is null or e.registration_closes_at > now())
  )
);
drop policy if exists "monthly entries own withdrawal" on public.monthly_musabaqah_entries;
create policy "monthly entries own withdrawal" on public.monthly_musabaqah_entries
for update to authenticated using (student_id = auth.uid())
with check (student_id = auth.uid());
drop policy if exists "monthly entries admin manage" on public.monthly_musabaqah_entries;
create policy "monthly entries admin manage" on public.monthly_musabaqah_entries
for all to authenticated using (coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false))
with check (coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false));

drop policy if exists "monthly fixtures visible to participants and staff" on public.monthly_musabaqah_fixtures;
create policy "monthly fixtures visible to participants and staff" on public.monthly_musabaqah_fixtures
for select to authenticated using (
  exists (select 1 from public.monthly_musabaqah_entries en where en.id = entry_id and en.student_id = auth.uid())
  or coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false)
  or coalesce(public.has_role(auth.uid(), 'teacher'::public.app_role), false)
);
drop policy if exists "monthly fixtures admin manage" on public.monthly_musabaqah_fixtures;
create policy "monthly fixtures admin manage" on public.monthly_musabaqah_fixtures
for all to authenticated using (coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false))
with check (coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false));

drop policy if exists "monthly audit admin read" on public.monthly_musabaqah_audit;
create policy "monthly audit admin read" on public.monthly_musabaqah_audit
for select to authenticated using (coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false));
drop policy if exists "monthly audit admin insert" on public.monthly_musabaqah_audit;
create policy "monthly audit admin insert" on public.monthly_musabaqah_audit
for insert to authenticated with check (coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false));

-- Rebuild approved finalists for one category after the preliminary scores are final.
-- Admin approval is explicit; this function only proposes qualifiers and creates no final fixtures.
create or replace function public.monthly_musabaqah_rank_preliminary(p_category_id uuid)
returns table(entry_id uuid, student_name text, level_name text, score numeric, rank_in_level integer)
language plpgsql
security invoker
set search_path = public
as $$
begin
  if not coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false) then
    raise exception 'Only administrators can rank preliminary results';
  end if;

  return query
  select ranked.id, ranked.student_name, ranked.level_name, ranked.preliminary_score, ranked.rank_in_level
  from (
    select en.id, en.student_name, en.level_name, en.preliminary_score,
      row_number() over (
        partition by lower(trim(en.level_name))
        order by en.preliminary_score desc nulls last, en.registered_at asc, en.id
      ) as rank_in_level
    from public.monthly_musabaqah_entries en
    where en.category_id = p_category_id
      and en.status not in ('withdrawn','disqualified')
  ) ranked
  order by lower(ranked.level_name), ranked.rank_in_level;
end;
$$;

comment on table public.monthly_musabaqah_events is 'Monthly academy Musābaqah organiser for preliminary and final stages.';
comment on table public.monthly_musabaqah_fixtures is 'Per-student scheduled fixture rows for class-based preliminary rounds and finals.';


-- Admins may generate the final fixture only after recording preliminary scores.
-- Top N from every level qualify independently for each category.
create or replace function public.monthly_musabaqah_generate_final_fixtures(p_category_id uuid)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_event_id uuid;
  v_limit integer;
  v_count integer;
begin
  if not coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false) then
    raise exception 'Only administrators can generate final fixtures';
  end if;

  select c.event_id, e.qualifiers_per_level
    into v_event_id, v_limit
  from public.monthly_musabaqah_categories c
  join public.monthly_musabaqah_events e on e.id = c.event_id
  where c.id = p_category_id and c.enabled = true;

  if v_event_id is null then raise exception 'Competition category not found'; end if;

  if exists (
    select 1 from public.monthly_musabaqah_entries
    where category_id = p_category_id
      and status not in ('withdrawn','disqualified')
      and preliminary_score is null
  ) then
    raise exception 'Every eligible preliminary participant must have a score before fixtures are generated';
  end if;

  with ranked as (
    select en.id,
      row_number() over (
        partition by lower(trim(en.level_name))
        order by en.preliminary_score desc, en.registered_at asc, en.id
      ) as level_rank
    from public.monthly_musabaqah_entries en
    where en.category_id = p_category_id
      and en.status not in ('withdrawn','disqualified')
  ), qualifiers as (
    select id, row_number() over (order by id) as stable_order
    from ranked where level_rank <= v_limit
  ), numbered as (
    select id, row_number() over (order by stable_order) as fixture_no from qualifiers
  )
  insert into public.monthly_musabaqah_fixtures
    (event_id, category_id, stage, entry_id, fixture_number, group_label)
  select v_event_id, p_category_id, 'final', id, fixture_no::integer, 'Final'
  from numbered
  on conflict (category_id, stage, entry_id)
  do update set fixture_number = excluded.fixture_number,
                group_label = excluded.group_label,
                updated_at = now();

  update public.monthly_musabaqah_entries en
  set approved_qualifier = exists (
      select 1 from public.monthly_musabaqah_fixtures f
      where f.category_id = p_category_id and f.stage = 'final' and f.entry_id = en.id
    ),
    status = case when exists (
      select 1 from public.monthly_musabaqah_fixtures f
      where f.category_id = p_category_id and f.stage = 'final' and f.entry_id = en.id
    ) then 'qualified' else 'not_qualified' end,
    updated_at = now()
  where en.category_id = p_category_id
    and en.status not in ('withdrawn','disqualified');

  select count(*) into v_count from public.monthly_musabaqah_fixtures
    where category_id = p_category_id and stage = 'final';
  update public.monthly_musabaqah_events set status = 'qualification_review', updated_at = now()
    where id = v_event_id and status in ('preliminary','qualification_review');
  insert into public.monthly_musabaqah_audit(event_id, actor_id, action, details)
    values (v_event_id, auth.uid(), 'final_fixtures_generated',
      jsonb_build_object('category_id', p_category_id, 'qualifier_count', v_count, 'qualifiers_per_level', v_limit));
  return v_count;
end;
$$;
