-- =====================================================================
-- SIMI · Buzones @simiudea.com de cada dependencia.
--  · Cada dependencia tiene una dirección pública (tesoreria@simiudea.com)
--    que ImprovMX reenvía a grupo.simi (archivo) y a un Gmail propio de la
--    dependencia (correo base), donde trabaja su equipo por delegación.
--  · Aquí NO se guardan contraseñas: van en el gestor de contraseñas.
--  · Solo la Coordinación (es_admin) ve y edita los buzones. Al dar acceso a
--    un encargado le llega un comunicado a su bandeja (y por correo).
--  · «En el selector» agrega o quita la dirección de la lista «Enviar desde».
-- Ejecutar después de "remitentes". Se puede correr más de una vez.
-- =====================================================================

create table if not exists public.buzones (
  clave           text primary key check (clave ~ '^[a-z]+$'),
  dependencia     text not null,
  correo_publico  text not null unique check (correo_publico = lower(correo_publico) and correo_publico like '%@simiudea.com'),
  correo_base     text not null check (correo_base = lower(correo_base) and correo_base like '%@%'),
  roles           text[] not null default '{}',
  orden           int not null default 100,
  estado          text not null default 'por_crear' check (estado in ('por_crear', 'activo')),
  actualizado_en  timestamptz not null default now()
);
create table if not exists public.buzon_accesos (
  buzon           text not null references public.buzones (clave) on delete cascade,
  miembro_id      uuid not null references public.miembros (id) on delete cascade,
  correo_gmail    text not null check (correo_gmail = lower(correo_gmail) and correo_gmail like '%@%'),
  estado          text not null default 'por_invitar' check (estado in ('por_invitar', 'invitado', 'activo')),
  tarea_id        uuid references public.tareas (id) on delete set null,
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  primary key (buzon, miembro_id)
);
alter table public.buzones enable row level security;
alter table public.buzon_accesos enable row level security;
revoke all on public.buzones, public.buzon_accesos from anon, authenticated;

insert into public.buzones (clave, dependencia, correo_publico, correo_base, roles, orden) values
  ('coordinaciongeneral',      'Coordinación General',                      'coordinaciongeneral@simiudea.com',      'simi.coordinaciongeneral@gmail.com',      '{coord-general}', 10),
  ('vicecoordinaciongeneral',  'Vicecoordinación General',                  'vicecoordinaciongeneral@simiudea.com',  'simi.vicecoordinaciongeneral@gmail.com',  '{vice-general}', 20),
  ('consejosuperior',          'Consejo Superior',                          'consejosuperior@simiudea.com',          'simi.consejosuperior@gmail.com',          '{consejo}', 30),
  ('asuntosgenerales',         'Oficina de Asuntos Generales',              'asuntosgenerales@simiudea.com',         'simi.asuntosgenerales@gmail.com',         '{of-asuntos-generales}', 40),
  ('informesvicecoordinacion', 'Oficina de Informes a la Vicecoordinación', 'informesvicecoordinacion@simiudea.com', 'simi.informesvicecoordinacion@gmail.com', '{of-informes}', 50),
  ('tesoreria',                'Oficina de Tesorería',                      'tesoreria@simiudea.com',                'simi.tesoreria@gmail.com',                '{of-tesoreria}', 60),
  ('relacionesexternas',       'Oficina de Relaciones Externas',            'relacionesexternas@simiudea.com',       'simi.relacionesexternas@gmail.com',       '{of-relaciones-externas}', 70),
  ('permanencia',              'Oficina de Permanencia',                    'permanencia@simiudea.com',              'simi.permanencia@gmail.com',              '{of-permanencia}', 80),
  ('gestiondocumental',        'Oficina de Gestión Documental',             'gestiondocumental@simiudea.com',        'simi.gestiondocumental@gmail.com',        '{of-gestion-documental}', 90),
  ('asuntoscomites',           'Oficina de Asuntos de Comités',             'asuntoscomites@simiudea.com',           'simi.asuntoscomites@gmail.com',           '{of-asuntos-comites}', 100),
  ('comiteacademico',          'Comité Académico',                          'comiteacademico@simiudea.com',          'simi.comiteacademico@gmail.com',          '{academico-coord,academico-vice,academico-delegados}', 110),
  ('comiteinvestigacion',      'Comité de Investigación',                   'comiteinvestigacion@simiudea.com',      'simi.comiteinvestigacion@gmail.com',      '{investigacion-coord,investigacion-vice,investigacion-delegados}', 120),
  ('comitecomunicaciones',     'Comité de Comunicaciones',                  'comitecomunicaciones@simiudea.com',     'simi.comitecomunicaciones@gmail.com',     '{redes-coord,redes-vice,redes-delegados}', 130),
  ('perlasclinicas',           'Oficina de Perlas Clínicas',                'perlasclinicas@simiudea.com',           'simi.perlasclinicas@gmail.com',           '{of-perlas-clinicas}', 140)
