-- Align app slug validation with the publisher form and add delivery metadata.
-- The existing app-releases bucket and its RLS policies already support public APK downloads.

alter table public.apps
  drop constraint if exists apps_slug_check;

alter table public.apps
  add constraint apps_slug_check
  check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

alter table public.apps
  add column if not exists delivery_type text not null default 'android',
  add column if not exists apk_file_path text,
  add column if not exists apk_download_url text;

update public.apps
set delivery_type = case
  when website_url is not null and exists (
    select 1 from unnest(platform) as platform_name(value) where lower(value) = 'android'
  ) then 'web_android'
  when website_url is not null then 'web'
  when exists (select 1 from unnest(platform) as platform_name(value) where lower(value) = 'web') then 'web'
  else 'android'
end;

alter table public.apps
  add constraint apps_delivery_type_check
  check (delivery_type in ('web', 'android', 'web_android'));
