-- =====================================================================
-- SIMI · Reuniones con Google Meet desde la cuenta del semillero.
-- Programan reuniones quienes tienen un cargo en la estructura (coordinación,
-- vicecoordinación, oficinas, comités, Consejo Superior, representante ante la Asamblea…)
-- o el permiso «reuniones» dado por el administrador. Los miembros generales
-- no programan, pero sí ven y reciben las reuniones a las que los invitan. El
-- script de grupo.simi@udea.edu.co crea el evento en su Google Calendar
-- con enlace de Meet, invita a cada destinatario (invitación oficial de
-- Google) y envía recordatorios por correo 1 día y 1 hora antes.
-- Ejecutar después de "firmas".
-- =====================================================================

create table if not exists public.reuniones (
  id           uuid primary key default gen_random_uuid(),
  titulo       text not null check (char_length(titulo) between 1 and 200),
  descripcion  text check (char_length(descripcion) <= 5000),
  inicio       timestamptz not null,
  duracion_min int not null default 60 check (duracion_min between 15 and 480),
  destinos     text[] not null default '{}',
  externos     text[] not null default '{}',
  creado_por   uuid references public.miembros (id) on delete set null,
  creado_en    timestamptz not null default now(),
  programada_en timestamptz not null default now(),       -- última vez que se creó o cambió la hora
  -- programando -> lista | error ; actualizando -> lista ; cancelando -> cancelada
  estado       text not null default 'programando'
               check (estado in ('programando', 'actualizando', 'lista', 'error', 'cancelando', 'cancelada')),
  meet_url     text,
  evento_id    text,
  evento_url   text,
  error        text,
  rec_dia_en   timestamptz,
  rec_hora_en  timestamptz
);
create index if not exists reuniones_inicio on public.reuniones (inicio);
alter table public.reuniones enable row level security;
revoke all on public.reuniones from anon, authenticated;

create or replace function public.mi_correo() returns text
language sql stable security definer set search_path = public as $$
  select lower(correo::text) from public.miembros where id = public.mi_miembro_id()
$$;

-- ¿Puedo programar reuniones?
create or replace function public.puede_programar_reunion() returns boolean
language sql stable security definer set search_path = public as $$
  select public.tiene_permiso('reuniones')
      or exists (select 1 from public.asignaciones where miembro_id = public.mi_miembro_id())
$$;

