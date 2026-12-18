-- Monthly Musābaqah organiser: Qur'an and Hadith categories, class preliminaries and final fixtures.
-- This layer coordinates the existing recitation and subject arenas without replacing their records.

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
  status text not null default 'registered'
    check (status in ('registered','approved','withdrawn','disqualified','not_qualified')),
  preliminary_score numeric(9,2),
  preliminary_rank integer,
  final_score numeric(9,2),
  final_rank integer,
  approved_qualifier boolean not null default false,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  registered_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(event_id,category_id,student_id)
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
  status text not null default 'draft'
    check (status in ('draft','published','in_progress','completed','absent','disqualified')),
  score numeric(9,2),
  score_breakdown jsonb not null default '{}'::jsonb,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(category_id,stage,fixture_number),
  unique(category_id,stage,entry_id)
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
  on public.monthly_musabaqah_entries(event_id,category_id,level_name);
create index if not exists monthly_musabaqah_fixtures_event_idx
  on public.monthly_musabaqah_fixtures(event_id,category_id,stage,fixture_number);

alter table public.monthly_musabaqah_events enable row level security;
alter table public.monthly_musabaqah_categories enable row level security;
alter table public.monthly_musabaqah_entries enable row level security;
alter table public.monthly_musabaqah_fixtures enable row level security;
alter table public.monthly_musabaqah_audit enable row level security;

create policy "monthly events visible when published" on public.monthly_musabaqah_events
for select to authenticated using (
  status <> 'draft' or created_by = (select auth.uid())
  or coalesce(public.has_role((select auth.uid()),'admin'::public.app_role),false)
  or coalesce(public.has_role((select auth.uid()),'teacher'::public.app_role),false)
);
create policy "monthly events admin manage" on public.monthly_musabaqah_events
for all to authenticated
using (coalesce(public.has_role((select auth.uid()),'admin'::public.app_role),false))
with check (coalesce(public.has_role((select auth.uid()),'admin'::public.app_role),false));

create policy "monthly categories visible" on public.monthly_musabaqah_categories
for select to authenticated using (
  exists (select 1 from public.monthly_musabaqah_events e where e.id=event_id and e.status <> 'draft')
  or coalesce(public.has_role((select auth.uid()),'admin'::public.app_role),false)
  or coalesce(public.has_role((select auth.uid()),'teacher'::public.app_role),false)
);
create policy "monthly categories admin manage" on public.monthly_musabaqah_categories
for all to authenticated using (coalesce(public.has_role((select auth.uid()),'admin'::public.app_role),false))
with check (coalesce(public.has_role((select auth.uid()),'admin'::public.app_role),false));

create policy "monthly entries own or staff read" on public.monthly_musabaqah_entries
for select to authenticated using (
  student_id=(select auth.uid())
  or coalesce(public.has_role((select auth.uid()),'admin'::public.app_role),false)
  or coalesce(public.has_role((select auth.uid()),'teacher'::public.app_role),false)
  or exists (
    select 1 from public.monthly_musabaqah_fixtures f
    where f.entry_id=monthly_musabaqah_entries.id and f.status='published'
  )
);
create policy "monthly entries own registration" on public.monthly_musabaqah_entries
for insert to authenticated with check (
  student_id=(select auth.uid())
  and status='registered'
  and preliminary_score is null and final_score is null and approved_qualifier=false
  and exists (
    select 1 from public.monthly_musabaqah_events e
    join public.monthly_musabaqah_categories c on c.event_id=e.id
    where e.id=monthly_musabaqah_entries.event_id
      and c.id=monthly_musabaqah_entries.category_id and c.enabled=true
      and e.status='registration_open'
      and (e.registration_opens_at is null or e.registration_opens_at <= now())
      and (e.registration_closes_at is null or e.registration_closes_at > now())
      and exists (
        select 1 from public.profiles p
        where p.user_id=(select auth.uid())
          and coalesce(p.level,'')=monthly_musabaqah_entries.class_name
          and coalesce(p.course_level,p.level,'')=monthly_musabaqah_entries.level_name
      )
  )
);
create policy "monthly entries admin manage" on public.monthly_musabaqah_entries
for all to authenticated using (coalesce(public.has_role((select auth.uid()),'admin'::public.app_role),false))
with check (coalesce(public.has_role((select auth.uid()),'admin'::public.app_role),false));

