-- =====================================================================
-- SIMI - correccion Consejo.sql
-- Paso 8 (después de "SIMI - horario de envio.sql").
-- Qué hace: corrige el mensaje de error de la bandeja para que diga
-- «Consejo Superior» (forma institucional). Solo reemplaza la función
-- public.actualizar_tarea con el mismo comportamiento; no toca datos,
-- tablas ni permisos. Se puede correr más de una vez sin problema.
-- Dónde: Supabase → SQL Editor → pegar todo → Run.
-- =====================================================================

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

-- Comprobación (debe devolver una fila con «true»):
select position('Consejo Superior' in pg_get_functiondef('public.actualizar_tarea(uuid,text,text)'::regprocedure)) > 0 as corregido;
