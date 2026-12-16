-- Ramadan Journey v2: memorisation content, daily revision scores, general revision classes (every 3 days),
-- teacher evaluations and the leaderboard. Existing table ramadan_journey_progress (stage ticks) is reused unchanged.

create table if not exists public.ramadan_memo_items (
  id uuid primary key default gen_random_uuid(),
  season integer not null default 1448,
  day integer not null check (day between 1 and 30),
  track text not null check (track in ('quran','hadith','matn')),
  title text not null,
  title_ar text,
  arabic text,                       -- hadith / matn text. For track 'quran' leave empty and set surah + ayahs instead.
  meaning text,
  meaning_ar text,
  source text,
  surah integer check (surah is null or surah between 1 and 114),
  from_ayah integer check (from_ayah is null or from_ayah > 0),
  to_ayah integer check (to_ayah is null or to_ayah > 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists ramadan_memo_items_idx on public.ramadan_memo_items (season, day, track, sort_order);

create table if not exists public.ramadan_daily_scores (
  user_id uuid not null references auth.users(id) on delete cascade,
  season integer not null default 1448,
  day integer not null check (day between 1 and 30),
  track text not null check (track in ('quran','hadith','matn')),
  score integer not null check (score between 0 and 100),
  mistakes integer not null default 0,
  attempts integer not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, season, day, track)
);

create table if not exists public.ramadan_general_classes (
  id uuid primary key default gen_random_uuid(),
  season integer not null default 1448,
  cycle integer not null check (cycle between 1 and 10),
  title text,
  starts_at timestamptz,
  duration_minutes integer not null default 60,
  join_url text,
  unique (season, cycle)
);

create table if not exists public.ramadan_class_evaluations (
  user_id uuid not null references auth.users(id) on delete cascade,
  season integer not null default 1448,
  cycle integer not null check (cycle between 1 and 10),
  score integer not null check (score between 0 and 100),
  note text,
  evaluated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (user_id, season, cycle)
);

alter table public.ramadan_memo_items enable row level security;
alter table public.ramadan_daily_scores enable row level security;
alter table public.ramadan_general_classes enable row level security;
alter table public.ramadan_class_evaluations enable row level security;

create policy "memo items read" on public.ramadan_memo_items for select to authenticated using (true);
create policy "memo items admin" on public.ramadan_memo_items for all to authenticated
  using (coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false))
  with check (coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false));

-- scores are written only through submit_ramadan_score(); students read their own, admins read all
create policy "scores own read" on public.ramadan_daily_scores for select to authenticated
  using (user_id = auth.uid() or coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false));

-- the class link is NOT readable directly: students get it through get_ramadan_class_link() after finishing the 3 days
create policy "classes admin" on public.ramadan_general_classes for all to authenticated
  using (coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false))
  with check (coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false));

create policy "evaluations own read" on public.ramadan_class_evaluations for select to authenticated
  using (user_id = auth.uid() or coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false));
create policy "evaluations staff write" on public.ramadan_class_evaluations for all to authenticated
  using (coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false) or coalesce(public.has_role(auth.uid(), 'teacher'::public.app_role), false))
  with check (coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false) or coalesce(public.has_role(auth.uid(), 'teacher'::public.app_role), false));

-- keep the BEST score of the day for a track
create or replace function public.submit_ramadan_score(p_season integer, p_day integer, p_track text, p_score integer, p_mistakes integer default 0)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_day not between 1 and 30 or p_track not in ('quran','hadith','matn') or p_score not between 0 and 100 then
    raise exception 'invalid score';
  end if;
  insert into public.ramadan_daily_scores (user_id, season, day, track, score, mistakes)
  values (auth.uid(), p_season, p_day, p_track, p_score, greatest(0, coalesce(p_mistakes, 0)))
  on conflict (user_id, season, day, track) do update set
    attempts = ramadan_daily_scores.attempts + 1,
    score = greatest(ramadan_daily_scores.score, excluded.score),
    mistakes = case when excluded.score > ramadan_daily_scores.score then excluded.mistakes else ramadan_daily_scores.mistakes end,
    updated_at = now();
