-- =====================================================================
-- SIMI · Horario de envío (6:30 a. m. – 7:30 p. m., hora de Colombia).
-- Fuera de esa franja nada sale por correo: quien envía una tarea, un
-- comunicado o una reunión elige la hora exacta de envío dentro de la
-- franja siguiente. Comentarios, cambios de estado y recordatorios que
-- caigan fuera de la franja esperan a las 6:30 a. m.
-- Ejecutar después de "reuniones".
-- =====================================================================

-- ---------- franja ----------
create or replace function public.simi_en_franja(ts timestamptz) returns boolean
language sql stable as $$
  select (ts at time zone 'America/Bogota')::time between time '06:30' and time '19:30'
$$;

-- La misma hora si está en la franja; si no, las 6:30 a. m. siguientes
create or replace function public.simi_proxima_franja(ts timestamptz) returns timestamptz
language sql stable as $$
  select case
    when public.simi_en_franja(ts) then ts
    when (ts at time zone 'America/Bogota')::time < time '06:30'
      then ((ts at time zone 'America/Bogota')::date + time '06:30') at time zone 'America/Bogota'
    else ((ts at time zone 'America/Bogota')::date + 1 + time '06:30') at time zone 'America/Bogota'
  end
$$;

-- Valida la hora de envío elegida (null = enviar ya)
create or replace function public.simi_validar_envio(p_enviar_en timestamptz) returns void
language plpgsql stable as $$
begin
  if p_enviar_en is null then
    if not public.simi_en_franja(now()) then
      raise exception 'Fuera del horario de envío (6:30 a. m. – 7:30 p. m.). Elige la hora a la que debe salir.';
    end if;
    return;
  end if;
  if p_enviar_en < now() - interval '2 minutes' then raise exception 'La hora de envío ya pasó.'; end if;
  if p_enviar_en > now() + interval '60 days' then raise exception 'El envío se puede programar máximo a 60 días.'; end if;
  if not public.simi_en_franja(p_enviar_en) then
    raise exception 'La hora de envío debe estar entre 6:30 a. m. y 7:30 p. m.';
  end if;
end $$;

-- ---------- tareas ----------
alter table public.tareas add column if not exists enviar_en timestamptz;

-- Quien recibe ve la tarea desde su hora de envío
create or replace function public.puede_ver_tarea(t public.tareas) returns boolean
language sql stable security definer set search_path = public as $$
  select public.es_admin() or t.creado_por = public.mi_miembro_id()
      or (public.es_destinatario(t.destino) and (t.enviar_en is null or t.enviar_en <= now()))
$$;

