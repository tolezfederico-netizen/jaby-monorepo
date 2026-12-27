-- Marca del producto (tarea 5.4, entrega a).
--
-- 1. products.brand: opcional, hasta 40 caracteres. Se puede leer sin sesión, como el resto del
--    producto: no es lugar para el proveedor ni para notas.
-- 2. Una marca se escribe de una sola forma: si ya hay "Coca-Cola", "coca cola" se guarda igual que esa.
-- 3. set_products_brand: pone o quita la marca a varios productos juntos.
--
-- No cambia ningún dato. La tienda y el admin publicados siguen andando igual.

-- 1. Columna
alter table public.products
  add column brand text,
  add constraint products_brand_check check (char_length(brand) between 1 and 40);

comment on column public.products.brand is
  'Marca, opcional. La escribe siempre igual el trigger products_normalize_brand. La lee cualquiera.';

-- 2. Dos marcas son la misma si solo cambian mayúsculas, acentos, espacios o signos. La ñ sí distingue.
-- Queda con el permiso de ejecución de todos: la usa el índice cada vez que se escribe un producto.
create function public.brand_key(p_brand text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(
    nullif(
      regexp_replace(
        lower(translate(p_brand, 'áàäâÁÀÄÂéèëêÉÈËÊíìïîÍÌÏÎóòöôÓÒÖÔúùüûÚÙÜÛçÇÑ',
                                 'aaaaaaaaeeeeeeeeiiiiiiiioooooooouuuuuuuuccñ')),
        '[^a-z0-9ñ]+', '', 'g'
      ),
      ''
    ),
    lower(p_brand) -- solo signos u otro alfabeto
  )
$$;

create index products_brand_key_idx on public.products (public.brand_key(brand))
  where brand is not null;

create function public.normalize_brand() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.brand := nullif(btrim(regexp_replace(new.brand, '\s+', ' ', 'g')), '');

  if new.brand is not null then
    -- Alcanza con encontrar uno: los de una misma marca ya están escritos igual
    new.brand := coalesce(
      (
        select p.brand from public.products p
        where p.brand is not null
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

revoke all on function public.normalize_brand() from public, anon, authenticated;

create trigger products_normalize_brand
before insert or update of brand on public.products
for each row execute function public.normalize_brand();

-- 3. Devuelve cómo quedó escrita. Null quita la marca; vacía es un error.
create function public.set_products_brand(p_product_ids uuid[], p_brand text) returns text
language plpgsql set search_path = '' as $$
declare
  v_brand text := btrim(regexp_replace(p_brand, '\s+', ' ', 'g'));
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador puede cambiar las marcas'
      using errcode = 'insufficient_privilege';
  end if;
  if coalesce(cardinality(p_product_ids), 0) = 0 then
    raise exception 'Elegí al menos un producto';
  end if;
  if v_brand = '' then
    raise exception 'Escribí la marca';
  end if;
  if char_length(v_brand) > 40 then
    raise exception 'La marca puede tener hasta 40 caracteres';
  end if;

  -- Primero se quita: así, si van todos los de una marca, se puede corregir cómo está escrita. Si no,
  -- el trigger encontraría la forma vieja en los que faltan cambiar y la volvería a poner.
  update public.products set brand = null
  where id = any (p_product_ids) and brand is not null;

  if v_brand is null then
    return null;
  end if;

  update public.products set brand = v_brand where id = any (p_product_ids);
  if not found then
    raise exception 'Esos productos ya no existen';
  end if;

  return (select brand from public.products where id = any (p_product_ids) limit 1);
end;
$$;

revoke all on function public.set_products_brand(uuid[], text) from public, anon, service_role;
grant execute on function public.set_products_brand(uuid[], text) to authenticated;

-- Reversa (en una migración nueva; pierde las marcas cargadas):
--   drop function public.set_products_brand(uuid[], text);
--   drop trigger products_normalize_brand on public.products;
--   drop function public.normalize_brand();
--   drop index public.products_brand_key_idx;
--   drop function public.brand_key(text);
--   alter table public.products drop column brand;
