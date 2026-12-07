-- Repair historical notification destinations and keep the route corrections reproducible.
-- Seerah notifications open the full Seerah reader; Quran and Hifdh open their own study areas.
update public.notifications
set link = case
  when title ilike '%Seerah:%' then '/student/seerah'
  when title ilike '%Daily Quranic Verse%' then '/student/quran'
  when title ilike '%Daily Hadith%' then '/student'
  when title ilike '%Daily Hifdh Reminder%' then '/student/hifdh'
  else link
end
where type = 'daily_content'
  and (link = '/student/dashboard' or link is null or btrim(link) = '');

-- Old generic dashboard links are made role-aware.
update public.notifications n
set link = case
  when exists (select 1 from public.user_roles ur where ur.user_id = n.user_id and ur.role::text = 'admin') then '/admin'
  when exists (select 1 from public.user_roles ur where ur.user_id = n.user_id and ur.role::text = 'teacher') then '/teacher'
  else '/student'
end
where n.type = 'daily_ai_reminder' and n.link = '/dashboard';

-- Old app-update links are made role-aware.
update public.notifications n
set link = case
  when exists (select 1 from public.user_roles ur where ur.user_id = n.user_id and ur.role::text = 'admin') then '/admin/app-releases'
  when exists (select 1 from public.user_roles ur where ur.user_id = n.user_id and ur.role::text = 'teacher') then '/teacher/app'
  else '/student/app'
end
where n.type = 'app_update' and n.link = '/app-update';

-- Legacy result links used /exams/:examId/results/:attemptId; the app's current
-- results route is /student/results/:attemptId.
update public.notifications
set link = regexp_replace(link, '^/exams/[^/]+/results/([^/?#]+).*$','/student/results/\1')
where type = 'result_released' and link like '/exams/%/results/%';

-- Give older notifications with no destination a useful role-specific landing page.
update public.notifications n
set link = case
  when n.type in ('announcement','general') then
    case
      when exists (select 1 from public.user_roles ur where ur.user_id=n.user_id and ur.role::text='admin') then '/admin/notifications'
      when exists (select 1 from public.user_roles ur where ur.user_id=n.user_id and ur.role::text='teacher') then '/teacher/announcements'
      else '/student'
    end
  when n.type = 'exam' then
    case
      when exists (select 1 from public.user_roles ur where ur.user_id=n.user_id and ur.role::text='admin') then '/admin/exams'
      when exists (select 1 from public.user_roles ur where ur.user_id=n.user_id and ur.role::text='teacher') then '/teacher/exams'
      else '/student/exams'
    end
  else n.link
end
where (n.link is null or btrim(n.link) = '')
  and n.type in ('announcement','general','exam');
