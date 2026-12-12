/* =============================================================================
 * Pago dividido: parte en efectivo y parte con tarjeta
 * -----------------------------------------------------------------------------
 * Llegan clientes que pagan una parte con tarjeta y el resto en efectivo, y
 * cuentas que se dividen entre varias personas que pagan cada quien a su
 * manera. Un ticket tenía un solo método, así que el corte descuadraba.
 *
 * Ahora el método puede ser «mixto» y el ticket guarda cuánto fue con tarjeta
 * (`card_amount`); el efectivo es el resto. Dos funciones dicen cuánto de cada
 * ticket entró al cajón y cuánto a la terminal, y todo lo que suma por método
 * (corte, cambio de turno, histórico) usa esas dos funciones en vez de mirar
 * sólo `payment`. Así un ticket mixto cuenta en las dos columnas sin
 * duplicarse.
 *
 * La propina de un ticket mixto se reparte en proporción para saber cuánta
 * quedó en el cajón. Si se quitan productos y el total baja de lo que se pagó
 * con tarjeta, la parte con tarjeta se recorta al total.
 *
 * El valor nuevo del enum se compara como texto: Postgres no deja usar un valor
 * de enum en la misma transacción en que se agrega.
 * ===========================================================================*/

alter type payment_method add value if not exists 'mixto';

alter table orders
  add column if not exists card_amount numeric(12,2)
    check (card_amount is null or card_amount >= 0);

create or replace function order_cash_part(p_payment payment_method, p_total numeric, p_card numeric)
returns numeric
language sql
stable
set search_path = public, pg_temp
as $$
  select case p_payment::text
           when 'efectivo' then p_total
           when 'mixto' then greatest(p_total - coalesce(p_card, 0), 0)
           else 0
         end;
$$;

create or replace function order_card_part(p_payment payment_method, p_total numeric, p_card numeric)
returns numeric
language sql
stable
set search_path = public, pg_temp
as $$
  select case p_payment::text
           when 'efectivo' then 0
           when 'mixto' then least(coalesce(p_card, 0), p_total)
           else p_total
         end;
$$;

create or replace function create_order(payload jsonb, p_staff_id uuid default null)
returns uuid
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_settings      settings%rowtype;
  v_line          jsonb;
  v_product       products%rowtype;
  v_milk          milk_options%rowtype;
  v_extra         extras%rowtype;
  v_extra_id      uuid;
  v_extras_json   jsonb;
  v_extras_price  numeric(12,2);
  v_mods          jsonb;
  v_qty           integer;
  v_unit_price    numeric(12,2);
  v_mods_price    numeric(12,2);
  v_subtotal      numeric(12,2) := 0;
  v_discount      numeric(5,2);
  v_consumo       numeric(12,2);
  v_tip           numeric(12,2);
  v_total         numeric(12,2);
  v_folio         integer;
  v_order_id      uuid;
  v_customer      customers%rowtype;
  v_points        integer := null;
  v_line_no       integer := 0;
  v_payment       payment_method;
  v_service       service_mode;
  v_staff_name    text;
  v_usage         jsonb := '{}'::jsonb;
  v_key           text;
  v_ing           ingredients%rowtype;
  v_new_stock     numeric(12,3);
  v_recipe        record;
  v_target        uuid;
  v_card          numeric(12,2);
