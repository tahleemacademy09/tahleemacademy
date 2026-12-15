-- Pre-Ramadan basic Quran reading class: cohorts, per-class schedule, registrations.
-- Public visitors use SECURITY DEFINER RPCs; join links are only released to approved registrants.

create table if not exists public.reading_class_cohorts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  title_ar text,
  description text,
  description_ar text,
  starts_on date,
  status text not null default 'draft' check (status in ('draft','open','closed')),
  capacity integer check (capacity is null or capacity > 0),
  auto_approve boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.reading_class_sessions (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references public.reading_class_cohorts(id) on delete cascade,
  session_number integer not null check (session_number > 0),
  title text not null,
  title_ar text,
  topic text,
  topic_ar text,
  starts_at timestamptz not null,
  duration_minutes integer not null default 45 check (duration_minutes between 10 and 240),
  join_url text,
  created_at timestamptz not null default now(),
  unique (cohort_id, session_number)
);

create table if not exists public.reading_class_registrations (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references public.reading_class_cohorts(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  full_name text not null check (char_length(full_name) between 2 and 120),
  phone text not null check (char_length(phone) between 6 and 30),
  email text check (email is null or char_length(email) <= 200),
  level text not null default 'beginner' check (level in ('beginner','knows_letters','slow_reader')),
  preferred_slot text check (preferred_slot in ('fajr','morning','afternoon','evening','night')),
  notes text check (notes is null or char_length(notes) <= 500),
  access_code text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  unique (cohort_id, phone)
);

create index if not exists reading_class_sessions_cohort_idx on public.reading_class_sessions (cohort_id, starts_at);
create index if not exists reading_class_regs_cohort_idx on public.reading_class_registrations (cohort_id, status);

alter table public.reading_class_cohorts enable row level security;
alter table public.reading_class_sessions enable row level security;
alter table public.reading_class_registrations enable row level security;

-- Cohorts: visible to everyone once published; admins manage.
create policy "reading cohorts read" on public.reading_class_cohorts for select
  using (status <> 'draft' or coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false));
create policy "reading cohorts admin" on public.reading_class_cohorts for all
  using (coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false))
  with check (coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false));

-- Sessions hold join links, so only admins touch the table; the public reads via RPC.
create policy "reading sessions admin" on public.reading_class_sessions for all
  using (coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false))
  with check (coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false));

-- Registrations: admins manage; a signed-in registrant can read their own rows. Inserts go through the RPC.
create policy "reading regs admin" on public.reading_class_registrations for all
  using (coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false))
  with check (coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false));
create policy "reading regs own" on public.reading_class_registrations for select
  using (user_id is not null and user_id = auth.uid());

create or replace function public.register_reading_class(
  p_cohort_id uuid, p_full_name text, p_phone text, p_email text,
  p_level text, p_preferred_slot text, p_notes text
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_cohort public.reading_class_cohorts;
  v_phone text := regexp_replace(trim(coalesce(p_phone, '')), '[^0-9+]', '', 'g');
  v_existing text;
  v_count integer;
  v_code text;
begin
  select * into v_cohort from public.reading_class_cohorts where id = p_cohort_id;
  if not found or v_cohort.status <> 'open' then
    raise exception 'Registration is not open for this class';
  end if;

  select access_code into v_existing from public.reading_class_registrations
    where cohort_id = p_cohort_id and phone = v_phone;
  if found then return v_existing; end if;

  if v_cohort.capacity is not null then
    select count(*) into v_count from public.reading_class_registrations
      where cohort_id = p_cohort_id and status <> 'rejected';
    if v_count >= v_cohort.capacity then raise exception 'This class is full'; end if;
  end if;

  v_code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
  insert into public.reading_class_registrations
    (cohort_id, user_id, full_name, phone, email, level, preferred_slot, notes, access_code, status)
  values
    (p_cohort_id, auth.uid(), trim(p_full_name), v_phone, nullif(trim(coalesce(p_email, '')), ''),
     coalesce(nullif(p_level, ''), 'beginner'), nullif(p_preferred_slot, ''), nullif(trim(coalesce(p_notes, '')), ''),
     v_code, case when v_cohort.auto_approve then 'approved' else 'pending' end);
  return v_code;
end $$;

create or replace function public.get_reading_class_schedule(p_cohort_id uuid)
returns table (id uuid, session_number integer, title text, title_ar text, topic text, topic_ar text,
               starts_at timestamptz, duration_minutes integer, has_link boolean)
language sql stable security definer set search_path = public as $$
  select s.id, s.session_number, s.title, s.title_ar, s.topic, s.topic_ar, s.starts_at, s.duration_minutes,
         (s.join_url is not null and s.join_url <> '')
  from public.reading_class_sessions s
  join public.reading_class_cohorts c on c.id = s.cohort_id
  where s.cohort_id = p_cohort_id and c.status <> 'draft'
  order by s.starts_at;
$$;

create or replace function public.check_reading_class_registration(p_cohort_id uuid, p_code text)
returns table (full_name text, status text)
language sql stable security definer set search_path = public as $$
  select r.full_name, r.status from public.reading_class_registrations r
  where r.cohort_id = p_cohort_id and r.access_code = upper(trim(p_code));
$$;

create or replace function public.get_reading_class_join_url(p_session_id uuid, p_code text)
returns text
language sql stable security definer set search_path = public as $$
  select s.join_url from public.reading_class_sessions s
  where s.id = p_session_id
    and (
      coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false)
      or exists (select 1 from public.reading_class_registrations r
                 where r.cohort_id = s.cohort_id and r.access_code = upper(trim(p_code)) and r.status = 'approved')
    );
$$;

grant execute on function public.register_reading_class(uuid, text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.get_reading_class_schedule(uuid) to anon, authenticated;
grant execute on function public.check_reading_class_registration(uuid, text) to anon, authenticated;
grant execute on function public.get_reading_class_join_url(uuid, text) to anon, authenticated;
