-- Notify every admin when a new Ramadan reading-class registration is created.
-- Notifications use the shared notifications pipeline (in-app + configured push dispatch).
create or replace function public.notify_admins_reading_class_registration()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, title, message, type, link, is_read, created_at)
  select
    ur.user_id,
    'New Ramadan Reading Class Registration',
    coalesce(nullif(new.full_name, ''), 'A student') || ' has registered for ' ||
      coalesce((select c.title from public.reading_class_cohorts c where c.id = new.cohort_id), 'the Ramadan reading class') ||
      '. Review the application and confirm the student.',
    'info',
    '/ramadan-programs',
    false,
    now()
  from public.user_roles ur
  where ur.role = 'admin'
  on conflict do nothing;

  return new;
end;
$$;

drop trigger if exists reading_class_registration_admin_notification
  on public.reading_class_registrations;

create trigger reading_class_registration_admin_notification
after insert on public.reading_class_registrations
for each row execute function public.notify_admins_reading_class_registration();

-- Enable Supabase Realtime so the open admin settings panel can show an immediate toast.
do $$
begin
  alter publication supabase_realtime add table public.reading_class_registrations;
exception
  when duplicate_object then null;
  when undefined_object then null;
end;
$$;