create policy "monthly fixtures visible to participants and staff" on public.monthly_musabaqah_fixtures
for select to authenticated using (
  status='published'
  or exists (select 1 from public.monthly_musabaqah_entries en where en.id=entry_id and en.student_id=(select auth.uid()))
  or coalesce(public.has_role((select auth.uid()),'admin'::public.app_role),false)
  or coalesce(public.has_role((select auth.uid()),'teacher'::public.app_role),false)
);
create policy "monthly fixtures admin manage" on public.monthly_musabaqah_fixtures
for all to authenticated using (coalesce(public.has_role((select auth.uid()),'admin'::public.app_role),false))
with check (coalesce(public.has_role((select auth.uid()),'admin'::public.app_role),false));

create policy "monthly audit admin read" on public.monthly_musabaqah_audit
for select to authenticated using (coalesce(public.has_role((select auth.uid()),'admin'::public.app_role),false));
create policy "monthly audit admin insert" on public.monthly_musabaqah_audit
for insert to authenticated with check (coalesce(public.has_role((select auth.uid()),'admin'::public.app_role),false));

create or replace function public.monthly_musabaqah_generate_preliminary_fixtures(p_event_id uuid)
returns integer language plpgsql security invoker set search_path=public
as $$
declare v_count integer;
begin
  if not coalesce(public.has_role((select auth.uid()),'admin'::public.app_role),false) then
    raise exception 'Only administrators can generate preliminary fixtures';
  end if;
  if not exists (select 1 from public.monthly_musabaqah_events where id=p_event_id) then
    raise exception 'Monthly competition not found';
  end if;
  if exists (select 1 from public.monthly_musabaqah_fixtures where event_id=p_event_id and stage='preliminary' and status <> 'draft') then
    raise exception 'Preliminary fixtures are already published; unpublish them before regenerating';
  end if;
  delete from public.monthly_musabaqah_fixtures where event_id=p_event_id and stage='preliminary';
  insert into public.monthly_musabaqah_fixtures
    (event_id,category_id,stage,entry_id,fixture_number,group_label,scheduled_at,status,created_by)
  select e.event_id,e.category_id,'preliminary',e.id,
    row_number() over (partition by e.category_id order by e.class_name,e.level_name,e.student_name,e.id)::integer,
    concat(e.class_name,' · ',e.level_name),ev.preliminary_starts_at,'draft',(select auth.uid())
  from public.monthly_musabaqah_entries e
  join public.monthly_musabaqah_events ev on ev.id=e.event_id
  where e.event_id=p_event_id and e.status='approved';
  get diagnostics v_count=row_count;
  insert into public.monthly_musabaqah_audit(event_id,actor_id,action,details)
    values (p_event_id,(select auth.uid()),'preliminary_fixtures_generated',jsonb_build_object('fixture_count',v_count));
  return v_count;
end;
$$;

