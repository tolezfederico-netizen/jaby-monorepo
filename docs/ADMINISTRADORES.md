# Administradores del panel

Tener usuario y clave no alcanza para entrar al panel: la cuenta tiene que estar en la tabla `admins`. La base lo controla con `is_admin()` en todas las policies, también en las de Storage.

La tabla está cerrada para la API: se maneja desde Supabase → SQL Editor. Son datos, no cambios de esquema, así que no van en una migración.

## Dar de alta (también al instalar un comercio nuevo)

1. Supabase → Authentication → Users → **Add user**, con email y clave. Dejar apagado el registro de usuarios nuevos.
2. En el SQL Editor, con el email de esa cuenta:

```sql
insert into public.admins (user_id)
select id from auth.users where email = 'EMAIL'
returning user_id;
```

Tiene que devolver una fila. Si no devuelve ninguna, el email no coincide.

En una base nueva, correr primero las migraciones y después crear el usuario. Al revés, la migración `20261223010000_create_admins.sql` falla a propósito, porque dejaría al dueño afuera.

## Sacar el acceso

```sql
delete from public.admins
where user_id = (select id from auth.users where email = 'EMAIL')
returning user_id;
```

El acceso a los datos se corta en el momento. Borrar el usuario en Authentication también lo saca de `admins`.
