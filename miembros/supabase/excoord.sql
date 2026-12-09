-- =====================================================================
-- SIMI · Coordinación General anterior (integra el Consejo Superior)
-- Rol del directorio: excoord-general. No se postula ni se vota: lo
-- asigna la administración en «Miembros, cargos y permisos».
-- Quien lo tenga queda también con el rol consejo (Consejo Superior),
-- así recibe los puntos del Consejo y puede decidir sobre ellos.
-- Se puede correr más de una vez sin problema.
-- =====================================================================
create or replace function public.excoord_a_consejo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.asignaciones (miembro_id, rol)
  values (new.miembro_id, 'consejo')
  on conflict do nothing;
  return new;
end $$;
revoke all on function public.excoord_a_consejo() from public, anon, authenticated;

drop trigger if exists asignaciones_excoord_consejo on public.asignaciones;
create trigger asignaciones_excoord_consejo
  after insert on public.asignaciones
  for each row when (new.rol = 'excoord-general')
  execute function public.excoord_a_consejo();

-- Por si alguien ya tenía el rol antes de correr este archivo
insert into public.asignaciones (miembro_id, rol)
select miembro_id, 'consejo' from public.asignaciones where rol = 'excoord-general'
on conflict do nothing;

select tgname from pg_trigger where tgname = 'asignaciones_excoord_consejo';
