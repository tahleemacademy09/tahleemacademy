-- Link each public Reading Class cohort to the standard Tahleem subject workspace.
-- This lets the class use the same syllabus, lessons, materials, recordings and
-- assignments data/components as every other subject.

alter table public.reading_class_cohorts
  add column if not exists subject_id uuid references public.subjects(id) on delete set null;

do $$
declare
  v_cohort record;
  v_subject_id uuid;
begin
  for v_cohort in
    select id, title, title_ar, description, description_ar
    from public.reading_class_cohorts
    where subject_id is null
  loop
    insert into public.subjects (
      title, title_ar, description, description_ar, is_active, icon,
      total_sessions, level, levels, visibility, materials_locked,
      is_compulsory, delivery_mode, term_mode
    ) values (
      v_cohort.title, v_cohort.title_ar, v_cohort.description, v_cohort.description_ar,
      true, 'BookOpen', 12, 'beginner',
      array['beginner','intermediate','advanced']::text[], 'all', false,
      true, 'group', 'all'
    ) returning id into v_subject_id;

    update public.reading_class_cohorts
      set subject_id = v_subject_id
      where id = v_cohort.id;
  end loop;
end $$;

create index if not exists reading_class_cohorts_subject_idx
  on public.reading_class_cohorts(subject_id);
