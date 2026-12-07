-- =====================================================================
-- SIMI UdeA · Espacio de miembros (simiudea.com/miembros)
-- Esquema de base de datos para Supabase. Se ejecuta una sola vez en
-- Supabase > SQL Editor. No contiene datos personales: los perfiles se
-- cargan aparte con el archivo de semilla, que no se publica.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;

-- ---------------------------------------------------------------------
-- 1. Miembros vinculados al semillero
--    Solo quien tenga una fila aquí puede crear su cuenta. El primer
--    ingreso se valida con la cédula (guardada como hash bcrypt) y en ese
--    momento la persona elige su contraseña. Después el hash se borra.
-- ---------------------------------------------------------------------
create table if not exists public.miembros (
  id                 uuid primary key default gen_random_uuid(),
  nombre             text not null,
  correo             extensions.citext unique,
  tipo               text not null default 'integrante'
                     check (tipo in ('integrante', 'coordinacion', 'invitado')),
  cargo_actual       text,
  clave_inicial_hash text,
  user_id            uuid unique references auth.users (id) on delete set null,
  es_admin           boolean not null default false,
  puede_votar        boolean not null default true,
  puede_postularse   boolean not null default true,
  creado_en          timestamptz not null default now()
);

create or replace function public.mi_miembro_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.miembros where user_id = auth.uid()
$$;

create or replace function public.es_miembro() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.miembros where user_id = auth.uid())
$$;

create or replace function public.es_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.miembros where user_id = auth.uid() and es_admin)
$$;

-- Validación del primer ingreso (antes de crear el usuario en auth.users)
create or replace function public.simi_validar_registro() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  m     public.miembros;
  clave text := regexp_replace(coalesce(new.raw_user_meta_data ->> 'clave_inicial', ''), '\D', '', 'g');
begin
  select * into m from public.miembros where lower(correo::text) = lower(new.email);
  if m.id is null then
    raise exception 'SIMI_NO_VINCULADO';
  end if;
  if m.user_id is not null then
    raise exception 'SIMI_YA_ACTIVADO';
  end if;
  if m.clave_inicial_hash is null or clave = ''
     or extensions.crypt(clave, m.clave_inicial_hash) <> m.clave_inicial_hash then
    raise exception 'SIMI_CLAVE_INICIAL';
  end if;
  -- La cédula no se guarda en la cuenta
  new.raw_user_meta_data := (coalesce(new.raw_user_meta_data, '{}'::jsonb) - 'clave_inicial')
                            || jsonb_build_object('nombre', m.nombre);
  return new;
end $$;

create or replace function public.simi_vincular_registro() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.miembros
     set user_id = new.id, clave_inicial_hash = null
   where lower(correo::text) = lower(new.email);
  return new;
end $$;

drop trigger if exists simi_validar on auth.users;
create trigger simi_validar before insert on auth.users
  for each row execute function public.simi_validar_registro();

drop trigger if exists simi_vincular on auth.users;
create trigger simi_vincular after insert on auth.users
  for each row execute function public.simi_vincular_registro();

-- ---------------------------------------------------------------------
-- 2. Configuración general (una sola fila)
-- ---------------------------------------------------------------------
create table if not exists public.config (
  id                     int primary key default 1 check (id = 1),
  postulaciones_abiertas boolean not null default true,
  eleccion_estado        text not null default 'preparacion'
                         check (eleccion_estado in ('preparacion', 'abierta', 'cerrada')),
  resultados_publicados  boolean not null default false
);
insert into public.config (id) values (1) on conflict do nothing;

-- ---------------------------------------------------------------------
-- 3. Carpetas de Informes de gestión 2026-2 y Propuestas 2027-1
--    Todos los miembros ven todas; solo el propietario sube a la suya.
-- ---------------------------------------------------------------------
create table if not exists public.carpetas (
  id          uuid primary key default gen_random_uuid(),
  seccion     text not null check (seccion in ('informes-2026-2', 'propuestas-2027-1')),
  slug        text not null check (slug ~ '^[a-z0-9-]+$'),
  titulo      text not null,
  subtitulo   text,
  propietario uuid references public.miembros (id) on delete set null,
  orden       int not null default 0,
  unique (seccion, slug)
);

