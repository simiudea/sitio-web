-- =====================================================================
-- SIMI · Paso 18 · Base de certificados del Simposio CKM en la plataforma
-- (en el PC: «SIMI - certificados CKM.sql»). Se puede volver a correr.
--
-- La lista de certificados deja de vivir solo en el PC: queda en la tabla
-- «certificados» y se administra desde /miembros/panel/certificados
-- (validar asistencia, agregar o corregir personas, importar una lista).
-- La página pública /ckm/certificados/ busca aquí y toma los cambios al
-- instante. Si esta base no responde, la página usa el data.json de respaldo.
--
-- Privacidad: el documento NUNCA se guarda. Solo se guarda su huella
-- (SHA-256 con una sal secreta que no sale de la base) y sus últimos
-- 4 dígitos. Para el NIT de un patrocinador sí se guarda el número visible.
-- Nadie lee las tablas directamente: todo pasa por las funciones de abajo.
--
-- Permisos:
--   · Ver la base: «estadisticas» o «certificados» (o administrador).
--   · Validar, agregar, corregir, eliminar e importar: «certificados»
--     (o administrador).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Sal secreta y tablas
-- ---------------------------------------------------------------------
create table if not exists public.cert_config (
  id  int primary key default 1 check (id = 1),
  sal text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
insert into public.cert_config (id) values (1) on conflict (id) do nothing;
alter table public.cert_config enable row level security;
revoke all on public.cert_config from anon, authenticated;

create table if not exists public.certificados (
  id             bigserial primary key,
  evento         text not null default 'ckm-2026' check (evento ~ '^[a-z0-9-]{2,40}$'),
  codigo         text not null unique check (codigo ~ '^[0-9A-Z]{12}$'),
  nombre         text not null check (char_length(btrim(nombre)) between 2 and 160),
  tipo           text not null default 'C.C.' check (char_length(tipo) <= 20),
  doc_huellas    text[] not null default '{}',
  doc_final      text not null default '' check (doc_final ~ '^[0-9A-Z]{0,4}$'),
  doc_visible    text check (char_length(doc_visible) <= 40),
  rol            text not null check (rol in ('asistente', 'ponente', 'panelista', 'moderacion', 'coorganizacion',
                   'organizacion', 'sala', 'invitado', 'voluntario', 'apoyo', 'patrocinador')),
  validado       boolean not null default true,
  validado_por   text,
  validado_en    timestamptz,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index if not exists certificados_huellas on public.certificados using gin (doc_huellas);
alter table public.certificados enable row level security;
revoke all on public.certificados from anon, authenticated;

-- Tope de búsquedas por conexión (evita que alguien recorra cédulas).
create table if not exists public.cert_intentos (
  clave   text not null,
  ventana timestamptz not null,
  n       int not null default 0,
  primary key (clave, ventana)
);
alter table public.cert_intentos enable row level security;
revoke all on public.cert_intentos from anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Utilidades internas (no se pueden llamar desde fuera)
-- ---------------------------------------------------------------------
create or replace function public.cert_norm_doc(p text) returns text
language sql immutable set search_path = public as $$
  select case when d ~ '^[0-9]+$' then coalesce(nullif(ltrim(d, '0'), ''), '0') else d end
    from (select regexp_replace(upper(normalize(coalesce(p, ''), NFKC)), '[^A-Z0-9]', '', 'g') d) x
$$;

create or replace function public.cert_huella(p_doc_norm text) returns text
language sql stable security definer set search_path = public as $$
  select encode(sha256(convert_to((select sal from public.cert_config where id = 1) || '|' || p_doc_norm, 'UTF8')), 'hex')
$$;

-- Huellas de un documento: la normal y, para un NIT con guion, también sin dígito de verificación.
create or replace function public.cert_huellas(p_doc text, p_tipo text) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare n text := public.cert_norm_doc(p_doc); r text[] := '{}'; b text;
begin
  if n = '' then return r; end if;
  r := array[public.cert_huella(n)];
  if lower(coalesce(p_tipo, '')) = 'nit' and position('-' in p_doc) > 0 then
    b := public.cert_norm_doc(split_part(p_doc, '-', 1));
    if b <> '' and b <> n then r := r || public.cert_huella(b); end if;
  end if;
  return r;
end $$;

create or replace function public.cert_nuevo_codigo() returns text
language plpgsql volatile set search_path = public as $$
declare a constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; c text; i int;
begin
  loop
    c := '';
    for i in 1..12 loop
      c := c || substr(a, (get_byte(uuid_send(gen_random_uuid()), 0) & 31) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.certificados where codigo = c);
  end loop;
  return c;
end $$;

create or replace function public.cert_rol(p text) returns text
language sql immutable set search_path = public as $$
  select case lower(btrim(coalesce(p, '')))
    when 'asistente' then 'asistente' when 'registrado' then 'asistente' when 'registrado sin validar' then 'asistente'
    when 'ponente' then 'ponente' when 'conferencista' then 'ponente'
    when 'panelista' then 'panelista'
    when 'moderacion' then 'moderacion' when 'moderación' then 'moderacion' when 'moderador' then 'moderacion' when 'moderadora' then 'moderacion'
    when 'coorganizacion' then 'coorganizacion' when 'coorganización' then 'coorganizacion'
    when 'coorganizacion general' then 'coorganizacion' when 'coorganización general' then 'coorganizacion'
    when 'organizacion' then 'organizacion' when 'organización' then 'organizacion' when 'comite organizador' then 'organizacion'
    when 'comité organizador' then 'organizacion' when 'coordinacion general' then 'organizacion' when 'coordinación general' then 'organizacion'
    when 'sala' then 'sala' when 'coordinacion de sala' then 'sala' when 'coordinación de sala' then 'sala'
    when 'invitado' then 'invitado' when 'invitado especial' then 'invitado'
    when 'voluntario' then 'voluntario' when 'voluntaria' then 'voluntario' when 'voluntariado' then 'voluntario'
    when 'apoyo' then 'apoyo' when 'apoyo institucional' then 'apoyo'
    when 'patrocinador' then 'patrocinador' when 'patrocinadora' then 'patrocinador' when 'patrocinio' then 'patrocinador'
    else null end
$$;

create or replace function public.cert_puede_editar() returns boolean
language sql stable security definer set search_path = public as $$
  select public.tiene_permiso('certificados')
$$;

create or replace function public.cert_quien() returns text
language sql stable security definer set search_path = public as $$
  select nombre from public.miembros where user_id = auth.uid() limit 1
$$;

-- ---------------------------------------------------------------------
-- 3. Página pública: buscar por documento y verificar por código
-- ---------------------------------------------------------------------
create or replace function public.ckm_buscar(p_doc text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_doc text := public.cert_norm_doc(p_doc);
  h text;
  ip text;
  v_n int;
  j jsonb;
begin
  if v_doc = '' or char_length(v_doc) > 20 then return null; end if;
  -- Tope: 60 búsquedas cada 10 minutos por conexión (un salón entero cabe de sobra).
  begin
    ip := split_part(coalesce((current_setting('request.headers', true)::json) ->> 'x-forwarded-for', ''), ',', 1);
  exception when others then ip := '';
  end;
  if ip <> '' then
    insert into public.cert_intentos as t (clave, ventana, n)
         values (md5(ip), date_trunc('hour', now()) + floor(extract(minute from now()) / 10) * interval '10 minutes', 1)
    on conflict (clave, ventana) do update set n = t.n + 1
    returning t.n into v_n;
    if v_n > 60 then
      raise exception 'Demasiadas búsquedas seguidas. Espera unos minutos y vuelve a intentarlo.';
    end if;
    if random() < 0.02 then delete from public.cert_intentos where ventana < now() - interval '1 day'; end if;
  end if;
  h := public.cert_huella(v_doc);
  select jsonb_agg(jsonb_build_object('n', nombre, 't', tipo, 'r', rol, 'c', codigo, 'd', doc_visible) order by id)
    into j from public.certificados where h = any(doc_huellas) and validado;
  if j is not null then return jsonb_build_object('certs', j); end if;
  select jsonb_build_object('p', 1, 'n', nombre) into j
    from public.certificados where h = any(doc_huellas) order by id limit 1;
  -- {"nada":1} = no está. null = la base aún está vacía (la página usa su respaldo).
  if j is null and exists (select 1 from public.certificados) then j := '{"nada": 1}'; end if;
  return j;
end $$;

create or replace function public.ckm_verificar(p_codigo text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select jsonb_build_object('n', nombre, 'r', rol,
              'd', case when doc_visible is not null then tipo || ' ' || doc_visible
                        when doc_final = '' then 'No registrado'
                        else tipo || ' ••••' || doc_final end)
       from public.certificados
      where codigo = translate(regexp_replace(regexp_replace(upper(coalesce(p_codigo, '')), '[^A-Z0-9]', '', 'g'), '^CKM', ''), 'OIL', '011')
        and validado),
    case when exists (select 1 from public.certificados) then '{"nada": 1}'::jsonb end)
$$;

-- ---------------------------------------------------------------------
-- 4. Panel: ver la base, validar, agregar, corregir, eliminar e importar
-- ---------------------------------------------------------------------
create or replace function public.admin_cert_lista() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.tiene_permiso('estadisticas') or public.tiene_permiso('certificados')) then
    raise exception 'No tienes permiso para ver los certificados.';
  end if;
  return jsonb_build_object(
    'puede_editar', public.cert_puede_editar(),
    'filas', (select coalesce(jsonb_agg(x order by x.nombre), '[]') from (
      select c.id, c.codigo, c.nombre, c.tipo, c.doc_final, c.doc_visible, c.rol, c.validado,
             c.validado_por, c.validado_en, (cardinality(c.doc_huellas) > 0) tiene_doc,
             coalesce(d.veces, 0) veces, coalesce(d.descargo, false) descargo, d.ultima
        from public.certificados c
        left join (select codigo, count(*) veces, bool_or(accion in ('descarga', 'abrir')) descargo, max(creado_en) ultima
                     from public.descargas_cert group by codigo) d
          on d.codigo = 'CKM-' || substr(c.codigo, 1, 4) || '-' || substr(c.codigo, 5, 4) || '-' || substr(c.codigo, 9, 4)) x));
end $$;

-- Busca por número de documento completo (el panel solo ve los últimos 4).
create or replace function public.admin_cert_buscar_doc(p_doc text) returns bigint[]
language plpgsql stable security definer set search_path = public as $$
declare n text := public.cert_norm_doc(p_doc);
begin
  if not (public.tiene_permiso('estadisticas') or public.tiene_permiso('certificados')) then
    raise exception 'No tienes permiso para ver los certificados.';
  end if;
  if n = '' then return '{}'; end if;
  return array(select id from public.certificados where public.cert_huella(n) = any(doc_huellas));
end $$;

create or replace function public.admin_cert_validar(p_id bigint, p_validado boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.cert_puede_editar() then
    raise exception 'No tienes permiso para validar certificados.';
  end if;
  update public.certificados
     set validado = coalesce(p_validado, true), validado_por = public.cert_quien(), validado_en = now(), actualizado_en = now()
   where id = p_id;
  if not found then raise exception 'Ese registro ya no existe. Recarga la lista.'; end if;
end $$;

-- p_id null = agregar. p_doc vacío al editar = conservar el documento.
create or replace function public.admin_cert_guardar(p_id bigint, p_nombre text, p_tipo text, p_doc text, p_rol text, p_validado boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_rol  text := public.cert_rol(p_rol);
  v_tipo text := coalesce(nullif(btrim(p_tipo), ''), 'C.C.');
  v_norm text := public.cert_norm_doc(p_doc);
  v_h    text[];
  v_vis  text;
  r      public.certificados;
begin
  if not public.cert_puede_editar() then
    raise exception 'No tienes permiso para editar certificados.';
  end if;
  if v_rol is null then raise exception 'Elige la calidad del certificado.'; end if;
  if char_length(btrim(coalesce(p_nombre, ''))) < 2 then raise exception 'Escribe el nombre completo.'; end if;
  if v_norm <> '' then
    v_h := public.cert_huellas(p_doc, v_tipo);
    v_vis := case when lower(v_tipo) = 'nit' then regexp_replace(p_doc, '\s', '', 'g') end;
    if exists (select 1 from public.certificados
                where rol = v_rol and doc_huellas && v_h and id is distinct from p_id) then
      raise exception 'Esa persona ya tiene un certificado con esa calidad. Búscala por su documento.';
    end if;
  end if;
  if p_id is null then
    if v_norm = '' and v_rol not in ('invitado', 'apoyo') then
      raise exception 'Escribe el número de documento.';
    end if;
    insert into public.certificados (codigo, nombre, tipo, doc_huellas, doc_final, doc_visible, rol, validado, validado_por, validado_en)
    values (public.cert_nuevo_codigo(), btrim(p_nombre), case when v_norm = '' then '' else v_tipo end, coalesce(v_h, '{}'), right(v_norm, 4), v_vis, v_rol,
            coalesce(p_validado, true), public.cert_quien(), now())
    returning * into r;
  else
    update public.certificados
       set nombre = btrim(p_nombre), tipo = case when v_norm = '' and doc_final = '' then '' else v_tipo end, rol = v_rol,
           doc_huellas = case when v_norm <> '' then v_h else doc_huellas end,
           doc_final   = case when v_norm <> '' then right(v_norm, 4) else doc_final end,
           doc_visible = case when v_norm <> '' then v_vis when lower(v_tipo) <> 'nit' then null else doc_visible end,
           validado = coalesce(p_validado, validado),
           validado_por = case when p_validado is not null and p_validado <> validado then public.cert_quien() else validado_por end,
           validado_en  = case when p_validado is not null and p_validado <> validado then now() else validado_en end,
           actualizado_en = now()
     where id = p_id
    returning * into r;
    if r.id is null then raise exception 'Ese registro ya no existe. Recarga la lista.'; end if;
  end if;
  return jsonb_build_object('id', r.id, 'codigo', r.codigo);
end $$;

create or replace function public.admin_cert_eliminar(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.cert_puede_editar() then
    raise exception 'No tienes permiso para eliminar certificados.';
  end if;
  delete from public.certificados where id = p_id;
end $$;

-- Importa filas {nombre, tipo, documento, rol, codigo?, validado?}.
-- Si el código ya existe, actualiza la fila; si no trae código, busca a la
-- misma persona con la misma calidad. Nunca quita una validación hecha en el panel.
create or replace function public.admin_cert_importar(p_filas jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  f jsonb; v_rol text; v_tipo text; v_doc text; v_norm text; v_h text[]; v_cod text; v_val boolean; v_id bigint;
  nuevos int := 0; actualizados int := 0; avisos text[] := '{}'; i int := 0;
begin
  if not public.cert_puede_editar() then
    raise exception 'No tienes permiso para importar certificados.';
  end if;
  if jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) > 2000 then
    raise exception 'El archivo debe traer entre 1 y 2000 filas.';
  end if;
  for f in select * from jsonb_array_elements(p_filas) loop
    i := i + 1;
    v_rol := public.cert_rol(f ->> 'rol');
    v_tipo := coalesce(nullif(btrim(f ->> 'tipo'), ''), 'C.C.');
    v_doc := coalesce(f ->> 'documento', '');
    v_norm := public.cert_norm_doc(v_doc);
    v_cod := nullif(translate(regexp_replace(regexp_replace(upper(coalesce(f ->> 'codigo', '')), '[^A-Z0-9]', '', 'g'), '^CKM', ''), 'OIL', '011'), '');
    v_val := coalesce((f ->> 'validado')::boolean, lower(btrim(coalesce(f ->> 'rol', ''))) not like 'registrado%');
    if char_length(btrim(coalesce(f ->> 'nombre', ''))) < 2 then
      avisos := avisos || ('fila ' || i || ': sin nombre'); continue;
    end if;
    if v_rol is null then
      avisos := avisos || ('fila ' || i || ': calidad «' || coalesce(f ->> 'rol', '') || '» no reconocida'); continue;
    end if;
    if v_norm = '' and v_rol not in ('invitado', 'apoyo') then
      avisos := avisos || ('fila ' || i || ': ' || (f ->> 'nombre') || ' sin documento'); continue;
    end if;
    if v_cod is not null and v_cod !~ '^[0-9A-Z]{12}$' then
      avisos := avisos || ('fila ' || i || ': código inválido'); continue;
    end if;
    v_h := public.cert_huellas(v_doc, v_tipo);
    v_id := null;
    if v_cod is not null then select id into v_id from public.certificados where codigo = v_cod; end if;
    if v_id is null and v_norm <> '' then
      select id into v_id from public.certificados where rol = v_rol and doc_huellas && v_h limit 1;
    end if;
    if v_id is null and v_norm = '' then
      select id into v_id from public.certificados where rol = v_rol and doc_final = '' and lower(nombre) = lower(btrim(f ->> 'nombre')) limit 1;
    end if;
    if v_id is null then
      insert into public.certificados (codigo, nombre, tipo, doc_huellas, doc_final, doc_visible, rol, validado, validado_por, validado_en)
      values (coalesce(v_cod, public.cert_nuevo_codigo()), btrim(f ->> 'nombre'), case when v_norm = '' then '' else v_tipo end,
              v_h, right(v_norm, 4), case when lower(v_tipo) = 'nit' then regexp_replace(v_doc, '\s', '', 'g') end,
              v_rol, v_val, case when v_val then 'Importación' end, case when v_val then now() end);
      nuevos := nuevos + 1;
    else
      update public.certificados
         set nombre = btrim(f ->> 'nombre'), tipo = case when v_norm = '' then tipo else v_tipo end, rol = v_rol,
             doc_huellas = case when v_norm <> '' then v_h else doc_huellas end,
             doc_final = case when v_norm <> '' then right(v_norm, 4) else doc_final end,
             doc_visible = case when lower(v_tipo) = 'nit' and v_norm <> '' then regexp_replace(v_doc, '\s', '', 'g') else doc_visible end,
             validado = validado or v_val, actualizado_en = now()
       where id = v_id;
      actualizados := actualizados + 1;
    end if;
  end loop;
  return jsonb_build_object('nuevos', nuevos, 'actualizados', actualizados, 'avisos', to_jsonb(avisos));
end $$;

-- ---------------------------------------------------------------------
-- 5. Nuevo permiso «certificados» (lo asigna el administrador)
-- ---------------------------------------------------------------------
create or replace function public.admin_permisos(p_id uuid, p_permisos text[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then
    raise exception 'Solo el administrador asigna permisos.';
  end if;
  update public.miembros
     set permisos = array(select distinct x from unnest(coalesce(p_permisos, '{}')) x
                           where x in ('textos', 'tareas', 'estadisticas', 'miembros', 'elecciones', 'reuniones', 'cartas', 'certificados'))
   where id = p_id;
end $$;

-- ---------------------------------------------------------------------
-- 6. Quién puede llamar qué
-- ---------------------------------------------------------------------
revoke all on function public.cert_norm_doc(text), public.cert_huella(text), public.cert_huellas(text, text),
  public.cert_nuevo_codigo(), public.cert_rol(text), public.cert_puede_editar(), public.cert_quien() from public, anon, authenticated;
revoke all on function public.ckm_buscar(text), public.ckm_verificar(text), public.admin_cert_lista(),
  public.admin_cert_buscar_doc(text), public.admin_cert_validar(bigint, boolean),
  public.admin_cert_guardar(bigint, text, text, text, text, boolean), public.admin_cert_eliminar(bigint),
  public.admin_cert_importar(jsonb) from public;
grant execute on function public.ckm_buscar(text), public.ckm_verificar(text) to anon, authenticated;
grant execute on function public.admin_cert_lista(), public.admin_cert_buscar_doc(text), public.admin_cert_validar(bigint, boolean),
  public.admin_cert_guardar(bigint, text, text, text, text, boolean), public.admin_cert_eliminar(bigint),
  public.admin_cert_importar(jsonb) to authenticated;

notify pgrst, 'reload schema';
