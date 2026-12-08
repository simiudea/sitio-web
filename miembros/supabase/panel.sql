-- =====================================================================
-- SIMI · Panel de coordinación: permisos, cargos, directorio, bandeja de
-- tareas y comunicaciones, estadísticas y registro de certificados.
-- Ejecutar en Supabase > SQL Editor después de schema.sql y textos.sql.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Permisos por miembro
--    textos · tareas · estadisticas · miembros · elecciones
--    El administrador (es_admin) tiene todos y es el único que los asigna.
-- ---------------------------------------------------------------------
alter table public.miembros add column if not exists permisos text[] not null default '{}';
grant select (permisos) on public.miembros to authenticated;

create or replace function public.tiene_permiso(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.miembros
                  where user_id = auth.uid() and (es_admin or p = any(permisos)))
$$;

-- ---------------------------------------------------------------------
-- 2. Cargos asignados a cada miembro (directorio interno)
--    rol = clave del rol: coord-general, vice-general, consejo, of-tesoreria,
--    academico-coord, redes-delegados, docente-tutor, etc.
-- ---------------------------------------------------------------------
create table if not exists public.asignaciones (
  miembro_id uuid not null references public.miembros (id) on delete cascade,
  rol        text not null check (rol ~ '^[a-z0-9-]+$'),
  creado_en  timestamptz not null default now(),
  primary key (miembro_id, rol)
);
alter table public.asignaciones enable row level security;
revoke all on public.asignaciones from anon, authenticated;

create or replace function public.mis_roles() returns setof text
language sql stable security definer set search_path = public as $$
  select rol from public.asignaciones where miembro_id = public.mi_miembro_id()
$$;

create or replace function public.listar_directorio()
returns table (id uuid, nombre text, correo text, tipo text, cargo_actual text, roles text[], activado boolean)
language sql stable security definer set search_path = public as $$
  select m.id, m.nombre, m.correo::text, m.tipo, m.cargo_actual,
         coalesce((select array_agg(a.rol order by a.rol) from public.asignaciones a where a.miembro_id = m.id), '{}'),
         m.user_id is not null
    from public.miembros m
   where public.es_miembro()
   order by m.nombre
$$;