drop function if exists public.crear_tarea(text, text, text, text, text, date, text);
drop function if exists public.crear_tarea(text, text, text, text, text, date);
create function public.crear_tarea(p_tipo text, p_titulo text, p_descripcion text, p_destino text,
                                   p_prioridad text, p_fecha date, p_firma text default null,
                                   p_enviar_en timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.tiene_permiso('tareas') then
    raise exception 'No tienes permiso para enviar tareas o comunicados.';
  end if;
  perform public.simi_validar_envio(p_enviar_en);
  insert into public.tareas (tipo, titulo, descripcion, destino, prioridad, fecha_limite, creado_por, firma, enviar_en)
  values (coalesce(p_tipo, 'tarea'), trim(p_titulo), nullif(trim(p_descripcion), ''), p_destino,
          coalesce(p_prioridad, 'normal'), p_fecha, public.mi_miembro_id(), nullif(trim(p_firma), ''),
          case when p_enviar_en > now() then p_enviar_en end)
  returning id into v_id;
  return v_id;
end $$;

drop function if exists public.mis_tareas();
create function public.mis_tareas()
returns table (id uuid, tipo text, titulo text, descripcion text, destino text, prioridad text, fecha_limite date,
               estado text, resolucion text, creado_por uuid, autor text, creado_en timestamptz, actualizado_en timestamptz,
               enviada boolean, recibida boolean, comentarios bigint, firma text, enviar_en timestamptz)
language sql stable security definer set search_path = public as $$
  select t.id, t.tipo, t.titulo, t.descripcion, t.destino, t.prioridad, t.fecha_limite, t.estado, t.resolucion,
         t.creado_por, m.nombre, t.creado_en, t.actualizado_en,
         t.creado_por = public.mi_miembro_id(),
         public.es_destinatario(t.destino) and (t.enviar_en is null or t.enviar_en <= now()),
         (select count(*) from public.tarea_comentarios c where c.tarea_id = t.id), t.firma, t.enviar_en
    from public.tareas t
    left join public.miembros m on m.id = t.creado_por
   where public.puede_ver_tarea(t)
   order by (t.estado in ('hecha', 'aprobado', 'rechazado', 'archivada')), t.fecha_limite nulls last, t.creado_en desc
$$;

-- Avisos: las tareas programadas salen a su hora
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
   where t.notificado_en is null and (t.enviar_en is null or t.enviar_en <= now())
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

-- ---------- reuniones ----------
alter table public.reuniones add column if not exists enviar_en timestamptz;

create or replace function public.puede_ver_reunion(r public.reuniones) returns boolean
language sql stable security definer set search_path = public as $$
  select public.es_admin() or r.creado_por = public.mi_miembro_id()
      or ((r.enviar_en is null or r.enviar_en <= now()) and (
             exists (select 1 from unnest(r.destinos) d where public.es_destinatario(d))
          or public.mi_correo() = any(r.externos)))
$$;

drop function if exists public.crear_reunion(text, text, timestamptz, int, text[], text[]);
create function public.crear_reunion(p_titulo text, p_descripcion text, p_inicio timestamptz, p_duracion int,
                                     p_destinos text[], p_externos text[], p_enviar_en timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_ext text[] := public.simi_limpiar_correos(p_externos);
begin
  if public.mi_miembro_id() is null then raise exception 'Sin perfil en el semillero.'; end if;
  if not public.puede_programar_reunion() then
    raise exception 'Programar reuniones es para quienes tienen un cargo en el semillero. Pídeselo a la Coordinación.';
  end if;
  perform public.simi_validar_reunion(p_titulo, p_inicio, p_duracion, p_destinos, v_ext);
  perform public.simi_validar_envio(p_enviar_en);
  if p_enviar_en is not null and p_enviar_en >= p_inicio then
    raise exception 'Las invitaciones deben salir antes de que empiece la reunión.';
  end if;
  insert into public.reuniones (titulo, descripcion, inicio, duracion_min, destinos, externos, creado_por, enviar_en, programada_en)
  values (trim(p_titulo), nullif(trim(p_descripcion), ''), p_inicio, p_duracion,
          array(select distinct d from unnest(coalesce(p_destinos, '{}')) d where d <> ''), v_ext, public.mi_miembro_id(),
          case when p_enviar_en > now() then p_enviar_en end, greatest(now(), coalesce(p_enviar_en, now())))
  returning id into v_id;
  return v_id;
end $$;

drop function if exists public.mis_reuniones();
create function public.mis_reuniones()
returns table (id uuid, titulo text, descripcion text, inicio timestamptz, duracion_min int, destinos text[], externos text[],
               estado text, meet_url text, evento_url text, error text, creado_por uuid, autor text, creado_en timestamptz,
               mia boolean, enviar_en timestamptz)
language sql stable security definer set search_path = public as $$
  select r.id, r.titulo, r.descripcion, r.inicio, r.duracion_min, r.destinos, r.externos, r.estado, r.meet_url, r.evento_url,
         case when public.es_admin() or r.creado_por = public.mi_miembro_id() then r.error end,
         r.creado_por, m.nombre, r.creado_en, r.creado_por = public.mi_miembro_id(), r.enviar_en
    from public.reuniones r left join public.miembros m on m.id = r.creado_por
   where public.puede_ver_reunion(r)
     and r.inicio > now() - interval '120 days'
   order by r.inicio
$$;

drop function if exists public.reunion_pendientes();
create function public.reunion_pendientes()
returns table (id uuid, accion text, titulo text, descripcion text, inicio timestamptz, duracion_min int,
               evento_id text, autor text, autor_correo text, correos text[])
language sql stable security definer set search_path = public as $$
  select r.id,
         case r.estado when 'programando' then 'crear' when 'actualizando' then 'actualizar' else 'cancelar' end,
         r.titulo, r.descripcion, r.inicio, r.duracion_min, r.evento_id, m.nombre, lower(m.correo::text),
         public.reunion_correos(r)
    from public.reuniones r left join public.miembros m on m.id = r.creado_por
   where r.estado in ('programando', 'actualizando', 'cancelando')
     and (r.enviar_en is null or r.enviar_en <= now())
   order by r.creado_en
   limit 20
$$;

-- Recordatorios dentro de la franja:
--  · 'dia': desde 24 h antes (o las 6:30 a. m. siguientes) hasta 2 h antes.
--  · 'hora': 1 h antes; si eso cae después de las 7:30 p. m., sale a las 7:00 p. m.
--    de ese día; si cae antes de las 6:30 a. m., no se envía (ya llegó el del día).
create or replace function public.simi_hora_recordatorio(p_inicio timestamptz) returns timestamptz
language sql stable as $$
  select case
    when public.simi_en_franja(p_inicio - interval '60 minutes') then p_inicio - interval '60 minutes'
    when ((p_inicio - interval '60 minutes') at time zone 'America/Bogota')::time > time '19:30'
      then (((p_inicio - interval '60 minutes') at time zone 'America/Bogota')::date + time '19:00') at time zone 'America/Bogota'
  end
$$;

drop function if exists public.reunion_recordatorios();
create function public.reunion_recordatorios()
returns table (id uuid, clase text, titulo text, descripcion text, inicio timestamptz, duracion_min int,
               meet_url text, evento_url text, autor text, correos text[])
language sql stable security definer set search_path = public as $$
  select r.id, 'dia', r.titulo, r.descripcion, r.inicio, r.duracion_min, r.meet_url, r.evento_url, m.nombre, public.reunion_correos(r)
    from public.reuniones r left join public.miembros m on m.id = r.creado_por
   where r.estado = 'lista' and r.rec_dia_en is null
     and now() >= public.simi_proxima_franja(r.inicio - interval '24 hours') and now() < r.inicio - interval '2 hours'
     and r.programada_en <= r.inicio - interval '24 hours'
     and public.simi_en_franja(now())
  union all
  select r.id, 'hora', r.titulo, r.descripcion, r.inicio, r.duracion_min, r.meet_url, r.evento_url, m.nombre, public.reunion_correos(r)
    from public.reuniones r left join public.miembros m on m.id = r.creado_por
   where r.estado = 'lista' and r.rec_hora_en is null
     and public.simi_hora_recordatorio(r.inicio) is not null
     and now() >= public.simi_hora_recordatorio(r.inicio) and now() < r.inicio
     and r.programada_en <= public.simi_hora_recordatorio(r.inicio) - interval '10 minutes'
     and public.simi_en_franja(now())
$$;

-- Resumen para el correo diario de las 6 a. m.
create or replace function public.servicio_resumen() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'tareas_hoy', (select count(*) from public.tareas where notificado_en is null and enviar_en is not null
                    and (enviar_en at time zone 'America/Bogota')::date = (now() at time zone 'America/Bogota')::date),
    'reuniones_hoy', coalesce((select jsonb_agg(jsonb_build_object('titulo', titulo, 'inicio', inicio, 'estado', estado) order by inicio)
                      from public.reuniones where estado not in ('cancelada', 'cancelando')
                       and (inicio at time zone 'America/Bogota')::date = (now() at time zone 'America/Bogota')::date), '[]'::jsonb),
    'invitaciones_hoy', (select count(*) from public.reuniones where estado = 'programando' and enviar_en is not null
                    and (enviar_en at time zone 'America/Bogota')::date = (now() at time zone 'America/Bogota')::date),
    'errores', (select count(*) from public.reuniones where estado = 'error' and inicio > now()))
$$;

-- ---------- permisos ----------
revoke execute on function public.simi_validar_envio(timestamptz),
  public.crear_tarea(text, text, text, text, text, date, text, timestamptz), public.mis_tareas(),
  public.crear_reunion(text, text, timestamptz, int, text[], text[], timestamptz), public.mis_reuniones(),
  public.correo_pendientes(), public.reunion_pendientes(), public.reunion_recordatorios(), public.servicio_resumen() from public, anon;
grant execute on function public.crear_tarea(text, text, text, text, text, date, text, timestamptz), public.mis_tareas(),
  public.crear_reunion(text, text, timestamptz, int, text[], text[], timestamptz), public.mis_reuniones() to authenticated;
revoke execute on function public.correo_pendientes(), public.reunion_pendientes(), public.reunion_recordatorios(),
  public.servicio_resumen() from authenticated;
grant execute on function public.correo_pendientes(), public.reunion_pendientes(), public.reunion_recordatorios(),
  public.servicio_resumen() to service_role;