-- El administrador puede dar el permiso «reuniones» a quien no tenga cargo
create or replace function public.admin_permisos(p_id uuid, p_permisos text[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then
    raise exception 'Solo el administrador asigna permisos.';
  end if;
  update public.miembros
     set permisos = array(select distinct x from unnest(coalesce(p_permisos, '{}')) x
                           where x in ('textos', 'tareas', 'estadisticas', 'miembros', 'elecciones', 'reuniones'))
   where id = p_id;
end $$;

create or replace function public.puede_ver_reunion(r public.reuniones) returns boolean
language sql stable security definer set search_path = public as $$
  select public.es_admin() or r.creado_por = public.mi_miembro_id()
      or exists (select 1 from unnest(r.destinos) d where public.es_destinatario(d))
      or public.mi_correo() = any(r.externos)
$$;

-- Limpia y valida correos externos
create or replace function public.simi_limpiar_correos(p text[]) returns text[]
language plpgsql immutable as $$
declare v text[] := '{}'; x text;
begin
  foreach x in array coalesce(p, '{}') loop
    x := lower(trim(x));
    continue when x = '';
    if x !~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$' then
      raise exception 'Correo no válido: %', x;
    end if;
    if not x = any(v) then v := v || x; end if;
  end loop;
  if array_length(v, 1) > 100 then raise exception 'Máximo 100 invitados externos.'; end if;
  return v;
end $$;

create or replace function public.simi_validar_reunion(p_titulo text, p_inicio timestamptz, p_duracion int,
                                                       p_destinos text[], p_externos text[])
returns void language plpgsql as $$
begin
  if coalesce(trim(p_titulo), '') = '' then raise exception 'Escribe el asunto de la reunión.'; end if;
  if p_inicio is null or p_inicio < now() - interval '5 minutes' then raise exception 'La fecha y hora deben ser futuras.'; end if;
  if p_inicio > now() + interval '1 year' then raise exception 'La reunión debe ser dentro del próximo año.'; end if;
  if p_duracion is null or p_duracion not between 15 and 480 then raise exception 'La duración debe estar entre 15 minutos y 8 horas.'; end if;
  if coalesce(array_length(p_destinos, 1), 0) = 0 and coalesce(array_length(p_externos, 1), 0) = 0 then
    raise exception 'Elige al menos a quién va la reunión.';
  end if;
end $$;

create or replace function public.crear_reunion(p_titulo text, p_descripcion text, p_inicio timestamptz, p_duracion int,
                                                p_destinos text[], p_externos text[])
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_ext text[] := public.simi_limpiar_correos(p_externos);
begin
  if public.mi_miembro_id() is null then raise exception 'Sin perfil en el semillero.'; end if;
  if not public.puede_programar_reunion() then
    raise exception 'Programar reuniones es para quienes tienen un cargo en el semillero. Pídeselo a la Coordinación.';
  end if;
  perform public.simi_validar_reunion(p_titulo, p_inicio, p_duracion, p_destinos, v_ext);
  insert into public.reuniones (titulo, descripcion, inicio, duracion_min, destinos, externos, creado_por)
  values (trim(p_titulo), nullif(trim(p_descripcion), ''), p_inicio, p_duracion,
          array(select distinct d from unnest(coalesce(p_destinos, '{}')) d where d <> ''), v_ext, public.mi_miembro_id())
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.editar_reunion(p_id uuid, p_titulo text, p_descripcion text, p_inicio timestamptz, p_duracion int,
                                                 p_destinos text[], p_externos text[])
returns void language plpgsql security definer set search_path = public as $$
declare r public.reuniones; v_ext text[] := public.simi_limpiar_correos(p_externos);
begin
  select * into r from public.reuniones where id = p_id for update;
  if r.id is null or not (public.es_admin() or r.creado_por = public.mi_miembro_id()) then
    raise exception 'Solo quien programó la reunión puede cambiarla.';
  end if;
  if r.estado in ('cancelando', 'cancelada') then raise exception 'La reunión está cancelada.'; end if;
  perform public.simi_validar_reunion(p_titulo, p_inicio, p_duracion, p_destinos, v_ext);
  update public.reuniones set
    titulo = trim(p_titulo), descripcion = nullif(trim(p_descripcion), ''), inicio = p_inicio, duracion_min = p_duracion,
    destinos = array(select distinct d from unnest(coalesce(p_destinos, '{}')) d where d <> ''), externos = v_ext,
    estado = case when r.evento_id is null then 'programando' else 'actualizando' end, error = null,
    programada_en = case when p_inicio is distinct from r.inicio then now() else r.programada_en end,
    rec_dia_en = case when p_inicio is distinct from r.inicio then null else r.rec_dia_en end,
    rec_hora_en = case when p_inicio is distinct from r.inicio then null else r.rec_hora_en end
  where id = p_id;
end $$;

create or replace function public.cancelar_reunion(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r public.reuniones;
begin
  select * into r from public.reuniones where id = p_id for update;
  if r.id is null or not (public.es_admin() or r.creado_por = public.mi_miembro_id()) then
    raise exception 'Solo quien programó la reunión puede cancelarla.';
  end if;
  update public.reuniones set estado = case when evento_id is null then 'cancelada' else 'cancelando' end where id = p_id;
end $$;

create or replace function public.mis_reuniones()
returns table (id uuid, titulo text, descripcion text, inicio timestamptz, duracion_min int, destinos text[], externos text[],
               estado text, meet_url text, evento_url text, error text, creado_por uuid, autor text, creado_en timestamptz, mia boolean)
language sql stable security definer set search_path = public as $$
  select r.id, r.titulo, r.descripcion, r.inicio, r.duracion_min, r.destinos, r.externos, r.estado, r.meet_url, r.evento_url,
         case when public.es_admin() or r.creado_por = public.mi_miembro_id() then r.error end,
         r.creado_por, m.nombre, r.creado_en, r.creado_por = public.mi_miembro_id()
    from public.reuniones r left join public.miembros m on m.id = r.creado_por
   where public.puede_ver_reunion(r)
     and r.inicio > now() - interval '120 days'
   order by r.inicio
$$;

-- ---------- solo para el script de grupo.simi (clave secreta) ----------

create or replace function public.reunion_correos(r public.reuniones) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct x), '{}') from (
    select unnest(public.correos_destino(d, null)) x from unnest(r.destinos) d
    union select lower(m.correo::text) from public.miembros m where m.id = r.creado_por and m.correo is not null
    union select unnest(r.externos)
  ) s where x is not null and x like '%@%'
$$;

create or replace function public.reunion_pendientes()
returns table (id uuid, accion text, titulo text, descripcion text, inicio timestamptz, duracion_min int,
               evento_id text, autor text, autor_correo text, correos text[])
language sql stable security definer set search_path = public as $$
  select r.id,
         case r.estado when 'programando' then 'crear' when 'actualizando' then 'actualizar' else 'cancelar' end,
         r.titulo, r.descripcion, r.inicio, r.duracion_min, r.evento_id, m.nombre, lower(m.correo::text),
         public.reunion_correos(r)
    from public.reuniones r left join public.miembros m on m.id = r.creado_por
   where r.estado in ('programando', 'actualizando', 'cancelando')
   order by r.creado_en
   limit 20
$$;

create or replace function public.reunion_marcar(p_id uuid, p_estado text, p_meet text, p_evento text, p_url text, p_error text)
returns void language sql security definer set search_path = public as $$
  update public.reuniones set estado = p_estado,
         meet_url = coalesce(p_meet, meet_url), evento_id = coalesce(p_evento, evento_id),
         evento_url = coalesce(p_url, evento_url), error = p_error
   where id = p_id
$$;

-- Recordatorios: 'dia' (24 h antes) y 'hora' (1 h antes). No se envía el de un
-- día si la reunión se programó con menos de 24 h; ni el de una hora si faltaba
-- menos de 70 min: la invitación acaba de llegar.
create or replace function public.reunion_recordatorios()
returns table (id uuid, clase text, titulo text, descripcion text, inicio timestamptz, duracion_min int,
               meet_url text, evento_url text, autor text, correos text[])
language sql stable security definer set search_path = public as $$
  select r.id, 'dia', r.titulo, r.descripcion, r.inicio, r.duracion_min, r.meet_url, r.evento_url, m.nombre, public.reunion_correos(r)
    from public.reuniones r left join public.miembros m on m.id = r.creado_por
   where r.estado = 'lista' and r.rec_dia_en is null
     and now() >= r.inicio - interval '24 hours' and now() < r.inicio - interval '2 hours'
     and r.programada_en <= r.inicio - interval '24 hours'
  union all
  select r.id, 'hora', r.titulo, r.descripcion, r.inicio, r.duracion_min, r.meet_url, r.evento_url, m.nombre, public.reunion_correos(r)
    from public.reuniones r left join public.miembros m on m.id = r.creado_por
   where r.estado = 'lista' and r.rec_hora_en is null
     and now() >= r.inicio - interval '60 minutes' and now() < r.inicio
     and r.programada_en <= r.inicio - interval '70 minutes'
$$;

create or replace function public.reunion_recordatorio_marcar(p_id uuid, p_clase text)
returns void language sql security definer set search_path = public as $$
  update public.reuniones set
    rec_dia_en  = case when p_clase = 'dia'  then now() else rec_dia_en end,
    rec_hora_en = case when p_clase = 'hora' then now() else rec_hora_en end
   where id = p_id
$$;

-- ---------- permisos ----------
revoke execute on function public.mi_correo(), public.puede_ver_reunion(public.reuniones), public.puede_programar_reunion(),
  public.simi_validar_reunion(text, timestamptz, int, text[], text[]),
  public.crear_reunion(text, text, timestamptz, int, text[], text[]),
  public.editar_reunion(uuid, text, text, timestamptz, int, text[], text[]),
  public.cancelar_reunion(uuid), public.mis_reuniones(),
  public.reunion_correos(public.reuniones), public.reunion_pendientes(),
  public.reunion_marcar(uuid, text, text, text, text, text),
  public.reunion_recordatorios(), public.reunion_recordatorio_marcar(uuid, text) from public, anon;
grant execute on function public.puede_programar_reunion(), public.crear_reunion(text, text, timestamptz, int, text[], text[]),
  public.editar_reunion(uuid, text, text, timestamptz, int, text[], text[]),
  public.cancelar_reunion(uuid), public.mis_reuniones() to authenticated;
revoke execute on function public.reunion_correos(public.reuniones), public.reunion_pendientes(),
  public.reunion_marcar(uuid, text, text, text, text, text),
  public.reunion_recordatorios(), public.reunion_recordatorio_marcar(uuid, text) from authenticated;
grant execute on function public.reunion_correos(public.reuniones), public.reunion_pendientes(),
  public.reunion_marcar(uuid, text, text, text, text, text),
  public.reunion_recordatorios(), public.reunion_recordatorio_marcar(uuid, text) to service_role;
