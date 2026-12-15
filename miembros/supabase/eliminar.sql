-- =====================================================================
-- SIMI · Eliminar miembros desde «Miembros, cargos y permisos».
-- Ejecutar después de "reenvios de correo" (paso 17). Se puede repetir.
--
-- Borra la fila de «miembros»; la base quita en cascada sus cargos,
-- categorías, permisos, firmas, accesos a buzones y postulaciones, y deja
-- en blanco el autor de lo que creó (tareas, cartas, reuniones). También
-- borra su cuenta de acceso (auth.users), para que, si algún día se vuelve
-- a agregar con el mismo correo, pueda activarla de nuevo con su cédula.
--
-- Protecciones:
--   · Requiere el permiso «miembros» (o ser administrador).
--   · Nadie se elimina a sí mismo y nadie elimina a un administrador.
--   · A quien tiene permisos solo lo elimina un administrador.
--   · No se elimina a quien votó o es candidato con la votación abierta,
--     ni a un candidato con votos cuando la elección ya se cerró
--     (cambiaría los resultados).
-- =====================================================================

create or replace function public.admin_eliminar_miembro(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  m        public.miembros;
  v_estado text := (select eleccion_estado from public.config limit 1);
  v_cuenta boolean := false;
begin
  if not public.tiene_permiso('miembros') then
    raise exception 'No tienes permiso para gestionar miembros.';
  end if;
  select * into m from public.miembros where id = p_id for update;
  if m.id is null then
    raise exception 'Ese miembro ya no existe.';
  end if;
  if m.user_id is not null and m.user_id = auth.uid() then
    raise exception 'No puedes eliminarte a ti mismo.';
  end if;
  if m.es_admin then
    raise exception 'No se puede eliminar a un administrador. Primero quítale ese rol en Supabase.';
  end if;
  if coalesce(array_length(m.permisos, 1), 0) > 0 and not public.es_admin() then
    raise exception 'Este miembro tiene permisos: solo un administrador puede eliminarlo.';
  end if;
  if v_estado = 'abierta' and (exists (select 1 from public.votantes where miembro_id = m.id)
                               or exists (select 1 from public.postulaciones where miembro_id = m.id)) then
    raise exception 'La votación está abierta y este miembro ya votó o es candidato. Elimínalo cuando cierre la elección.';
  end if;
  if v_estado = 'cerrada' and exists (select 1 from public.postulaciones p join public.votos v on v.postulacion_id = p.id
                                       where p.miembro_id = m.id) then
    raise exception 'Este miembro recibió votos en la elección cerrada: eliminarlo cambiaría los resultados.';
  end if;

  delete from public.miembros where id = m.id;

  -- La cuenta de acceso. Si la base no lo permitiera, el miembro igual queda eliminado.
  if m.user_id is not null then
    begin
      delete from auth.users where id = m.user_id;
      v_cuenta := found;
    exception when others then
      v_cuenta := false;
    end;
  end if;

  return jsonb_build_object('nombre', m.nombre, 'tenia_cuenta', m.user_id is not null, 'cuenta_borrada', v_cuenta);
end $$;

revoke all on function public.admin_eliminar_miembro(uuid) from public, anon;
grant execute on function public.admin_eliminar_miembro(uuid) to authenticated;
