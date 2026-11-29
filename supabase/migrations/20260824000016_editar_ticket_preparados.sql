-- ============================================================================
-- Editar un ticket abierto y preparados que gastan insumos
-- ----------------------------------------------------------------------------
-- Dos peticiones de la dueña que tocan las mismas reglas de inventario:
--
--   1. Corregir un ticket mientras el día siga abierto: agregar un producto
--      que se olvidó o cambiar cuántos se llevaron. Antes sólo se podía quitar
--      un renglón. Las reglas son las de siempre: el precio sale de la base,
--      nunca del navegador; lo que se agrega descuenta su receta como una venta
--      y lo que se reduce se devuelve contra el consumo NETO del ticket
--      (`order_net_usage`), así nada se devuelve dos veces. Con el corte del
--      día hecho, el ticket ya no se toca.
--
--   2. Un lote preparado en casa (mermelada, jarabe) ahora puede registrar qué
--      insumos usó, y esos insumos salen del inventario con el motivo
--      `preparado`. Igual que una venta, no se bloquea por falta de existencia:
--      un negativo avisa que hay que contar. Sólo se descuenta al dar de alta
--      el lote; editarlo después no vuelve a descontar.
--
-- No cambia `create_order`: lo que se agrega a un ticket pasa por funciones
-- nuevas que repiten su cálculo, para no arriesgar el cobro.
-- ============================================================================

alter type movement_reason add value if not exists 'preparado';

-- Qué insumos se usaron en el lote: [{ingredientId, name, unit, qty}].
alter table prepared_items
  add column if not exists inputs jsonb not null default '[]'::jsonb;

-- ---------------------------------------------------------------------------
-- Consumo de receta de un renglón
-- ---------------------------------------------------------------------------
-- Lo mismo que calcula `create_order` para una línea: receta del producto (con
-- la leche elegida en lugar del renglón «leche») más la receta de cada extra,
-- sin empaque cuando el pedido es para aquí. Devuelve {ingredient_id: qty}.

create or replace function line_recipe_usage(
  p_product_id uuid,
  p_milk_ing   uuid,
  p_extras     jsonb,
  p_service    service_mode,
  p_qty        numeric
)
returns jsonb
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  v_usage  jsonb := '{}'::jsonb;
  v_recipe record;
  v_target uuid;
  v_key    text;
begin
  for v_recipe in
    select pri.ingredient_id, pri.is_milk, pri.qty,
           coalesce(ing.is_packaging, false) as is_packaging
      from product_recipe_items pri
      left join ingredients ing on ing.id = pri.ingredient_id
     where pri.product_id = p_product_id
  loop
    continue when p_service = 'aqui' and v_recipe.is_packaging;
    v_target := case when v_recipe.is_milk then p_milk_ing else v_recipe.ingredient_id end;
    if v_target is not null then
      v_key := v_target::text;
      v_usage := jsonb_set(v_usage, array[v_key],
        to_jsonb(coalesce((v_usage->>v_key)::numeric, 0) + v_recipe.qty * p_qty));
    end if;
  end loop;

  for v_recipe in
    select eri.ingredient_id, eri.qty,
           coalesce(ing.is_packaging, false) as is_packaging
      from extra_recipe_items eri
      left join ingredients ing on ing.id = eri.ingredient_id
     where eri.extra_id in (
       select (e->>'id')::uuid from jsonb_array_elements(coalesce(p_extras, '[]'::jsonb)) e
     )
  loop
    continue when p_service = 'aqui' and v_recipe.is_packaging;
    v_key := v_recipe.ingredient_id::text;
    v_usage := jsonb_set(v_usage, array[v_key],
      to_jsonb(coalesce((v_usage->>v_key)::numeric, 0) + v_recipe.qty * p_qty));
  end loop;

  return v_usage;
end;
$$;

-- ---------------------------------------------------------------------------
-- Cuentas de un ticket después de cambiar sus renglones
-- ---------------------------------------------------------------------------
-- Igual que al final de `delete_order_item`: subtotal, descuento, propina
-- (se respeta, sólo se recorta si ya no cabe) y la diferencia de puntos.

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
         points_earned = coalesce(v_points, points_earned)
   where id = p_order_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Guardas comunes para editar un ticket
-- ---------------------------------------------------------------------------

create or replace function assert_order_editable(p_order_id uuid)
returns orders
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_order orders%rowtype;
begin
  select * into v_order from orders where id = p_order_id for update;
  if not found then
    raise exception 'El ticket no existe';
  end if;
  if v_order.status = 'cancelado' then
    raise exception 'El ticket está cancelado; ya no se puede cambiar';
  end if;
  if exists (select 1 from cash_closes where date_key = business_day(v_order.created_at)) then
    raise exception 'El corte del día de este ticket ya se cerró; cambiarlo descuadraría la caja';
  end if;
  return v_order;
end;
$$;