begin
  select * into v_settings from settings where id = 1 for update;
  if not found then
    raise exception 'La configuración del negocio no existe';
  end if;

  if jsonb_array_length(coalesce(payload->'lines', '[]'::jsonb)) = 0 then
    raise exception 'El ticket está vacío';
  end if;

  if exists (select 1 from cash_closes where date_key = business_day()) then
    raise exception 'El corte de caja de hoy ya está cerrado';
  end if;

  v_payment := coalesce((payload->>'payment')::payment_method, 'efectivo');
  if v_payment = 'mercadopago' and not v_settings.flag_mercadopago then
    raise exception 'Mercado Pago está desactivado en Ajustes';
  end if;

  v_service := coalesce((payload->>'serviceMode')::service_mode, 'llevar');
  v_discount := greatest(0, least(100, coalesce((payload->>'discountPct')::numeric, 0)));

  select full_name into v_staff_name from staff where id = p_staff_id;

  update settings
     set next_folio = next_folio + 1
   where id = 1
  returning next_folio - 1 into v_folio;

  insert into orders (
    folio, subtotal, discount_pct, discount_label, tip, total, payment, status,
    service_mode, cash_received, created_by, created_by_name
  ) values (
    v_folio, 0, v_discount, nullif(payload->>'discountLabel', ''), 0, 0, v_payment, 'nuevo',
    v_service, (payload->>'cashReceived')::numeric, p_staff_id, v_staff_name
  ) returning id into v_order_id;

  for v_line in select * from jsonb_array_elements(payload->'lines') loop
    select * into v_product from products where id = (v_line->>'productId')::uuid;
    if not found then
      raise exception 'Producto no encontrado en el ticket';
    end if;
    if not v_product.active then
      raise exception 'El producto "%" ya no está en el menú', v_product.name;
    end if;

    v_qty := greatest(1, coalesce((v_line->>'qty')::integer, 1));
    v_unit_price := v_product.price;
    v_mods_price := 0;
    v_extras_json := '[]'::jsonb;
    v_extras_price := 0;
    v_milk := null;

    if v_product.mod_milk and nullif(v_line->>'milkId', '') is not null then
      select * into v_milk from milk_options where id = (v_line->>'milkId')::uuid and available;
      if found then
        v_mods_price := v_mods_price + v_milk.surcharge;
      else
        v_milk := null;
      end if;
    end if;

    if v_product.mod_extras then
      for v_extra_id in
        select (value #>> '{}')::uuid from jsonb_array_elements(coalesce(v_line->'extraIds', '[]'::jsonb))
      loop
        select * into v_extra from extras where id = v_extra_id and available;
        if found then
          v_extras_price := v_extras_price + v_extra.price;
          v_extras_json := v_extras_json || jsonb_build_object(
            'id', v_extra.id, 'name', v_extra.name, 'price', v_extra.price
          );
        end if;
      end loop;
      v_mods_price := v_mods_price + v_extras_price;
    end if;

    v_mods := jsonb_strip_nulls(jsonb_build_object(
      'milkId',      v_milk.id,
      'milkName',    v_milk.name,
      'sweetness',   case when v_product.mod_sweetness then (v_line->>'sweetness')::integer end,
      'temperature', case when v_product.mod_temperature then nullif(v_line->>'temperature', '') end,
      'notes',       nullif(trim(coalesce(v_line->>'notes', '')), '')
    )) || jsonb_build_object(
      'extraIds', (select coalesce(jsonb_agg(e->'id'), '[]'::jsonb) from jsonb_array_elements(v_extras_json) e),
      'extras',   v_extras_json
    );

    insert into order_items (
      order_id, product_id, name, emoji, image_key, qty, unit_price, mods_price, modifiers, line_no
    ) values (
      v_order_id, v_product.id, v_product.name, v_product.emoji, v_product.image_key,
      v_qty, v_unit_price, v_mods_price, v_mods, v_line_no
    );
    v_line_no := v_line_no + 1;
    v_subtotal := v_subtotal + (v_unit_price + v_mods_price) * v_qty;

    if v_settings.flag_inventario then
      for v_recipe in
        select pri.ingredient_id,
               pri.is_milk,
               pri.qty,
               coalesce(ing.is_packaging, false) as is_packaging
          from product_recipe_items pri
          left join ingredients ing on ing.id = pri.ingredient_id
         where pri.product_id = v_product.id
           and (pri.temperature is null
                or v_mods->>'temperature' is null
                or pri.temperature = v_mods->>'temperature')
      loop
        continue when v_service = 'aqui' and v_recipe.is_packaging;

        v_target := case when v_recipe.is_milk then v_milk.ingredient_id else v_recipe.ingredient_id end;
        if v_target is not null then
          v_key := v_target::text;
          v_usage := jsonb_set(
            v_usage, array[v_key],
            to_jsonb(coalesce((v_usage->>v_key)::numeric, 0) + v_recipe.qty * v_qty)
          );
        end if;
      end loop;

      for v_recipe in
        select eri.ingredient_id,
               eri.qty,
               coalesce(ing.is_packaging, false) as is_packaging
          from extra_recipe_items eri
          left join ingredients ing on ing.id = eri.ingredient_id
         where eri.extra_id in (
           select (e->>'id')::uuid from jsonb_array_elements(v_extras_json) e
         )
      loop
        continue when v_service = 'aqui' and v_recipe.is_packaging;

        v_key := v_recipe.ingredient_id::text;
        v_usage := jsonb_set(
          v_usage, array[v_key],
          to_jsonb(coalesce((v_usage->>v_key)::numeric, 0) + v_recipe.qty * v_qty)
        );
      end loop;
    end if;
  end loop;

  v_consumo := round(v_subtotal * (1 - v_discount / 100), 2);

  v_tip := round(greatest(0, coalesce((payload->>'tip')::numeric, 0)), 2);
  if v_tip > v_consumo then
    raise exception 'La propina no puede ser mayor que el consumo';
  end if;

  v_total := round(v_consumo + v_tip, 2);

  if v_payment::text = 'mixto' then
    v_card := round(coalesce(nullif(payload->>'cardAmount', '')::numeric, 0), 2);
    if v_card <= 0 or v_card >= v_total then
      raise exception 'En un pago dividido la parte con tarjeta debe ser mayor a cero y menor que el total';
    end if;
  end if;

  if v_settings.flag_lealtad and nullif(payload->>'customerId', '') is not null then
    select * into v_customer from customers where id = (payload->>'customerId')::uuid for update;
    if found then
      v_points := round(v_total * v_settings.points_per_currency)::integer;
      update customers
         set points = points + v_points,
             visits = visits + 1,
             last_visit = now()
       where id = v_customer.id
      returning points into v_customer.points;

      insert into loyalty_transactions (customer_id, points, balance_after, reason, order_id, staff_id)
      values (v_customer.id, v_points, v_customer.points, 'Compra #' || v_folio, v_order_id, p_staff_id);
    else
      v_customer := null;
    end if;
  end if;

  update orders
     set subtotal = v_subtotal,
         tip = v_tip,
         total = v_total,
         card_amount = v_card,
         customer_id = v_customer.id,
         customer_name = v_customer.name,
         points_earned = v_points
   where id = v_order_id;

  for v_key in select jsonb_object_keys(v_usage) loop
    update ingredients
       set stock = round(stock - (v_usage->>v_key)::numeric, 3)
     where id = v_key::uuid
    returning * into v_ing;

    if found then
      v_new_stock := v_ing.stock;
      insert into inventory_movements (ingredient_id, delta, stock_after, reason, order_id, staff_id)
      values (v_ing.id, -(v_usage->>v_key)::numeric, v_new_stock, 'venta', v_order_id, p_staff_id);
    end if;
  end loop;

  return v_order_id;
end;
$$;


create or replace function delete_order_item(p_item_id uuid, p_staff_id uuid default null)
returns uuid
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_item      order_items%rowtype;
  v_order     orders%rowtype;
  v_settings  settings%rowtype;
  v_left      integer;
  v_milk_ing  uuid;
  v_usage     jsonb := '{}'::jsonb;
  v_net       jsonb;
  v_key       text;
  v_qty       numeric;
  v_recipe    record;
  v_target    uuid;
  v_stock     numeric(12,3);
  v_subtotal  numeric(12,2);
  v_consumo   numeric(12,2);
  v_tip       numeric(12,2);
  v_total     numeric(12,2);
  v_points    integer;
  v_delta     integer;
  v_balance   integer;
begin
  select * into v_item from order_items where id = p_item_id;
  if not found then
    raise exception 'El renglón no existe';
  end if;

  select * into v_order from orders where id = v_item.order_id for update;
  if not found then
    raise exception 'El ticket no existe';
  end if;

  if exists (select 1 from cash_closes where date_key = business_day(v_order.created_at)) then
    raise exception 'El corte del día de este ticket ya se cerró; cambiarlo descuadraría la caja';
  end if;

  select count(*) into v_left from order_items where order_id = v_order.id;
  if v_left <= 1 then
    raise exception 'Es el único producto del ticket; borra el ticket completo';
  end if;

  select * into v_settings from settings where id = 1;

  
  select coalesce(jsonb_object_agg(ingredient_id::text, qty), '{}'::jsonb)
    into v_net
    from order_net_usage(v_order.id);

  if v_net <> '{}'::jsonb then
    if nullif(v_item.modifiers->>'milkId', '') is not null then
      select ingredient_id into v_milk_ing
        from milk_options
       where id = (v_item.modifiers->>'milkId')::uuid;
    end if;

    for v_recipe in
      select pri.ingredient_id,
             pri.is_milk,
             pri.qty,
             coalesce(ing.is_packaging, false) as is_packaging
        from product_recipe_items pri
        left join ingredients ing on ing.id = pri.ingredient_id
       where pri.product_id = v_item.product_id
         and (pri.temperature is null
              or v_item.modifiers->>'temperature' is null
              or pri.temperature = v_item.modifiers->>'temperature')
    loop
      continue when v_order.service_mode = 'aqui' and v_recipe.is_packaging;

      v_target := case when v_recipe.is_milk then v_milk_ing else v_recipe.ingredient_id end;
      if v_target is not null then
        v_key := v_target::text;
        v_usage := jsonb_set(
          v_usage, array[v_key],
          to_jsonb(coalesce((v_usage->>v_key)::numeric, 0) + v_recipe.qty * v_item.qty)
        );
      end if;
    end loop;

    for v_recipe in
      select eri.ingredient_id,
             eri.qty,
             coalesce(ing.is_packaging, false) as is_packaging
        from extra_recipe_items eri
        left join ingredients ing on ing.id = eri.ingredient_id
       where eri.extra_id in (
         select (e->>'id')::uuid
           from jsonb_array_elements(coalesce(v_item.modifiers->'extras', '[]'::jsonb)) e
       )
    loop
      continue when v_order.service_mode = 'aqui' and v_recipe.is_packaging;

      v_key := v_recipe.ingredient_id::text;
      v_usage := jsonb_set(
        v_usage, array[v_key],
        to_jsonb(coalesce((v_usage->>v_key)::numeric, 0) + v_recipe.qty * v_item.qty)
      );
    end loop;

    for v_key in select jsonb_object_keys(v_usage) loop
      v_qty := least((v_usage->>v_key)::numeric, coalesce((v_net->>v_key)::numeric, 0));
      continue when v_qty <= 0;

      update ingredients
         set stock = round(stock + v_qty, 3)
       where id = v_key::uuid
      returning stock into v_stock;

      if found then
        insert into inventory_movements (ingredient_id, delta, stock_after, reason, order_id, staff_id, note)
        values (v_key::uuid, v_qty, v_stock, 'cancelacion', v_order.id, p_staff_id,
                'Se quitó "' || v_item.name || '" del ticket #' || v_order.folio);
      end if;
    end loop;
  end if;

  delete from order_items where id = p_item_id;

  

  select coalesce(sum((unit_price + mods_price) * qty), 0)
    into v_subtotal
    from order_items
   where order_id = v_order.id;

  v_consumo := round(v_subtotal * (1 - v_order.discount_pct / 100), 2);

  v_tip := least(coalesce(v_order.tip, 0), v_consumo);
  v_total := round(v_consumo + v_tip, 2);

  
  if v_order.customer_id is not null and v_order.points_earned is not null then
    v_points := round(v_total * v_settings.points_per_currency)::integer;
    v_delta := v_points - v_order.points_earned;

    if v_delta <> 0 then
      update customers
         set points = greatest(0, points + v_delta)
       where id = v_order.customer_id
      returning points into v_balance;

      if found then
        insert into loyalty_transactions (customer_id, points, balance_after, reason, order_id, staff_id)
        values (v_order.customer_id, v_delta, v_balance,
                'Ajuste por cambio en el ticket #' || v_order.folio, v_order.id, p_staff_id);
      end if;
    end if;
  end if;

  update orders
     set subtotal = v_subtotal,
         tip = v_tip,
         total = v_total,
         card_amount = case when card_amount is null then null else least(card_amount, v_total) end,
         points_earned = coalesce(v_points, points_earned)
   where id = v_order.id;

  return v_order.id;
end;
$$;


create or replace function recompute_order(p_order_id uuid, p_staff_id uuid default null)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_order    orders%rowtype;
  v_settings settings%rowtype;
  v_subtotal numeric(12,2);
  v_consumo  numeric(12,2);
  v_tip      numeric(12,2);
  v_total    numeric(12,2);
  v_points   integer;
  v_delta    integer;
  v_balance  integer;
begin
  select * into v_order from orders where id = p_order_id for update;
  select * into v_settings from settings where id = 1;

  select coalesce(sum((unit_price + mods_price) * qty), 0)
    into v_subtotal
    from order_items where order_id = p_order_id;

  v_consumo := round(v_subtotal * (1 - v_order.discount_pct / 100), 2);
  v_tip := least(coalesce(v_order.tip, 0), v_consumo);
  v_total := round(v_consumo + v_tip, 2);

  if v_order.customer_id is not null and v_order.points_earned is not null then
    v_points := round(v_total * v_settings.points_per_currency)::integer;
    v_delta := v_points - v_order.points_earned;
    if v_delta <> 0 then
      update customers
         set points = greatest(0, points + v_delta)
       where id = v_order.customer_id
      returning points into v_balance;
      if found then
        insert into loyalty_transactions (customer_id, points, balance_after, reason, order_id, staff_id)
        values (v_order.customer_id, v_delta, v_balance,
                'Ajuste por cambio en el ticket #' || v_order.folio, v_order.id, p_staff_id);
      end if;
    end if;
  end if;

  update orders
     set subtotal = v_subtotal,
         tip = v_tip,
         total = v_total,
         card_amount = case when card_amount is null then null else least(card_amount, v_total) end,
         points_earned = coalesce(v_points, points_earned)
   where id = p_order_id;
end;
$$;


create or replace function close_cash(p_counted numeric, p_notes text, p_staff_id uuid)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_tz         text;
  v_day        date;
  v_start      timestamptz;
  v_end        timestamptz;
  v_cash       numeric(12,2);
  v_card       numeric(12,2);
  v_tips_cash  numeric(12,2);
  v_tips_total numeric(12,2);
  v_count      integer;
  v_id         uuid;
  v_name       text;
begin
  select timezone into v_tz from settings where id = 1;
  v_tz := coalesce(v_tz, 'UTC');
  v_day := (now() at time zone v_tz)::date;
  v_start := (v_day::timestamp) at time zone v_tz;
  v_end := ((v_day + 1)::timestamp) at time zone v_tz;

  if exists (select 1 from cash_closes where date_key = v_day) then
    raise exception 'El corte de hoy ya fue registrado';
  end if;

  select
    coalesce(sum(order_cash_part(payment, total, card_amount)), 0),
    coalesce(sum(order_card_part(payment, total, card_amount)), 0),
    coalesce(sum(case
      when payment::text = 'efectivo' then tip
      when payment::text = 'mixto' and total > 0
        then round(tip * order_cash_part(payment, total, card_amount) / total, 2)
      else 0 end), 0),
    coalesce(sum(tip), 0),
    count(*)
  into v_cash, v_card, v_tips_cash, v_tips_total, v_count
  from orders
  where created_at >= v_start and created_at < v_end and status <> 'cancelado';

  select full_name into v_name from staff where id = p_staff_id;

  insert into cash_closes (
    date_key, expected_cash, expected_card, counted_cash, difference,
    tips_cash, tips_total, orders_count, notes, closed_by, closed_by_name
  ) values (
    v_day, v_cash, v_card, p_counted, round(p_counted - v_cash, 2),
    v_tips_cash, v_tips_total,
    v_count, nullif(trim(coalesce(p_notes, '')), ''), p_staff_id, coalesce(v_name, 'Equipo')
  ) returning id into v_id;

  return v_id;
end;
$$;


create or replace function handover_shift(
  p_counted numeric,
  p_staff_id uuid default null,
  p_next_worker text default null
)
returns uuid
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_day      date := business_day();
  v_shift    shift_opens%rowtype;
  v_cash     numeric(12,2);
  v_name     text;
  v_id       uuid;
begin
  if p_counted is null or p_counted < 0 then
    raise exception 'El efectivo contado no puede ser negativo';
  end if;
  if exists (select 1 from cash_closes where date_key = v_day) then
    raise exception 'El día de hoy ya se cerró';
  end if;

  select * into v_shift
    from shift_opens
   where date_key = v_day and closed_at is null
   for update;
  if not found then
    raise exception 'No hay un turno abierto para entregar';
  end if;

  select coalesce(sum(order_cash_part(payment, total, card_amount)), 0) into v_cash
    from orders
   where status <> 'cancelado'
     and created_at >= v_shift.opened_at;

  select full_name into v_name from staff where id = p_staff_id;

  update shift_opens
     set closed_at = now(),
         closed_by_name = coalesce(v_name, 'Equipo'),
         counted_drawer = round(p_counted, 2),
         expected_drawer = round(v_shift.opening_float + v_cash, 2)
   where id = v_shift.id;

  insert into shift_opens (date_key, opening_float, opened_by, opened_by_name, worker_name)
  values (
    v_day, round(p_counted, 2), p_staff_id, coalesce(v_name, 'Equipo'),
    coalesce(nullif(trim(p_next_worker), ''), 'Equipo')
  )
  returning id into v_id;

  return v_id;
end;
$$;


create or replace function sales_history(
  p_from date default null,
  p_to date default null,
  p_bucket text default 'dia',
  p_payment payment_method default null,
  p_include_cancelled boolean default false,
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_tz     text;
  v_trunc  text;
  v_step   interval;
  v_limit  integer;
  v_offset integer;
  v_from   timestamptz;
  v_to     timestamptz;
  v_result jsonb;
begin
  select coalesce(nullif(trim(timezone), ''), 'UTC') into v_tz from settings where id = 1;
  v_tz := coalesce(v_tz, 'UTC');

  v_trunc := case lower(coalesce(p_bucket, 'dia'))
               when 'semana' then 'week'
               when 'mes'    then 'month'
               when 'ano'    then 'year'
               else 'day'
             end;
  v_step := case v_trunc
              when 'week'  then interval '1 week'
              when 'month' then interval '1 month'
              when 'year'  then interval '1 year'
              else interval '1 day'
            end;

  v_limit  := least(greatest(coalesce(p_limit, 50), 1), 5000);
  v_offset := greatest(coalesce(p_offset, 0), 0);

  v_from := case when p_from is null then null else (p_from::timestamp) at time zone v_tz end;
  v_to   := case when p_to   is null then null else ((p_to + 1)::timestamp) at time zone v_tz end;

  with filtered as (
    select o.id, o.folio, o.created_at, o.subtotal, o.discount_pct, o.discount_label,
           o.tip, o.total, o.payment, o.card_amount, o.status, o.service_mode,
           o.customer_name, o.created_by_name,
           (date_trunc(v_trunc, o.created_at at time zone v_tz))::date as bucket_key
      from orders o
     where (v_from is null or o.created_at >= v_from)
       and (v_to   is null or o.created_at <  v_to)
       and (p_payment is null or o.payment = p_payment
            or (o.payment::text = 'mixto' and p_payment::text in ('efectivo', 'tarjeta')))
  ),
  units as (
    select oi.order_id, sum(oi.qty)::integer as units
      from order_items oi
     where oi.order_id in (select id from filtered)
     group by oi.order_id
  ),
  sales as (
    select f.*, coalesce(u.units, 0) as units
      from filtered f
      left join units u on u.order_id = f.id
  ),
  buckets as (
    select s.bucket_key,
           (s.bucket_key + v_step - interval '1 day')::date as bucket_end,
           count(*) filter (where s.status <> 'cancelado')::integer as tickets,
           count(*) filter (where s.status =  'cancelado')::integer as cancelados,
           coalesce(sum(s.units)    filter (where s.status <> 'cancelado'), 0)::integer as units,
           coalesce(sum(s.subtotal) filter (where s.status <> 'cancelado'), 0) as subtotal,
           coalesce(sum(s.subtotal - s.total + s.tip) filter (where s.status <> 'cancelado'), 0) as discount,
           coalesce(sum(s.tip)      filter (where s.status <> 'cancelado'), 0) as tip,
           coalesce(sum(s.total)    filter (where s.status <> 'cancelado'), 0) as total,
           coalesce(sum(order_cash_part(s.payment, s.total, s.card_amount)) filter (where s.status <> 'cancelado'), 0) as efectivo,
           coalesce(sum(order_card_part(s.payment, s.total, s.card_amount)) filter (where s.status <> 'cancelado' and s.payment::text <> 'mercadopago'), 0) as tarjeta,
           coalesce(sum(s.total) filter (where s.status <> 'cancelado' and s.payment = 'mercadopago'), 0) as mercadopago
      from sales s
     group by s.bucket_key
  ),
  page as (
    select s.*
      from sales s
     where coalesce(p_include_cancelled, false) or s.status <> 'cancelado'
     order by s.created_at desc
     limit v_limit offset v_offset
  ),
  page_items as (
    select oi.order_id,
           jsonb_agg(
             jsonb_build_object(
               'name', oi.name,
               'emoji', oi.emoji,
               'qty', oi.qty,
               'amount', round((oi.unit_price + oi.mods_price) * oi.qty, 2)
             ) order by oi.line_no
           ) as items
      from order_items oi
     where oi.order_id in (select id from page)
     group by oi.order_id
  ),
  top_products as (
    select coalesce(oi.product_id::text, 'nombre:' || lower(oi.name)) as key,
           max(oi.product_id::text)                                   as product_id,
           (array_agg(oi.name  order by oi.qty desc))[1]              as name,
           (array_agg(oi.emoji order by oi.qty desc))[1]              as emoji,
           sum(oi.qty)::integer                                       as qty,
           round(sum((oi.unit_price + oi.mods_price) * oi.qty), 2)    as revenue
      from order_items oi
      join sales s on s.id = oi.order_id and s.status <> 'cancelado'
     group by 1
     order by qty desc
     limit 15
  )
  select jsonb_build_object(
    'tz', v_tz,
    'bucket', lower(coalesce(p_bucket, 'dia')),
    'from', p_from,
    'to', p_to,
    'limit', v_limit,
    'offset', v_offset,
    'firstSaleDay', (select (min(created_at) at time zone v_tz)::date from orders),
    'lastSaleDay',  (select (max(created_at) at time zone v_tz)::date from orders),
    'orderCount',   (
      select count(*) from sales
       where coalesce(p_include_cancelled, false) or status <> 'cancelado'
    ),
    'totals', (
      select jsonb_build_object(
        'tickets',    count(*) filter (where status <> 'cancelado'),
        'cancelados', count(*) filter (where status =  'cancelado'),
        'units',      coalesce(sum(units)    filter (where status <> 'cancelado'), 0),
        'subtotal',   coalesce(sum(subtotal) filter (where status <> 'cancelado'), 0),
        'discount',   coalesce(sum(subtotal - total + tip) filter (where status <> 'cancelado'), 0),
        'tip',        coalesce(sum(tip)      filter (where status <> 'cancelado'), 0),
        'total',      coalesce(sum(total)    filter (where status <> 'cancelado'), 0),
        'efectivo',   coalesce(sum(order_cash_part(payment, total, card_amount)) filter (where status <> 'cancelado'), 0),
        'tarjeta',    coalesce(sum(order_card_part(payment, total, card_amount)) filter (where status <> 'cancelado' and payment::text <> 'mercadopago'), 0),
        'mercadopago',coalesce(sum(total) filter (where status <> 'cancelado' and payment = 'mercadopago'), 0)
      )
      from sales
    ),
    'buckets', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'key', b.bucket_key,
                 'end', b.bucket_end,
                 'tickets', b.tickets,
                 'cancelados', b.cancelados,
                 'units', b.units,
                 'subtotal', b.subtotal,
                 'discount', b.discount,
                 'tip', b.tip,
                 'total', b.total,
                 'efectivo', b.efectivo,
                 'tarjeta', b.tarjeta,
                 'mercadopago', b.mercadopago
               ) order by b.bucket_key
             )
        from buckets b
    ), '[]'::jsonb),
    'orders', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'id', p.id,
                 'folio', p.folio,
                 'createdAt', p.created_at,
                 'status', p.status,
                 'payment', p.payment,
                 'serviceMode', p.service_mode,
                 'subtotal', p.subtotal,
                 'discountPct', p.discount_pct,
                 'discountLabel', p.discount_label,
                 'tip', p.tip,
                 'total', p.total,
                 'cardAmount', p.card_amount,
                 'units', p.units,
                 'customerName', p.customer_name,
                 'createdByName', p.created_by_name,
                 'items', coalesce(pi.items, '[]'::jsonb)
               ) order by p.created_at desc
             )
        from page p
        left join page_items pi on pi.order_id = p.id
    ), '[]'::jsonb),
    'topProducts', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'productId', t.product_id,
                 'name', t.name,
                 'emoji', t.emoji,
                 'qty', t.qty,
                 'revenue', t.revenue
               ) order by t.qty desc
             )
        from top_products t
    ), '[]'::jsonb)
  )
  into v_result;

  return v_result;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'order_cash_part(payment_method, numeric, numeric)',
    'order_card_part(payment_method, numeric, numeric)',
    'create_order(jsonb, uuid)',
    'delete_order_item(uuid, uuid)',
    'recompute_order(uuid, uuid)',
    'close_cash(numeric, text, uuid)',
    'handover_shift(numeric, uuid, text)',
    'sales_history(date, date, text, payment_method, boolean, integer, integer)'
  ] loop
    execute format('revoke all on function %s from public', f);
    execute format('revoke all on function %s from anon, authenticated', f);
    execute format('grant execute on function %s to service_role, postgres', f);
  end loop;
end $$;
