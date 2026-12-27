-- Tarea 5.5: eliminar un producto pasa a marcarlo, para poder recuperarlo. La tienda y el admin
-- dejan de listarlo; como queda pausado, create_order ya lo rechaza. El borrado definitivo sigue
-- siendo un DELETE.

alter table public.products add column deleted_at timestamptz;

comment on column public.products.deleted_at is
  'Cuándo se eliminó; vacío = no está eliminado. La fecha la pone la base.';

-- Un eliminado queda pausado y sin destacar (así libera su lugar), y al recuperarlo sigue pausado
create function public.protect_deleted_product() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  if new.deleted_at is not null then
    if tg_op = 'UPDATE' then
      new.deleted_at := coalesce(old.deleted_at, now());
    else
      new.deleted_at := now();
    end if;
    new.is_active := false;
    new.is_featured := false;
  end if;
  return new;
end;
$$;

revoke all on function public.protect_deleted_product() from public, anon, authenticated;

create trigger products_protect_deleted
  before insert or update on public.products
  for each row execute function public.protect_deleted_product();

-- Los eliminados no deciden cómo se escribe una marca: si no, no se podría corregir
create or replace function public.normalize_brand() returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  new.brand := nullif(btrim(regexp_replace(new.brand, '\s+', ' ', 'g')), '');

  if new.brand is not null then
    -- Alcanza con encontrar uno: los de una misma marca ya están escritos igual
    new.brand := coalesce(
      (
        select p.brand from public.products p
        where p.brand is not null
          and p.deleted_at is null
          and public.brand_key(p.brand) = public.brand_key(new.brand)
          and p.id <> new.id
        limit 1
      ),
      new.brand
    );
  end if;

  return new;
end;
$$;

-- Reversa (en una migración nueva), después de publicar el código anterior. Los que estén eliminados
-- vuelven a verse en el admin, pausados:
--   drop trigger products_protect_deleted on public.products;
--   drop function public.protect_deleted_product();
--   (volver a crear normalize_brand sin la línea de deleted_at, como en 20261228010000_brands.sql)
--   alter table public.products drop column deleted_at;
