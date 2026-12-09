-- =====================================================================
-- SIMI · Oficina de Perlas Clínicas (depende del Comité Académico)
-- Agrega el cargo al catálogo para que se pueda postular y designar.
-- Es una oficina: no se vota, se designa entre los postulados.
-- Se puede correr más de una vez sin problema.
-- =====================================================================
insert into public.cargos (id, grupo, nombre, cupos, orden, se_vota)
values ('of-perlas-clinicas', 'Oficinas', 'Oficina de Perlas Clínicas', 1, 125, false)
on conflict (id) do update set grupo = excluded.grupo, nombre = excluded.nombre,
                               cupos = excluded.cupos, orden = excluded.orden, se_vota = excluded.se_vota;

select id, nombre, se_vota from public.cargos where id = 'of-perlas-clinicas';