create or replace function public.monthly_musabaqah_generate_final_fixtures(p_category_id uuid)
returns integer language plpgsql security invoker set search_path=public
as $$
declare v_event_id uuid; v_limit integer; v_count integer;
begin
  if not coalesce(public.has_role((select auth.uid()),'admin'::public.app_role),false) then
    raise exception 'Only administrators can generate final fixtures';
  end if;
  select c.event_id,e.qualifiers_per_level into v_event_id,v_limit
  from public.monthly_musabaqah_categories c
  join public.monthly_musabaqah_events e on e.id=c.event_id
  where c.id=p_category_id and c.enabled=true;
  if v_event_id is null then raise exception 'Competition category not found'; end if;
  if exists (select 1 from public.monthly_musabaqah_fixtures where category_id=p_category_id and stage='final' and status <> 'draft') then
    raise exception 'Final fixtures are already published; unpublish them before regenerating';
  end if;
  if exists (select 1 from public.monthly_musabaqah_entries where category_id=p_category_id and status='approved' and preliminary_score is null) then
    raise exception 'Every approved preliminary participant must have a score before final fixtures are generated';
  end if;
  delete from public.monthly_musabaqah_fixtures where category_id=p_category_id and stage='final';
  with preliminary_ranks as (
    select id,rank() over (partition by lower(trim(level_name)) order by preliminary_score desc nulls last) as level_rank
    from public.monthly_musabaqah_entries
    where category_id=p_category_id and status='approved' and preliminary_score is not null
  )
  update public.monthly_musabaqah_entries en set preliminary_rank=pr.level_rank,updated_at=now()
  from preliminary_ranks pr where en.id=pr.id;

  with ranked as (
    select en.id,en.class_name,en.level_name,
      rank() over (partition by lower(trim(en.level_name)) order by en.preliminary_score desc nulls last) as level_rank
    from public.monthly_musabaqah_entries en
    where en.category_id=p_category_id and en.status='approved' and en.preliminary_score is not null
  ), winners as (
    select id,class_name,level_name,row_number() over(order by level_name,class_name,level_rank,id)::integer as fixture_no
    from ranked where level_rank <= v_limit
  )
  insert into public.monthly_musabaqah_fixtures
    (event_id,category_id,stage,entry_id,fixture_number,group_label,scheduled_at,status,created_by)
  select v_event_id,p_category_id,'final',id,fixture_no,
    concat(class_name,' · ',level_name,' · Qualifier ',fixture_no),
    (select final_starts_at from public.monthly_musabaqah_events where id=v_event_id),
    'draft',(select auth.uid())
  from winners;
  update public.monthly_musabaqah_entries en
  set approved_qualifier=exists(select 1 from public.monthly_musabaqah_fixtures f where f.category_id=p_category_id and f.stage='final' and f.entry_id=en.id),
      updated_at=now()
  where en.category_id=p_category_id;
  select count(*) into v_count from public.monthly_musabaqah_fixtures where category_id=p_category_id and stage='final';
  update public.monthly_musabaqah_events set status='qualification_review',updated_at=now() where id=v_event_id and status in ('preliminary','qualification_review');
  insert into public.monthly_musabaqah_audit(event_id,actor_id,action,details)
    values(v_event_id,(select auth.uid()),'final_fixtures_generated',jsonb_build_object('category_id',p_category_id,'qualifier_count',v_count,'qualifiers_per_level',v_limit));
  return v_count;
end;
$$;

create or replace function public.monthly_musabaqah_rank_finalists(p_category_id uuid)
returns integer language plpgsql security invoker set search_path=public
as $$
declare v_count integer;
begin
  if not coalesce(public.has_role((select auth.uid()),'admin'::public.app_role),false) then
    raise exception 'Only administrators can rank final results';
  end if;
  with ranked as (
    select id,rank() over(order by final_score desc nulls last)::integer as place
    from public.monthly_musabaqah_entries
    where category_id=p_category_id and approved_qualifier=true and status='approved' and final_score is not null
  )
  update public.monthly_musabaqah_entries e set final_rank=r.place,updated_at=now()
  from ranked r where e.id=r.id;
  get diagnostics v_count=row_count;
  insert into public.monthly_musabaqah_audit(event_id,actor_id,action,details)
    select event_id,(select auth.uid()),'final_results_ranked',jsonb_build_object('category_id',p_category_id,'ranked_count',v_count)
    from public.monthly_musabaqah_categories where id=p_category_id;
  return v_count;
end;
$$;

grant select,insert,update,delete on public.monthly_musabaqah_events to authenticated;
grant select,insert,update,delete on public.monthly_musabaqah_categories to authenticated;
grant select,insert,update,delete on public.monthly_musabaqah_entries to authenticated;
grant select,insert,update,delete on public.monthly_musabaqah_fixtures to authenticated;
grant select,insert on public.monthly_musabaqah_audit to authenticated;
grant execute on function public.monthly_musabaqah_generate_preliminary_fixtures(uuid) to authenticated;
grant execute on function public.monthly_musabaqah_generate_final_fixtures(uuid) to authenticated;
grant execute on function public.monthly_musabaqah_rank_finalists(uuid) to authenticated;

comment on table public.monthly_musabaqah_events is 'Monthly academy Musābaqah organiser for preliminary and final stages.';
comment on table public.monthly_musabaqah_fixtures is 'Per-student scheduled fixture rows for class-based preliminary rounds and finals.';
