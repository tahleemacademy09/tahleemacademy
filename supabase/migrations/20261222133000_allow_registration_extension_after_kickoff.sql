-- Allow registration to be reopened by an admin extending its deadline,
-- including after the competition kickoff. The competition remains live;
-- the registration window alone controls whether a new registration is accepted.
create or replace function public.prevent_musabaqah_registration_after_start()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_event record;
begin
  select status, registration_opens_at, registration_closes_at
    into v_event
    from public.general_musabaqah_events
   where id = new.event_id
   for share;

  if not found then
    raise exception 'This competition no longer exists.';
  end if;

  if v_event.status not in ('registration_open', 'in_progress', 'paused')
     or (v_event.registration_opens_at is not null and v_event.registration_opens_at > now())
     or (v_event.registration_closes_at is not null and v_event.registration_closes_at <= now()) then
    raise exception 'Registration is closed. The registration window has ended or has not opened yet.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_prevent_musabaqah_registration_after_start
  on public.general_musabaqah_registrations;

create trigger trg_prevent_musabaqah_registration_after_start
before insert on public.general_musabaqah_registrations
for each row execute function public.prevent_musabaqah_registration_after_start();
