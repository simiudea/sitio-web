-- =====================================================================
-- SIMI · Firmas para los correos de la bandeja.
-- Ejecutar después de "ajustes telefono y correo".
-- =====================================================================

create table if not exists public.firmas (
  id             uuid primary key default gen_random_uuid(),
  miembro_id     uuid not null references public.miembros (id) on delete cascade,
  nombre         text not null check (char_length(nombre) between 1 and 60),
  texto          text not null check (char_length(texto) between 1 and 1000),
  predeterminada boolean not null default false,
  creado_en      timestamptz not null default now()
);
alter table public.firmas enable row level security;
revoke all on public.firmas from anon, authenticated;

create or replace function public.mis_firmas()
returns table (id uuid, nombre text, texto text, predeterminada boolean)
language sql stable security definer set search_path = public as $$
  select f.id, f.nombre, f.texto, f.predeterminada from public.firmas f
   where f.miembro_id = public.mi_miembro_id()
   order by f.predeterminada desc, f.creado_en
$$;

create or replace function public.guardar_firma(p_id uuid, p_nombre text, p_texto text, p_predeterminada boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_yo uuid := public.mi_miembro_id();
begin
  if v_yo is null then raise exception 'Sin perfil.'; end if;
  if (select count(*) from public.firmas where miembro_id = v_yo) >= 10 and p_id is null then
    raise exception 'Puedes tener máximo 10 firmas.';
  end if;
  if coalesce(p_predeterminada, false) then
    update public.firmas set predeterminada = false where miembro_id = v_yo;
  end if;
  if p_id is null then
    insert into public.firmas (miembro_id, nombre, texto, predeterminada)
    values (v_yo, trim(p_nombre), trim(p_texto), coalesce(p_predeterminada, false)
            or not exists (select 1 from public.firmas where miembro_id = v_yo))
    returning id into v_id;
  else
    update public.firmas set nombre = trim(p_nombre), texto = trim(p_texto),
           predeterminada = coalesce(p_predeterminada, predeterminada)
     where id = p_id and miembro_id = v_yo
    returning id into v_id;
  end if;
  return v_id;
end $$;

create or replace function public.borrar_firma(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.firmas where id = p_id and miembro_id = public.mi_miembro_id();
end $$;

-- La firma elegida viaja con cada tarea
alter table public.tareas add column if not exists firma text check (char_length(firma) <= 1000);

drop function if exists public.crear_tarea(text, text, text, text, text, date);
create or replace function public.crear_tarea(p_tipo text, p_titulo text, p_descripcion text, p_destino text,
                                              p_prioridad text, p_fecha date, p_firma text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.tiene_permiso('tareas') then
    raise exception 'No tienes permiso para enviar tareas o comunicados.';
  end if;
  insert into public.tareas (tipo, titulo, descripcion, destino, prioridad, fecha_limite, creado_por, firma)
  values (coalesce(p_tipo, 'tarea'), trim(p_titulo), nullif(trim(p_descripcion), ''), p_destino,
          coalesce(p_prioridad, 'normal'), p_fecha, public.mi_miembro_id(), nullif(trim(p_firma), ''))
  returning id into v_id;
  return v_id;
end $$;

drop function if exists public.mis_tareas();
create function public.mis_tareas()
returns table (id uuid, tipo text, titulo text, descripcion text, destino text, prioridad text, fecha_limite date,
               estado text, resolucion text, creado_por uuid, autor text, creado_en timestamptz, actualizado_en timestamptz,
               enviada boolean, recibida boolean, comentarios bigint, firma text)
language sql stable security definer set search_path = public as $$
  select t.id, t.tipo, t.titulo, t.descripcion, t.destino, t.prioridad, t.fecha_limite, t.estado, t.resolucion,
         t.creado_por, m.nombre, t.creado_en, t.actualizado_en,
         t.creado_por = public.mi_miembro_id(), public.es_destinatario(t.destino),
         (select count(*) from public.tarea_comentarios c where c.tarea_id = t.id), t.firma
    from public.tareas t
    left join public.miembros m on m.id = t.creado_por
   where public.puede_ver_tarea(t)
   order by (t.estado in ('hecha', 'aprobado', 'rechazado', 'archivada')), t.fecha_limite nulls last, t.creado_en desc
$$;

drop function if exists public.correo_pendientes();
create function public.correo_pendientes()
returns table (clase text, ref uuid, tarea_id uuid, tipo text, titulo text, descripcion text, destino text,
               prioridad text, fecha_limite date, estado text, resolucion text, autor text, texto text, correos text[], firma text)
language sql stable security definer set search_path = public as $$
  select 'nueva', t.id, t.id, t.tipo, t.titulo, t.descripcion, t.destino, t.prioridad, t.fecha_limite, t.estado, t.resolucion,
         m.nombre, null::text,
         array(select distinct x from unnest(public.correos_destino(t.destino, null) ||
               case when m.correo is not null then array[lower(m.correo::text)] else '{}'::text[] end) x),
         t.firma
    from public.tareas t left join public.miembros m on m.id = t.creado_por
   where t.notificado_en is null
  union all
  select 'comentario', c.id, t.id, t.tipo, t.titulo, null, t.destino, t.prioridad, t.fecha_limite, t.estado, null,
         mc.nombre, c.texto,
         array(select distinct x from unnest(public.correos_destino(t.destino, c.autor) ||
               coalesce((select array[lower(ma.correo::text)] from public.miembros ma where ma.id = t.creado_por and ma.id is distinct from c.autor and ma.correo is not null), '{}')) x),
         null::text
    from public.tarea_comentarios c
    join public.tareas t on t.id = c.tarea_id
    left join public.miembros mc on mc.id = c.autor
   where c.notificado_en is null and t.notificado_en is not null
  union all
  select 'estado', t.id, t.id, t.tipo, t.titulo, null, t.destino, t.prioridad, t.fecha_limite, t.estado, t.resolucion,
         m.nombre, null,
         coalesce((select array[lower(ma.correo::text)] from public.miembros ma where ma.id = t.creado_por and ma.correo is not null), '{}'),
         null::text
    from public.tareas t left join public.miembros m on m.id = t.creado_por
   where t.notificado_en is not null and t.estado is distinct from t.estado_notificado and t.estado <> 'archivada'
$$;

revoke execute on function public.correo_pendientes() from public, anon, authenticated;
grant execute on function public.correo_pendientes() to service_role;
revoke execute on function public.mis_firmas(), public.guardar_firma(uuid, text, text, boolean), public.borrar_firma(uuid),
  public.crear_tarea(text, text, text, text, text, date, text), public.mis_tareas() from public, anon;
grant execute on function public.mis_firmas(), public.guardar_firma(uuid, text, text, boolean), public.borrar_firma(uuid),
  public.crear_tarea(text, text, text, text, text, date, text), public.mis_tareas() to authenticated;
