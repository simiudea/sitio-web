-- =====================================================================
-- SIMI · Editor visual de la página («✎ Editar página»), fase 1
-- Ejecutar en Supabase > SQL Editor DESPUÉS de los archivos anteriores
-- (en el PC: «SIMI - editor visual.sql», paso 13). Se puede volver a correr.
--
-- 1. Bucket público «sitio» para las imágenes que se suben desde el editor.
--    Cualquiera puede VERLAS (son parte de la página pública), pero solo
--    quien tiene el permiso «textos» (o es administrador) puede subirlas,
--    cambiarlas, borrarlas o listarlas.
-- 2. El historial de textos guarda también el estilo, para poder volver a
--    una versión anterior del diseño desde el editor («Versiones»).
-- 3. Función textos_versiones(): últimas versiones del diseño de una página.
-- No toca datos existentes.
-- =====================================================================

-- ---------- 1. imágenes del sitio ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sitio', 'sitio', true, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists simi_sitio_listar on storage.objects;
create policy simi_sitio_listar on storage.objects for select to authenticated
  using (bucket_id = 'sitio' and public.tiene_permiso('textos'));
drop policy if exists simi_sitio_subir on storage.objects;
create policy simi_sitio_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'sitio' and public.tiene_permiso('textos'));
drop policy if exists simi_sitio_cambiar on storage.objects;
create policy simi_sitio_cambiar on storage.objects for update to authenticated
  using (bucket_id = 'sitio' and public.tiene_permiso('textos'))
  with check (bucket_id = 'sitio' and public.tiene_permiso('textos'));
drop policy if exists simi_sitio_borrar on storage.objects;
create policy simi_sitio_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'sitio' and public.tiene_permiso('textos'));

-- ---------- 2. historial con estilo ----------
alter table public.textos_historial add column if not exists estilo_anterior jsonb;
alter table public.textos_historial add column if not exists estilo_nuevo jsonb;
create index if not exists textos_historial_pagina_clave on public.textos_historial (pagina, clave, cambiado_en desc);

create or replace function public.simi_textos_historial() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    insert into public.textos_historial (pagina, clave, html_anterior, html_nuevo, estilo_anterior, estilo_nuevo, cambiado_por)
    values (old.pagina, old.clave, old.html, null, old.estilo, null, auth.uid());
    return old;
  end if;
  if tg_op = 'UPDATE' and new.html is not distinct from old.html and new.estilo is not distinct from old.estilo then
    return new; -- sin cambios reales: no llena el historial
  end if;
  insert into public.textos_historial (pagina, clave, html_anterior, html_nuevo, estilo_anterior, estilo_nuevo, cambiado_por)
  values (new.pagina, new.clave,
          case when tg_op = 'UPDATE' then old.html end, new.html,
          case when tg_op = 'UPDATE' then old.estilo end, new.estilo,
          auth.uid());
  return new;
end $$;
revoke execute on function public.simi_textos_historial() from public, anon, authenticated;

-- El diseño de una página es una sola fila (clave «diseno») con todo en «estilo».
-- Tope de tamaño para que nadie llene la base por error (1 MB por fila).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'textos_estilo_tamano') then
    alter table public.textos add constraint textos_estilo_tamano check (pg_column_size(estilo) <= 1048576);
  end if;
end $$;

-- ---------- 3. versiones del diseño ----------
drop function if exists public.textos_versiones(text);
create function public.textos_versiones(p_pagina text)
returns table (id bigint, cambiado_en timestamptz, por text, diseno jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.tiene_permiso('textos') then
    raise exception 'No tienes permiso para editar la página';
  end if;
  return query
    select h.id, h.cambiado_en, coalesce(m.nombre, 'Sin nombre'), h.estilo_nuevo
      from public.textos_historial h
      left join public.miembros m on m.user_id = h.cambiado_por
     where h.pagina = p_pagina and h.clave = 'diseno' and h.estilo_nuevo is not null
     order by h.cambiado_en desc, h.id desc
     limit 40;
end $$;
revoke execute on function public.textos_versiones(text) from public, anon;
grant execute on function public.textos_versiones(text) to authenticated;

select 'Editor visual activado' as resultado;
