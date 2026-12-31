-- =====================================================================
-- SIMI - correcciones de seguridad (paso 19, 18 dic 2026)
-- Cierra los hallazgos de la auditoría del 17 dic 2026. Se puede repetir.
-- 31 dic 2026: conserva el ingreso con cédula de los especialistas.
-- Correr DESPUÉS del paso 18 (certificados).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Cargos de poder: solo los asigna o los quita el administrador
--    (antes, el permiso «miembros» bastaba para darse coord-general y con
--    eso insertar código en todo el sitio).
-- ---------------------------------------------------------------------
create or replace function public.admin_roles(p_id uuid, p_roles text[])
returns void language plpgsql security definer set search_path = public as $$
declare
  poder constant text[] := array['coord-general', 'vice-general', 'consejo', 'excoord-general'];
  v_antes text[]; v_despues text[];
begin
  if not public.tiene_permiso('miembros') then
    raise exception 'No tienes permiso para asignar cargos.';
  end if;
  if not public.es_admin() then
    select coalesce(array_agg(rol order by rol), '{}') into v_antes
      from public.asignaciones where miembro_id = p_id and rol = any(poder);
    select coalesce(array_agg(distinct r order by r), '{}') into v_despues
      from unnest(coalesce(p_roles, '{}')) r where r = any(poder);
    if v_antes <> v_despues then
      raise exception 'Coordinación General, Vicecoordinación General y Consejo Superior solo los asigna el administrador.';
    end if;
    if exists (select 1 from public.miembros where id = p_id and es_admin) then
      raise exception 'Los cargos del administrador solo los cambia el administrador.';
    end if;
  end if;
  delete from public.asignaciones where miembro_id = p_id;
  insert into public.asignaciones (miembro_id, rol)
  select p_id, r from unnest(coalesce(p_roles, '{}')) r where r ~ '^[a-z0-9-]+$'
  on conflict do nothing;
end $$;

-- ---------------------------------------------------------------------
-- 2. Configuración del sitio (/_config/, p. ej. portada A o B):
--    solo administración o Coordinación General, no todo el permiso «textos».
-- ---------------------------------------------------------------------
create or replace function public.puede_config_sitio() returns boolean
language sql stable security definer set search_path = public as $$
  select public.es_admin()
      or exists (select 1 from public.asignaciones where miembro_id = public.mi_miembro_id() and rol = 'coord-general')
$$;
revoke all on function public.puede_config_sitio() from public, anon;
grant execute on function public.puede_config_sitio() to authenticated;

drop policy if exists textos_crear on public.textos;
create policy textos_crear on public.textos for insert to authenticated
  with check (public.tiene_permiso('textos') and (pagina <> '/_config/' or public.puede_config_sitio()));
drop policy if exists textos_cambiar on public.textos;
create policy textos_cambiar on public.textos for update to authenticated
  using (public.tiene_permiso('textos') and (pagina <> '/_config/' or public.puede_config_sitio()))
  with check (public.tiene_permiso('textos') and (pagina <> '/_config/' or public.puede_config_sitio()));
drop policy if exists textos_borrar on public.textos;
create policy textos_borrar on public.textos for delete to authenticated
  using (public.tiene_permiso('textos') and (pagina <> '/_config/' or public.puede_config_sitio()));

-- ---------------------------------------------------------------------
-- 3. Primer ingreso
--    a) Un solo mensaje de error: ya no revela si un correo es del SIMI
--       ni si la cuenta ya se activó.
--    b) La cuenta se vincula al miembro cuando el correo queda CONFIRMADO
--       (con «Confirm email» activo en Supabase, nadie aparta la cuenta de
--       otro sin abrir su buzón). Con la confirmación apagada funciona igual
--       que antes, porque el correo nace confirmado.
-- ---------------------------------------------------------------------
--    c) Conserva el ingreso con cédula de los especialistas (perfil
--       «especialista», cuenta interna <cédula>@cedula.simiudea.com), que se
--       crea solo con activar_con_cedula: esas cuentas no tienen buzón.
create or replace function public.simi_validar_registro() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  m     public.miembros;
  meta  jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  clave text  := regexp_replace(coalesce(meta ->> 'clave_inicial', ''), '\D', '', 'g');
  ced   text;
