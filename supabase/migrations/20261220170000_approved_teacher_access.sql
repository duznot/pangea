create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null,
  role text not null default 'pending'
    check (role in ('pending', 'teacher', 'superadmin')),
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  approved_by uuid references auth.users(id)
);

create table if not exists public.bootstrap_accounts (
  email text primary key,
  full_name text not null,
  role text not null check (role in ('teacher', 'superadmin'))
);

insert into public.bootstrap_accounts (email, full_name, role)
values
  ('linanchavezleider@gmail.com', 'duznot', 'superadmin'),
  ('pangeaunipamplona@gmail.com', 'Francisco Gamboa Ortega', 'teacher')
on conflict (email) do update
set full_name = excluded.full_name, role = excluded.role;

insert into public.user_profiles as existing_profile (user_id, email, full_name, role, approved_at)
select u.id, lower(u.email), b.full_name, b.role, now()
from auth.users as u
join public.bootstrap_accounts as b
  on lower(u.email) = b.email
  and u.invited_at is not null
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
  where email = lower(new.email)
    and new.invited_at is not null;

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

revoke all on function public.handle_new_pangea_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_pangea_profile on auth.users;
create trigger on_auth_user_created_pangea_profile
  after insert on auth.users
  for each row execute function public.handle_new_pangea_user();

create table if not exists public.teacher_access_requests (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(full_name) between 2 and 120),
  email text not null check (char_length(email) between 5 and 254),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  requested_at timestamptz not null default now(),
  handled_at timestamptz,
  handled_by uuid references auth.users(id)
);

create unique index if not exists teacher_access_requests_one_pending_email
  on public.teacher_access_requests (lower(email))
  where status = 'pending';

create table if not exists public.access_captcha_challenges (
  challenge_id text primary key,
  expires_at timestamptz not null,
  consumed_at timestamptz
);

alter table public.user_profiles enable row level security;
alter table public.bootstrap_accounts enable row level security;
alter table public.teacher_access_requests enable row level security;
alter table public.access_captcha_challenges enable row level security;

revoke all on public.user_profiles from anon, authenticated;
grant select on public.user_profiles to authenticated;
revoke all on public.bootstrap_accounts from anon, authenticated;
revoke all on public.teacher_access_requests from anon, authenticated;
revoke all on public.access_captcha_challenges from anon, authenticated;
grant all on public.user_profiles to service_role;
grant all on public.bootstrap_accounts to service_role;
grant all on public.teacher_access_requests to service_role;
grant all on public.access_captcha_challenges to service_role;

drop policy if exists user_profiles_read_self on public.user_profiles;
create policy user_profiles_read_self
  on public.user_profiles for select
  to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.has_news_role(allowed_roles text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_profiles
    where user_id = (select auth.uid())
      and role = any (allowed_roles)
  );
$$;

revoke all on function public.has_news_role(text[]) from public, anon;
grant execute on function public.has_news_role(text[]) to authenticated;

revoke insert, update, delete on public.news from anon, authenticated;
grant insert, update, delete on public.news to authenticated;

drop policy if exists news_insert_teacher on public.news;
create policy news_insert_teacher
  on public.news for insert
  to authenticated
  with check (public.has_news_role(array['teacher', 'superadmin']));

drop policy if exists news_update_teacher on public.news;
create policy news_update_teacher
  on public.news for update
  to authenticated
  using (public.has_news_role(array['teacher', 'superadmin']))
  with check (public.has_news_role(array['teacher', 'superadmin']));

drop policy if exists news_delete_teacher on public.news;
create policy news_delete_teacher
  on public.news for delete
  to authenticated
  using (public.has_news_role(array['teacher', 'superadmin']));

drop policy if exists news_images_insert_teacher on storage.objects;
create policy news_images_insert_teacher
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'news-images'
    and public.has_news_role(array['teacher', 'superadmin'])
  );

drop policy if exists news_images_update_teacher on storage.objects;
create policy news_images_update_teacher
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'news-images'
    and public.has_news_role(array['teacher', 'superadmin'])
  )
  with check (
    bucket_id = 'news-images'
    and public.has_news_role(array['teacher', 'superadmin'])
  );

drop policy if exists news_images_delete_teacher on storage.objects;
create policy news_images_delete_teacher
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'news-images'
    and public.has_news_role(array['teacher', 'superadmin'])
  );
