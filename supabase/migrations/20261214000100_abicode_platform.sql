-- ABICode public app directory and publisher workspace
-- Apply this migration to a NEW or dedicated Supabase project.
-- It does not modify IdeaMine's existing Supabase project or schema.

create extension if not exists pgcrypto;

create table if not exists public.abicode_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.apps (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  tagline text not null default '',
  description text not null default '',
  category text not null default 'Other',
  platform text[] not null default array['Android']::text[],
  icon_url text,
  cover_url text,
  website_url text,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.app_releases (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.apps(id) on delete cascade,
  version text not null,
  build_number integer not null default 1 check (build_number > 0),
  release_notes text not null default '',
  file_path text,
  file_name text,
  file_size bigint,
  is_latest boolean not null default false,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  unique(app_id, version)
);

create index if not exists apps_published_created_idx on public.apps(is_published, created_at desc);
create index if not exists app_releases_app_latest_idx on public.app_releases(app_id, is_latest, created_at desc);

create or replace function public.abicode_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.abicode_admins a
    where a.user_id = (select auth.uid())
  );
$$;

revoke all on function public.abicode_is_admin() from public;
grant execute on function public.abicode_is_admin() to anon, authenticated;

alter table public.abicode_admins enable row level security;
alter table public.apps enable row level security;
alter table public.app_releases enable row level security;

drop policy if exists "Admins can view admin list" on public.abicode_admins;
create policy "Admins can view admin list" on public.abicode_admins
for select to authenticated using (public.abicode_is_admin());

drop policy if exists "Public can read published apps" on public.apps;
create policy "Public can read published apps" on public.apps
for select to anon, authenticated using (is_published or public.abicode_is_admin());

drop policy if exists "Admins can insert apps" on public.apps;
create policy "Admins can insert apps" on public.apps
for insert to authenticated with check (public.abicode_is_admin());

drop policy if exists "Admins can update apps" on public.apps;
create policy "Admins can update apps" on public.apps
for update to authenticated using (public.abicode_is_admin()) with check (public.abicode_is_admin());

drop policy if exists "Admins can delete apps" on public.apps;
create policy "Admins can delete apps" on public.apps
for delete to authenticated using (public.abicode_is_admin());

drop policy if exists "Public can read published releases" on public.app_releases;
create policy "Public can read published releases" on public.app_releases
for select to anon, authenticated using (
  (is_published and exists (
    select 1 from public.apps a where a.id = app_id and a.is_published
  )) or public.abicode_is_admin()
);

drop policy if exists "Admins can insert releases" on public.app_releases;
create policy "Admins can insert releases" on public.app_releases
for insert to authenticated with check (public.abicode_is_admin());

drop policy if exists "Admins can update releases" on public.app_releases;
create policy "Admins can update releases" on public.app_releases
for update to authenticated using (public.abicode_is_admin()) with check (public.abicode_is_admin());

drop policy if exists "Admins can delete releases" on public.app_releases;
create policy "Admins can delete releases" on public.app_releases
for delete to authenticated using (public.abicode_is_admin());

grant select on public.apps, public.app_releases to anon, authenticated;
grant insert, update, delete on public.apps, public.app_releases to authenticated;

-- Public APK/icon bucket. Anonymous users can download only; only admins upload/change/delete.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('app-releases', 'app-releases', true, 536870912,
  array['application/vnd.android.package-archive','application/octet-stream','image/png','image/jpeg','image/webp','image/svg+xml'])
on conflict (id) do update set public = true, file_size_limit = 536870912;

drop policy if exists "Public can read ABICode release files" on storage.objects;
create policy "Public can read ABICode release files" on storage.objects
for select to anon, authenticated using (bucket_id = 'app-releases');

drop policy if exists "Admins can upload ABICode release files" on storage.objects;
create policy "Admins can upload ABICode release files" on storage.objects
for insert to authenticated with check (bucket_id = 'app-releases' and public.abicode_is_admin());

drop policy if exists "Admins can update ABICode release files" on storage.objects;
create policy "Admins can update ABICode release files" on storage.objects
for update to authenticated using (bucket_id = 'app-releases' and public.abicode_is_admin())
with check (bucket_id = 'app-releases' and public.abicode_is_admin());

drop policy if exists "Admins can delete ABICode release files" on storage.objects;
create policy "Admins can delete ABICode release files" on storage.objects
for delete to authenticated using (bucket_id = 'app-releases' and public.abicode_is_admin());

-- After creating your first user in Supabase Auth, promote that user:
-- insert into public.abicode_admins (user_id) values ('YOUR_AUTH_USER_UUID');