create or replace function public.puede_subir(ruta text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.es_admin() or exists (
    select 1
      from public.carpetas c
      join public.miembros m on m.id = c.propietario
     where m.user_id = auth.uid()
       and c.seccion = split_part(ruta, '/', 1)
       and c.slug    = split_part(ruta, '/', 2)
  )
$$;

-- ---------------------------------------------------------------------
-- 4. Cargos de la estructura organizacional
-- ---------------------------------------------------------------------
create table if not exists public.cargos (
  id     text primary key,
  grupo  text not null,
  nombre text not null,
  cupos  int  not null default 1 check (cupos between 1 and 5),
  orden  int  not null
);

insert into public.cargos (id, grupo, nombre, cupos, orden) values
  ('coord-general',          'Dirección',               'Coordinación General',           1, 10),
  ('vice-general',           'Dirección',               'Vicecoordinación General',       1, 20),
  ('of-asuntos-generales',   'Oficinas',                'Oficina de Asuntos Generales',   1, 30),
  ('of-permanencia',         'Oficinas',                'Oficina de Permanencia',         1, 40),
  ('of-tesoreria',           'Oficinas',                'Oficina de Tesorería',           1, 50),
  ('of-relaciones-externas', 'Oficinas',                'Oficina de Relaciones Externas', 1, 60),
  ('of-informes',            'Oficinas',                'Oficina de Informes a la Vicecoordinación', 1, 70),
  ('of-gestion-documental',  'Oficinas',                'Oficina de Gestión Documental',  1, 80),
  ('of-asuntos-comites',     'Oficinas',                'Oficina de Asuntos de Comités',  1, 90),
  ('academico-coord',        'Comité Académico',        'Coordinador(a)',                 1, 100),
  ('academico-vice',         'Comité Académico',        'Vicecoordinador(a)',             1, 110),
  ('academico-delegados',    'Comité Académico',        'Delegados',                      3, 120),
  ('investigacion-coord',    'Comité de Investigación', 'Coordinador(a)',                 1, 130),
  ('investigacion-vice',     'Comité de Investigación', 'Vicecoordinador(a)',             1, 140),
  ('investigacion-delegados','Comité de Investigación', 'Delegados',                      3, 150),
  ('redes-coord',            'Comité de Redes',         'Coordinador(a)',                 1, 160),
  ('redes-vice',             'Comité de Redes',         'Vicecoordinador(a)',             1, 170),
  ('redes-delegados',        'Comité de Redes',         'Delegados',                      3, 180)
on conflict (id) do update set grupo = excluded.grupo, nombre = excluded.nombre,
                               cupos = excluded.cupos, orden = excluded.orden;

-- ---------------------------------------------------------------------
-- 5. Postulaciones
-- ---------------------------------------------------------------------
create table if not exists public.postulaciones (
  id         uuid primary key default gen_random_uuid(),
  cargo_id   text not null references public.cargos (id) on delete cascade,
  miembro_id uuid not null references public.miembros (id) on delete cascade,
  motivacion text check (char_length(motivacion) <= 1500),
  creado_en  timestamptz not null default now(),
  unique (cargo_id, miembro_id)
);

-- Lista de postulaciones con el nombre de cada postulado (sin correos)
create or replace function public.listar_postulaciones()
returns table (id uuid, cargo_id text, nombre text, motivacion text, es_mia boolean, creado_en timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.cargo_id, m.nombre, p.motivacion, m.user_id = auth.uid(), p.creado_en
    from public.postulaciones p
    join public.miembros m on m.id = p.miembro_id
   where public.es_miembro()
   order by p.creado_en
$$;

create or replace function public.postularme(p_cargo text, p_motivacion text)
returns void language plpgsql security definer set search_path = public as $$
declare m public.miembros;
begin
  select * into m from public.miembros where user_id = auth.uid();
  if m.id is null or not m.puede_postularse then
    raise exception 'Tu perfil no está habilitado para postularse.';
  end if;
  if not (select postulaciones_abiertas from public.config) then
    raise exception 'Las postulaciones están cerradas.';
  end if;
  if not exists (select 1 from public.cargos where id = p_cargo) then
    raise exception 'Cargo no válido.';
  end if;
  insert into public.postulaciones (cargo_id, miembro_id, motivacion)
  values (p_cargo, m.id, nullif(trim(p_motivacion), ''))
  on conflict (cargo_id, miembro_id) do update set motivacion = excluded.motivacion;
end $$;

create or replace function public.retirar_postulacion(p_cargo text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (select postulaciones_abiertas from public.config) then
    raise exception 'Las postulaciones están cerradas; ya no se puede retirar.';
  end if;
  delete from public.postulaciones where cargo_id = p_cargo and miembro_id = public.mi_miembro_id();
end $$;

-- ---------------------------------------------------------------------
-- 6. Elecciones con voto secreto
--    votantes: quién ya votó en cada cargo (sin el voto).
--    votos:    el voto (sin quién lo dio). Nadie lee estas tablas
--              directamente; solo a través de las funciones de abajo.
-- ---------------------------------------------------------------------
create table if not exists public.votantes (
  cargo_id   text not null references public.cargos (id) on delete cascade,
  miembro_id uuid not null references public.miembros (id) on delete cascade,
  primary key (cargo_id, miembro_id)
);

create table if not exists public.votos (
  id             uuid primary key default gen_random_uuid(),
  cargo_id       text not null references public.cargos (id) on delete cascade,
  postulacion_id uuid references public.postulaciones (id) on delete cascade  -- null = voto en blanco
);

create or replace function public.votar(p_cargo text, p_postulaciones uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare
  m public.miembros;
  c public.cargos;
  n int := coalesce(array_length(p_postulaciones, 1), 0);
begin
  select * into m from public.miembros where user_id = auth.uid();
  if m.id is null or not m.puede_votar then
    raise exception 'Tu perfil no está habilitado para votar.';
  end if;
  if (select eleccion_estado from public.config) <> 'abierta' then
    raise exception 'La elección no está abierta.';
  end if;
  select * into c from public.cargos where id = p_cargo;
  if c.id is null then
    raise exception 'Cargo no válido.';
  end if;
  if n > c.cupos then
    raise exception 'En este cargo puedes elegir máximo % persona(s).', c.cupos;
  end if;
  if n > 0 and (select count(distinct x) from unnest(p_postulaciones) x) <> n then
    raise exception 'Hay votos repetidos.';
  end if;
  if exists (select 1 from unnest(p_postulaciones) x
              where not exists (select 1 from public.postulaciones p where p.id = x and p.cargo_id = p_cargo)) then
    raise exception 'Hay un postulado que no corresponde a este cargo.';
  end if;
  begin
    insert into public.votantes (cargo_id, miembro_id) values (p_cargo, m.id);
  exception when unique_violation then
    raise exception 'Ya votaste en este cargo.';
  end;
  if n = 0 then
    insert into public.votos (cargo_id, postulacion_id) values (p_cargo, null);
  else
    insert into public.votos (cargo_id, postulacion_id)
    select p_cargo, x from unnest(p_postulaciones) x;
  end if;
end $$;

create or replace function public.mis_votos() returns setof text
language sql stable security definer set search_path = public as $$
  select v.cargo_id from public.votantes v where v.miembro_id = public.mi_miembro_id()
$$;

-- Resultados: solo cuando la coordinación los publica (el admin los ve antes)
create or replace function public.resultados()
returns table (cargo_id text, postulacion_id uuid, nombre text, votos bigint)
language sql stable security definer set search_path = public as $$
  select v.cargo_id, v.postulacion_id, coalesce(m.nombre, 'Voto en blanco'), count(*)
    from public.votos v
    left join public.postulaciones p on p.id = v.postulacion_id
    left join public.miembros m on m.id = p.miembro_id
   where public.es_miembro()
     and ((select resultados_publicados from public.config) or public.es_admin())
   group by v.cargo_id, v.postulacion_id, m.nombre
$$;

create or replace function public.participacion()
returns table (cargo_id text, votantes bigint, habilitados bigint)
language sql stable security definer set search_path = public as $$
  select c.id,
         (select count(*) from public.votantes v where v.cargo_id = c.id),
         (select count(*) from public.miembros where puede_votar and user_id is not null)
    from public.cargos c
   where public.es_miembro()
$$;

-- Panel de la coordinación
create or replace function public.admin_configurar(p_postulaciones boolean, p_estado text, p_publicar boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then
    raise exception 'Solo la coordinación general puede cambiar esto.';
  end if;
  update public.config
     set postulaciones_abiertas = coalesce(p_postulaciones, postulaciones_abiertas),
         eleccion_estado        = coalesce(p_estado, eleccion_estado),
         resultados_publicados  = coalesce(p_publicar, resultados_publicados)
   where id = 1;
  -- Al abrir la votación se cierran las postulaciones: se vota por los postulados hasta ese momento
  if p_estado = 'abierta' then
    update public.config set postulaciones_abiertas = false where id = 1;
  end if;
end $$;

-- Directorio de miembros para el panel de la coordinación
create or replace function public.admin_miembros()
returns table (nombre text, correo text, tipo text, activado boolean, puede_votar boolean)
language sql stable security definer set search_path = public as $$
  select nombre, correo::text, tipo, user_id is not null, puede_votar
    from public.miembros where public.es_admin() order by nombre
$$;

-- ---------------------------------------------------------------------
-- 7. Seguridad (Row Level Security y permisos)
-- ---------------------------------------------------------------------
alter table public.miembros      enable row level security;
alter table public.config        enable row level security;
alter table public.carpetas      enable row level security;
alter table public.cargos        enable row level security;
alter table public.postulaciones enable row level security;
alter table public.votantes      enable row level security;
alter table public.votos         enable row level security;

revoke all on public.miembros, public.config, public.carpetas, public.cargos,
              public.postulaciones, public.votantes, public.votos from anon, authenticated;

-- miembros: cada quien ve solo su propia fila (sin el hash de la cédula)
grant select (id, nombre, correo, tipo, cargo_actual, es_admin, puede_votar, puede_postularse)
  on public.miembros to authenticated;
drop policy if exists miembros_propio on public.miembros;
create policy miembros_propio on public.miembros for select to authenticated
  using (user_id = auth.uid());

grant select on public.config, public.carpetas, public.cargos to authenticated;
drop policy if exists config_leer on public.config;
create policy config_leer on public.config for select to authenticated using (public.es_miembro());
drop policy if exists carpetas_leer on public.carpetas;
create policy carpetas_leer on public.carpetas for select to authenticated using (public.es_miembro());
drop policy if exists cargos_leer on public.cargos;
create policy cargos_leer on public.cargos for select to authenticated using (public.es_miembro());

-- postulaciones, votantes y votos: sin acceso directo; todo pasa por funciones


revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.mi_miembro_id(), public.es_miembro(), public.es_admin(), public.puede_subir(text),
  public.listar_postulaciones(), public.postularme(text, text), public.retirar_postulacion(text),
  public.votar(text, uuid[]), public.mis_votos(),
  public.resultados(), public.participacion(), public.admin_configurar(boolean, text, boolean),
  public.admin_miembros()
  to authenticated;
-- Los disparadores de registro los ejecuta el servicio de autenticación
grant execute on function public.simi_validar_registro(), public.simi_vincular_registro()
  to supabase_auth_admin;
grant usage on schema extensions to supabase_auth_admin;

-- ---------------------------------------------------------------------
-- 8. Archivos (Supabase Storage): bucket privado "documentos"
--    Ruta: <seccion>/<carpeta>/<archivo>, p. ej. informes-2026-2/luis-miguel/informe.pdf
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('documentos', 'documentos', false, 52428800)
on conflict (id) do nothing;

drop policy if exists simi_docs_leer on storage.objects;
create policy simi_docs_leer on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and public.es_miembro());
drop policy if exists simi_docs_subir on storage.objects;
create policy simi_docs_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and public.puede_subir(name));
drop policy if exists simi_docs_actualizar on storage.objects;
create policy simi_docs_actualizar on storage.objects for update to authenticated
  using (bucket_id = 'documentos' and public.puede_subir(name));
drop policy if exists simi_docs_borrar on storage.objects;
create policy simi_docs_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'documentos' and public.puede_subir(name));
