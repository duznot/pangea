alter table public.teacher_access_requests
  add column if not exists user_id uuid
  references auth.users(id) on delete set null;

create unique index if not exists teacher_access_requests_one_request_user
  on public.teacher_access_requests (user_id)
  where user_id is not null;

insert into public.user_profiles as existing_profile (user_id, email, full_name, role, approved_at)
select u.id, lower(u.email), b.full_name, b.role, now()
from auth.users as u
join public.bootstrap_accounts as b
  on lower(u.email) = b.email
on conflict (user_id) do update
set full_name = excluded.full_name,
    email = excluded.email,
    role = excluded.role,
    approved_at = coalesce(existing_profile.approved_at, excluded.approved_at);

create or replace function public.handle_new_pangea_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  bootstrap public.bootstrap_accounts%rowtype;
  display_name text;
  assigned_role text;
begin
  select *
  into bootstrap
  from public.bootstrap_accounts
  where email = lower(new.email);

  display_name := coalesce(
    bootstrap.full_name,
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    split_part(coalesce(new.email, ''), '@', 1)
  );
  assigned_role := coalesce(bootstrap.role, 'pending');

  insert into public.user_profiles (user_id, email, full_name, role, approved_at)
  values (
    new.id,
    lower(coalesce(new.email, '')),
    display_name,
    assigned_role,
    case when assigned_role = 'pending' then null else now() end
  )
  on conflict (user_id) do nothing;

  return new;
end;
$$;