end $$;
grant execute on function public.submit_ramadan_score(integer, integer, text, integer, integer) to authenticated;

-- class schedule WITHOUT the link (safe for every signed-in student)
create or replace function public.get_ramadan_classes(p_season integer default 1448)
returns table (cycle integer, title text, starts_at timestamptz, duration_minutes integer, has_link boolean)
language sql stable security definer set search_path = public as $$
  select cycle, title, starts_at, duration_minutes, coalesce(join_url, '') <> ''
  from public.ramadan_general_classes where season = p_season order by cycle;
$$;
grant execute on function public.get_ramadan_classes(integer) to authenticated;

-- the link is released only once the student has finished all 4 stages of the 3 days of that cycle
create or replace function public.get_ramadan_class_link(p_season integer, p_cycle integer)
returns text language plpgsql stable security definer set search_path = public as $$
declare ok integer; link text;
begin
  if auth.uid() is null then return null; end if;
  select count(*) into ok from public.ramadan_journey_progress p
   where p.user_id = auth.uid() and p.season = p_season
     and p.task_id ~ '^d[0-9]+-(knowledge|quran|hadith|matn)$'
     and split_part(substr(p.task_id, 2), '-', 1)::int between (p_cycle - 1) * 3 + 1 and p_cycle * 3;
  if ok < 12 and not coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false) then return null; end if;
  select join_url into link from public.ramadan_general_classes where season = p_season and cycle = p_cycle;
  return link;
end $$;
grant execute on function public.get_ramadan_class_link(integer, integer) to authenticated;

-- leaderboard: points = sum of best daily scores (max 300 a day) + 3 x each class evaluation (0-100)
create or replace function public.ramadan_leaderboard(p_season integer default 1448, p_limit integer default 100)
returns table (user_id uuid, full_name text, points bigint, daily_points bigint, class_points bigint, active_days integer,
               streak integer, quran_avg integer, hadith_avg integer, matn_avg integer, rank bigint)
language sql stable security definer set search_path = public as $$
  with sc as (select * from public.ramadan_daily_scores where season = p_season),
  days_ok as (select distinct s.user_id, s.day from sc s where s.score >= 70),
  isl as (select d.user_id, d.day, d.day - row_number() over (partition by d.user_id order by d.day) as g from days_ok d),
  runs as (select i.user_id, i.g, count(*)::int as n, max(i.day) as last_day from isl i group by i.user_id, i.g),
  streaks as (select distinct on (r.user_id) r.user_id, r.n from runs r order by r.user_id, r.last_day desc),
  agg as (
    select s.user_id,
      sum(s.score) as daily,
      count(distinct s.day) filter (where s.score >= 70)::int as active_days,
      coalesce(round(avg(s.score) filter (where s.track = 'quran')), 0)::int as quran_avg,
      coalesce(round(avg(s.score) filter (where s.track = 'hadith')), 0)::int as hadith_avg,
      coalesce(round(avg(s.score) filter (where s.track = 'matn')), 0)::int as matn_avg
    from sc s group by s.user_id),
  cls as (select e.user_id, sum(e.score) * 3 as pts from public.ramadan_class_evaluations e where e.season = p_season group by e.user_id),
  everyone as (select user_id from agg union select user_id from cls)
  select e.user_id, coalesce(pr.full_name, 'Student'),
    (coalesce(a.daily, 0) + coalesce(c.pts, 0))::bigint,
    coalesce(a.daily, 0)::bigint, coalesce(c.pts, 0)::bigint,
    coalesce(a.active_days, 0), coalesce(st.n, 0),
    coalesce(a.quran_avg, 0), coalesce(a.hadith_avg, 0), coalesce(a.matn_avg, 0),
    rank() over (order by coalesce(a.daily, 0) + coalesce(c.pts, 0) desc)
  from everyone e
  left join agg a on a.user_id = e.user_id
  left join cls c on c.user_id = e.user_id
  left join streaks st on st.user_id = e.user_id
  left join public.profiles pr on pr.user_id = e.user_id
  order by 3 desc, 2
  limit p_limit;
$$;
grant execute on function public.ramadan_leaderboard(integer, integer) to authenticated;
