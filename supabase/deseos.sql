-- Lista de deseos: las cartas que cada usuario busca, el precio que quiere pagar y el seguimiento de su precio.
-- (pegar entero en Supabase → SQL Editor → Run; se puede ejecutar más de una vez)
--
-- Solo AÑADE una tabla. No borra ni cambia ninguna carta, precio, perfil ni cuenta. Ejecútalo después de cartuka.sql.
--   * Cada usuario ve y cambia solo su lista, aunque su colección sea pública. Un visitante no puede verla.
--   * El usuario escribe la carta (id, data) y su precio objetivo (target). El precio y su historial (price) solo los
--     escribe la tarea automática de precios, con la clave secreta.
begin;

create table if not exists public.deseos (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null check (length(id) between 3 and 80),     -- "<set>|<número>" del catálogo
  data jsonb not null,                                      -- name, setId, setName, number, lang, game, cmId
  target numeric(10,2) check (target > 0 and target <= 1000000),
  price jsonb,                                              -- como un documento «prices» de docs, sin imagen
  added timestamptz not null default now(),
  primary key (user_id, id)
);

-- Las mismas reglas que validacion.sql pone a las cartas (con coalesce: un dato que falta tampoco vale)
alter table public.deseos drop constraint if exists deseos_data_ok;
alter table public.deseos add constraint deseos_data_ok check (
  jsonb_typeof(data) = 'object' and length(data::text) <= 1000
  and length(coalesce(data->>'name', '')) between 1 and 120
  and length(coalesce(data->>'setName', '')) <= 120
  and length(coalesce(data->>'number', '')) <= 40
  and coalesce(data->>'setId', '') ~ '^[a-z0-9.-]{1,20}$'
  and starts_with(id, coalesce(data->>'setId', '') || '|')
  and coalesce(data->>'game', '') in ('pk', 'rb', 'db')
  and coalesce(data->>'lang', '') in ('Español','Inglés','Japonés','Francés','Alemán','Italiano','Portugués','Coreano','Chino')
  and coalesce(data->>'cmId', '') ~ '^[0-9]{0,12}$'
);

-- Máximo 500 cartas por usuario: cada una se consulta a diario y la base de datos gratuita es pequeña
create or replace function public.check_deseos_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('service_role', 'postgres') then
    return new;
  end if;
  if (select count(*) from public.deseos d where d.user_id = new.user_id) >= 500 then
    raise exception 'Has llegado al límite de 500 cartas en tu lista de deseos';
  end if;
  return new;
end
$$;
drop trigger if exists check_deseos_limit on public.deseos;
create trigger check_deseos_limit before insert on public.deseos
  for each row execute function public.check_deseos_limit();

alter table public.deseos enable row level security;
drop policy if exists "solo mis deseos" on public.deseos;
create policy "solo mis deseos" on public.deseos for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.deseos from anon, authenticated;
grant select, delete on public.deseos to authenticated;
grant insert (id, data, target), update (target) on public.deseos to authenticated;
grant all on public.deseos to service_role;

commit;

-- Al terminar debe salir una fila con «true»
select to_regclass('public.deseos') is not null as deseos;
