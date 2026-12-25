-- Add context to each tracked page visit so administrators can understand
-- entry points, navigation sessions, and the device/browser environment.
alter table public.page_views
  add column if not exists page_title text,
  add column if not exists query_string text,
  add column if not exists screen_width integer,
  add column if not exists screen_height integer,
  add column if not exists language text,
  add column if not exists timezone text,
  add column if not exists platform text;

create index if not exists page_views_session_created_idx
  on public.page_views (session_id, created_at asc);
create index if not exists page_views_user_created_idx
  on public.page_views (user_id, created_at desc);
create index if not exists page_views_visitor_created_idx
  on public.page_views (visitor_id, created_at desc);