begin
  if lower(new.email) like '%@cedula.simiudea.com' then
    ced := split_part(lower(new.email), '@', 1);
    -- Sin confirmar = llegó por el registro público, no por activar_con_cedula
    if new.email_confirmed_at is null or ced !~ '^[0-9]{5,15}$' or clave <> ced then
      raise exception 'SIMI_NO_ACTIVABLE';
    end if;
    select * into m from public.miembros
     where cedula_hash = public.simi_hash_cedula(ced) and perfil = 'especialista';
    if m.id is null or m.user_id is not null then raise exception 'SIMI_NO_ACTIVABLE'; end if;
    new.raw_user_meta_data := (meta - 'clave_inicial' - 'miembro_id')
      || jsonb_build_object('nombre', m.nombre, 'miembro_id', m.id, 'debe_cambiar_clave', true);
    return new;
  end if;

  select * into m from public.miembros where lower(correo::text) = lower(new.email);
  if m.id is null or m.user_id is not null or m.clave_inicial_hash is null or clave = ''
     or extensions.crypt(clave, m.clave_inicial_hash) <> m.clave_inicial_hash then
    raise exception 'SIMI_NO_ACTIVABLE';
  end if;
  -- La cédula no se guarda en la cuenta
  new.raw_user_meta_data := (meta - 'clave_inicial' - 'miembro_id')
                            || jsonb_build_object('nombre', m.nombre, 'miembro_id', m.id);
  return new;
end $$;

create or replace function public.simi_vincular_registro() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.email_confirmed_at is null then return new; end if;
  if lower(new.email) like '%@cedula.simiudea.com' then
    update public.miembros
       set user_id = new.id, clave_inicial_hash = null
     where id = nullif(new.raw_user_meta_data ->> 'miembro_id', '')::uuid and user_id is null;
  else
    update public.miembros
       set user_id = new.id, clave_inicial_hash = null
     where lower(correo::text) = lower(new.email) and user_id is null;
  end if;
  return new;
end $$;

drop trigger if exists simi_vincular on auth.users;
create trigger simi_vincular after insert on auth.users
  for each row execute function public.simi_vincular_registro();
drop trigger if exists simi_vincular_confirmado on auth.users;
create trigger simi_vincular_confirmado after update of email_confirmed_at on auth.users
  for each row when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
  execute function public.simi_vincular_registro();
revoke all on function public.simi_validar_registro(), public.simi_vincular_registro() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Certificados: tope de búsquedas que no se evade con cabeceras falsas,
--    tope global y sin revelar el nombre de inscritos no validados.
-- ---------------------------------------------------------------------
create or replace function public.cert_ip() returns text
language plpgsql stable set search_path = public as $$
declare hd json; v text;
begin
  begin hd := current_setting('request.headers', true)::json; exception when others then hd := null; end;
  if hd is null then return 'sin-ip'; end if;
  -- cf-connecting-ip lo pone Cloudflare (delante de Supabase) y el visitante no lo controla.
  v := trim(coalesce(hd ->> 'cf-connecting-ip', ''));
  if v = '' then
    -- En x-forwarded-for el visitante puede anteponer valores: vale el último, que agrega el proxy.
    v := trim(coalesce(regexp_replace(coalesce(hd ->> 'x-forwarded-for', ''), '^.*,', ''), ''));
  end if;
  return coalesce(nullif(v, ''), 'sin-ip');
end $$;

create or replace function public.cert_tope(p_clave text, p_max int) returns void
language plpgsql volatile security definer set search_path = public as $$
declare v_n int;
begin
  insert into public.cert_intentos as t (clave, ventana, n)
       values (p_clave, date_trunc('hour', now()) + floor(extract(minute from now()) / 10) * interval '10 minutes', 1)
  on conflict (clave, ventana) do update set n = t.n + 1
  returning t.n into v_n;
  if v_n > p_max then
    raise exception 'Demasiadas búsquedas seguidas. Espera unos minutos y vuelve a intentarlo.';
  end if;
end $$;

