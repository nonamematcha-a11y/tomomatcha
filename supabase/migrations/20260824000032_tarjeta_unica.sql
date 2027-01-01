-- ============================================================================
-- Una sola tarjeta de sellos para todas las sucursales.
-- ----------------------------------------------------------------------------
-- Cada sucursal sigue contando sus propias ventas y publica su cuenta en un
-- registro común, `card_stamps`, que vive en la base de una de ellas. El total
-- es la suma. Se publica la cuenta completa y no «+1»: repetir el envío, o
-- mandarlo tarde porque no había conexión, da siempre el mismo resultado.
--
-- La caja nunca depende del registro para cobrar: trabaja con la copia local
-- (`customers.other_stamps`). Sólo el premio lo exige, porque ahí sí hay que
-- saber que nadie lo está usando en otra sucursal en ese momento.
--
-- Se aplica igual en todas las bases; en las que no son la del registro, las
-- tablas comunes se quedan vacías. Sólo agrega: el sistema anterior sigue
-- funcionando. Para deshacerla, volver a crear la vista de `…0030` y:
--   drop view card_totals; drop table card_stamps;
--   drop function publish_cards(text, jsonb, boolean),
--     claim_reward(text, text, integer, integer), mark_synced(jsonb);
--   drop trigger orders_touch_customer on orders;
--   drop trigger orders_touch_customer_delete on orders; drop function touch_order_customer();
--   alter table customers drop column other_stamps, drop column synced_at;
-- ============================================================================

/* ------------------------------ En cada sucursal ----------------------------- */

alter table customers
  -- Sellos que el cliente trae de las demás sucursales, según el último aviso.
  add column if not exists other_stamps integer not null default 0,
  -- El `updated_at` que ya se publicó; si no coinciden, falta publicar. Se compara
  -- por igualdad porque una venta larga puede guardar una hora anterior.
  add column if not exists synced_at timestamptz;

drop view if exists customer_stamps;
create view customer_stamps with (security_invoker = true) as
select s.customer_id, s.card_token, s.name, s.active, s.last_visit, s.updated_at,
       greatest(0, s.net + s.other_stamps) as stamps,
       -- Sin piso: canjear aquí sellos juntados en otra sucursal la deja en negativo.
       s.net,
       s.synced_at is distinct from s.updated_at as dirty
  from (
    select c.id as customer_id, c.card_token, c.name, c.active, c.last_visit, c.updated_at,
           c.synced_at, c.other_stamps,
           ((select count(*) from orders o
              where o.customer_id = c.id and o.status <> 'cancelado' and o.total - o.tip > 0)
            + coalesce((select sum(m.delta) from stamp_moves m
                left join orders o on o.id = m.order_id
               where m.customer_id = c.id
                 and (m.order_id is null or o.status <> 'cancelado')), 0)
           )::integer as net
      from customers c
  ) s;

-- Guarda lo que contestó el registro. Si el cliente cambió mientras tanto, sigue
-- pendiente de publicar. `seen` nulo: sólo se leyó, no se publicó nada.
create or replace function mark_synced(p_cards jsonb) returns void
language sql set search_path = public as $$
  update customers c
     set other_stamps = x.others,
         synced_at = case
           when x.seen = c.updated_at or (x.seen is null and c.synced_at = c.updated_at)
           then now() else c.synced_at end
    from jsonb_to_recordset(p_cards) as x(card_token text, others integer, seen timestamptz)
   where c.card_token = x.card_token
     and (x.seen is not null or c.other_stamps <> x.others);
$$;

-- Cancelar el ticket de un premio no movía al cliente (no dio puntos) y por eso
-- sus sellos devueltos no se publicaban ni llegaban al celular.
create or replace function touch_order_customer() returns trigger
language plpgsql set search_path = public as $$
begin
  update customers set updated_at = now() where id = old.customer_id;
  return null;
end $$;

drop trigger if exists orders_touch_customer on orders;
create trigger orders_touch_customer after update on orders for each row
  when (old.customer_id is not null
        and ((old.status = 'cancelado') <> (new.status = 'cancelado')
             or (old.total - old.tip > 0) <> (new.total - new.tip > 0)
             or old.customer_id is distinct from new.customer_id))
  execute function touch_order_customer();