-- ---------------------------------------------------------------------------
-- add_order_lines · agrega productos a un ticket del día
-- ---------------------------------------------------------------------------
-- Cada línea llega con ids y cantidad, igual que en el cobro. El precio, la
-- leche y los extras se leen aquí. Si el ticket ya estaba listo o entregado,
-- vuelve a «nuevo» para que barra vea lo que falta preparar.

create or replace function add_order_lines(p_order_id uuid, p_lines jsonb, p_staff_id uuid default null)
returns uuid
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_order        orders%rowtype;
  v_settings     settings%rowtype;
  v_line         jsonb;
  v_product      products%rowtype;
  v_milk         milk_options%rowtype;
  v_extra        extras%rowtype;
  v_extra_id     uuid;
  v_extras_json  jsonb;
  v_extras_price numeric(12,2);
  v_mods         jsonb;
  v_qty          integer;
  v_mods_price   numeric(12,2);
  v_line_no      integer;
  v_usage        jsonb := '{}'::jsonb;
  v_line_usage   jsonb;
  v_key          text;
  v_stock        numeric(12,3);
begin
  v_order := assert_order_editable(p_order_id);

  if jsonb_array_length(coalesce(p_lines, '[]'::jsonb)) = 0 then
    raise exception 'No hay productos que agregar';
  end if;

  select * into v_settings from settings where id = 1;
  select coalesce(max(line_no), -1) + 1 into v_line_no from order_items where order_id = p_order_id;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    select * into v_product from products where id = (v_line->>'productId')::uuid;
    if not found then
      raise exception 'Producto no encontrado';
    end if;
    if not v_product.active then
      raise exception 'El producto "%" ya no está en el menú', v_product.name;
    end if;

    v_qty := greatest(1, least(99, coalesce((v_line->>'qty')::integer, 1)));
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
            'id', v_extra.id, 'name', v_extra.name, 'price', v_extra.price);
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
      p_order_id, v_product.id, v_product.name, v_product.emoji, v_product.image_key,
      v_qty, v_product.price, v_mods_price, v_mods, v_line_no
    );
    v_line_no := v_line_no + 1;

    if v_settings.flag_inventario then
      v_line_usage := line_recipe_usage(v_product.id, v_milk.ingredient_id, v_extras_json,
                                        v_order.service_mode, v_qty);
      for v_key in select jsonb_object_keys(v_line_usage) loop
        v_usage := jsonb_set(v_usage, array[v_key],
          to_jsonb(coalesce((v_usage->>v_key)::numeric, 0) + (v_line_usage->>v_key)::numeric));
      end loop;
    end if;
  end loop;

  for v_key in select jsonb_object_keys(v_usage) loop
    update ingredients
       set stock = round(stock - (v_usage->>v_key)::numeric, 3)
     where id = v_key::uuid
    returning stock into v_stock;
    if found then
      insert into inventory_movements (ingredient_id, delta, stock_after, reason, order_id, staff_id, note)
      values (v_key::uuid, -(v_usage->>v_key)::numeric, v_stock, 'venta', p_order_id, p_staff_id,
              'Agregado al ticket #' || v_order.folio);
    end if;
  end loop;

  perform recompute_order(p_order_id, p_staff_id);

  if v_order.status in ('listo', 'entregado') then
    update orders set status = 'nuevo' where id = p_order_id;
  end if;

  return p_order_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- set_order_item_qty · cambia cuántos se llevaron de un renglón
-- ---------------------------------------------------------------------------
-- Subir la cantidad descuenta la receta de las piezas nuevas (si Inventario
-- está encendido). Bajarla devuelve las piezas que salen, con tope en lo que el
-- ticket tiene consumido neto. Para quitar el renglón completo está
-- `delete_order_item`.

create or replace function set_order_item_qty(p_item_id uuid, p_qty integer, p_staff_id uuid default null)
returns uuid
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_item     order_items%rowtype;
  v_order    orders%rowtype;
  v_settings settings%rowtype;
  v_milk_ing uuid;
  v_diff     integer;
  v_usage    jsonb;
  v_net      jsonb;
  v_key      text;
  v_qty      numeric;
  v_stock    numeric(12,3);
