-- =====================================================================
-- SIMI · Remitente elegible por envío (grupo.simi o una dirección @simiudea.com).
--  · grupo.simi@udea.edu.co es el remitente principal y el valor por defecto
--    (columna remitente vacía = grupo.simi).
--  · Las direcciones @simiudea.com salen por Resend desde el Apps Script; si
--    Resend falla o se acaba el cupo del día, el correo sale desde grupo.simi.
--  · Solo se ofrecen las direcciones marcadas como activas en «remitentes».
-- Ejecutar después de "cartas". Se puede correr más de una vez. Si algún día se
-- vuelve a correr "cartas", correr este archivo otra vez justo después.
-- =====================================================================

-- ---------- lista de remitentes ----------
create table if not exists public.remitentes (
  correo  text primary key check (correo = lower(correo) and correo like '%@%'),
  nombre  text not null,
  orden   int  not null default 10,
  activo  boolean not null default false,
  creado_en timestamptz not null default now()
);
alter table public.remitentes enable row level security;
revoke all on public.remitentes from anon, authenticated;

insert into public.remitentes (correo, nombre, orden, activo) values
  ('grupo.simi@udea.edu.co', 'grupo.simi@udea.edu.co (principal)', 0, true),
  ('cartas@simiudea.com', 'cartas@simiudea.com', 1, false),
  ('comunicaciones@simiudea.com', 'comunicaciones@simiudea.com', 2, false),
  ('simposio@simiudea.com', 'simposio@simiudea.com', 3, false)
on conflict (correo) do nothing;
update public.remitentes set activo = true where correo = 'grupo.simi@udea.edu.co';

-- Remitentes que se pueden elegir hoy (el principal siempre va primero)
create or replace function public.remitentes_disponibles()
returns table (correo text, nombre text, principal boolean)
language sql stable security definer set search_path = public as $$
  select r.correo, r.nombre, r.correo = 'grupo.simi@udea.edu.co'
    from public.remitentes r
   where r.activo and public.mi_miembro_id() is not null
   order by r.orden, r.correo
$$;

-- Normaliza el remitente pedido: vacío o grupo.simi -> null (principal)
create or replace function public.simi_remitente_valido(p text) returns text
language plpgsql stable security definer set search_path = public as $$
declare v text := lower(nullif(trim(p), ''));
begin
  if v is null or v = 'grupo.simi@udea.edu.co' then return null; end if;
  if not exists (select 1 from public.remitentes where correo = v and activo) then
    raise exception 'El remitente % no está disponible. Elige grupo.simi@udea.edu.co.', v;
  end if;
  return v;
end $$;

-- ---------- columnas ----------
alter table public.tareas add column if not exists remitente text;
alter table public.cartas add column if not exists remitente text;
alter table public.carta_destinatarios add column if not exists enviado_desde text;

-- ---------- firmas nuevas de funciones (se quitan las anteriores) ----------
drop function if exists public.crear_tarea(text, text, text, text, text, date, text, timestamptz);
drop function if exists public.correo_pendientes();
drop function if exists public.programar_envio_carta(uuid, text, text, timestamptz);
drop function if exists public.carta_envios_pendientes();
drop function if exists public.carta_envio_marcar(uuid, text);