drop trigger if exists orders_touch_customer_delete on orders;
create trigger orders_touch_customer_delete after delete on orders for each row
  when (old.customer_id is not null) execute function touch_order_customer();

/* ------------------------------ Registro común ------------------------------- */

create table if not exists card_stamps (
  card_token  text not null,
  branch      text not null,
  stamps      integer not null default 0,
  name        text,
  active      boolean not null default true,
  -- Sellos apartados mientras se cobra un premio. Caduca solo por si la
  -- sucursal se queda a medias.
  hold        integer not null default 0,
  hold_until  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (card_token, branch)
);
alter table card_stamps enable row level security;

create or replace view card_totals with (security_invoker = true) as
select card_token,
       (array_agg(name order by updated_at desc) filter (where name is not null))[1] as name,
       greatest(0, sum(stamps - case when hold_until > now() then hold else 0 end))::integer as stamps,
       bool_and(active) as active
  from card_stamps
 group by card_token;

-- Publica la cuenta de una sucursal y devuelve cómo quedó cada tarjeta.
create or replace function publish_cards(p_branch text, p_cards jsonb, p_release boolean default false)
returns table (card_token text, name text, stamps integer, active boolean, others integer)
language plpgsql set search_path = public as $$
#variable_conflict use_column
begin
  -- Un candado por tarjeta y siempre en el mismo orden, para no trabarse.
  perform pg_advisory_xact_lock(hashtextextended(t.card_token, 0))
     from (select x->>'card_token' as card_token from jsonb_array_elements(p_cards) x order by 1) t;

  insert into card_stamps as s (card_token, branch, stamps, name, active)
  select x.card_token, p_branch, x.stamps, x.name, x.active
    from jsonb_to_recordset(p_cards) as x(card_token text, stamps integer, name text, active boolean)
  on conflict (card_token, branch) do update
     set stamps = excluded.stamps,
         name = coalesce(excluded.name, s.name),
         active = excluded.active,
         hold = case when p_release then 0 else s.hold end,
         updated_at = now();

  return query
  select t.card_token, t.name, t.stamps, t.active,
         coalesce((select sum(o.stamps - case when o.hold_until > now() then o.hold else 0 end)
                     from card_stamps o
                    where o.card_token = t.card_token and o.branch <> p_branch), 0)::integer
    from card_totals t
   where t.card_token in (select x->>'card_token' from jsonb_array_elements(p_cards) x);
end $$;

-- Aparta los sellos de un premio. Si dos cajas lo piden a la vez, la segunda ve
-- los sellos ya apartados y se rechaza. Devuelve los de las demás sucursales.
create or replace function claim_reward(p_branch text, p_token text, p_stamps integer, p_goal integer)
returns integer language plpgsql set search_path = public as $$
declare
  v_total  integer;
  v_others integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_token, 0));
  insert into card_stamps (card_token, branch, stamps) values (p_token, p_branch, p_stamps)
  on conflict (card_token, branch) do update set stamps = excluded.stamps;

  select sum(stamps - case when hold_until > now() then hold else 0 end),
         coalesce(sum(stamps - case when hold_until > now() then hold else 0 end)
                  filter (where branch <> p_branch), 0)
    into v_total, v_others
    from card_stamps where card_token = p_token;
  if v_total < p_goal then
    raise exception 'Al cliente le faltan % sellos para su premio', p_goal - greatest(0, v_total);
  end if;

  update card_stamps set hold = p_goal, hold_until = now() + interval '2 minutes'
   where card_token = p_token and branch = p_branch;
  return v_others;
end $$;

revoke all on card_stamps, card_totals, customer_stamps from anon, authenticated;
grant select, insert, update, delete on card_stamps to service_role;
grant select on card_totals, customer_stamps to service_role;
revoke all on function touch_order_customer(), mark_synced(jsonb), publish_cards(text, jsonb, boolean),
  claim_reward(text, text, integer, integer) from public, anon, authenticated;
grant execute on function mark_synced(jsonb), publish_cards(text, jsonb, boolean),
  claim_reward(text, text, integer, integer) to service_role, postgres;
