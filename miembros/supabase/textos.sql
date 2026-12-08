-- =====================================================================
-- SIMI · Textos editables del sitio (simiudea.com)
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

-- Para recuperar una versión anterior (ejemplo):
-- select * from public.textos_historial order by cambiado_en desc limit 50;
