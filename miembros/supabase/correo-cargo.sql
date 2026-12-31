-- =====================================================================
-- SIMI · Correo por cargo y archivo fijo en los reenvíos.
--  1) Remitente por cargo: quien tiene el cargo de una dependencia (tabla
--     buzones, columna roles) envía por defecto desde la dirección de esa
--     dependencia, si está activa en «remitentes». Los demás, desde la dirección
--     general (la primera activa que no es de una dependencia, p. ej. contacto@).
--     Nadie puede enviar desde la dirección de una dependencia que no es suya
--     (la Coordinación, es_admin, sí).
--  2) Directorio de remitentes (todos los miembros lo ven): cargo → dirección
--     con la que sale realmente el correo.
--  3) Reenvíos: el correo de archivo (lo informa el Apps Script, p. ej.
--     grupo.simi@udea.edu.co) va SIEMPRE en cada dirección; el panel muestra
--     también las direcciones de buzones y remitentes que aún no tienen reenvío.
-- Ejecutar después de "reenvios de correo". Se puede correr más de una vez.
-- =====================================================================

-- ---------- 1) remitente por cargo ----------
-- Direcciones que el miembro actual puede usar, en orden; la primera es la sugerida.
create or replace function public.simi_mis_remitentes()
returns table (correo text, nombre text, principal boolean, propio boolean, orden int)
language sql stable security definer set search_path = public as $$
  with mis as (select array(select a.rol from public.asignaciones a where a.miembro_id = public.mi_miembro_id()) as roles)
  select r.correo, r.nombre, r.correo = 'grupo.simi@udea.edu.co',
         exists (select 1 from public.buzones b, mis where b.correo_publico = r.correo and b.roles && mis.roles),
         r.orden
    from public.remitentes r
   where r.activo and public.mi_miembro_id() is not null
     and (public.es_admin()
          or not exists (select 1 from public.buzones b where b.correo_publico = r.correo)
          or exists (select 1 from public.buzones b, mis where b.correo_publico = r.correo and b.roles && mis.roles))
$$;

drop function if exists public.remitentes_disponibles();
create function public.remitentes_disponibles()
returns table (correo text, nombre text, principal boolean, sugerido boolean)
language sql stable security definer set search_path = public as $$
  with l as (select * from public.simi_mis_remitentes()),
       s as (select l.correo from l where not l.principal
              order by l.propio desc, (exists (select 1 from public.buzones b where b.correo_publico = l.correo)), l.orden, l.correo
              limit 1)
  select l.correo, l.nombre, l.principal, l.correo = (select s.correo from s)
    from l
   order by l.principal desc, l.orden, l.correo
$$;

create or replace function public.simi_remitente_valido(p text) returns text
language plpgsql stable security definer set search_path = public as $$
declare v text := lower(nullif(trim(p), ''));
begin
  if v is null or v = 'grupo.simi@udea.edu.co' then return null; end if;
  if not exists (select 1 from public.simi_mis_remitentes() r where r.correo = v) then
    raise exception 'No puedes enviar desde %. Elige la dirección de tu cargo o la general.', v;
  end if;
  return v;
end $$;

-- ---------- 2) directorio de remitentes ----------
create or replace function public.directorio_remitentes()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_general text; v_mio text;
begin
  if public.mi_miembro_id() is null then raise exception 'Inicia sesión para ver el directorio.'; end if;
  select r.correo into v_general from public.remitentes r
   where r.activo and r.correo <> 'grupo.simi@udea.edu.co'
     and not exists (select 1 from public.buzones b where b.correo_publico = r.correo)
   order by r.orden, r.correo limit 1;
  select d.correo into v_mio from public.remitentes_disponibles() d where d.sugerido;
  return jsonb_build_object(
    'principal', 'grupo.simi@udea.edu.co',
    'general', coalesce(v_general, 'grupo.simi@udea.edu.co'),
    'mio', coalesce(v_mio, v_general, 'grupo.simi@udea.edu.co'),
    'admin', public.es_admin(),
    'dependencias', coalesce((
      select jsonb_agg(jsonb_build_object(
               'clave', b.clave, 'dependencia', b.dependencia, 'correo', b.correo_publico, 'roles', to_jsonb(b.roles),
               'correo_base', case when public.es_admin() then b.correo_base end, 'estado', case when public.es_admin() then b.estado end,
               'activo', coalesce((select r.activo from public.remitentes r where r.correo = b.correo_publico), false),
               'personas', coalesce((select jsonb_agg(distinct m.nombre)
                                       from public.asignaciones a join public.miembros m on m.id = a.miembro_id
                                      where a.rol = any (b.roles)), '[]'::jsonb))
             order by b.orden)
        from public.buzones b), '[]'::jsonb));
end $$;

-- ---------- 3) reenvíos: archivo fijo ----------
alter table public.reenvio_servicio add column if not exists archivo text;