begin
  if p_qty is null or p_qty < 1 or p_qty > 99 then
    raise exception 'La cantidad debe estar entre 1 y 99';
  end if;

  select * into v_item from order_items where id = p_item_id;
  if not found then
    raise exception 'El renglón no existe';
  end if;

  v_order := assert_order_editable(v_item.order_id);
  v_diff := p_qty - v_item.qty;
  if v_diff = 0 then
    return v_order.id;
  end if;

  select * into v_settings from settings where id = 1;

  if nullif(v_item.modifiers->>'milkId', '') is not null then
    select ingredient_id into v_milk_ing from milk_options where id = (v_item.modifiers->>'milkId')::uuid;
  end if;

  v_usage := line_recipe_usage(v_item.product_id, v_milk_ing, v_item.modifiers->'extras',
                               v_order.service_mode, abs(v_diff));

  if v_diff > 0 then
    if v_settings.flag_inventario then
      for v_key in select jsonb_object_keys(v_usage) loop
        update ingredients
           set stock = round(stock - (v_usage->>v_key)::numeric, 3)
         where id = v_key::uuid
        returning stock into v_stock;
        if found then
          insert into inventory_movements (ingredient_id, delta, stock_after, reason, order_id, staff_id, note)
          values (v_key::uuid, -(v_usage->>v_key)::numeric, v_stock, 'venta', v_order.id, p_staff_id,
                  '+' || v_diff || ' ' || v_item.name || ' en el ticket #' || v_order.folio);
        end if;
      end loop;
    end if;
  else
    select coalesce(jsonb_object_agg(ingredient_id::text, qty), '{}'::jsonb)
      into v_net from order_net_usage(v_order.id);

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
                v_diff || ' ' || v_item.name || ' en el ticket #' || v_order.folio);
      end if;
    end loop;
  end if;

  update order_items set qty = p_qty where id = p_item_id;
  perform recompute_order(v_order.id, p_staff_id);

  if v_diff > 0 and v_order.status in ('listo', 'entregado') then
    update orders set status = 'nuevo' where id = v_order.id;
  end if;

  return v_order.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- register_prepared · alta de un lote con los insumos que gastó
-- ---------------------------------------------------------------------------
-- payload: {name, qty, unit, producedOn, expiresOn, notes,
--           inputs: [{ingredientId, qty}]}

create or replace function register_prepared(p_payload jsonb, p_staff_id uuid default null)
returns uuid
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_settings settings%rowtype;
  v_id       uuid;
  v_input    jsonb;
  v_ing      ingredients%rowtype;
  v_qty      numeric(12,3);
  v_inputs   jsonb := '[]'::jsonb;
  v_name     text;
begin
  select * into v_settings from settings where id = 1;
  v_name := trim(coalesce(p_payload->>'name', ''));
  if v_name = '' then
    raise exception 'El lote necesita nombre';
  end if;

  insert into prepared_items (name, qty, unit, produced_on, expires_on, notes, created_by)
  values (
    v_name,
    coalesce((p_payload->>'qty')::numeric, 0),
    coalesce((p_payload->>'unit')::unit_type, 'pza'),
    (p_payload->>'producedOn')::date,
    (p_payload->>'expiresOn')::date,
    nullif(trim(coalesce(p_payload->>'notes', '')), ''),
    p_staff_id
  ) returning id into v_id;

  for v_input in select * from jsonb_array_elements(coalesce(p_payload->'inputs', '[]'::jsonb)) loop
    v_qty := round(coalesce((v_input->>'qty')::numeric, 0), 3);
    continue when v_qty <= 0;

    select * into v_ing from ingredients where id = (v_input->>'ingredientId')::uuid for update;
    if not found then
      raise exception 'Uno de los insumos del lote ya no existe';
    end if;

    v_inputs := v_inputs || jsonb_build_object(
      'ingredientId', v_ing.id, 'name', v_ing.name, 'unit', v_ing.unit, 'qty', v_qty);

    if v_settings.flag_inventario then
      update ingredients set stock = round(stock - v_qty, 3) where id = v_ing.id
      returning * into v_ing;
      insert into inventory_movements (ingredient_id, delta, stock_after, reason, staff_id, note)
      values (v_ing.id, -v_qty, v_ing.stock, 'preparado', p_staff_id, 'Lote: ' || v_name);
    end if;
  end loop;

  update prepared_items set inputs = v_inputs where id = v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- stock_usage · cuánto se gastó de cada insumo en los últimos días
-- ---------------------------------------------------------------------------
-- Ventas y lotes preparados menos lo que se devolvió. Es la base de la
-- proyección «alcanza para N días».

create or replace function stock_usage(p_days integer default 14)
returns table (ingredient_id uuid, used numeric)
language sql
stable
set search_path = public, pg_temp
as $$
  select m.ingredient_id, greatest(0, -sum(m.delta)) as used
    from inventory_movements m
   where m.created_at >= now() - make_interval(days => greatest(1, least(p_days, 120)))
     -- Como texto: el valor `preparado` se agrega en esta misma migración y
     -- Postgres no deja usarlo como enum dentro de la misma transacción.
     and m.reason::text in ('venta', 'cancelacion', 'preparado')
   group by m.ingredient_id;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'line_recipe_usage(uuid, uuid, jsonb, service_mode, numeric)',
    'recompute_order(uuid, uuid)',
    'assert_order_editable(uuid)',
    'add_order_lines(uuid, jsonb, uuid)',
    'set_order_item_qty(uuid, integer, uuid)',
    'register_prepared(jsonb, uuid)',
    'stock_usage(integer)'
  ] loop
    execute format('revoke all on function %s from public', f);
    execute format('revoke all on function %s from anon, authenticated', f);
    execute format('grant execute on function %s to service_role, postgres', f);
  end loop;
end $$;
