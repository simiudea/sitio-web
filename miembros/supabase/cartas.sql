-- =====================================================================
-- SIMI · Cartas con membrete, firmas aprobadas y envío por correo.
--  · La Coordinación General (o quien tenga el permiso «cartas») redacta.
--  · Cada firmante sube su firma a Mi perfil (bucket privado «firmas»).
--    Su firma solo aparece en una carta cuando él o ella la aprueba; queda
--    registro de quién aprobó, qué versión y cuándo. Si la carta cambia
--    después, las aprobaciones se reinician.
--  · El PDF final lo arma el navegador de quien envía y queda guardado aquí.
--    El Apps Script lo adjunta y lo envía, uno por destinatario, dentro de
--    la franja de 6:30 a. m. a 7:30 p. m.
-- Ejecutar después de "correccion Consejo". Se puede correr más de una vez.
-- =====================================================================

-- ---------- quién redacta ----------
create or replace function public.puede_redactar_cartas() returns boolean
language sql stable security definer set search_path = public as $$
  select public.es_admin() or public.tiene_permiso('cartas')
      or exists (select 1 from public.asignaciones where miembro_id = public.mi_miembro_id() and rol = 'coord-general')
$$;

-- El administrador puede dar el permiso «cartas» (p. ej. a la Vicecoordinación)
create or replace function public.admin_permisos(p_id uuid, p_permisos text[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then
    raise exception 'Solo el administrador asigna permisos.';
  end if;
  update public.miembros
     set permisos = array(select distinct x from unnest(coalesce(p_permisos, '{}')) x
                           where x in ('textos', 'tareas', 'estadisticas', 'miembros', 'elecciones', 'reuniones', 'cartas'))
   where id = p_id;
end $$;

-- ---------- firma de cada persona (imagen en el bucket privado «firmas») ----------
create table if not exists public.firma_carta (
  miembro_id     uuid primary key references public.miembros (id) on delete cascade,
  archivo        text not null check (archivo ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(png|jpg)$'),
  identificacion text check (char_length(identificacion) <= 80),
  cargo          text check (char_length(cargo) <= 120),
  actualizado_en timestamptz not null default now()
);

-- ---------- cartas ----------
create table if not exists public.cartas (
  id             uuid primary key default gen_random_uuid(),
  consecutivo    text unique,
  asunto         text not null check (char_length(asunto) between 1 and 300),
  fecha          date not null default ((now() at time zone 'America/Bogota')::date),
  ciudad         text not null default 'Medellín, Antioquia' check (char_length(ciudad) <= 80),
  destinatario   text check (char_length(destinatario) <= 600),
  saludo         text check (char_length(saludo) <= 200),
  cuerpo         text not null check (char_length(cuerpo) between 1 and 20000),
  despedida      text check (char_length(despedida) <= 200),
  mensaje_correo text check (char_length(mensaje_correo) <= 3000),
  estado         text not null default 'borrador'
                 check (estado in ('borrador', 'en_firma', 'programada', 'enviada', 'anulada')),
  version        int not null default 1,
  creado_por     uuid references public.miembros (id) on delete set null,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  solicitada_en  timestamptz,
  enviar_en      timestamptz,
  programada_en  timestamptz,
  enviada_en     timestamptz,
  pdf            bytea check (octet_length(pdf) <= 6291456),
  pdf_nombre     text check (char_length(pdf_nombre) <= 160),
  aviso_lista_en timestamptz
);

create table if not exists public.carta_firmantes (
  id                uuid primary key default gen_random_uuid(),
  carta_id          uuid not null references public.cartas (id) on delete cascade,
  miembro_id        uuid not null references public.miembros (id) on delete cascade,
  orden             int not null default 0,
  cargo             text check (char_length(cargo) <= 120),
  entidad           text check (char_length(entidad) <= 200),
  estado            text not null default 'pendiente' check (estado in ('pendiente', 'aprobada', 'rechazada')),
  version           int,
  decidido_en       timestamptz,
  comentario        text check (char_length(comentario) <= 1000),
  archivo           text,
  nombre            text,
  identificacion    text,
  aviso_en          timestamptz,
  aviso_decision_en timestamptz,
  unique (carta_id, miembro_id)
);

create table if not exists public.carta_destinatarios (
  id         uuid primary key default gen_random_uuid(),
  carta_id   uuid not null references public.cartas (id) on delete cascade,
  correo     text not null check (correo ~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$'),
  nombre     text check (char_length(nombre) <= 160),
  miembro_id uuid references public.miembros (id) on delete set null,
  enviado_en timestamptz,
  intentos   int not null default 0,
  error      text,
  unique (carta_id, correo)
);

create table if not exists public.carta_registro (
  id         bigserial primary key,
  carta_id   uuid not null references public.cartas (id) on delete cascade,
  miembro_id uuid references public.miembros (id) on delete set null,
  accion     text not null,
  detalle    text,
  creado_en  timestamptz not null default now()
);
create index if not exists carta_registro_carta on public.carta_registro (carta_id, creado_en);
create index if not exists carta_firmantes_miembro on public.carta_firmantes (miembro_id);

alter table public.firma_carta enable row level security;
alter table public.cartas enable row level security;
alter table public.carta_firmantes enable row level security;
alter table public.carta_destinatarios enable row level security;
alter table public.carta_registro enable row level security;
revoke all on public.firma_carta, public.cartas, public.carta_firmantes, public.carta_destinatarios, public.carta_registro
  from anon, authenticated;

-- ---------- utilidades ----------
create or replace function public.carta_log(p_carta uuid, p_accion text, p_detalle text default null) returns void
language sql security definer set search_path = public as $$
  insert into public.carta_registro (carta_id, miembro_id, accion, detalle) values (p_carta, public.mi_miembro_id(), p_accion, p_detalle)
$$;

-- Lo que firman los firmantes: si cambia, las aprobaciones se reinician
create or replace function public.carta_huella(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('a', c.asunto, 'f', c.fecha, 'ci', c.ciudad, 'd', c.destinatario, 's', c.saludo,
           'cu', c.cuerpo, 'de', c.despedida,
           'fi', coalesce((select jsonb_agg(jsonb_build_array(f.miembro_id, f.cargo, f.entidad) order by f.orden, f.miembro_id)
                             from public.carta_firmantes f where f.carta_id = c.id), '[]'::jsonb))
    from public.cartas c where c.id = p_id
$$;

create or replace function public.es_autor_carta(c public.cartas) returns boolean
language sql stable security definer set search_path = public as $$
  select public.es_admin() or (c.creado_por = public.mi_miembro_id() and public.puede_redactar_cartas())
$$;

create or replace function public.puede_ver_carta(c public.cartas) returns boolean
language sql stable security definer set search_path = public as $$
  select public.es_admin() or c.creado_por = public.mi_miembro_id()
      or (c.estado <> 'borrador' and exists (select 1 from public.carta_firmantes f
                                              where f.carta_id = c.id and f.miembro_id = public.mi_miembro_id()))
      or (c.estado = 'enviada' and exists (select 1 from public.carta_destinatarios d
                                             where d.carta_id = c.id and d.miembro_id = public.mi_miembro_id() and d.enviado_en is not null))
$$;

-- ---------- mi firma ----------
create or replace function public.mi_firma_carta()
returns table (archivo text, identificacion text, cargo text, actualizado_en timestamptz)
language sql stable security definer set search_path = public as $$
  select f.archivo, f.identificacion, f.cargo, f.actualizado_en from public.firma_carta f where f.miembro_id = public.mi_miembro_id()
$$;

create or replace function public.guardar_firma_carta(p_archivo text, p_identificacion text, p_cargo text)
returns void language plpgsql security definer set search_path = public as $$
declare v_yo uuid := public.mi_miembro_id(); v_arch text := nullif(trim(p_archivo), '');
begin
  if v_yo is null then raise exception 'Sin perfil en el semillero.'; end if;
  if v_arch is null then
    v_arch := (select archivo from public.firma_carta where miembro_id = v_yo);
    if v_arch is null then raise exception 'Primero sube la imagen de tu firma.'; end if;
  end if;
  if split_part(v_arch, '/', 1) <> v_yo::text then raise exception 'Archivo de firma no válido.'; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'firmas' and o.name = v_arch) then
    raise exception 'No encontramos la imagen de la firma. Vuelve a subirla.';
  end if;
  insert into public.firma_carta (miembro_id, archivo, identificacion, cargo, actualizado_en)
  values (v_yo, v_arch, nullif(trim(p_identificacion), ''), nullif(trim(p_cargo), ''), now())
  on conflict (miembro_id) do update set archivo = excluded.archivo, identificacion = excluded.identificacion,
                                         cargo = excluded.cargo, actualizado_en = now();
end $$;

-- Personas que pueden firmar (cuenta activada) para el formulario de redacción
create or replace function public.cartas_firmantes_disponibles()
returns table (id uuid, nombre text, roles text[], tiene_firma boolean, cargo text)
language sql stable security definer set search_path = public as $$
  select m.id, m.nombre,
         coalesce((select array_agg(a.rol order by a.rol) from public.asignaciones a where a.miembro_id = m.id), '{}'),
         f.archivo is not null, f.cargo
    from public.miembros m left join public.firma_carta f on f.miembro_id = m.id
   where public.puede_redactar_cartas() and m.user_id is not null
   order by m.nombre
$$;

-- ---------- listado ----------
create or replace function public.mis_cartas()
returns table (id uuid, consecutivo text, asunto text, fecha date, estado text, version int, autor text, mia boolean,
               creado_en timestamptz, actualizado_en timestamptz, enviar_en timestamptz, enviada_en timestamptz,
               firmantes int, aprobadas int, rechazadas int, mi_firma text, recibida boolean, destinatarios int)
language sql stable security definer set search_path = public as $$
  select c.id, c.consecutivo, c.asunto, c.fecha, c.estado, c.version, m.nombre, c.creado_por = public.mi_miembro_id(),
         c.creado_en, c.actualizado_en, c.enviar_en, c.enviada_en,
         (select count(*)::int from public.carta_firmantes f where f.carta_id = c.id),
         (select count(*)::int from public.carta_firmantes f where f.carta_id = c.id and f.estado = 'aprobada'),
         (select count(*)::int from public.carta_firmantes f where f.carta_id = c.id and f.estado = 'rechazada'),
         (select f.estado from public.carta_firmantes f where f.carta_id = c.id and f.miembro_id = public.mi_miembro_id() and c.estado <> 'borrador'),
         exists (select 1 from public.carta_destinatarios d where d.carta_id = c.id and d.miembro_id = public.mi_miembro_id() and d.enviado_en is not null),
         (select count(*)::int from public.carta_destinatarios d where d.carta_id = c.id)
    from public.cartas c left join public.miembros m on m.id = c.creado_por
   where public.puede_ver_carta(c)
   order by c.actualizado_en desc
$$;

-- ---------- detalle ----------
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
    'tiene_pdf', c.pdf is not null, 'pdf_nombre', c.pdf_nombre,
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
        'intentos', d.intentos, 'error', d.error) order by d.miembro_id nulls last, d.correo)
      from public.carta_destinatarios d where d.carta_id = c.id), '[]'::jsonb) end,
    'registro', coalesce((select jsonb_agg(jsonb_build_object('accion', r.accion, 'detalle', r.detalle, 'quien', m.nombre, 'en', r.creado_en) order by r.creado_en, r.id)
      from public.carta_registro r left join public.miembros m on m.id = r.miembro_id
     where r.carta_id = c.id and (v_autor or exists (select 1 from public.carta_firmantes f where f.carta_id = c.id and f.miembro_id = v_yo))), '[]'::jsonb));
  return v_res;
