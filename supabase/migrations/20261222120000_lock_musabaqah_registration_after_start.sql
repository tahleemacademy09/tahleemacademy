-- Registration is permanently closed once a Musabaqah starts, even if an admin
-- later edits/extends the registration deadline or accidentally reopens its status.
create or replace function public.prevent_musabaqah_registration_after_start()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event record;
  v_timezone text;
  v_kickoff timestamptz;
begin
  select status, start_time, competition_date, timezone,
         registration_opens_at, registration_closes_at
    into v_event
    from public.general_musabaqah_events
   where id = new.event_id
   for share;

  if not found then
    raise exception 'This competition no longer exists.';
  end if;

  v_timezone := coalesce(nullif(v_event.timezone, ''), 'Africa/Lagos');

  if v_event.start_time is not null then
    if v_event.competition_date is not null then
      v_kickoff := (
        v_event.competition_date::date
        + (v_event.start_time at time zone v_timezone)::time
      ) at time zone v_timezone;
    else
      v_kickoff := v_event.start_time;
    end if;
  elsif v_event.competition_date is not null then
    v_kickoff := v_event.competition_date::date::timestamp at time zone v_timezone;
  end if;

  if v_event.status <> 'registration_open'
     or (v_kickoff is not null and v_kickoff <= now())
     or (v_event.registration_opens_at is not null and v_event.registration_opens_at > now())
     or (v_event.registration_closes_at is not null and v_event.registration_closes_at <= now()) then
    raise exception 'Registration is closed because this competition has started or its registration window has ended.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_prevent_musabaqah_registration_after_start
  on public.general_musabaqah_registrations;

create trigger trg_prevent_musabaqah_registration_after_start
before insert on public.general_musabaqah_registrations
for each row execute function public.prevent_musabaqah_registration_after_start();
