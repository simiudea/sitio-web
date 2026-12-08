-- =====================================================================
-- SIMI · Avisos por correo de la bandeja (enviados desde grupo.simi@udea.edu.co
-- por un Google Apps Script). Ejecutar después de "activar panel y edicion".
-- Las funciones de este archivo solo las puede usar la clave secreta del
-- proyecto (service_role), nunca un usuario de la página.
-- =====================================================================

alter table public.tareas add column if not exists notificado_en timestamptz;
alter table public.tarea_comentarios add column if not exists notificado_en timestamptz;
alter table public.tareas add column if not exists estado_notificado text;

-- Lo que ya existía no se envía (evita una avalancha de correos al activar)
update public.tareas set notificado_en = coalesce(notificado_en, now()), estado_notificado = coalesce(estado_notificado, estado);
update public.tarea_comentarios set notificado_en = coalesce(notificado_en, now());

-- Correos de quienes reciben un destino (sin el autor)
create or replace function public.correos_destino(p_destino text, p_excluir uuid)
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct lower(m.correo::text)), '{}')
    from public.miembros m
   where m.correo is not null
     and m.id is distinct from p_excluir
     and (
          (p_destino = 'todos' and m.tipo <> 'invitado')
       or p_destino = 'miembro:' || m.id::text
       or exists (select 1 from public.asignaciones a where a.miembro_id = m.id and (
               (p_destino like 'rol:%' and a.rol = substr(p_destino, 5))
            or (p_destino = 'grupo:oficinas' and a.rol like 'of-%')
            or (p_destino = 'grupo:comites' and a.rol ~ '^(academico|investigacion|redes)-')
            or (p_destino = 'grupo:dep-transparencia' and a.rol in ('of-informes', 'of-tesoreria', 'of-relaciones-externas'))
            or (p_destino = 'grupo:dep-crecimiento' and a.rol in ('of-permanencia', 'of-gestion-documental', 'of-asuntos-comites'))
            or (p_destino like 'comite:%' and a.rol like substr(p_destino, 8) || '-%')))
     )
$$;

-- Todo lo que falta avisar: tareas nuevas, comentarios nuevos y cambios de estado
create or replace function public.correo_pendientes()
returns table (clase text, ref uuid, tarea_id uuid, tipo text, titulo text, descripcion text, destino text,
               prioridad text, fecha_limite date, estado text, resolucion text, autor text, texto text, correos text[])
language sql stable security definer set search_path = public as $$
  -- 1. tareas nuevas -> destinatarios
  select 'nueva', t.id, t.id, t.tipo, t.titulo, t.descripcion, t.destino, t.prioridad, t.fecha_limite, t.estado, t.resolucion,
         m.nombre, null::text, public.correos_destino(t.destino, t.creado_por)
    from public.tareas t left join public.miembros m on m.id = t.creado_por
   where t.notificado_en is null
  union all
  -- 2. comentarios nuevos -> autor de la tarea y destinatarios (menos quien comenta)
  select 'comentario', c.id, t.id, t.tipo, t.titulo, null, t.destino, t.prioridad, t.fecha_limite, t.estado, null,
         mc.nombre, c.texto,
         array(select distinct x from unnest(public.correos_destino(t.destino, c.autor) ||
               coalesce((select array[lower(ma.correo::text)] from public.miembros ma where ma.id = t.creado_por and ma.id is distinct from c.autor and ma.correo is not null), '{}')) x)
    from public.tarea_comentarios c
    join public.tareas t on t.id = c.tarea_id
    left join public.miembros mc on mc.id = c.autor
   where c.notificado_en is null and t.notificado_en is not null
  union all
  -- 3. cambio de estado -> autor de la tarea
  select 'estado', t.id, t.id, t.tipo, t.titulo, null, t.destino, t.prioridad, t.fecha_limite, t.estado, t.resolucion,
         m.nombre, null,
         coalesce((select array[lower(ma.correo::text)] from public.miembros ma where ma.id = t.creado_por and ma.correo is not null), '{}')
    from public.tareas t left join public.miembros m on m.id = t.creado_por
   where t.notificado_en is not null and t.estado is distinct from t.estado_notificado and t.estado <> 'archivada'
$$;

create or replace function public.correo_marcar(p_clase text, p_refs uuid[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_clase = 'nueva' then
    update public.tareas set notificado_en = now(), estado_notificado = estado where id = any(p_refs);
  elsif p_clase = 'comentario' then
    update public.tarea_comentarios set notificado_en = now() where id = any(p_refs);
  elsif p_clase = 'estado' then
    update public.tareas set estado_notificado = estado where id = any(p_refs);
  end if;
end $$;

-- Al archivar no se avisa; se deja al día para que no quede pendiente
create or replace function public.simi_tareas_archivo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.estado = 'archivada' then new.estado_notificado := 'archivada'; end if;
  return new;
end $$;
drop trigger if exists simi_tareas_archivo on public.tareas;
create trigger simi_tareas_archivo before update on public.tareas
  for each row execute function public.simi_tareas_archivo();

-- Solo la clave secreta del proyecto puede usar estas funciones
revoke execute on function public.correos_destino(text, uuid), public.correo_pendientes(), public.correo_marcar(text, uuid[]),
  public.simi_tareas_archivo() from public, anon, authenticated;
grant execute on function public.correos_destino(text, uuid), public.correo_pendientes(), public.correo_marcar(text, uuid[]) to service_role;
