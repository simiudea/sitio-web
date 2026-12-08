-- =====================================================================
-- SIMI · Ajustes: teléfono de contacto, mi perfil y copia del correo al autor.
-- Ejecutar después de "avisos por correo".
-- =====================================================================

alter table public.miembros add column if not exists telefono text check (char_length(telefono) <= 30);
grant select (telefono) on public.miembros to authenticated;

-- Directorio con teléfono
drop function if exists public.listar_directorio();
create function public.listar_directorio()
returns table (id uuid, nombre text, correo text, tipo text, cargo_actual text, roles text[], activado boolean, telefono text)
language sql stable security definer set search_path = public as $$
  select m.id, m.nombre, m.correo::text, m.tipo, m.cargo_actual,
         coalesce((select array_agg(a.rol order by a.rol) from public.asignaciones a where a.miembro_id = m.id), '{}'),
         m.user_id is not null, m.telefono
    from public.miembros m
   where public.es_miembro()
   order by m.nombre
$$;

drop function if exists public.admin_miembros();
create function public.admin_miembros()
returns table (id uuid, nombre text, correo text, tipo text, cargo_actual text, activado boolean,
               puede_votar boolean, puede_postularse boolean, es_admin boolean, permisos text[], roles text[], tiene_clave boolean, telefono text)
language sql stable security definer set search_path = public as $$
  select m.id, m.nombre, m.correo::text, m.tipo, m.cargo_actual, m.user_id is not null,
         m.puede_votar, m.puede_postularse, m.es_admin, m.permisos,
         coalesce((select array_agg(a.rol order by a.rol) from public.asignaciones a where a.miembro_id = m.id), '{}'),
         m.clave_inicial_hash is not null, m.telefono
    from public.miembros m
   where public.tiene_permiso('miembros') or public.tiene_permiso('estadisticas')
   order by m.nombre
$$;

-- Guardar miembro con teléfono
drop function if exists public.admin_guardar_miembro(uuid, text, text, text, text, boolean, boolean, text);
create function public.admin_guardar_miembro(
  p_id uuid, p_nombre text, p_correo text, p_tipo text, p_cargo_actual text,
  p_puede_votar boolean, p_puede_postularse boolean, p_cedula text, p_telefono text default null)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid; v_ced text := nullif(regexp_replace(coalesce(p_cedula, ''), '\D', '', 'g'), '');
begin
  if not public.tiene_permiso('miembros') then
    raise exception 'No tienes permiso para gestionar miembros.';
  end if;
  if coalesce(trim(p_nombre), '') = '' then
    raise exception 'El nombre es obligatorio.';
  end if;
  if p_tipo not in ('integrante', 'coordinacion', 'invitado') then
    raise exception 'Tipo de miembro no válido.';
  end if;
  if p_id is null then
    insert into public.miembros (nombre, correo, tipo, cargo_actual, puede_votar, puede_postularse, clave_inicial_hash, telefono)
    values (trim(p_nombre), nullif(lower(trim(p_correo)), ''), p_tipo, nullif(trim(p_cargo_actual), ''),
            coalesce(p_puede_votar, true), coalesce(p_puede_postularse, true),
            case when v_ced is not null then extensions.crypt(v_ced, extensions.gen_salt('bf')) end,
            nullif(trim(p_telefono), ''))
    returning id into v_id;
  else
    update public.miembros
       set nombre = trim(p_nombre), correo = nullif(lower(trim(p_correo)), ''), tipo = p_tipo,
           cargo_actual = nullif(trim(p_cargo_actual), ''),
           puede_votar = coalesce(p_puede_votar, puede_votar), puede_postularse = coalesce(p_puede_postularse, puede_postularse),
           clave_inicial_hash = case when v_ced is not null and user_id is null
                                     then extensions.crypt(v_ced, extensions.gen_salt('bf')) else clave_inicial_hash end,
           telefono = nullif(trim(p_telefono), '')
     where id = p_id
    returning id into v_id;
  end if;
  return v_id;
exception when unique_violation then
  raise exception 'Ya existe un miembro con ese correo.';
end $$;

-- Cada miembro actualiza su propio teléfono
create or replace function public.mi_telefono(p_telefono text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.es_miembro() then raise exception 'Sin perfil.'; end if;
  update public.miembros set telefono = nullif(trim(p_telefono), '') where user_id = auth.uid();
end $$;

-- Las tareas nuevas también le llegan por correo a quien las envía (como copia)
create or replace function public.correo_pendientes()
returns table (clase text, ref uuid, tarea_id uuid, tipo text, titulo text, descripcion text, destino text,
               prioridad text, fecha_limite date, estado text, resolucion text, autor text, texto text, correos text[])
language sql stable security definer set search_path = public as $$
  select 'nueva', t.id, t.id, t.tipo, t.titulo, t.descripcion, t.destino, t.prioridad, t.fecha_limite, t.estado, t.resolucion,
         m.nombre, null::text,
         array(select distinct x from unnest(public.correos_destino(t.destino, null) ||
               case when m.correo is not null then array[lower(m.correo::text)] else '{}'::text[] end) x)
    from public.tareas t left join public.miembros m on m.id = t.creado_por
   where t.notificado_en is null
  union all
  select 'comentario', c.id, t.id, t.tipo, t.titulo, null, t.destino, t.prioridad, t.fecha_limite, t.estado, null,
         mc.nombre, c.texto,
         array(select distinct x from unnest(public.correos_destino(t.destino, c.autor) ||
               coalesce((select array[lower(ma.correo::text)] from public.miembros ma where ma.id = t.creado_por and ma.id is distinct from c.autor and ma.correo is not null), '{}')) x)
    from public.tarea_comentarios c
    join public.tareas t on t.id = c.tarea_id
    left join public.miembros mc on mc.id = c.autor
   where c.notificado_en is null and t.notificado_en is not null
  union all
  select 'estado', t.id, t.id, t.tipo, t.titulo, null, t.destino, t.prioridad, t.fecha_limite, t.estado, t.resolucion,
         m.nombre, null,
         coalesce((select array[lower(ma.correo::text)] from public.miembros ma where ma.id = t.creado_por and ma.correo is not null), '{}')
    from public.tareas t left join public.miembros m on m.id = t.creado_por
   where t.notificado_en is not null and t.estado is distinct from t.estado_notificado and t.estado <> 'archivada'
$$;

-- Volver a poner en cola las tareas de prueba de hoy que no le llegaron a nadie
update public.tareas set notificado_en = null
 where creado_en > now() - interval '1 day' and notificado_en is not null
   and estado_notificado is not distinct from estado;

revoke execute on function public.correo_pendientes() from public, anon, authenticated;
grant execute on function public.correo_pendientes() to service_role;
revoke execute on function public.listar_directorio(), public.admin_miembros(),
  public.admin_guardar_miembro(uuid, text, text, text, text, boolean, boolean, text, text), public.mi_telefono(text) from public, anon;
grant execute on function public.listar_directorio(), public.admin_miembros(),
  public.admin_guardar_miembro(uuid, text, text, text, text, boolean, boolean, text, text), public.mi_telefono(text) to authenticated;
