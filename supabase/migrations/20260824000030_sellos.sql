-- ============================================================================
-- Tarjeta de sellos: uno por compra, y al juntar los que pide el programa el
-- siguiente producto es gratis.
-- ----------------------------------------------------------------------------
-- Los sellos NO se guardan: se cuentan. Son las compras vigentes del cliente
-- más los movimientos de `stamp_moves` (canjes y cortesías). Por eso
-- `create_order`, `cancel_order`, `delete_order` y `delete_order_item` quedan
-- intactas, y cancelar o borrar un ticket corrige los sellos sin que nadie
-- tenga que acordarse de restarlos.
--
-- Sólo agrega objetos: el sistema anterior sigue funcionando igual con esto
-- aplicado. Para deshacerla:
--   drop function redeem_stamp_reward(jsonb, integer, uuid);
--   drop view customer_stamps; drop table apple_devices, stamp_moves;
--   drop function touch_stamp_customer();
-- ============================================================================

create table if not exists stamp_moves (
  id          uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers (id) on delete cascade,
  delta       integer not null check (delta <> 0),
  reason      text not null default '',
  -- El ticket del premio: si se borra, el canje se borra con él.
  order_id    uuid references orders (id) on delete cascade,
  staff_id    uuid references staff (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists stamp_moves_customer_idx on stamp_moves (customer_id);
alter table stamp_moves enable row level security;

-- iPhone que guardaron una tarjeta: a ellos se les avisa cuando cambia.
-- `card_token` no apunta a `customers` porque la tarjeta se guarda antes de la
-- primera compra, que es cuando nace el cliente.
create table if not exists apple_devices (
  device_id   text not null,
  card_token  text not null,
  push_token  text not null,
  created_at  timestamptz not null default now(),
  primary key (device_id, card_token)
);
create index if not exists apple_devices_card_idx on apple_devices (card_token);
alter table apple_devices enable row level security;

-- La sincronización con el celular busca clientes por `updated_at`.
create or replace function touch_stamp_customer() returns trigger
language plpgsql set search_path = public as $$
begin
  update customers set updated_at = now()
   where id = case when tg_op = 'DELETE' then old.customer_id else new.customer_id end;
  return null;
end $$;

drop trigger if exists stamp_moves_touch on stamp_moves;
create trigger stamp_moves_touch after insert or delete on stamp_moves
  for each row execute function touch_stamp_customer();

-- Un ticket en $0 (el del premio) no da sello. La propina no cuenta como compra.
create or replace view customer_stamps with (security_invoker = true) as
select c.id as customer_id, c.card_token, c.name, c.active, c.last_visit, c.updated_at,
       greatest(0,
         (select count(*) from orders o
           where o.customer_id = c.id and o.status <> 'cancelado' and o.total - o.tip > 0)
         + coalesce((select sum(m.delta) from stamp_moves m
             left join orders o on o.id = m.order_id
            where m.customer_id = c.id
              and (m.order_id is null or o.status <> 'cancelado')), 0)
       )::integer as stamps
  from customers c;

-- Canje: el ticket gratis y el descuento de sellos ocurren juntos o no ocurren.
-- El ticket lo hace `create_order` de siempre, así que descuenta inventario y
-- sale en la comanda como cualquier otro.
create or replace function redeem_stamp_reward(payload jsonb, p_goal integer, p_staff_id uuid)
returns uuid language plpgsql set search_path = public as $$
declare
  v_customer uuid := nullif(payload->>'customerId', '')::uuid;
  v_stamps   integer;
  v_order_id uuid;
begin
  -- Mismo orden de candados que `create_order`: primero settings.
  perform 1 from settings where id = 1 and flag_lealtad for update;
  if not found then
    raise exception 'El programa de lealtad está apagado';
  end if;
  perform 1 from customers where id = v_customer and active for update;
  if not found then
    raise exception 'El cliente no existe';
  end if;
  if jsonb_array_length(coalesce(payload->'lines', '[]'::jsonb)) <> 1
     or (payload->'lines'->0->>'qty')::integer <> 1 then
    raise exception 'El premio es un solo producto: cóbralo en un ticket aparte';
  end if;

  select stamps into v_stamps from customer_stamps where customer_id = v_customer;
  if v_stamps < p_goal then
    raise exception 'Al cliente le faltan % sellos para su premio', p_goal - v_stamps;
  end if;

  v_order_id := create_order(
    payload || jsonb_build_object(
      'discountPct', 100, 'discountLabel', 'Premio de lealtad', 'tip', 0,
      'payment', 'efectivo', 'cashReceived', null, 'cardAmount', null),
    p_staff_id);
  insert into stamp_moves (customer_id, delta, reason, order_id, staff_id)
  values (v_customer, -p_goal, 'Premio canjeado', v_order_id, p_staff_id);
  return v_order_id;
end $$;

revoke all on stamp_moves, apple_devices, customer_stamps from anon, authenticated;
grant select, insert, update, delete on stamp_moves, apple_devices to service_role;
grant select on customer_stamps to service_role;
revoke all on function touch_stamp_customer() from public, anon, authenticated;
revoke all on function redeem_stamp_reward(jsonb, integer, uuid) from public, anon, authenticated;
grant execute on function redeem_stamp_reward(jsonb, integer, uuid) to service_role, postgres;
