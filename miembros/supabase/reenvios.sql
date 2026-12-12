-- =====================================================================
-- SIMI · Reenvío de correos del dominio propio (p. ej. @simiudea.com),
-- administrado desde el espacio de miembros (Mi perfil → Reenvío de correos).
--  · La Coordinación (es_admin) ve cada dirección del dominio y a qué correos
--    se reenvía, y la cambia, crea o borra sin entrar a ImprovMX.
--  · El navegador NUNCA habla con ImprovMX: deja el cambio «por aplicar» aquí y
--    el Apps Script de avisos (que guarda la clave IMPROVMX_API_KEY en sus
--    Propiedades del script) lo aplica en menos de un minuto y marca el
--    resultado. Cada 10 minutos el script también lee lo que hay en ImprovMX,
--    así el panel muestra lo real aunque alguien cambie algo allá.
--  · Si cambia el correo base de un buzón (tabla buzones), su reenvío se
--    actualiza solo.
--  · Nada de esto depende del SIMI: el dominio lo informa el Apps Script.
-- Ejecutar después de "buzones". Se puede correr más de una vez.
-- =====================================================================

create table if not exists public.reenvios (
  alias            text primary key check (alias ~ '^(\*|[a-z0-9]([a-z0-9._+-]*[a-z0-9])?)$'),
  destinos         text[] not null default '{}',
  proveedor_id     text,
  estado           text not null default 'aplicado' check (estado in ('aplicado', 'por_aplicar', 'por_borrar', 'error')),
  error            text,
  actualizado_por  uuid references public.miembros (id) on delete set null,
  actualizado_en   timestamptz not null default now(),
  aplicado_en      timestamptz
);
create table if not exists public.reenvio_servicio (
  id               int primary key default 1 check (id = 1),
  dominio          text,
  ultima_lectura   timestamptz,
  error            text,
  leer_ya          boolean not null default false
);
insert into public.reenvio_servicio (id) values (1) on conflict (id) do nothing;
alter table public.reenvios enable row level security;
alter table public.reenvio_servicio enable row level security;
revoke all on public.reenvios, public.reenvio_servicio from anon, authenticated;

-- ---------- validación de destinos ----------
create or replace function public.simi_reenvio_destinos(p_destinos text[])
returns text[] language plpgsql stable set search_path = public as $$
declare d text; v text[] := '{}'; dom text := (select lower(dominio) from public.reenvio_servicio where id = 1);
begin
  foreach d in array coalesce(p_destinos, '{}') loop
    d := lower(trim(d));
    continue when d = '';
    if d !~ '^[^@\s,]+@[^@\s,]+\.[a-z]{2,}$' then raise exception '«%» no es un correo válido.', d; end if;
    if dom is not null and d like '%@' || dom then
      raise exception 'No se puede reenviar a otra dirección @% (se haría un bucle). Usa el Gmail o el correo real.', dom;
    end if;
    if not d = any (v) then v := v || d; end if;
  end loop;
  if cardinality(v) = 0 then raise exception 'Escribe al menos un correo de destino.'; end if;
  if cardinality(v) > 10 then raise exception 'Máximo 10 destinos por dirección.'; end if;
  return v;
end $$;

-- ---------- Coordinación: ver todo ----------
create or replace function public.admin_reenvios()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s public.reenvio_servicio;
begin
  if not public.es_admin() then raise exception 'Solo la Coordinación General administra el reenvío de correos.'; end if;
  select * into s from public.reenvio_servicio where id = 1;
  return jsonb_build_object(
    'servicio', jsonb_build_object('dominio', s.dominio, 'ultima_lectura', s.ultima_lectura, 'error', s.error, 'leer_ya', s.leer_ya),
    'alias', coalesce((
      select jsonb_agg(jsonb_build_object(
               'alias', r.alias, 'destinos', to_jsonb(r.destinos), 'estado', r.estado, 'error', r.error,
               'actualizado_en', r.actualizado_en, 'aplicado_en', r.aplicado_en,
               'actualizado_por', (select m.nombre from public.miembros m where m.id = r.actualizado_por),
               'dependencia', (select b.dependencia from public.buzones b where split_part(b.correo_publico, '@', 1) = r.alias limit 1))
             order by (r.alias = '*'), r.alias)
        from public.reenvios r), '[]'::jsonb));
end $$;

create or replace function public.admin_reenvio_guardar(p_alias text, p_destinos text[])
returns void language plpgsql security definer set search_path = public as $$
declare v_alias text := lower(trim(split_part(coalesce(p_alias, ''), '@', 1))); v_dest text[];
begin
  if not public.es_admin() then raise exception 'Solo la Coordinación General administra el reenvío de correos.'; end if;
  if v_alias !~ '^(\*|[a-z0-9]([a-z0-9._+-]*[a-z0-9])?)$' then
    raise exception 'La dirección solo puede tener letras sin tildes, números, punto o guion (o * para «todo lo demás»).';
  end if;
  v_dest := public.simi_reenvio_destinos(p_destinos);
  insert into public.reenvios (alias, destinos, estado, error, actualizado_por, actualizado_en)
  values (v_alias, v_dest, 'por_aplicar', null, public.mi_miembro_id(), now())
  on conflict (alias) do update
     set destinos = excluded.destinos, estado = 'por_aplicar', error = null,
         actualizado_por = excluded.actualizado_por, actualizado_en = now();
