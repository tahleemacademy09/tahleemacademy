-- Monthly Musabaqah coordinator: event setup, category registration, class-based preliminary scoring and final qualification.
-- Existing Qur'an recitation and general subject competition records are not changed.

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
  constraint monthly_musabaqah_registration_dates check (registration_opens_at is null or registration_closes_at is null or registration_closes_at > registration_opens_at),
  constraint monthly_musabaqah_stage_dates check (preliminary_starts_at is null or final_starts_at is null or final_starts_at > preliminary_starts_at)
);

create table if not exists public.monthly_musabaqah_categories (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.monthly_musabaqah_events(id) on delete cascade,
  category text not null check (category in ('quran','hadith')),
  enabled boolean not null default true,
  scope jsonb not null default '{}'::jsonb,
  scoring_criteria jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique(event_id,category)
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
  approved_qualifier boolean not null default false,
  final_score numeric(8,2),
  final_rank integer,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(event_id,category_id,student_id)
);

create table if not exists public.monthly_musabaqah_fixtures (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.monthly_musabaqah_events(id) on delete cascade,
  category_id uuid not null references public.monthly_musabaqah_categories(id) on delete cascade,
  stage text not null check (stage in ('preliminary','final')),
  entry_id uuid references public.monthly_musabaqah_entries(id) on delete cascade,
  fixture_number integer not null default 1,
  group_label text,
  scheduled_at timestamptz,
  judge_id uuid references auth.users(id) on delete set null,
  status text not null default 'draft' check (status in ('draft','published','in_progress','completed','cancelled')),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique(event_id,category_id,stage,entry_id)
);

create index if not exists monthly_musabaqah_events_status_idx on public.monthly_musabaqah_events(status,created_at desc);
create index if not exists monthly_musabaqah_entries_event_category_level_idx on public.monthly_musabaqah_entries(event_id,category_id,class_name,level_name);
create index if not exists monthly_musabaqah_fixtures_event_stage_idx on public.monthly_musabaqah_fixtures(event_id,stage,category_id);

create or replace function public.monthly_musabaqah_is_staff()
returns boolean language sql stable security invoker set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.user_id = (select auth.uid())
      and lower(coalesce(p.role,'')) in ('admin','teacher')
  );
$$;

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
  if not public.monthly_musabaqah_is_staff() then
    raise exception 'Only academy staff can generate final fixtures';
  end if;

  select c.event_id, e.qualifiers_per_level
    into v_event_id, v_limit
  from public.monthly_musabaqah_categories c
  join public.monthly_musabaqah_events e on e.id = c.event_id
  where c.id = p_category_id and c.enabled;

  if v_event_id is null then
    raise exception 'Competition category not found or disabled';
  end if;

  if exists (
    select 1 from public.monthly_musabaqah_fixtures f
    where f.event_id = v_event_id and f.category_id = p_category_id
      and f.stage = 'final' and f.status <> 'draft'
  ) then
    raise exception 'Final fixtures are already published; unpublish them before regenerating';
  end if;

  delete from public.monthly_musabaqah_fixtures
  where event_id = v_event_id and category_id = p_category_id and stage = 'final';

  with ranked as (
    select en.id, en.class_name, en.level_name,
      row_number() over (
        partition by en.level_name
        order by en.preliminary_score desc nulls last, en.created_at asc, en.id
      ) as class_rank
    from public.monthly_musabaqah_entries en
    where en.event_id = v_event_id and en.category_id = p_category_id
      and en.status = 'approved' and en.preliminary_score is not null
  ),
  winners as (
    select id, class_name, level_name,
      row_number() over (order by class_name, level_name, class_rank, id) as fixture_no
    from ranked where class_rank <= v_limit
  )
  insert into public.monthly_musabaqah_fixtures
    (event_id,category_id,stage,entry_id,fixture_number,group_label,status,created_by)
  select v_event_id,p_category_id,'final',id,fixture_no,
    concat(class_name,' · ',level_name,' · Qualifier ',fixture_no),
    'draft',(select auth.uid())
  from winners;

  update public.monthly_musabaqah_entries en
  set approved_qualifier = exists (
    select 1 from public.monthly_musabaqah_fixtures f
    where f.event_id = v_event_id and f.category_id = p_category_id
      and f.stage = 'final' and f.entry_id = en.id
  ), updated_at = now()
  where en.event_id = v_event_id and en.category_id = p_category_id;

  get diagnostics v_count = row_count;
  select count(*) into v_count from public.monthly_musabaqah_fixtures
    where event_id = v_event_id and category_id = p_category_id and stage = 'final';
  return v_count;
end;
$$;