create or replace function public.crear_tarea(p_tipo text, p_titulo text, p_descripcion text, p_destino text,
                                   p_prioridad text, p_fecha date, p_firma text default null,
                                   p_enviar_en timestamptz default null,
                                   p_remitente text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_rem text := public.simi_remitente_valido(p_remitente);
begin
  if not public.tiene_permiso('tareas') then
    raise exception 'No tienes permiso para enviar tareas o comunicados.';
  end if;
  perform public.simi_validar_envio(p_enviar_en);
  insert into public.tareas (tipo, titulo, descripcion, destino, prioridad, fecha_limite, creado_por, firma, enviar_en, remitente)
  values (coalesce(p_tipo, 'tarea'), trim(p_titulo), nullif(trim(p_descripcion), ''), p_destino,
          coalesce(p_prioridad, 'normal'), p_fecha, public.mi_miembro_id(), nullif(trim(p_firma), ''),
          case when p_enviar_en > now() then p_enviar_en end, v_rem)
  returning id into v_id;
  return v_id;
end $$;

create function public.correo_pendientes()
returns table (clase text, ref uuid, tarea_id uuid, tipo text, titulo text, descripcion text, destino text,
               prioridad text, fecha_limite date, estado text, resolucion text, autor text, texto text, correos text[], firma text, remitente text)
language sql stable security definer set search_path = public as $$
  select 'nueva', t.id, t.id, t.tipo, t.titulo, t.descripcion, t.destino, t.prioridad, t.fecha_limite, t.estado, t.resolucion,
         m.nombre, null::text,
         array(select distinct x from unnest(public.correos_destino(t.destino, null) ||
               case when m.correo is not null then array[lower(m.correo::text)] else '{}'::text[] end) x),
         t.firma, t.remitente
    from public.tareas t left join public.miembros m on m.id = t.creado_por
   where t.notificado_en is null and (t.enviar_en is null or t.enviar_en <= now())
  union all
  select 'comentario', c.id, t.id, t.tipo, t.titulo, null, t.destino, t.prioridad, t.fecha_limite, t.estado, null,
         mc.nombre, c.texto,
         array(select distinct x from unnest(public.correos_destino(t.destino, c.autor) ||
               coalesce((select array[lower(ma.correo::text)] from public.miembros ma where ma.id = t.creado_por and ma.id is distinct from c.autor and ma.correo is not null), '{}')) x),
         null::text, t.remitente
    from public.tarea_comentarios c
    join public.tareas t on t.id = c.tarea_id
    left join public.miembros mc on mc.id = c.autor
   where c.notificado_en is null and t.notificado_en is not null
  union all
  select 'estado', t.id, t.id, t.tipo, t.titulo, null, t.destino, t.prioridad, t.fecha_limite, t.estado, t.resolucion,
         m.nombre, null,
         coalesce((select array[lower(ma.correo::text)] from public.miembros ma where ma.id = t.creado_por and ma.correo is not null), '{}'),
         null::text, t.remitente
    from public.tareas t left join public.miembros m on m.id = t.creado_por
   where t.notificado_en is not null and t.estado is distinct from t.estado_notificado and t.estado <> 'archivada'
$$;

create or replace function public.programar_envio_carta(p_id uuid, p_pdf_b64 text, p_nombre text, p_enviar_en timestamptz default null,
                                                        p_remitente text default null)
returns void language plpgsql security definer set search_path = public as $$
declare c public.cartas; v_pdf bytea; v_n int; v_rem text := public.simi_remitente_valido(p_remitente);
begin
  select * into c from public.cartas where id = p_id for update;
  if c.id is null or not public.es_autor_carta(c) then raise exception 'Solo quien redactó la carta puede enviarla.'; end if;
  if c.estado <> 'en_firma' then raise exception 'La carta debe tener las firmas pedidas y aprobadas antes de enviarse.'; end if;
  if exists (select 1 from public.carta_firmantes where carta_id = p_id and (estado <> 'aprobada' or version is distinct from c.version))
     or not exists (select 1 from public.carta_firmantes where carta_id = p_id) then
    raise exception 'Faltan firmas por aprobar.';
  end if;
  select count(*) into v_n from public.carta_destinatarios where carta_id = p_id;
  if v_n = 0 then raise exception 'Agrega al menos un destinatario (correo externo o integrante del directorio).'; end if;
  perform public.simi_validar_envio(p_enviar_en);
  begin v_pdf := decode(p_pdf_b64, 'base64'); exception when others then raise exception 'El PDF llegó dañado.'; end;
  if v_pdf is null or octet_length(v_pdf) < 1000 or substring(v_pdf from 1 for 5) <> '\x255044462d'::bytea then
    raise exception 'El PDF llegó dañado.';
  end if;
  if octet_length(v_pdf) > 6291456 then raise exception 'El PDF pesa más de 6 MB.'; end if;
  update public.cartas set estado = 'programada', pdf = v_pdf,
         pdf_nombre = left(coalesce(nullif(trim(p_nombre), ''), 'Carta SIMI.pdf'), 160),
         enviar_en = case when p_enviar_en > now() then p_enviar_en end, programada_en = now(), actualizado_en = now(), remitente = v_rem
   where id = p_id;
  update public.carta_destinatarios set enviado_en = null, intentos = 0, error = null, enviado_desde = null where carta_id = p_id;
  perform public.carta_log(p_id, 'Programó el envío',
    v_n || ' destinatario(s) · ' || case when p_enviar_en > now()
      then 'sale el ' || to_char(p_enviar_en at time zone 'America/Bogota', 'DD/MM/YYYY HH12:MI AM') else 'sale de inmediato' end ||
    ' · desde ' || coalesce(v_rem, 'grupo.simi@udea.edu.co'));
end $$;

create function public.carta_envios_pendientes()
returns table (id uuid, carta_id uuid, correo text, nombre text, interno boolean, asunto text, consecutivo text,
               mensaje_correo text, pdf_nombre text, autor text, autor_correo text, remitente text)
language sql stable security definer set search_path = public as $$
  select d.id, c.id, d.correo, d.nombre, d.miembro_id is not null, c.asunto, c.consecutivo, c.mensaje_correo, c.pdf_nombre,
         m.nombre, lower(m.correo::text), c.remitente
    from public.carta_destinatarios d
    join public.cartas c on c.id = d.carta_id
    left join public.miembros m on m.id = c.creado_por
   where c.estado = 'programada' and c.pdf is not null and (c.enviar_en is null or c.enviar_en <= now())
     and d.enviado_en is null and d.intentos < 3
   order by c.programada_en, d.correo
   limit 40
$$;

create or replace function public.carta_envio_marcar(p_dest uuid, p_error text default null, p_desde text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_carta uuid; v_ok int; v_tot int;
begin
  if p_error is null then
    update public.carta_destinatarios set enviado_en = now(), error = null, enviado_desde = lower(nullif(trim(p_desde), '')) where id = p_dest returning carta_id into v_carta;
  else
    update public.carta_destinatarios set intentos = intentos + 1, error = left(p_error, 300) where id = p_dest returning carta_id into v_carta;
  end if;
  if v_carta is null then return; end if;
  if not exists (select 1 from public.carta_destinatarios where carta_id = v_carta and enviado_en is null and intentos < 3) then
    select count(*) filter (where enviado_en is not null), count(*) into v_ok, v_tot from public.carta_destinatarios where carta_id = v_carta;
    update public.cartas set estado = 'enviada', enviada_en = now(), actualizado_en = now() where id = v_carta and estado = 'programada';
    insert into public.carta_registro (carta_id, miembro_id, accion, detalle)
    values (v_carta, null, 'Enviada por correo', v_ok || ' de ' || v_tot || ' destinatario(s)' ||
            case when v_ok < v_tot then ' (revisa los correos con error)' else '' end);
  end if;
end $$;

create or replace function public.carta_detalle(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c public.cartas; v_yo uuid := public.mi_miembro_id(); v_autor boolean; v_res jsonb;
begin
  select * into c from public.cartas where id = p_id;
  if c.id is null or not public.puede_ver_carta(c) then raise exception 'No encontramos esa carta o no tienes acceso.'; end if;
  v_autor := public.es_autor_carta(c);
  v_res := jsonb_build_object(
    'id', c.id, 'consecutivo', c.consecutivo, 'asunto', c.asunto, 'fecha', c.fecha, 'ciudad', c.ciudad,
    'destinatario', c.destinatario, 'saludo', c.saludo, 'cuerpo', c.cuerpo, 'despedida', c.despedida,
    'mensaje_correo', case when v_autor then c.mensaje_correo end,
    'estado', c.estado, 'version', c.version, 'creado_por', c.creado_por,
    'autor', (select nombre from public.miembros where id = c.creado_por),
    'creado_en', c.creado_en, 'actualizado_en', c.actualizado_en, 'solicitada_en', c.solicitada_en,
    'enviar_en', c.enviar_en, 'programada_en', c.programada_en, 'enviada_en', c.enviada_en,
    'tiene_pdf', c.pdf is not null, 'remitente', case when v_autor then c.remitente end, 'pdf_nombre', c.pdf_nombre,
    'soy_autor', v_autor, 'mia', c.creado_por = v_yo,
    'firmantes', coalesce((select jsonb_agg(jsonb_build_object(
        'id', f.id, 'miembro_id', f.miembro_id, 'nombre_actual', m.nombre, 'orden', f.orden, 'cargo', f.cargo, 'entidad', f.entidad,
        'estado', f.estado, 'version', f.version, 'decidido_en', f.decidido_en, 'comentario', f.comentario,
        'nombre', f.nombre, 'identificacion', f.identificacion, 'soy_yo', f.miembro_id = v_yo,
        'tiene_firma', exists (select 1 from public.firma_carta fc where fc.miembro_id = f.miembro_id),
        'archivo', case when f.estado = 'aprobada' and (v_autor or f.miembro_id = v_yo) then f.archivo end)
        order by f.orden, m.nombre)
      from public.carta_firmantes f join public.miembros m on m.id = f.miembro_id where f.carta_id = c.id), '[]'::jsonb),
    'destinatarios', case when v_autor then coalesce((select jsonb_agg(jsonb_build_object(
        'id', d.id, 'correo', d.correo, 'nombre', d.nombre, 'miembro_id', d.miembro_id, 'enviado_en', d.enviado_en,
        'intentos', d.intentos, 'error', d.error, 'enviado_desde', d.enviado_desde) order by d.miembro_id nulls last, d.correo)
      from public.carta_destinatarios d where d.carta_id = c.id), '[]'::jsonb) end,
    'registro', coalesce((select jsonb_agg(jsonb_build_object('accion', r.accion, 'detalle', r.detalle, 'quien', m.nombre, 'en', r.creado_en) order by r.creado_en, r.id)
      from public.carta_registro r left join public.miembros m on m.id = r.miembro_id
     where r.carta_id = c.id and (v_autor or exists (select 1 from public.carta_firmantes f where f.carta_id = c.id and f.miembro_id = v_yo))), '[]'::jsonb));
  return v_res;
end $$;


-- ---------- permisos ----------
revoke execute on function public.remitentes_disponibles(), public.simi_remitente_valido(text),
  public.crear_tarea(text, text, text, text, text, date, text, timestamptz, text),
  public.programar_envio_carta(uuid, text, text, timestamptz, text), public.carta_detalle(uuid),
  public.correo_pendientes(), public.carta_envios_pendientes(), public.carta_envio_marcar(uuid, text, text)
  from public, anon;
revoke execute on function public.simi_remitente_valido(text), public.correo_pendientes(),
  public.carta_envios_pendientes(), public.carta_envio_marcar(uuid, text, text) from authenticated;
grant execute on function public.remitentes_disponibles(),
  public.crear_tarea(text, text, text, text, text, date, text, timestamptz, text),
  public.programar_envio_carta(uuid, text, text, timestamptz, text), public.carta_detalle(uuid)
  to authenticated;
grant execute on function public.correo_pendientes(), public.carta_envios_pendientes(),
  public.carta_envio_marcar(uuid, text, text) to service_role;

-- Para activar una dirección @simiudea.com cuando Resend esté verificado y probado:
--   update public.remitentes set activo = true where correo = 'cartas@simiudea.com';