on conflict (clave) do update set dependencia = excluded.dependencia, roles = excluded.roles, orden = excluded.orden;

-- ---------- Coordinación: ver todo ----------
create or replace function public.admin_buzones()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'Solo la Coordinación General administra los buzones.'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'clave', b.clave, 'dependencia', b.dependencia, 'correo_publico', b.correo_publico,
             'correo_base', b.correo_base, 'roles', to_jsonb(b.roles), 'estado', b.estado,
             'en_selector', coalesce((select r.activo from public.remitentes r where r.correo = b.correo_publico), false),
             'accesos', coalesce((select jsonb_agg(jsonb_build_object(
                           'miembro_id', a.miembro_id, 'nombre', m.nombre, 'correo_gmail', a.correo_gmail,
                           'estado', a.estado, 'creado_en', a.creado_en) order by m.nombre)
                         from public.buzon_accesos a join public.miembros m on m.id = a.miembro_id
                        where a.buzon = b.clave), '[]'::jsonb))
           order by b.orden)
      from public.buzones b), '[]'::jsonb);
end $$;

create or replace function public.admin_buzon_editar(p_clave text, p_correo_base text, p_estado text, p_en_selector boolean)
returns void language plpgsql security definer set search_path = public as $$
declare b public.buzones; v_base text := lower(trim(p_correo_base));
begin
  if not public.es_admin() then raise exception 'Solo la Coordinación General administra los buzones.'; end if;
  select * into b from public.buzones where clave = p_clave;
  if b.clave is null then raise exception 'Ese buzón no existe.'; end if;
  if v_base is null or v_base !~ '^[^@\s]+@[^@\s]+\.[a-z]+$' then raise exception 'Escribe un correo base válido.'; end if;
  update public.buzones
     set correo_base = v_base, estado = coalesce(p_estado, estado), actualizado_en = now()
   where clave = p_clave;
  if p_en_selector is not null then
    insert into public.remitentes (correo, nombre, orden, activo)
    values (b.correo_publico, b.dependencia || ' · ' || b.correo_publico, 10 + b.orden, p_en_selector)
    on conflict (correo) do update set activo = excluded.activo, nombre = excluded.nombre;
  end if;
end $$;

