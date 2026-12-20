-- Initial shared news table, public read policies, teacher write policies, and image bucket.
create table if not exists public.news (
  id text primary key,
  d text not null,
  cat text not null,
  theme text not null,
  t text not null,
  x text not null,
  images jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  constraint news_images_array check (jsonb_typeof(images) = 'array')
);

alter table public.news enable row level security;

grant select on public.news to anon, authenticated;
grant insert, update, delete on public.news to authenticated;

drop policy if exists news_read_public on public.news;
create policy news_read_public
  on public.news for select
  to anon, authenticated
  using (true);

drop policy if exists news_insert_teacher on public.news;
create policy news_insert_teacher
  on public.news for insert
  to authenticated
  with check (true);

drop policy if exists news_update_teacher on public.news;
create policy news_update_teacher
  on public.news for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists news_delete_teacher on public.news;
create policy news_delete_teacher
  on public.news for delete
  to authenticated
  using (true);

insert into storage.buckets (id, name, public)
values ('news-images', 'news-images', true)
on conflict (id) do update set public = true;

drop policy if exists news_images_read_public on storage.objects;
create policy news_images_read_public
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'news-images');

drop policy if exists news_images_insert_teacher on storage.objects;
create policy news_images_insert_teacher
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'news-images');

drop policy if exists news_images_update_teacher on storage.objects;
create policy news_images_update_teacher
  on storage.objects for update
  to authenticated
  using (bucket_id = 'news-images')
  with check (bucket_id = 'news-images');

drop policy if exists news_images_delete_teacher on storage.objects;
create policy news_images_delete_teacher
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'news-images');

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1
       from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'news'
     ) then
    alter publication supabase_realtime add table public.news;
  end if;
end
$$;

insert into public.news (id, d, cat, theme, t, x)
values
  (
    'seed-1',
    '2025',
    'Publicación',
    'cian',
    'Artículo publicado en revista Q1: Journal of Applied Geophysics',
    '"New traveltime approximations for VTI media and estimation of the Thomsen parameters", publicado en Journal of Applied Geophysics 235 (2025) 105654.

Autores: Francisco Gamboa Ortega, Amin Bassrei y Francisco Cabrera Zambrano.'
  ),
  (
    'seed-2',
    'Convocatoria 967',
    'Semillero',
    'magenta',
    'Semillero PANGEA · Transición Energética y CO₂',
    'Reuniones los martes a las 2:00 p.m. en el salón PT 103.

Perfiles: jóvenes menores de 28 años (al 31 dic 2025), estudiantes de pregrado desde 4.º semestre o próximos a trabajo de grado, y profesionales en geociencias, petróleos, física o afines. Envía tu carta de motivación a pangeaunipamplona@gmail.com.'
  )
on conflict (id) do nothing;