-- Al designar una oficina, el designado queda con ese cargo en el directorio
create or replace function public.admin_designar(p_cargo text, p_postulacion uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_miembro uuid;
begin
  if not public.tiene_permiso('elecciones') then
    raise exception 'No tienes permiso para designar cargos.';
  end if;
  if (select se_vota from public.cargos where id = p_cargo) is distinct from false then
    raise exception 'Este cargo se elige por votación, no se designa.';
  end if;
  update public.postulaciones set designado = false where cargo_id = p_cargo;
  delete from public.asignaciones where rol = p_cargo;
  if p_postulacion is not null then
    update public.postulaciones set designado = true where id = p_postulacion and cargo_id = p_cargo
      returning miembro_id into v_miembro;
    if v_miembro is null then
      raise exception 'Esa postulación no corresponde a este cargo.';
    end if;
    insert into public.asignaciones (miembro_id, rol) values (v_miembro, p_cargo) on conflict do nothing;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 3. Gestión de miembros desde el panel (sin SQL)
-- ---------------------------------------------------------------------
drop function if exists public.admin_miembros();
create function public.admin_miembros()
returns table (id uuid, nombre text, correo text, tipo text, cargo_actual text, activado boolean,
               puede_votar boolean, puede_postularse boolean, es_admin boolean, permisos text[], roles text[], tiene_clave boolean)
language sql stable security definer set search_path = public as $$
  select m.id, m.nombre, m.correo::text, m.tipo, m.cargo_actual, m.user_id is not null,
         m.puede_votar, m.puede_postularse, m.es_admin, m.permisos,
         coalesce((select array_agg(a.rol order by a.rol) from public.asignaciones a where a.miembro_id = m.id), '{}'),
         m.clave_inicial_hash is not null
    from public.miembros m
   where public.tiene_permiso('miembros') or public.tiene_permiso('estadisticas')
   order by m.nombre
$$;

create or replace function public.admin_guardar_miembro(
  p_id uuid, p_nombre text, p_correo text, p_tipo text, p_cargo_actual text,
  p_puede_votar boolean, p_puede_postularse boolean, p_cedula text)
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
    insert into public.miembros (nombre, correo, tipo, cargo_actual, puede_votar, puede_postularse, clave_inicial_hash)
    values (trim(p_nombre), nullif(lower(trim(p_correo)), ''), p_tipo, nullif(trim(p_cargo_actual), ''),
            coalesce(p_puede_votar, true), coalesce(p_puede_postularse, true),
            case when v_ced is not null then extensions.crypt(v_ced, extensions.gen_salt('bf')) end)
    returning id into v_id;
  else
    update public.miembros
       set nombre = trim(p_nombre), correo = nullif(lower(trim(p_correo)), ''), tipo = p_tipo,
           cargo_actual = nullif(trim(p_cargo_actual), ''),
           puede_votar = coalesce(p_puede_votar, puede_votar), puede_postularse = coalesce(p_puede_postularse, puede_postularse),
           clave_inicial_hash = case when v_ced is not null and user_id is null
                                     then extensions.crypt(v_ced, extensions.gen_salt('bf')) else clave_inicial_hash end
     where id = p_id
    returning id into v_id;
  end if;
  return v_id;
exception when unique_violation then
  raise exception 'Ya existe un miembro con ese correo.';
end $$;

create or replace function public.admin_roles(p_id uuid, p_roles text[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.tiene_permiso('miembros') then
    raise exception 'No tienes permiso para asignar cargos.';
  end if;
  delete from public.asignaciones where miembro_id = p_id;
  insert into public.asignaciones (miembro_id, rol)
  select p_id, r from unnest(coalesce(p_roles, '{}')) r where r ~ '^[a-z0-9-]+$'
  on conflict do nothing;
end $$;

create or replace function public.admin_permisos(p_id uuid, p_permisos text[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then
    raise exception 'Solo el administrador asigna permisos.';
  end if;
  update public.miembros
     set permisos = array(select distinct x from unnest(coalesce(p_permisos, '{}')) x
                           where x in ('textos', 'tareas', 'estadisticas', 'miembros', 'elecciones'))
   where id = p_id;
end $$;

-- ---------------------------------------------------------------------
-- 4. Bandeja: tareas, comunicados y puntos para el Consejo Superior
--    destino: 'todos' | 'rol:<rol>' | 'grupo:oficinas' | 'grupo:comites'
--             | 'grupo:dep-transparencia' | 'grupo:dep-crecimiento'
--             | 'comite:academico|investigacion|redes' | 'miembro:<uuid>'
-- ---------------------------------------------------------------------
create table if not exists public.tareas (
  id             uuid primary key default gen_random_uuid(),
  tipo           text not null default 'tarea' check (tipo in ('tarea', 'comunicado', 'consejo')),
  titulo         text not null check (char_length(titulo) between 1 and 200),
  descripcion    text check (char_length(descripcion) <= 5000),
  destino        text not null check (char_length(destino) <= 80),
  prioridad      text not null default 'normal' check (prioridad in ('baja', 'normal', 'alta')),
  fecha_limite   date,
  estado         text not null default 'pendiente'
                 check (estado in ('pendiente', 'en_curso', 'hecha', 'aprobado', 'rechazado', 'aplazado', 'archivada')),
  resolucion     text check (char_length(resolucion) <= 3000),
  creado_por     uuid references public.miembros (id) on delete set null,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create table if not exists public.tarea_comentarios (
  id        uuid primary key default gen_random_uuid(),
  tarea_id  uuid not null references public.tareas (id) on delete cascade,
  autor     uuid references public.miembros (id) on delete set null,
  texto     text not null check (char_length(texto) between 1 and 3000),
  creado_en timestamptz not null default now()
);
alter table public.tareas enable row level security;
alter table public.tarea_comentarios enable row level security;
revoke all on public.tareas, public.tarea_comentarios from anon, authenticated;

create or replace function public.es_destinatario(p_destino text) returns boolean
language sql stable security definer set search_path = public as $$
  with r as (select rol from public.asignaciones where miembro_id = public.mi_miembro_id())
  select public.es_miembro() and (
       p_destino = 'todos'
    or p_destino = 'miembro:' || public.mi_miembro_id()::text
    or (p_destino like 'rol:%' and exists (select 1 from r where rol = substr(p_destino, 5)))
    or (p_destino = 'grupo:oficinas' and exists (select 1 from r where rol like 'of-%'))
    or (p_destino = 'grupo:comites' and exists (select 1 from r where rol ~ '^(academico|investigacion|redes)-'))
    or (p_destino = 'grupo:dep-transparencia' and exists (select 1 from r where rol in ('of-informes', 'of-tesoreria', 'of-relaciones-externas')))
    or (p_destino = 'grupo:dep-crecimiento' and exists (select 1 from r where rol in ('of-permanencia', 'of-gestion-documental', 'of-asuntos-comites')))
    or (p_destino like 'comite:%' and exists (select 1 from r where rol like substr(p_destino, 8) || '-%'))
  )
$$;

create or replace function public.puede_ver_tarea(t public.tareas) returns boolean
language sql stable security definer set search_path = public as $$
  select public.es_admin() or t.creado_por = public.mi_miembro_id() or public.es_destinatario(t.destino)
$$;

create or replace function public.crear_tarea(p_tipo text, p_titulo text, p_descripcion text, p_destino text,
                                              p_prioridad text, p_fecha date)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.tiene_permiso('tareas') then
    raise exception 'No tienes permiso para enviar tareas o comunicados.';
  end if;
  insert into public.tareas (tipo, titulo, descripcion, destino, prioridad, fecha_limite, creado_por)
  values (coalesce(p_tipo, 'tarea'), trim(p_titulo), nullif(trim(p_descripcion), ''), p_destino,
          coalesce(p_prioridad, 'normal'), p_fecha, public.mi_miembro_id())
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.mis_tareas()
returns table (id uuid, tipo text, titulo text, descripcion text, destino text, prioridad text, fecha_limite date,
               estado text, resolucion text, creado_por uuid, autor text, creado_en timestamptz, actualizado_en timestamptz,
               enviada boolean, recibida boolean, comentarios bigint)
language sql stable security definer set search_path = public as $$
  select t.id, t.tipo, t.titulo, t.descripcion, t.destino, t.prioridad, t.fecha_limite, t.estado, t.resolucion,
         t.creado_por, m.nombre, t.creado_en, t.actualizado_en,
         t.creado_por = public.mi_miembro_id(), public.es_destinatario(t.destino),
         (select count(*) from public.tarea_comentarios c where c.tarea_id = t.id)
    from public.tareas t
    left join public.miembros m on m.id = t.creado_por
   where public.puede_ver_tarea(t)
   order by (t.estado in ('hecha', 'aprobado', 'rechazado', 'archivada')), t.fecha_limite nulls last, t.creado_en desc
$$;

create or replace function public.actualizar_tarea(p_id uuid, p_estado text, p_resolucion text)
returns void language plpgsql security definer set search_path = public as $$
declare t public.tareas;
begin
  select * into t from public.tareas where id = p_id;
  if t.id is null or not public.puede_ver_tarea(t) then
    raise exception 'No tienes acceso a esta tarea.';
  end if;
  if t.tipo = 'consejo' and p_estado in ('aprobado', 'rechazado', 'aplazado')
     and not (public.es_admin() or exists (select 1 from public.asignaciones where miembro_id = public.mi_miembro_id() and rol = 'consejo')) then
    raise exception 'Solo el Consejo Superior decide sobre este punto.';
  end if;
  update public.tareas
     set estado = coalesce(p_estado, estado), resolucion = coalesce(nullif(trim(p_resolucion), ''), resolucion), actualizado_en = now()
   where id = p_id;
end $$;

create or replace function public.comentar_tarea(p_id uuid, p_texto text)
returns void language plpgsql security definer set search_path = public as $$
declare t public.tareas;
begin
  select * into t from public.tareas where id = p_id;
  if t.id is null or not public.puede_ver_tarea(t) then
    raise exception 'No tienes acceso a esta tarea.';
  end if;
  insert into public.tarea_comentarios (tarea_id, autor, texto) values (p_id, public.mi_miembro_id(), trim(p_texto));
  update public.tareas set actualizado_en = now() where id = p_id;
end $$;

create or replace function public.comentarios_tarea(p_id uuid)
returns table (autor text, texto text, creado_en timestamptz)
language sql stable security definer set search_path = public as $$
  select m.nombre, c.texto, c.creado_en
    from public.tarea_comentarios c
    join public.tareas t on t.id = c.tarea_id
    left join public.miembros m on m.id = c.autor
   where c.tarea_id = p_id and public.puede_ver_tarea(t)
   order by c.creado_en
$$;

create or replace function public.borrar_tarea(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  delete from public.tareas where id = p_id and (public.es_admin() or creado_por = public.mi_miembro_id());
end $$;

-- ---------------------------------------------------------------------
-- 5. Registro de certificados del Simposio CKM (desde la página pública)
-- ---------------------------------------------------------------------
create table if not exists public.descargas_cert (
  id        bigserial primary key,
  codigo    text not null check (char_length(codigo) <= 40),
  rol       text check (char_length(rol) <= 40),
  nombre    text check (char_length(nombre) <= 160),
  accion    text not null default 'consulta' check (accion in ('consulta', 'descarga', 'abrir')),
  creado_en timestamptz not null default now()
);
alter table public.descargas_cert enable row level security;
revoke all on public.descargas_cert from anon, authenticated;
grant insert (codigo, rol, nombre, accion) on public.descargas_cert to anon, authenticated;
grant usage on sequence public.descargas_cert_id_seq to anon, authenticated;
drop policy if exists descargas_registrar on public.descargas_cert;
create policy descargas_registrar on public.descargas_cert for insert to anon, authenticated with check (true);

-- ---------------------------------------------------------------------
-- 6. Estadísticas del panel
-- ---------------------------------------------------------------------
create or replace function public.admin_estadisticas() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare j jsonb;
begin
  if not public.tiene_permiso('estadisticas') then
    raise exception 'No tienes permiso para ver estadísticas.';
  end if;
  select jsonb_build_object(
    'miembros', (select count(*) from public.miembros),
    'activados', (select count(*) from public.miembros where user_id is not null),
    'sin_correo', (select count(*) from public.miembros where correo is null),
    'por_tipo', (select coalesce(jsonb_object_agg(tipo, n), '{}') from (select tipo, count(*) n from public.miembros group by tipo) x),
    'con_cargo', (select count(distinct miembro_id) from public.asignaciones),
    'postulaciones', (select count(*) from public.postulaciones),
    'postulantes', (select count(distinct miembro_id) from public.postulaciones),
    'cargos_sin_postulados', (select count(*) from public.cargos c where not exists (select 1 from public.postulaciones p where p.cargo_id = c.id)),
    'votantes', (select count(distinct miembro_id) from public.votantes),
    'tareas', (select coalesce(jsonb_object_agg(estado, n), '{}') from (select estado, count(*) n from public.tareas group by estado) x),
    'tareas_vencidas', (select count(*) from public.tareas where fecha_limite < current_date and estado in ('pendiente', 'en_curso')),
    'consejo_pendientes', (select count(*) from public.tareas where tipo = 'consejo' and estado in ('pendiente', 'en_curso')),
    'cert_consultas', (select count(*) from public.descargas_cert),
    'cert_personas', (select count(distinct codigo) from public.descargas_cert),
    'cert_descargas', (select count(*) from public.descargas_cert where accion in ('descarga', 'abrir')),
    'cert_por_rol', (select coalesce(jsonb_object_agg(coalesce(rol, '—'), n), '{}') from (select rol, count(distinct codigo) n from public.descargas_cert group by rol) x),
    'cert_recientes', (select coalesce(jsonb_agg(x), '[]') from (
        select nombre, rol, accion, creado_en from public.descargas_cert order by creado_en desc limit 40) x),
    'cert_personas_lista', (select coalesce(jsonb_agg(x), '[]') from (
        select max(nombre) nombre, max(rol) rol, codigo, min(creado_en) primera, count(*) veces,
               bool_or(accion in ('descarga', 'abrir')) descargo
          from public.descargas_cert group by codigo order by min(creado_en) desc) x)
  ) into j;
  return j;
end $$;

-- ---------------------------------------------------------------------
-- 7. Permisos que usaban es_admin pasan a permisos específicos
-- ---------------------------------------------------------------------
create or replace function public.admin_configurar(p_postulaciones boolean, p_estado text, p_publicar boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.tiene_permiso('elecciones') then
    raise exception 'No tienes permiso para manejar postulaciones y votaciones.';
  end if;
  update public.config
     set postulaciones_abiertas = coalesce(p_postulaciones, postulaciones_abiertas),
         eleccion_estado        = coalesce(p_estado, eleccion_estado),
         resultados_publicados  = coalesce(p_publicar, resultados_publicados)
   where id = 1;
  if p_estado = 'abierta' then
    update public.config set postulaciones_abiertas = false where id = 1;
  end if;
end $$;

drop policy if exists textos_crear on public.textos;
create policy textos_crear on public.textos for insert to authenticated with check (public.tiene_permiso('textos'));
drop policy if exists textos_cambiar on public.textos;
create policy textos_cambiar on public.textos for update to authenticated using (public.tiene_permiso('textos')) with check (public.tiene_permiso('textos'));
drop policy if exists textos_borrar on public.textos;
create policy textos_borrar on public.textos for delete to authenticated using (public.tiene_permiso('textos'));
alter table public.textos add column if not exists estilo jsonb not null default '{}';

-- Coordinación general actual con su cargo en el directorio
insert into public.asignaciones (miembro_id, rol)
select id, 'coord-general' from public.miembros where es_admin
on conflict do nothing;

-- Permisos de ejecución
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.simi_validar_registro(), public.simi_vincular_registro(),
  public.simi_textos_sello(), public.simi_textos_historial() from authenticated;
grant execute on function public.simi_validar_registro(), public.simi_vincular_registro() to supabase_auth_admin;