end $$;

create or replace function public.admin_reenvio_borrar(p_alias text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.reenvios;
begin
  if not public.es_admin() then raise exception 'Solo la Coordinación General administra el reenvío de correos.'; end if;
  select * into r from public.reenvios where alias = p_alias;
  if r.alias is null then raise exception 'Esa dirección no existe.'; end if;
  if r.proveedor_id is null then delete from public.reenvios where alias = p_alias; return; end if;
  update public.reenvios set estado = 'por_borrar', error = null, actualizado_por = public.mi_miembro_id(), actualizado_en = now()
   where alias = p_alias;
end $$;

create or replace function public.admin_reenvio_releer()
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then raise exception 'Solo la Coordinación General administra el reenvío de correos.'; end if;
  update public.reenvio_servicio set leer_ya = true where id = 1;
end $$;

-- ---------- Apps Script (clave de servicio) ----------
-- Lo que hay que aplicar en ImprovMX y si toca volver a leer la lista.
create or replace function public.reenvio_pendientes()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'leer', coalesce((select s.leer_ya or s.error is not null or s.ultima_lectura is null or s.ultima_lectura < now() - interval '10 minutes'
                        from public.reenvio_servicio s where s.id = 1), true),
    'cambios', coalesce((select jsonb_agg(jsonb_build_object('alias', r.alias, 'destinos', to_jsonb(r.destinos),
                                  'proveedor_id', r.proveedor_id, 'estado', r.estado) order by r.actualizado_en)
                           from public.reenvios r where r.estado in ('por_aplicar', 'por_borrar')), '[]'::jsonb))
$$;

-- Resultado de aplicar un cambio. Si mientras tanto alguien volvió a editar
-- (destinos distintos), queda «por aplicar» para la siguiente vuelta.
create or replace function public.reenvio_marcar(p_alias text, p_destinos text[], p_proveedor_id text, p_error text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.reenvios;
begin
  select * into r from public.reenvios where alias = p_alias for update;
  if r.alias is null then return; end if;
  if p_error is not null then
    update public.reenvios set estado = 'error', error = left(p_error, 300) where alias = p_alias and estado in ('por_aplicar', 'por_borrar');
  elsif r.estado = 'por_borrar' then
    delete from public.reenvios where alias = p_alias;
  elsif r.estado = 'por_aplicar' and r.destinos = p_destinos then
    update public.reenvios set estado = 'aplicado', error = null, proveedor_id = coalesce(p_proveedor_id, proveedor_id), aplicado_en = now()
     where alias = p_alias;
  elsif p_proveedor_id is not null then
    update public.reenvios set proveedor_id = p_proveedor_id where alias = p_alias;
  end if;
end $$;

-- Lista real leída de ImprovMX: [{alias, forward, id}]. Si p_error viene, solo
-- se anota el error (p. ej. falta la clave) y no se toca la lista.
create or replace function public.reenvio_sincronizar(p_dominio text, p_lista jsonb, p_error text)
returns void language plpgsql security definer set search_path = public as $$
declare x jsonb; v_alias text; v_dest text[];
begin
  update public.reenvio_servicio
     set dominio = coalesce(lower(nullif(trim(p_dominio), '')), dominio), ultima_lectura = now(),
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
  -- borradas directamente en ImprovMX
  delete from public.reenvios r
   where r.estado = 'aplicado' and r.proveedor_id is not null
     and not exists (select 1 from jsonb_array_elements(p_lista) e(v) where lower(e.v->>'alias') = r.alias);
end $$;

-- ---------- si cambia el correo base de un buzón, cambia su reenvío ----------
create or replace function public.simi_buzon_reenvio()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.correo_base is distinct from old.correo_base then
    update public.reenvios
       set destinos = array_replace(destinos, old.correo_base, new.correo_base),
           estado = case when estado = 'por_borrar' then estado else 'por_aplicar' end, error = null, actualizado_en = now()
     where alias = split_part(new.correo_publico, '@', 1) and old.correo_base = any (destinos)
       and not new.correo_base = any (destinos);
  end if;
  return new;
end $$;
drop trigger if exists buzon_reenvio on public.buzones;
create trigger buzon_reenvio after update of correo_base on public.buzones
  for each row execute function public.simi_buzon_reenvio();

revoke all on function public.simi_reenvio_destinos(text[]), public.admin_reenvios(), public.admin_reenvio_guardar(text, text[]),
  public.admin_reenvio_borrar(text), public.admin_reenvio_releer(), public.reenvio_pendientes(),
  public.reenvio_marcar(text, text[], text, text), public.reenvio_sincronizar(text, jsonb, text),
  public.simi_buzon_reenvio() from public, anon, authenticated;
grant execute on function public.admin_reenvios(), public.admin_reenvio_guardar(text, text[]),
  public.admin_reenvio_borrar(text), public.admin_reenvio_releer() to authenticated;
grant execute on function public.reenvio_pendientes(), public.reenvio_marcar(text, text[], text, text),
  public.reenvio_sincronizar(text, jsonb, text) to service_role;
