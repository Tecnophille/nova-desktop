-- Nova AI — desktop companion schema (apply in Supabase SQL editor)
-- Source: nova-desktop / docs/migrations/011_desktop_companion.sql
-- Also copy into limen/src/database/migrations/ when ready.

-- 1) Allow Windows / macOS device platform values
alter table public.devices
  drop constraint if exists devices_platform_check;

alter table public.devices
  add constraint devices_platform_check
  check (platform in ('ios', 'android', 'web', 'windows', 'macos'));

-- 2) Device-scoped day summaries so phone + desktop do not clobber each other
alter table public.attention_day_summaries
  add column if not exists source text not null default 'android';

update public.attention_day_summaries
set source = 'android'
where source is null or source = '';

alter table public.attention_day_summaries
  drop constraint if exists attention_day_summaries_user_id_date_key_key;

alter table public.attention_day_summaries
  drop constraint if exists attention_day_summaries_user_date_source_key;

alter table public.attention_day_summaries
  add constraint attention_day_summaries_user_date_source_key
  unique (user_id, date_key, source);

create index if not exists attention_day_summaries_user_source_date_idx
  on public.attention_day_summaries (user_id, source, date_key desc);
