-- Limit class rings to the actual student roster and assigned teaching team.
-- Admins continue to receive every class ring for academy-wide oversight.
create or replace function public.ring_class(p_slot uuid, p_force boolean default false)
returns integer
language plpgsql
security definer
set search_path = public
as $function$
declare
  s record;
  v_title text;
  v_title_ar text;
  v_day text := to_char(now() at time zone 'Africa/Lagos', 'YYYYMMDD');
  v_n integer := 0;
  v_m integer := 0;
  v_a integer := 0;
begin
  if coalesce(auth.role(), '') in ('anon','authenticated')
     and not coalesce(public.has_role(auth.uid(), 'admin'::public.app_role), false)
  then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  select * into s from public.subject_timetable where id = p_slot;
  if not found or s.is_active is not true then return 0; end if;
  if not p_force and extract(dow from (now() at time zone 'Africa/Lagos'))::int <> s.day_of_week then return 0; end if;
  if s.term_id is not null and not exists (select 1 from public.academic_terms t where t.id = s.term_id and t.is_current) then return 0; end if;
  if (select c.enabled from public.class_notification_settings c where c.subject_id = s.subject_id) is false then return 0; end if;

  select title, title_ar into v_title, v_title_ar from public.subjects where id = s.subject_id;

  -- Only enrolled/assigned students matching this timetable slot's level scope.
  insert into public.notifications
    (user_id, subject_id, type, priority, title, title_ar, message, message_ar, link, is_read, dedup_key)
  select r.user_id, s.subject_id, 'class_ring', 'high',
    '🔔 Class starting now: ' || coalesce(v_title, 'Class'),
    '🔔 بدأ الدرس الآن: ' || coalesce(v_title_ar, v_title, 'الدرس'),
    'Tap Join to enter the classroom.', 'اضغط انضمام لدخول الفصل.',
    '/student/live-classes?subject=' || s.subject_id || '&join=1',
    false, 'class_ring:' || s.id || ':' || v_day || ':' || r.user_id
  from public.get_subject_roster_ids(s.subject_id) r
  join public.profiles p on p.user_id = r.user_id
  where p.role = 'student'
    and (s.levels is null or cardinality(s.levels) = 0 or p.level = any(s.levels))
  on conflict (dedup_key) where dedup_key is not null do nothing;
  get diagnostics v_n = row_count;

  -- Only the teacher(s) assigned to this timetable slot.
  insert into public.notifications
    (user_id, subject_id, type, priority, title, title_ar, message, message_ar, link, is_read, dedup_key)
  select t.u::uuid, s.subject_id, 'class_ring', 'high',
    '🔔 Your class is due: ' || coalesce(v_title, 'Class'),
    '🔔 حان موعد درسك: ' || coalesce(v_title_ar, v_title, 'الدرس'),
    'Tap to open the class and start.', 'اضغط لفتح الدرس والبدء.',
    '/teacher/classes?subject=' || s.subject_id,
    false, 'class_ring:' || s.id || ':' || v_day || ':' || t.u
  from (
    select s.teacher_id::text as u
    union
    select x from unnest(coalesce(s.teacher_ids, '{}'::text[])) as x
  ) t
  join public.user_roles ur on ur.user_id = t.u::uuid and ur.role::text = 'teacher'
  where t.u is not null
    and t.u ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  on conflict (dedup_key) where dedup_key is not null do nothing;
  get diagnostics v_m = row_count;

  -- Admins intentionally receive all class rings for oversight.
  insert into public.notifications
    (user_id, subject_id, type, priority, title, title_ar, message, message_ar, link, is_read, dedup_key)
  select a.user_id, s.subject_id, 'class_ring', 'high',
    '🔔 Class starting now: ' || coalesce(v_title, 'Class'),
    '🔔 بدأ الدرس الآن: ' || coalesce(v_title_ar, v_title, 'الدرس'),
    'Tap to open the live class.', 'اضغط لفتح الدرس المباشر.',
    '/admin/live-classes?subject=' || s.subject_id,
    false, 'class_ring:' || s.id || ':' || v_day || ':' || a.user_id
  from (select distinct ur.user_id from public.user_roles ur where ur.role::text = 'admin') a
  on conflict (dedup_key) where dedup_key is not null do nothing;
  get diagnostics v_a = row_count;

  return v_n + v_m + v_a;
end
$function$;