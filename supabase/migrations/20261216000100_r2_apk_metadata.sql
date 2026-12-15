-- Add provider and file metadata for private R2 APK objects.
-- Existing Supabase storage records remain the default and are not changed.

alter table public.apps
  add column if not exists apk_storage_provider text not null default 'supabase',
  add column if not exists apk_file_name text,
  add column if not exists apk_file_size bigint;

alter table public.app_releases
  add column if not exists file_storage_provider text not null default 'supabase';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'apps_apk_storage_provider_check'
      and conrelid = 'public.apps'::regclass
  ) then
    alter table public.apps
      add constraint apps_apk_storage_provider_check
      check (apk_storage_provider in ('supabase', 'r2'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'app_releases_file_storage_provider_check'
      and conrelid = 'public.app_releases'::regclass
  ) then
    alter table public.app_releases
      add constraint app_releases_file_storage_provider_check
      check (file_storage_provider in ('supabase', 'r2'));
  end if;
  if not exists (
    select 1 from pg_constraint
    where conname = 'apps_apk_file_size_check'
      and conrelid = 'public.apps'::regclass
  ) then
    alter table public.apps
      add constraint apps_apk_file_size_check
      check (apk_file_size is null or apk_file_size between 1 and 524288000);
  end if;
end;
$$;
