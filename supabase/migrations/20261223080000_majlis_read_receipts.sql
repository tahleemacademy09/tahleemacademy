-- Make Al-Majlis read receipts reliable for every conversation member.
-- A reader can only mark messages in a channel they belong to, and only
-- messages sent by other people are marked as read.
create or replace function public.majlis_mark_seen(p_channel uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  changed integer := 0;
begin
  if me is null or not exists (
    select 1 from public.chat_members
    where channel_id = p_channel and user_id = me
  ) then
    return 0;
  end if;

  update public.chat_messages cm
     set seen_by = array_append(coalesce(cm.seen_by, '{}'::uuid[]), me)
   where cm.channel_id = p_channel
     and cm.user_id <> me
     and not (me = any(coalesce(cm.seen_by, '{}'::uuid[])));

  get diagnostics changed = row_count;
  return changed;
end;
$$;

revoke all on function public.majlis_mark_seen(uuid) from public;
grant execute on function public.majlis_mark_seen(uuid) to authenticated;