end $$;

-- ---------- redactar / editar ----------
create or replace function public.guardar_carta(p_id uuid, p_datos jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  c public.cartas; v_id uuid := p_id; v_old jsonb; v_new jsonb; v_n int; v_anio text;
  v_fir jsonb := coalesce(p_datos -> 'firmantes', '[]'::jsonb);
  v_des jsonb := coalesce(p_datos -> 'destinatarios', '[]'::jsonb);
  x jsonb; v_m uuid; v_correo text; v_i int := 0; v_ids uuid[] := '{}';
begin
  if not public.puede_redactar_cartas() then raise exception 'Solo la Coordinación General redacta cartas.'; end if;
  if coalesce(trim(p_datos ->> 'asunto'), '') = '' then raise exception 'Escribe el asunto de la carta.'; end if;
  if coalesce(trim(p_datos ->> 'cuerpo'), '') = '' then raise exception 'Escribe el texto de la carta.'; end if;
  if jsonb_typeof(v_fir) <> 'array' or jsonb_array_length(v_fir) > 6 then raise exception 'Máximo 6 firmantes.'; end if;
  if jsonb_typeof(v_des) <> 'array' or jsonb_array_length(v_des) > 50 then raise exception 'Máximo 50 destinatarios.'; end if;

  if v_id is null then
    perform pg_advisory_xact_lock(hashtext('simi_cartas_consecutivo'));
    v_anio := to_char(now() at time zone 'America/Bogota', 'YYYY');
    select count(*) + 1 into v_n from public.cartas where consecutivo like 'SIMI-' || v_anio || '-%';
    insert into public.cartas (consecutivo, asunto, cuerpo, creado_por)
    values ('SIMI-' || v_anio || '-' || lpad(v_n::text, 3, '0'), trim(p_datos ->> 'asunto'), trim(p_datos ->> 'cuerpo'), public.mi_miembro_id())
    returning * into c;
    v_id := c.id;
  else
    select * into c from public.cartas where id = v_id for update;
    if c.id is null or not public.es_autor_carta(c) then raise exception 'Solo quien redactó la carta puede cambiarla.'; end if;
    if c.estado not in ('borrador', 'en_firma') then
      raise exception 'Esta carta ya está programada o enviada; no se puede cambiar. Cancela el envío primero.';
    end if;
    v_old := public.carta_huella(v_id);
  end if;

  update public.cartas set
    asunto = trim(p_datos ->> 'asunto'),
    fecha = coalesce(nullif(p_datos ->> 'fecha', '')::date, fecha),
    ciudad = coalesce(nullif(trim(p_datos ->> 'ciudad'), ''), 'Medellín, Antioquia'),
    destinatario = nullif(trim(p_datos ->> 'destinatario'), ''),
    saludo = nullif(trim(p_datos ->> 'saludo'), ''),
    cuerpo = trim(p_datos ->> 'cuerpo'),
    despedida = nullif(trim(p_datos ->> 'despedida'), ''),
    mensaje_correo = nullif(trim(p_datos ->> 'mensaje_correo'), ''),
    actualizado_en = now()
   where id = v_id;

  -- firmantes
  for x in select * from jsonb_array_elements(v_fir) loop
    v_m := nullif(x ->> 'miembro_id', '')::uuid;
    if v_m is null or not exists (select 1 from public.miembros where id = v_m and user_id is not null) then
      raise exception 'Un firmante no tiene cuenta activa en el espacio de miembros.';
    end if;
    if v_m = any(v_ids) then raise exception 'Hay un firmante repetido.'; end if;
    v_ids := v_ids || v_m;
    insert into public.carta_firmantes (carta_id, miembro_id, orden, cargo, entidad)
    values (v_id, v_m, v_i, nullif(trim(x ->> 'cargo'), ''), nullif(trim(x ->> 'entidad'), ''))
    on conflict (carta_id, miembro_id) do update set orden = excluded.orden, cargo = excluded.cargo, entidad = excluded.entidad;
    v_i := v_i + 1;
  end loop;
  delete from public.carta_firmantes where carta_id = v_id and not (miembro_id = any(v_ids));

  -- destinatarios (se pueden cambiar sin reiniciar firmas)
  delete from public.carta_destinatarios where carta_id = v_id;
  for x in select * from jsonb_array_elements(v_des) loop
    v_m := nullif(x ->> 'miembro_id', '')::uuid;
    if v_m is not null then
      select lower(correo::text) into v_correo from public.miembros where id = v_m;
      if v_correo is null then
        raise exception '% no tiene correo registrado.', coalesce((select nombre from public.miembros where id = v_m), 'Un integrante');
      end if;
    else
      v_correo := lower(trim(x ->> 'correo'));
      if v_correo !~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$' then raise exception 'Correo no válido: %', v_correo; end if;
    end if;
    insert into public.carta_destinatarios (carta_id, correo, nombre, miembro_id)
    values (v_id, v_correo, coalesce((select nombre from public.miembros where id = v_m), nullif(trim(x ->> 'nombre'), '')), v_m)
    on conflict (carta_id, correo) do nothing;
  end loop;

  v_new := public.carta_huella(v_id);
  if p_id is null then
    perform public.carta_log(v_id, 'Creó la carta', c.consecutivo);
  elsif v_old is distinct from v_new then
    update public.cartas set version = version + 1, aviso_lista_en = null where id = v_id;
    if exists (select 1 from public.carta_firmantes where carta_id = v_id and estado <> 'pendiente') then
      update public.carta_firmantes set estado = 'pendiente', version = null, decidido_en = null, comentario = null,
             archivo = null, nombre = null, identificacion = null, aviso_en = null, aviso_decision_en = null
       where carta_id = v_id;
      perform public.carta_log(v_id, 'Editó la carta', 'Versión ' || (c.version + 1) || '. Se reiniciaron las aprobaciones de firma.');
    else
      update public.carta_firmantes set aviso_en = null where carta_id = v_id and c.estado = 'en_firma';
      perform public.carta_log(v_id, 'Editó la carta', 'Versión ' || (c.version + 1) || '.');
    end if;
  end if;
  return v_id;
end $$;

create or replace function public.solicitar_firmas_carta(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.cartas;
begin
  select * into c from public.cartas where id = p_id for update;
  if c.id is null or not public.es_autor_carta(c) then raise exception 'Solo quien redactó la carta puede pedir las firmas.'; end if;
  if c.estado <> 'borrador' then raise exception 'Las firmas ya se pidieron.'; end if;
  if not exists (select 1 from public.carta_firmantes where carta_id = p_id) then raise exception 'Agrega al menos un firmante.'; end if;
  update public.cartas set estado = 'en_firma', solicitada_en = now(), actualizado_en = now() where id = p_id;
  update public.carta_firmantes set aviso_en = null where carta_id = p_id;
  perform public.carta_log(p_id, 'Pidió las firmas',
    (select string_agg(m.nombre, ', ' order by f.orden) from public.carta_firmantes f join public.miembros m on m.id = f.miembro_id where f.carta_id = p_id));
end $$;

-- ---------- aprobar / rechazar / revocar mi firma ----------
create or replace function public.decidir_firma_carta(p_id uuid, p_decision text, p_version int, p_comentario text default null)
returns void language plpgsql security definer set search_path = public as $$
declare c public.cartas; f public.carta_firmantes; fc public.firma_carta; v_yo uuid := public.mi_miembro_id();
begin
  select * into c from public.cartas where id = p_id for update;
  select * into f from public.carta_firmantes where carta_id = p_id and miembro_id = v_yo;
  if c.id is null or f.id is null then raise exception 'No eres firmante de esta carta.'; end if;
  if c.estado <> 'en_firma' then raise exception 'Esta carta ya no está esperando firmas.'; end if;
  if p_version is distinct from c.version then
    raise exception 'La carta cambió mientras la leías. Vuelve a abrirla y revísala antes de decidir.';
  end if;
  if p_decision = 'aprobar' then
    select * into fc from public.firma_carta where miembro_id = v_yo;
    if fc.miembro_id is null then raise exception 'Primero sube tu firma en Mi perfil.'; end if;
    update public.carta_firmantes set estado = 'aprobada', version = c.version, decidido_en = now(), comentario = null,
           archivo = fc.archivo, nombre = (select nombre from public.miembros where id = v_yo), identificacion = fc.identificacion,
           aviso_decision_en = null
     where id = f.id;
    perform public.carta_log(p_id, 'Aprobó su firma', 'Versión ' || c.version || '.');
  elsif p_decision = 'rechazar' then
    if coalesce(trim(p_comentario), '') = '' then raise exception 'Escribe qué hay que cambiar.'; end if;
    update public.carta_firmantes set estado = 'rechazada', version = c.version, decidido_en = now(), comentario = trim(p_comentario),
           archivo = null, nombre = null, identificacion = null, aviso_decision_en = null
     where id = f.id;
    update public.cartas set aviso_lista_en = null where id = p_id;
    perform public.carta_log(p_id, 'Pidió cambios', trim(p_comentario));
  elsif p_decision = 'revocar' then
    if f.estado = 'pendiente' then return; end if;
    update public.carta_firmantes set estado = 'pendiente', version = null, decidido_en = now(), comentario = null,
           archivo = null, nombre = null, identificacion = null, aviso_decision_en = now()
     where id = f.id;
    update public.cartas set aviso_lista_en = null where id = p_id;
    perform public.carta_log(p_id, 'Retiró su firma', null);
  else
    raise exception 'Decisión no válida.';
  end if;
end $$;

-- ---------- enviar ----------
create or replace function public.programar_envio_carta(p_id uuid, p_pdf_b64 text, p_nombre text, p_enviar_en timestamptz default null)
returns void language plpgsql security definer set search_path = public as $$
declare c public.cartas; v_pdf bytea; v_n int;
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
         enviar_en = case when p_enviar_en > now() then p_enviar_en end, programada_en = now(), actualizado_en = now()
   where id = p_id;
  update public.carta_destinatarios set enviado_en = null, intentos = 0, error = null where carta_id = p_id;
  perform public.carta_log(p_id, 'Programó el envío',
    v_n || ' destinatario(s) · ' || case when p_enviar_en > now()
      then 'sale el ' || to_char(p_enviar_en at time zone 'America/Bogota', 'DD/MM/YYYY HH12:MI AM') else 'sale de inmediato' end);
end $$;

create or replace function public.cancelar_envio_carta(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.cartas;
begin
  select * into c from public.cartas where id = p_id for update;
  if c.id is null or not public.es_autor_carta(c) then raise exception 'Solo quien redactó la carta puede cancelar el envío.'; end if;
  if c.estado <> 'programada' then raise exception 'La carta no está programada.'; end if;
  if exists (select 1 from public.carta_destinatarios where carta_id = p_id and enviado_en is not null) then
    raise exception 'La carta ya empezó a salir; no se puede cancelar.';
  end if;
  update public.cartas set estado = 'en_firma', pdf = null, pdf_nombre = null, enviar_en = null, programada_en = null, actualizado_en = now()
   where id = p_id;
  perform public.carta_log(p_id, 'Canceló el envío', null);
end $$;

create or replace function public.anular_carta(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.cartas;
begin
  select * into c from public.cartas where id = p_id for update;
  if c.id is null or not public.es_autor_carta(c) then raise exception 'Solo quien redactó la carta puede anularla o borrarla.'; end if;
  if c.estado = 'borrador' then delete from public.cartas where id = p_id; return; end if;
  if c.estado in ('enviada', 'anulada') or exists (select 1 from public.carta_destinatarios where carta_id = p_id and enviado_en is not null) then
    raise exception 'Una carta enviada no se puede anular.';
  end if;
  update public.cartas set estado = 'anulada', pdf = null, actualizado_en = now() where id = p_id;
  perform public.carta_log(p_id, 'Anuló la carta', null);
end $$;

create or replace function public.carta_pdf(p_id uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare c public.cartas;
begin
  select * into c from public.cartas where id = p_id;
  if c.id is null or not public.puede_ver_carta(c) then raise exception 'No tienes acceso a esta carta.'; end if;
  if c.pdf is null then raise exception 'Esta carta todavía no tiene PDF final.'; end if;
  return encode(c.pdf, 'base64');
end $$;

-- ---------- archivos de firma (Storage, bucket privado «firmas») ----------
-- Ruta: <miembro_id>/<archivo>.png. Cada quien sube y ve la suya. Quien redactó
-- una carta ve solo las firmas que se aprobaron para esa carta, mientras se envía.
create or replace function public.puede_leer_firma(p_nombre text) returns boolean
language sql stable security definer set search_path = public as $$
  select split_part(p_nombre, '/', 1) = public.mi_miembro_id()::text
      or exists (select 1 from public.carta_firmantes f join public.cartas c on c.id = f.carta_id
                  where f.archivo = p_nombre and f.estado = 'aprobada' and f.version = c.version
                    and c.estado in ('en_firma', 'programada') and public.es_autor_carta(c))
$$;

create or replace function public.puede_borrar_firma(p_nombre text) returns boolean
language sql stable security definer set search_path = public as $$
  select split_part(p_nombre, '/', 1) = public.mi_miembro_id()::text
     and not exists (select 1 from public.carta_firmantes f where f.archivo = p_nombre)
     and not exists (select 1 from public.firma_carta f where f.archivo = p_nombre)
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('firmas', 'firmas', false, 2097152, array['image/png', 'image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 2097152, allowed_mime_types = array['image/png', 'image/jpeg'];

drop policy if exists simi_firmas_leer on storage.objects;
create policy simi_firmas_leer on storage.objects for select to authenticated
  using (bucket_id = 'firmas' and public.puede_leer_firma(name));
drop policy if exists simi_firmas_subir on storage.objects;
create policy simi_firmas_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'firmas' and public.es_miembro() and split_part(name, '/', 1) = public.mi_miembro_id()::text);
drop policy if exists simi_firmas_borrar on storage.objects;
create policy simi_firmas_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'firmas' and public.puede_borrar_firma(name));

-- ---------- servicio de correo (Apps Script, clave secreta) ----------
-- Destinatarios por enviar: uno por correo, dentro de la franja (la franja la controla el script)
create or replace function public.carta_envios_pendientes()
returns table (id uuid, carta_id uuid, correo text, nombre text, interno boolean, asunto text, consecutivo text,
               mensaje_correo text, pdf_nombre text, autor text, autor_correo text)
language sql stable security definer set search_path = public as $$
  select d.id, c.id, d.correo, d.nombre, d.miembro_id is not null, c.asunto, c.consecutivo, c.mensaje_correo, c.pdf_nombre,
         m.nombre, lower(m.correo::text)
    from public.carta_destinatarios d
    join public.cartas c on c.id = d.carta_id
    left join public.miembros m on m.id = c.creado_por
   where c.estado = 'programada' and c.pdf is not null and (c.enviar_en is null or c.enviar_en <= now())
     and d.enviado_en is null and d.intentos < 3
   order by c.programada_en, d.correo
   limit 40
$$;

create or replace function public.carta_pdf_servicio(p_id uuid) returns text
language sql stable security definer set search_path = public as $$
  select encode(pdf, 'base64') from public.cartas where id = p_id
$$;

create or replace function public.carta_envio_marcar(p_dest uuid, p_error text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_carta uuid; v_ok int; v_tot int;
begin
  if p_error is null then
    update public.carta_destinatarios set enviado_en = now(), error = null where id = p_dest returning carta_id into v_carta;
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

-- Avisos internos: a cada firmante cuando hay una carta por aprobar; al autor cuando
-- todas las firmas están aprobadas o cuando alguien pide cambios.
create or replace function public.carta_avisos()
returns table (clase text, ref uuid, carta_id uuid, asunto text, consecutivo text, correo text, nombre text, autor text, comentario text, version int)
language sql stable security definer set search_path = public as $$
  select 'firma', f.id, c.id, c.asunto, c.consecutivo, lower(m.correo::text), m.nombre, a.nombre, null::text, c.version
    from public.carta_firmantes f join public.cartas c on c.id = f.carta_id
    join public.miembros m on m.id = f.miembro_id left join public.miembros a on a.id = c.creado_por
   where c.estado = 'en_firma' and f.estado = 'pendiente' and f.aviso_en is null and m.correo is not null
     and f.miembro_id is distinct from c.creado_por
  union all
  select 'lista', c.id, c.id, c.asunto, c.consecutivo, lower(a.correo::text), a.nombre, a.nombre, null, c.version
    from public.cartas c join public.miembros a on a.id = c.creado_por
   where c.estado = 'en_firma' and c.aviso_lista_en is null and a.correo is not null
     and exists (select 1 from public.carta_firmantes f where f.carta_id = c.id)
     and not exists (select 1 from public.carta_firmantes f where f.carta_id = c.id and (f.estado <> 'aprobada' or f.version is distinct from c.version))
  union all
  select 'cambios', f.id, c.id, c.asunto, c.consecutivo, lower(a.correo::text), m.nombre, a.nombre, f.comentario, c.version
    from public.carta_firmantes f join public.cartas c on c.id = f.carta_id
    join public.miembros m on m.id = f.miembro_id join public.miembros a on a.id = c.creado_por
   where c.estado = 'en_firma' and f.estado = 'rechazada' and f.aviso_decision_en is null and a.correo is not null
$$;

create or replace function public.carta_aviso_marcar(p_clase text, p_refs uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_clase = 'firma' then update public.carta_firmantes set aviso_en = now() where id = any(p_refs);
  elsif p_clase = 'lista' then update public.cartas set aviso_lista_en = now() where id = any(p_refs);
  elsif p_clase = 'cambios' then update public.carta_firmantes set aviso_decision_en = now() where id = any(p_refs);
  end if;
end $$;

-- Resumen diario: también cuenta las cartas programadas para hoy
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
    'errores', (select count(*) from public.reuniones where estado = 'error' and inicio > now()),
    'cartas_hoy', (select count(*) from public.cartas where estado = 'programada'
                    and (coalesce(enviar_en, now()) at time zone 'America/Bogota')::date <= (now() at time zone 'America/Bogota')::date),
    'cartas_por_firmar', (select count(*) from public.carta_firmantes f join public.cartas c on c.id = f.carta_id
                           where c.estado = 'en_firma' and f.estado = 'pendiente'))
$$;

-- ---------- permisos ----------
revoke execute on function
  public.puede_redactar_cartas(), public.admin_permisos(uuid, text[]), public.carta_log(uuid, text, text), public.carta_huella(uuid),
  public.es_autor_carta(public.cartas), public.puede_ver_carta(public.cartas), public.mi_firma_carta(),
  public.guardar_firma_carta(text, text, text), public.cartas_firmantes_disponibles(), public.mis_cartas(), public.carta_detalle(uuid),
  public.guardar_carta(uuid, jsonb), public.solicitar_firmas_carta(uuid), public.decidir_firma_carta(uuid, text, int, text),
  public.programar_envio_carta(uuid, text, text, timestamptz), public.cancelar_envio_carta(uuid), public.anular_carta(uuid),
  public.carta_pdf(uuid), public.puede_leer_firma(text), public.puede_borrar_firma(text),
  public.carta_envios_pendientes(), public.carta_pdf_servicio(uuid), public.carta_envio_marcar(uuid, text),
  public.carta_avisos(), public.carta_aviso_marcar(text, uuid[]), public.servicio_resumen()
  from public, anon;
revoke execute on function public.carta_log(uuid, text, text), public.carta_huella(uuid),
  public.carta_envios_pendientes(), public.carta_pdf_servicio(uuid), public.carta_envio_marcar(uuid, text),
  public.carta_avisos(), public.carta_aviso_marcar(text, uuid[]), public.servicio_resumen()
  from authenticated;
grant execute on function
  public.puede_redactar_cartas(), public.admin_permisos(uuid, text[]), public.mi_firma_carta(),
  public.guardar_firma_carta(text, text, text), public.cartas_firmantes_disponibles(), public.mis_cartas(), public.carta_detalle(uuid),
  public.guardar_carta(uuid, jsonb), public.solicitar_firmas_carta(uuid), public.decidir_firma_carta(uuid, text, int, text),
  public.programar_envio_carta(uuid, text, text, timestamptz), public.cancelar_envio_carta(uuid), public.anular_carta(uuid),
  public.carta_pdf(uuid), public.puede_leer_firma(text), public.puede_borrar_firma(text),
  public.es_autor_carta(public.cartas), public.puede_ver_carta(public.cartas)
  to authenticated;
grant execute on function public.carta_envios_pendientes(), public.carta_pdf_servicio(uuid), public.carta_envio_marcar(uuid, text),
  public.carta_avisos(), public.carta_aviso_marcar(text, uuid[]), public.servicio_resumen()
  to service_role;
