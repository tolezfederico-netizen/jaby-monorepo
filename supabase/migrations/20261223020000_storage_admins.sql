-- Tarea 2.1: solo los administradores suben, cambian o borran archivos. La lectura no cambia: los
-- buckets son públicos.
-- Se borran y se crean de nuevo porque storage.objects no es de postgres. Se puede correr otra vez.

drop policy if exists "Authenticated users can upload product images" on storage.objects;
drop policy if exists "Authenticated users can update product images" on storage.objects;
drop policy if exists "Authenticated users can delete product images" on storage.objects;
drop policy if exists "Authenticated users can upload media thumbnails" on storage.objects;
drop policy if exists "Authenticated users can update media thumbnails" on storage.objects;
drop policy if exists "Authenticated users can delete media thumbnails" on storage.objects;
drop policy if exists "Admins can upload images" on storage.objects;
drop policy if exists "Admins can update images" on storage.objects;
drop policy if exists "Admins can delete images" on storage.objects;

create policy "Admins can upload images"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id in ('Productos', 'media-thumbnails') and (select public.is_admin()));

create policy "Admins can update images"
  on storage.objects
  for update
  to authenticated
  using (bucket_id in ('Productos', 'media-thumbnails') and (select public.is_admin()))
  with check (bucket_id in ('Productos', 'media-thumbnails') and (select public.is_admin()));

create policy "Admins can delete images"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id in ('Productos', 'media-thumbnails') and (select public.is_admin()));

-- Reversa: borrar las tres "Admins can ..." y crear de nuevo las seis de
-- 20260907010000_create_media_content.sql y 20261021010000_storage_productos_policies.sql.
