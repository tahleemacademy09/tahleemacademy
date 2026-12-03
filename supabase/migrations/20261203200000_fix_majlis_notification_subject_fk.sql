create or replace function public.majlis_notify_new_messages()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  sender_name text;
  preview_text text;
begin
  if new.channel_id is null or new.is_system or new.is_deleted then return new; end if;
  if new.content_type = 'image' then preview_text := 'Sent a photo';
  elsif new.content_type = 'audio' then preview_text := 'Sent a voice message';
  elsif new.content_type = 'file' then preview_text := coalesce(nullif(new.text,''),'Sent a file');
  else preview_text := left(coalesce(new.text,''),180); end if;
  if preview_text = '' then return new; end if;

  select coalesce(p.full_name,'A member') into sender_name
  from public.profiles p where p.user_id = new.user_id;

  -- subject_id references subjects(id), not chat_messages(id). Keep the
  -- message id in the dedup key and channel id in the deep link instead.
  insert into public.notifications(user_id,type,priority,title,message,link,dedup_key)
  select cm.user_id, 'majlis_message', 'normal',
    coalesce(sender_name,'A member') || ' sent a message',
    preview_text,
    '/student/majlis?channel_id=' || new.channel_id::text,
    'majlis-message:' || new.id::text || ':' || cm.user_id::text
  from public.chat_members cm
  where cm.channel_id = new.channel_id
    and cm.user_id <> new.user_id
    and not exists (
      select 1 from public.notifications n
      where n.dedup_key = 'majlis-message:' || new.id::text || ':' || cm.user_id::text
    );
  return new;
end;
$function$;

create or replace function public.majlis_notify_mentions()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare sender_name text;
begin
 if coalesce(array_length(new.mentions,1),0)=0 then return new; end if;
 select coalesce(full_name,'A member') into sender_name from public.profiles where user_id=new.user_id;
 insert into public.notifications(user_id,type,priority,title,message,link,dedup_key)
 select distinct mention_ids.mentioned_id,'majlis_mention','normal','You were mentioned in Al-Majlis',
   coalesce(sender_name,'A member') || ' mentioned you in a conversation.',
   '/student/majlis',
   'majlis-mention:'||new.id::text||':'||mention_ids.mentioned_id::text
 from unnest(new.mentions) as mention_ids(mentioned_id)
 where mention_ids.mentioned_id <> new.user_id
 and exists(select 1 from public.chat_members cm where cm.channel_id=new.channel_id and cm.user_id=mention_ids.mentioned_id)
 and not exists(select 1 from public.notifications n where n.dedup_key='majlis-mention:'||new.id::text||':'||mention_ids.mentioned_id::text);
 return new;
end;
$function$;