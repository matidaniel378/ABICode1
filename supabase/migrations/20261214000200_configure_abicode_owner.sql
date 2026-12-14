-- Promote the already-created, verified ABICode owner without changing app data.
do $$
declare
  owner_user_id uuid;
begin
  select id
  into owner_user_id
  from auth.users
  where lower(email) = 'matidaniel378@gmail.com'
    and email_confirmed_at is not null;

  if owner_user_id is null then
    raise exception 'Create and confirm the ABICode owner account before applying this migration';
  end if;

  insert into public.abicode_admins (user_id)
  values (owner_user_id)
  on conflict (user_id) do nothing;
end;
$$;
