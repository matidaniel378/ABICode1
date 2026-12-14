-- Authenticated users may check only their own admin record; assignments remain trusted operations.
revoke all privileges on table public.abicode_admins from public, anon, authenticated;
grant select on table public.abicode_admins to authenticated;

alter table public.abicode_admins enable row level security;

drop policy if exists "Admins can view admin list" on public.abicode_admins;
drop policy if exists "Users can view own ABICode admin record" on public.abicode_admins;
create policy "Users can view own ABICode admin record" on public.abicode_admins
for select to authenticated
using (user_id = (select auth.uid()));