drop function if exists public.reenvio_sincronizar(text, jsonb, text);
create or replace function public.reenvio_sincronizar(p_dominio text, p_lista jsonb, p_error text, p_archivo text default null)
returns void language plpgsql security definer set search_path = public as $$
declare x jsonb; v_alias text; v_dest text[];
begin
  update public.reenvio_servicio
     set dominio = coalesce(lower(nullif(trim(p_dominio), '')), dominio), ultima_lectura = now(),
         archivo = coalesce(lower(nullif(trim(p_archivo), '')), archivo),
         error = left(p_error, 300), leer_ya = false
   where id = 1;
  if p_error is not null or p_lista is null then return; end if;
  for x in select * from jsonb_array_elements(p_lista) loop
    v_alias := lower(x->>'alias');
    v_dest := array(select lower(trim(t)) from unnest(string_to_array(coalesce(x->>'forward', ''), ',')) t where trim(t) <> '');
    insert into public.reenvios (alias, destinos, proveedor_id, estado, aplicado_en)
    values (v_alias, v_dest, x->>'id', 'aplicado', now())
    on conflict (alias) do update
       set destinos = case when reenvios.estado = 'aplicado' then excluded.destinos else reenvios.destinos end,
           proveedor_id = excluded.proveedor_id;
  end loop;
  delete from public.reenvios r
   where r.estado = 'aplicado' and r.proveedor_id is not null
     and not exists (select 1 from jsonb_array_elements(p_lista) e(v) where lower(e.v->>'alias') = r.alias);
end $$;

create or replace function public.admin_reenvio_guardar(p_alias text, p_destinos text[])
returns void language plpgsql security definer set search_path = public as $$
declare v_alias text := lower(trim(split_part(coalesce(p_alias, ''), '@', 1))); v_dest text[];
        v_arch text := (select archivo from public.reenvio_servicio where id = 1);
begin
  if not public.es_admin() then raise exception 'Solo la Coordinación General administra el reenvío de correos.'; end if;
  if v_alias !~ '^(\*|[a-z0-9]([a-z0-9._+-]*[a-z0-9])?)$' then
    raise exception 'La dirección solo puede tener letras sin tildes, números, punto o guion (o * para «todo lo demás»).';
  end if;
  v_dest := public.simi_reenvio_destinos(case when v_arch is null then p_destinos else array[v_arch] || coalesce(p_destinos, '{}') end);
  insert into public.reenvios (alias, destinos, estado, error, actualizado_por, actualizado_en)
  values (v_alias, v_dest, 'por_aplicar', null, public.mi_miembro_id(), now())
  on conflict (alias) do update
     set destinos = excluded.destinos, estado = 'por_aplicar', error = null,
         actualizado_por = excluded.actualizado_por, actualizado_en = now();
end $$;

create or replace function public.admin_reenvios()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.reenvio_servicio;
begin
  if not public.es_admin() then raise exception 'Solo la Coordinación General administra el reenvío de correos.'; end if;
  select * into s from public.reenvio_servicio where id = 1;
  return jsonb_build_object(
    'servicio', jsonb_build_object('dominio', s.dominio, 'ultima_lectura', s.ultima_lectura, 'error', s.error,
                                   'leer_ya', s.leer_ya, 'archivo', s.archivo),
    'alias', coalesce((
      select jsonb_agg(jsonb_build_object(
               'alias', r.alias, 'destinos', to_jsonb(r.destinos), 'estado', r.estado, 'error', r.error,
               'actualizado_en', r.actualizado_en, 'aplicado_en', r.aplicado_en,
               'actualizado_por', (select m.nombre from public.miembros m where m.id = r.actualizado_por),
               'dependencia', (select b.dependencia from public.buzones b where split_part(b.correo_publico, '@', 1) = r.alias limit 1))
             order by (r.alias = '*'), r.alias)
        from public.reenvios r), '[]'::jsonb),
    -- direcciones del dominio que usa el sitio (buzones y remitentes) y aún no tienen reenvío
    'faltan', coalesce((
      select jsonb_agg(jsonb_build_object('alias', f.alias, 'dependencia', f.dependencia) order by f.alias)
        from (select distinct on (split_part(c.correo, '@', 1)) split_part(c.correo, '@', 1) as alias, c.dependencia
                from (select b.correo_publico as correo, b.dependencia from public.buzones b
                      union all
                      select r.correo, null from public.remitentes r where r.activo) c
               where s.dominio is not null and c.correo like '%@' || s.dominio
               order by split_part(c.correo, '@', 1), c.dependencia nulls last) f
       where not exists (select 1 from public.reenvios r where r.alias = f.alias)), '[]'::jsonb));
end $$;

revoke all on function public.simi_mis_remitentes(), public.remitentes_disponibles(), public.simi_remitente_valido(text),
  public.directorio_remitentes(), public.reenvio_sincronizar(text, jsonb, text, text),
  public.admin_reenvio_guardar(text, text[]), public.admin_reenvios() from public, anon, authenticated;
grant execute on function public.remitentes_disponibles(), public.directorio_remitentes(),
  public.admin_reenvio_guardar(text, text[]), public.admin_reenvios() to authenticated;
grant execute on function public.reenvio_sincronizar(text, jsonb, text, text) to service_role;
