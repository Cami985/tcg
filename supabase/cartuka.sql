-- Rediseño «Cartuka»: lo que pagó cada usuario, sus productos sellados y su foto de perfil.
-- (pegar entero en Supabase → SQL Editor → Run; se puede ejecutar más de una vez)
--
-- Solo AÑADE tres tablas nuevas. No borra ni cambia ninguna carta, precio, perfil ni cuenta.
-- Ejecútalo después de schema.sql, privacidad.sql, validacion.sql y limites.sql.
--   * compras:  lo que se pagó por cada carta. Solo lo ve su dueño, aunque la colección sea pública.
--   * sellados: productos sellados que tiene cada usuario. Solo los ve su dueño.
--   * avatares: foto de perfil. La ve su dueño y, si la colección es pública, quien la pide por su nombre exacto.
begin;

create table if not exists public.compras (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  card_id text not null,
  coll text not null generated always as ('cards') stored,
  paid numeric(12,2) not null check (paid >= 0 and paid <= 1000000),
  primary key (user_id, card_id),
  -- Only for a card that exists; when the card is deleted, its row goes too
  foreign key (user_id, coll, card_id) references public.docs (user_id, coll, id) on delete cascade
);

create table if not exists public.sellados (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  producto integer not null check (producto > 0),           -- Cardmarket product id
  qty smallint not null check (qty between 1 and 999),
  primary key (user_id, producto)
);

create table if not exists public.avatares (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  foto text not null check (length(foto) <= 90000 and foto ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$')
);

-- Máximo 5.000 productos sellados distintos por usuario (la base de datos gratuita es pequeña)
create or replace function public.check_sellados_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('service_role', 'postgres')
     or exists (select 1 from public.sellados s where s.user_id = new.user_id and s.producto = new.producto) then
    return new;
  end if;
  if (select count(*) from public.sellados s where s.user_id = new.user_id) >= 5000 then
    raise exception 'Has llegado al límite de 5.000 productos sellados';
  end if;
  return new;
end
$$;
drop trigger if exists check_sellados_limit on public.sellados;
create trigger check_sellados_limit before insert on public.sellados
  for each row execute function public.check_sellados_limit();

alter table public.compras enable row level security;
alter table public.sellados enable row level security;
alter table public.avatares enable row level security;

drop policy if exists "solo mis compras" on public.compras;
create policy "solo mis compras" on public.compras for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "solo mis sellados" on public.sellados;
create policy "solo mis sellados" on public.sellados for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "mi foto" on public.avatares;
create policy "mi foto" on public.avatares for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "foto de la coleccion publica pedida" on public.avatares;
create policy "foto de la coleccion publica pedida" on public.avatares for select to anon, authenticated
  using (user_id = (select public.requested_owner()));

revoke all on public.compras, public.sellados, public.avatares from anon, authenticated;
grant select, insert, update, delete on public.compras, public.sellados, public.avatares to authenticated;
grant select on public.avatares to anon;
grant all on public.compras, public.sellados, public.avatares to service_role;

commit;

-- Al terminar debe salir una fila con tres «true»
select to_regclass('public.compras') is not null as compras,
       to_regclass('public.sellados') is not null as sellados,
       to_regclass('public.avatares') is not null as avatares;