create or replace function public.ckm_buscar(p_doc text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_doc text := public.cert_norm_doc(p_doc);
  h text;
  j jsonb;
begin
  if v_doc = '' or char_length(v_doc) > 20 then return null; end if;
  -- 60 búsquedas cada 10 minutos por conexión (un salón entero cabe de sobra)
  -- y 1500 entre todos, para que nadie recorra cédulas en masa.
  perform public.cert_tope('ip:' || md5(public.cert_ip()), 60);
  perform public.cert_tope('todos', 1500);
  if random() < 0.02 then delete from public.cert_intentos where ventana < now() - interval '1 day'; end if;
  h := public.cert_huella(v_doc);
  select jsonb_agg(jsonb_build_object('n', nombre, 't', tipo, 'r', rol, 'c', codigo, 'd', doc_visible) order by id)
    into j from public.certificados where h = any(doc_huellas) and validado;
  if j is not null then return jsonb_build_object('certs', j); end if;
  -- Inscrito pero sin asistencia validada: se dice, sin el nombre.
  if exists (select 1 from public.certificados where h = any(doc_huellas)) then return '{"p": 1}'::jsonb; end if;
  if exists (select 1 from public.certificados) then return '{"nada": 1}'::jsonb; end if;
  return null;
end $$;

-- ---------------------------------------------------------------------
-- 5. Registro de consultas y descargas de certificados: por función,
--    con los datos del propio certificado y con tope (antes cualquiera
--    insertaba filas sin límite y con cualquier texto).
-- ---------------------------------------------------------------------
create or replace function public.ckm_registrar(p_codigo text, p_accion text) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  v text := translate(regexp_replace(regexp_replace(upper(coalesce(p_codigo, '')), '[^A-Z0-9]', '', 'g'), '^CKM', ''), 'OIL', '011');
  c public.certificados; f text;
begin
  if p_accion not in ('consulta', 'descarga', 'abrir') or char_length(v) <> 12 then return; end if;
  select * into c from public.certificados where codigo = v and validado;
  if c.id is null then return; end if;
  f := 'CKM-' || substr(v, 1, 4) || '-' || substr(v, 5, 4) || '-' || substr(v, 9, 4);
  if (select count(*) from public.descargas_cert where codigo = f and creado_en > now() - interval '1 hour') >= 20 then return; end if;
  insert into public.descargas_cert (codigo, rol, nombre, accion) values (f, left(c.rol, 40), left(c.nombre, 160), p_accion);
end $$;

drop policy if exists descargas_registrar on public.descargas_cert;
revoke all on public.descargas_cert from anon, authenticated;
revoke usage on sequence public.descargas_cert_id_seq from anon, authenticated;
create index if not exists descargas_cert_codigo_idx on public.descargas_cert (codigo, creado_en);

revoke all on function public.cert_ip(), public.cert_tope(text, int) from public, anon, authenticated;
revoke all on function public.ckm_registrar(text, text) from public;
grant execute on function public.ckm_buscar(text), public.ckm_verificar(text), public.ckm_registrar(text, text) to anon, authenticated;

-- Las funciones del panel de certificados no son para visitantes anónimos
revoke execute on function public.admin_cert_lista(), public.admin_cert_buscar_doc(text), public.admin_cert_validar(bigint, boolean),
  public.admin_cert_guardar(bigint, text, text, text, text, boolean), public.admin_cert_eliminar(bigint),
  public.admin_cert_importar(jsonb) from anon;

-- ---------------------------------------------------------------------
-- 6. Reuniones: tope de invitados externos (antes 100 por reunión y sin
--    límite de reuniones, todo desde grupo.simi). El administrador no tiene tope.
-- ---------------------------------------------------------------------
create or replace function public.simi_validar_reunion(p_titulo text, p_inicio timestamptz, p_duracion int,
                                                       p_destinos text[], p_externos text[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(trim(p_titulo), '') = '' then raise exception 'Escribe el asunto de la reunión.'; end if;
  if p_inicio is null or p_inicio < now() - interval '5 minutes' then raise exception 'La fecha y hora deben ser futuras.'; end if;
  if p_inicio > now() + interval '1 year' then raise exception 'La reunión debe ser dentro del próximo año.'; end if;
  if p_duracion is null or p_duracion not between 15 and 480 then raise exception 'La duración debe estar entre 15 minutos y 8 horas.'; end if;
  if coalesce(array_length(p_destinos, 1), 0) = 0 and coalesce(array_length(p_externos, 1), 0) = 0 then
    raise exception 'Elige al menos a quién va la reunión.';
  end if;
  if coalesce(array_length(p_externos, 1), 0) > 0 and not public.es_admin() then
    if array_length(p_externos, 1) > 40 then
      raise exception 'Máximo 40 invitados externos por reunión. Si necesitas más, pídeselo a la Coordinación.';
    end if;
    if (select count(*) from public.reuniones
         where creado_por = public.mi_miembro_id() and cardinality(externos) > 0
           and creado_en > now() - interval '24 hours') >= 6 then
      raise exception 'Llegaste al máximo de reuniones con invitados externos por hoy. Intenta mañana o pídeselo a la Coordinación.';
    end if;
  end if;
end $$;
revoke all on function public.simi_validar_reunion(text, timestamptz, int, text[], text[]) from public, anon, authenticated;

notify pgrst, 'reload schema';

select 'Correcciones de seguridad aplicadas' as resultado;