create or replace function public.admin_buzon_dar_acceso(p_clave text, p_miembro uuid, p_correo_gmail text)
returns uuid language plpgsql security definer set search_path = public as $$
declare b public.buzones; m public.miembros; v_gmail text := lower(trim(p_correo_gmail)); v_tarea uuid;
begin
  if not public.es_admin() then raise exception 'Solo la Coordinación General administra los buzones.'; end if;
  select * into b from public.buzones where clave = p_clave;
  if b.clave is null then raise exception 'Ese buzón no existe.'; end if;
  select * into m from public.miembros where id = p_miembro;
  if m.id is null then raise exception 'Ese miembro no existe.'; end if;
  if v_gmail is null or v_gmail !~ '^[^@\s]+@[^@\s]+\.[a-z]+$' then raise exception 'Escribe el Gmail con el que la persona abrirá el buzón.'; end if;
  if v_gmail = b.correo_base then raise exception 'El Gmail de la persona no puede ser el mismo correo base del buzón.'; end if;
  if (select count(*) from public.buzon_accesos where buzon = p_clave and miembro_id <> p_miembro) >= 10 then
    raise exception 'Gmail permite hasta 10 personas con acceso por buzón.';
  end if;

  insert into public.tareas (tipo, titulo, descripcion, destino, prioridad, creado_por)
  values ('comunicado',
          'Tienes acceso al buzón ' || b.correo_publico,
          'Desde ahora puedes leer y responder el correo de ' || b.dependencia || ' (' || b.correo_publico || ').' || E'\n\n' ||
          'Cómo entrar:' || E'\n' ||
          '1. Te va a llegar a ' || v_gmail || ' una invitación de Google para acceder a ' || b.correo_base || '. Ábrela y acéptala (vence en 7 días; puede tardar hasta 24 horas en activarse).' || E'\n' ||
          '2. Entra a Gmail con ' || v_gmail || ', toca tu foto de perfil (arriba a la derecha) y elige ' || b.correo_base || ' (aparece como cuenta delegada).' || E'\n' ||
          '3. Responde desde ahí: el correo sale como ' || b.correo_publico || '. No necesitas contraseña.' || E'\n\n' ||
          'Todo lo que llega a ' || b.correo_publico || ' queda también archivado en grupo.simi@udea.edu.co.',
          'miembro:' || p_miembro::text, 'normal', public.mi_miembro_id())
  returning id into v_tarea;

  insert into public.buzon_accesos (buzon, miembro_id, correo_gmail, estado, tarea_id)
  values (p_clave, p_miembro, v_gmail, 'por_invitar', v_tarea)
  on conflict (buzon, miembro_id) do update
     set correo_gmail = excluded.correo_gmail, estado = 'por_invitar', tarea_id = excluded.tarea_id, actualizado_en = now();
  return v_tarea;
end $$;

create or replace function public.admin_buzon_acceso_estado(p_clave text, p_miembro uuid, p_estado text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'Solo la Coordinación General administra los buzones.'; end if;
  if p_estado not in ('por_invitar', 'invitado', 'activo') then raise exception 'Estado no válido.'; end if;
  update public.buzon_accesos set estado = p_estado, actualizado_en = now() where buzon = p_clave and miembro_id = p_miembro;
  if not found then raise exception 'Esa persona no tiene acceso a ese buzón.'; end if;
end $$;

create or replace function public.admin_buzon_quitar_acceso(p_clave text, p_miembro uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'Solo la Coordinación General administra los buzones.'; end if;
  delete from public.buzon_accesos where buzon = p_clave and miembro_id = p_miembro;
end $$;

-- ---------- cada miembro: sus buzones ----------
create or replace function public.mis_buzones()
returns table (dependencia text, correo_publico text, correo_base text, correo_gmail text, estado text)
language sql stable security definer set search_path = public as $$
  select b.dependencia, b.correo_publico, b.correo_base, a.correo_gmail, a.estado
    from public.buzon_accesos a join public.buzones b on b.clave = a.buzon
   where a.miembro_id = public.mi_miembro_id()
   order by b.orden
$$;

revoke all on function public.admin_buzones(), public.admin_buzon_editar(text, text, text, boolean),
  public.admin_buzon_dar_acceso(text, uuid, text), public.admin_buzon_acceso_estado(text, uuid, text),
  public.admin_buzon_quitar_acceso(text, uuid), public.mis_buzones() from public, anon;
grant execute on function public.admin_buzones(), public.admin_buzon_editar(text, text, text, boolean),
  public.admin_buzon_dar_acceso(text, uuid, text), public.admin_buzon_acceso_estado(text, uuid, text),
  public.admin_buzon_quitar_acceso(text, uuid), public.mis_buzones() to authenticated;

-- comunicaciones@ quedó reemplazada por comitecomunicaciones@
delete from public.remitentes where correo = 'comunicaciones@simiudea.com';

-- contacto@simiudea.com: remitente general del sitio (preseleccionado en «Enviar desde»)
insert into public.remitentes (correo, nombre, orden, activo)
values ('contacto@simiudea.com', 'contacto@simiudea.com (general)', 1, true)
on conflict (correo) do update set activo = true, orden = 1, nombre = excluded.nombre;
