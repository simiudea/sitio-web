-- =====================================================================
-- SIMI · Paso 15 · Insertar código en las páginas (editor «Editar página»)
-- Guarda bloques de HTML, CSS y JS por página. Cualquiera los lee (la página
-- los muestra a los visitantes), pero SOLO la administración o quien tenga el
-- cargo «coord-general» los puede escribir, y únicamente con guardar_codigo().
-- Se puede correr más de una vez.
-- =====================================================================

create table if not exists public.codigo_pagina (
  pagina          text primary key check (pagina ~ '^/[A-Za-z0-9/_.-]*$'),
  bloques         jsonb not null default '[]'::jsonb check (jsonb_typeof(bloques) = 'array'),
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid
);

alter table public.codigo_pagina enable row level security;
drop policy if exists codigo_pagina_leer on public.codigo_pagina;
create policy codigo_pagina_leer on public.codigo_pagina for select using (true);
-- Sin políticas de insertar, cambiar ni borrar: nadie escribe directo en la tabla.
revoke insert, update, delete on public.codigo_pagina from anon, authenticated;
grant select on public.codigo_pagina to anon, authenticated;

create or replace function public.puede_codigo() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.es_admin(), false)
      or exists (select 1 from public.asignaciones
                  where miembro_id = public.mi_miembro_id() and rol = 'coord-general')
$$;

create or replace function public.guardar_codigo(p_pagina text, p_bloques jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.puede_codigo() then
    raise exception 'Solo la administración o la Coordinación General pueden insertar código.';
  end if;
  if p_bloques is null or jsonb_typeof(p_bloques) <> 'array' then
    raise exception 'Formato inválido: se esperaba una lista de bloques.';
  end if;
  if length(p_bloques::text) > 300000 then
    raise exception 'El código es demasiado largo (máximo 300 000 caracteres por página).';
  end if;
  insert into public.codigo_pagina (pagina, bloques, actualizado_en, actualizado_por)
  values (p_pagina, p_bloques, now(), auth.uid())
  on conflict (pagina) do update
     set bloques = excluded.bloques, actualizado_en = now(), actualizado_por = auth.uid();
  return true;
end $$;

revoke all on function public.guardar_codigo(text, jsonb) from public, anon;
grant execute on function public.guardar_codigo(text, jsonb) to authenticated;
revoke all on function public.puede_codigo() from public, anon;
grant execute on function public.puede_codigo() to authenticated;
