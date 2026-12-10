-- Security fix (2026-12-10): the reserved Super Admin email was readable by anyone through the public
-- settings row. It moves to a table only the database itself can read.

create table if not exists private_settings (
  id boolean primary key default true check (id),
  reserved_admin_email text not null
);
alter table private_settings enable row level security;
revoke all on private_settings from anon, authenticated;

insert into private_settings (id, reserved_admin_email)
select true, reserved_admin_email from settings where id = true
on conflict (id) do nothing;

create or replace function claim_super_admin(full_name text) returns profiles
language plpgsql security definer set search_path = public as $$
declare p profiles;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if super_admin_exists() then raise exception 'A Super Admin already exists'; end if;
  if lower(auth.email()) <> lower((select reserved_admin_email from private_settings where id = true)) then raise exception 'This email is not the reserved Super Admin email'; end if;
  delete from profiles where id = auth.uid();
  insert into profiles (id, role, name, title, email, status, super, approved_at)
  values (auth.uid(), 'admin', full_name, 'Super Admin', auth.email(), 'active', true, now()) returning * into p;
  perform audit('Super Admin claimed', full_name);
  return p;
end $$;

alter table settings drop column reserved_admin_email;