create or replace function public.monthly_musabaqah_generate_preliminary_fixtures(p_event_id uuid)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare v_count integer;
begin
  if not public.monthly_musabaqah_is_staff() then
    raise exception 'Only academy staff can generate preliminary fixtures';
  end if;
  if not exists (select 1 from public.monthly_musabaqah_events where id = p_event_id) then
    raise exception 'Monthly competition not found';
  end if;
  if exists (
    select 1 from public.monthly_musabaqah_fixtures
    where event_id = p_event_id and stage = 'preliminary' and status <> 'draft'
  ) then
    raise exception 'Preliminary fixtures are already published; unpublish them before regenerating';
  end if;
  delete from public.monthly_musabaqah_fixtures
  where event_id = p_event_id and stage = 'preliminary';
  insert into public.monthly_musabaqah_fixtures
    (event_id,category_id,stage,entry_id,fixture_number,group_label,status,created_by)
  select e.event_id,e.category_id,'preliminary',e.id,
    row_number() over (
      partition by e.category_id,e.class_name,e.level_name
      order by e.student_name,e.id
    )::integer,
    concat(e.class_name,' · ',e.level_name),
    'draft',(select auth.uid())
  from public.monthly_musabaqah_entries e
  where e.event_id = p_event_id and e.status = 'approved';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.monthly_musabaqah_rank_finalists(p_category_id uuid)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare v_count integer;
begin
  if not public.monthly_musabaqah_is_staff() then raise exception 'Only academy staff can rank final results'; end if;
  if not exists (select 1 from public.monthly_musabaqah_categories where id=p_category_id) then raise exception 'Competition category not found'; end if;
  with ranked as (
    select id, row_number() over (order by final_score desc nulls last, student_name, id)::integer as place
    from public.monthly_musabaqah_entries
    where category_id=p_category_id and approved_qualifier=true and status='approved' and final_score is not null
  )
  update public.monthly_musabaqah_entries e set final_rank=r.place, updated_at=now()
  from ranked r where e.id=r.id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

alter table public.monthly_musabaqah_events enable row level security;
alter table public.monthly_musabaqah_categories enable row level security;
alter table public.monthly_musabaqah_entries enable row level security;
alter table public.monthly_musabaqah_fixtures enable row level security;

create policy "monthly events visible to members" on public.monthly_musabaqah_events
for select to authenticated using (status <> 'draft' or created_by = (select auth.uid()) or public.monthly_musabaqah_is_staff());
create policy "monthly events staff manage" on public.monthly_musabaqah_events
for all to authenticated using (public.monthly_musabaqah_is_staff())
with check (public.monthly_musabaqah_is_staff() and created_by = (select auth.uid()));

create policy "monthly categories visible to members" on public.monthly_musabaqah_categories
for select to authenticated using (enabled or public.monthly_musabaqah_is_staff());
create policy "monthly categories staff manage" on public.monthly_musabaqah_categories
for all to authenticated using (public.monthly_musabaqah_is_staff())
with check (public.monthly_musabaqah_is_staff());

create policy "monthly entries own or staff read" on public.monthly_musabaqah_entries
for select to authenticated using (
  student_id = (select auth.uid()) or public.monthly_musabaqah_is_staff()
  or exists (
    select 1 from public.monthly_musabaqah_fixtures f
    where f.entry_id = monthly_musabaqah_entries.id and f.status = 'published'
  )
);
create policy "monthly entries register in open window" on public.monthly_musabaqah_entries
for insert to authenticated with check (
  student_id = (select auth.uid()) and status = 'pending'
  and exists (
    select 1 from public.monthly_musabaqah_events e
    join public.monthly_musabaqah_categories c on c.event_id = e.id
    where e.id = event_id and c.id = category_id and c.enabled
      and e.status = 'registration_open'
      and (e.registration_opens_at is null or now() >= e.registration_opens_at)
      and (e.registration_closes_at is null or now() < e.registration_closes_at)
      and exists (select 1 from public.profiles p where p.user_id=(select auth.uid()) and coalesce(p.level,'')=class_name and coalesce(p.course_level,p.level,'')=level_name)
  )
);
create policy "monthly entries staff manage" on public.monthly_musabaqah_entries
for all to authenticated using (public.monthly_musabaqah_is_staff())
with check (public.monthly_musabaqah_is_staff());

create policy "monthly fixtures staff or published read" on public.monthly_musabaqah_fixtures
for select to authenticated using (status = 'published' or public.monthly_musabaqah_is_staff());
create policy "monthly fixtures staff manage" on public.monthly_musabaqah_fixtures
for all to authenticated using (public.monthly_musabaqah_is_staff())
with check (public.monthly_musabaqah_is_staff() and created_by = (select auth.uid()));

grant select,insert,update,delete on public.monthly_musabaqah_events to authenticated;
grant select,insert,update,delete on public.monthly_musabaqah_categories to authenticated;
grant select,insert,update,delete on public.monthly_musabaqah_entries to authenticated;
grant select,insert,update,delete on public.monthly_musabaqah_fixtures to authenticated;
grant execute on function public.monthly_musabaqah_generate_final_fixtures(uuid) to authenticated;
grant execute on function public.monthly_musabaqah_generate_preliminary_fixtures(uuid) to authenticated;
grant execute on function public.monthly_musabaqah_rank_finalists(uuid) to authenticated;
