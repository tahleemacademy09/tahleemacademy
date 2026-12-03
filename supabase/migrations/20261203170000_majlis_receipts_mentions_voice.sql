-- Al-Majlis delivery receipts, mention notifications and member directory.
create or replace function public.majlis_member_directory()
returns table(user_id uuid, full_name text, full_name_ar text, avatar_url text, level text, kind text)
language sql stable security definer set search_path = public
as $$
  select p.user_id, p.full_name, p.full_name_ar, p.avatar_url, p.level,
    case when public.has_role(p.user_id,'admin'::app_role) then 'admin'
         when public.has_role(p.user_id,'teacher'::app_role) then 'teacher'
         else 'student' end as kind
  from public.profiles p
  where auth.uid() is not null and p.user_id is not null and p.user_id <> auth.uid()
  order by p.full_name nulls last
  limit 1000;
$$;
revoke all on function public.majlis_member_directory() from public;
grant execute on function public.majlis_member_directory() to authenticated;

drop function if exists public.majlis_mark_delivered(uuid);
create function public.majlis_mark_delivered(p_channel uuid)
returns integer language plpgsql security definer set search_path=public as $$
declare me uuid := auth.uid(); n integer := 0;
begin
  if me is null or not exists(select 1 from public.chat_members where channel_id=p_channel and user_id=me) then return 0; end if;
  update public.chat_messages cm
     set delivered_to = array_append(coalesce(cm.delivered_to,'{}'::uuid[]),me)
   where cm.channel_id=p_channel and cm.user_id <> me
     and not (me=any(coalesce(cm.delivered_to,'{}'::uuid[])));
  get diagnostics n=row_count;
  return n;
end $$;
revoke all on function public.majlis_mark_delivered(uuid) from public;
grant execute on function public.majlis_mark_delivered(uuid) to authenticated;

create or replace function public.majlis_notify_mentions()
returns trigger language plpgsql security definer set search_path=public as $$
declare sender_name text;
begin
  if coalesce(array_length(new.mentions,1),0)=0 then return new; end if;
  select coalesce(full_name,'A member') into sender_name from public.profiles where user_id=new.user_id;
  insert into public.notifications(user_id,type,priority,title,message,link,subject_id,dedup_key)
  select distinct mention_ids.mentioned_id,'majlis_mention','normal','You were mentioned in Al-Majlis',
    coalesce(sender_name,'A member') || ' mentioned you in a conversation.',
    '/student/majlis', new.id,
    'majlis-mention:'||new.id::text||':'||mention_ids.mentioned_id::text
  from unnest(new.mentions) as mention_ids(mentioned_id)
  where mention_ids.mentioned_id <> new.user_id
    and exists(select 1 from public.chat_members cm where cm.channel_id=new.channel_id and cm.user_id=mention_ids.mentioned_id)
    and not exists(select 1 from public.notifications n where n.dedup_key='majlis-mention:'||new.id::text||':'||mention_ids.mentioned_id::text);
  return new;
end $$;
drop trigger if exists trg_majlis_notify_mentions on public.chat_messages;
create trigger trg_majlis_notify_mentions after insert on public.chat_messages
for each row execute function public.majlis_notify_mentions();

drop policy if exists "Admins and teachers can delete chat messages" on public.chat_messages;
create policy "Admins and teachers can delete chat messages"
on public.chat_messages for delete to authenticated
using (public.has_role(auth.uid(), 'admin'::app_role) or public.has_role(auth.uid(), 'teacher'::app_role));
