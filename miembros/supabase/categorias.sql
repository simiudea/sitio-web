-- =====================================================================
-- SIMI · Categorías de miembros (filtros: Profesional, Estudiante y las
-- que se creen desde la página «Miembros, cargos y permisos»).
-- Ejecutar después de "editor visual". Se puede correr más de una vez.
-- =====================================================================

create table if not exists public.categorias_miembro (
  clave     text primary key check (clave ~ '^[a-z0-9-]{1,40}$'),
  nombre    text not null check (char_length(trim(nombre)) between 1 and 40),
  orden     int  not null default 100,
  creado_en timestamptz not null default now()
);

create table if not exists public.miembro_categorias (
  miembro_id uuid not null references public.miembros (id) on delete cascade,
  clave      text not null references public.categorias_miembro (clave) on delete cascade on update cascade,
  primary key (miembro_id, clave)
);

alter table public.categorias_miembro enable row level security;
alter table public.miembro_categorias enable row level security;
-- Sin políticas: solo se leen y escriben con las funciones de abajo.
revoke all on public.categorias_miembro, public.miembro_categorias from public, anon, authenticated;

-- Categorías iniciales y primera asignación deducida de los datos actuales.
-- Solo asigna si todavía nadie tiene categoría (no pisa lo que se edite después).
insert into public.categorias_miembro (clave, nombre, orden) values
  ('profesional', 'Profesional', 1), ('estudiante', 'Estudiante', 2)
on conflict (clave) do nothing;

do $$
begin
  if not exists (select 1 from public.miembro_categorias) then
    insert into public.miembro_categorias (miembro_id, clave)
    select m.id,
           case when m.nombre ~* '^\s*dra?\.?\s'
                  or exists (select 1 from public.asignaciones a where a.miembro_id = m.id and a.rol = 'docente-tutor')
                  or coalesce(m.cargo_actual, '') ~* '(ponente|panelista|docente|profesor|m[eé]dico|internista|especialista)'
                then 'profesional' else 'estudiante' end
      from public.miembros m;
  end if;
end $$;

-- Lista de categorías y a quién tiene cada una
create or replace function public.categorias_miembros()
returns jsonb language sql stable security definer set search_path = public as $$
  select case when public.tiene_permiso('miembros') or public.tiene_permiso('estadisticas') then
    jsonb_build_object(
      'categorias', coalesce((select jsonb_agg(jsonb_build_object('clave', c.clave, 'nombre', c.nombre) order by c.orden, c.nombre)
                                from public.categorias_miembro c), '[]'::jsonb),
      'asignaciones', coalesce((select jsonb_object_agg(x.miembro_id, x.claves)
                                  from (select miembro_id, jsonb_agg(clave order by clave) claves
                                          from public.miembro_categorias group by miembro_id) x), '{}'::jsonb))
  else null end
$$;

-- Crear categoría (devuelve su clave)
create or replace function public.admin_crear_categoria(p_nombre text)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_nombre text := regexp_replace(trim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
  v_clave  text;
begin
  if not public.tiene_permiso('miembros') then raise exception 'No tienes permiso para gestionar miembros.'; end if;
  if v_nombre = '' or char_length(v_nombre) > 40 then raise exception 'El nombre de la categoría debe tener entre 1 y 40 caracteres.'; end if;
  if exists (select 1 from public.categorias_miembro where lower(nombre) = lower(v_nombre)) then
    raise exception 'Ya existe la categoría «%».', v_nombre;
  end if;
  v_clave := trim(both '-' from regexp_replace(lower(translate(v_nombre, 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunaeiouun')), '[^a-z0-9]+', '-', 'g'));
  v_clave := left(coalesce(nullif(v_clave, ''), 'cat'), 30);
  if exists (select 1 from public.categorias_miembro where clave = v_clave) then
    v_clave := v_clave || '-' || substr(md5(random()::text), 1, 4);
  end if;
  insert into public.categorias_miembro (clave, nombre, orden)
  values (v_clave, v_nombre, coalesce((select max(orden) + 1 from public.categorias_miembro), 1));
  return v_clave;
end $$;

-- Borrar categoría (se quita de todos los miembros)
create or replace function public.admin_borrar_categoria(p_clave text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.tiene_permiso('miembros') then raise exception 'No tienes permiso para gestionar miembros.'; end if;
  delete from public.categorias_miembro where clave = p_clave;
end $$;

-- Fijar las categorías de un miembro
create or replace function public.admin_categorias_miembro(p_id uuid, p_claves text[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.tiene_permiso('miembros') then raise exception 'No tienes permiso para gestionar miembros.'; end if;
  delete from public.miembro_categorias where miembro_id = p_id;
  insert into public.miembro_categorias (miembro_id, clave)
  select p_id, c.clave from public.categorias_miembro c where c.clave = any(coalesce(p_claves, '{}'))
  on conflict do nothing;
end $$;

revoke execute on function public.categorias_miembros(), public.admin_crear_categoria(text),
  public.admin_borrar_categoria(text), public.admin_categorias_miembro(uuid, text[]) from public, anon;
grant execute on function public.categorias_miembros(), public.admin_crear_categoria(text),
  public.admin_borrar_categoria(text), public.admin_categorias_miembro(uuid, text[]) to authenticated;

notify pgrst, 'reload schema';
