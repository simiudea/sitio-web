-- =====================================================================
-- SIMI · Textos editables del sitio y designación de oficinas (simiudea.com)
-- Ejecutar una vez en Supabase > SQL Editor, después de schema.sql.
-- Todos pueden leer los textos; solo la coordinación (es_admin) los cambia.
-- Cada cambio queda en un historial para poder recuperar versiones.
-- =====================================================================

create table if not exists public.textos (
  pagina          text not null,                 -- p. ej. "/" o "/ckm/"
  clave           text not null,                 -- ubicación del texto en la página
  html            text not null check (char_length(html) <= 20000),
  orig_hash       text not null,                 -- huella del texto original
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid,
  primary key (pagina, clave)
);

create table if not exists public.textos_historial (
  id            bigserial primary key,
  pagina        text not null,
  clave         text not null,
  html_anterior text,
  html_nuevo    text,
  cambiado_en   timestamptz not null default now(),
  cambiado_por  uuid
);

create or replace function public.simi_textos_sello() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.actualizado_en := now();
  new.actualizado_por := auth.uid();
  return new;
end $$;

create or replace function public.simi_textos_historial() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    insert into public.textos_historial (pagina, clave, html_anterior, html_nuevo, cambiado_por)
    values (old.pagina, old.clave, old.html, null, auth.uid());
    return old;
  end if;
  insert into public.textos_historial (pagina, clave, html_anterior, html_nuevo, cambiado_por)
  values (new.pagina, new.clave, case when tg_op = 'UPDATE' then old.html end, new.html, auth.uid());
  return new;
end $$;

drop trigger if exists simi_textos_sello on public.textos;
create trigger simi_textos_sello before insert or update on public.textos
  for each row execute function public.simi_textos_sello();
drop trigger if exists simi_textos_historial on public.textos;
create trigger simi_textos_historial after insert or update or delete on public.textos
  for each row execute function public.simi_textos_historial();

alter table public.textos enable row level security;
alter table public.textos_historial enable row level security;   -- sin políticas: solo desde el SQL Editor

revoke all on public.textos, public.textos_historial from anon, authenticated;
grant select on public.textos to anon, authenticated;
grant insert, update, delete on public.textos to authenticated;

drop policy if exists textos_leer on public.textos;
create policy textos_leer on public.textos for select to anon, authenticated using (true);
drop policy if exists textos_crear on public.textos;
create policy textos_crear on public.textos for insert to authenticated with check (public.es_admin());
drop policy if exists textos_cambiar on public.textos;
create policy textos_cambiar on public.textos for update to authenticated using (public.es_admin()) with check (public.es_admin());
drop policy if exists textos_borrar on public.textos;
create policy textos_borrar on public.textos for delete to authenticated using (public.es_admin());

-- Nombre del Comité de Redes en la base (ahora Comité de Comunicaciones)
update public.cargos set grupo = 'Comité de Comunicaciones' where grupo = 'Comité de Redes';

-- ---------------------------------------------------------------------
-- Oficinas: no se votan, se designan entre los postulados
-- ---------------------------------------------------------------------
alter table public.cargos add column if not exists se_vota boolean not null default true;
update public.cargos set se_vota = false where id like 'of-%';
alter table public.postulaciones add column if not exists designado boolean not null default false;

drop function if exists public.listar_postulaciones();
create function public.listar_postulaciones()
returns table (id uuid, cargo_id text, nombre text, motivacion text, es_mia boolean, creado_en timestamptz, designado boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.cargo_id, m.nombre, p.motivacion, m.user_id = auth.uid(), p.creado_en, p.designado
    from public.postulaciones p
    join public.miembros m on m.id = p.miembro_id
   where public.es_miembro()
   order by p.creado_en
$$;

create or replace function public.admin_designar(p_cargo text, p_postulacion uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.es_admin() then
    raise exception 'Solo la coordinación general puede designar.';
  end if;
  if (select se_vota from public.cargos where id = p_cargo) is distinct from false then
    raise exception 'Este cargo se elige por votación, no se designa.';
  end if;
  update public.postulaciones set designado = false where cargo_id = p_cargo;
  if p_postulacion is not null then
    update public.postulaciones set designado = true where id = p_postulacion and cargo_id = p_cargo;
    if not found then
      raise exception 'Esa postulación no corresponde a este cargo.';
    end if;
  end if;
end $$;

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
  if not c.se_vota then
    raise exception 'Este cargo no se vota: se designa.';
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

revoke execute on function public.listar_postulaciones(), public.admin_designar(text, uuid), public.votar(text, uuid[]) from public, anon;
grant execute on function public.listar_postulaciones(), public.admin_designar(text, uuid), public.votar(text, uuid[]) to authenticated;

-- Para recuperar una versión anterior (ejemplo):
-- select * from public.textos_historial order by cambiado_en desc limit 50;
