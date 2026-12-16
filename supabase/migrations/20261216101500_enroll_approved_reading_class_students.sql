-- Enroll approved signed-in Reading Class registrants in the linked subject.
-- Anonymous registrants continue to use the public access-code flow.

create or replace function public.sync_reading_class_subject_enrollment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_subject_id uuid;
begin
  if new.user_id is null or new.status <> 'approved' then
    return new;
  end if;

  select subject_id into v_subject_id
  from public.reading_class_cohorts
  where id = new.cohort_id;

  if v_subject_id is not null then
    insert into public.student_subject_enrollments
      (student_id, subject_id, level, is_compulsory, status)
    values (new.user_id, v_subject_id, 'beginner', true, 'active')
    on conflict (student_id, subject_id)
    do update set status = 'active', updated_at = now();
  end if;

  return new;
end;
$$;

drop trigger if exists reading_class_subject_enrollment_sync
  on public.reading_class_registrations;

create trigger reading_class_subject_enrollment_sync
after insert or update of user_id, status, cohort_id
on public.reading_class_registrations
for each row
execute function public.sync_reading_class_subject_enrollment();

create or replace function public.check_reading_class_registration(
  p_cohort_id uuid,
  p_code text
)
returns table (full_name text, status text)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null then
    update public.reading_class_registrations
      set user_id = coalesce(user_id, auth.uid())
      where cohort_id = p_cohort_id
        and access_code = upper(trim(p_code));
  end if;

  return query
    select r.full_name, r.status
    from public.reading_class_registrations r
    where r.cohort_id = p_cohort_id
      and r.access_code = upper(trim(p_code));
end;
$$;

grant execute on function public.check_reading_class_registration(uuid, text)
  to anon, authenticated;

insert into public.student_subject_enrollments
  (student_id, subject_id, level, is_compulsory, status)
select r.user_id, c.subject_id, 'beginner', true, 'active'
from public.reading_class_registrations r
join public.reading_class_cohorts c on c.id = r.cohort_id
where r.user_id is not null
  and r.status = 'approved'
  and c.subject_id is not null
on conflict (student_id, subject_id)
do update set status = 'active', updated_at = now();
