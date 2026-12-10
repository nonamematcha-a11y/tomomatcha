-- ============================================================================
-- Empaque según frío o caliente
-- ----------------------------------------------------------------------------
-- La primera venta de prueba con inventario (02/12) cobró un latte caliente y
-- descontó vaso Jaguar, tapa Jaguar y popote, que son el empaque de frío. La
-- receta tenía un solo empaque fijo y no sabía de la temperatura elegida.
--
-- Ahora cada renglón de receta puede marcarse «solo frío» o «solo caliente»
-- (`temperature`). Regla, igual en todas las funciones que calculan consumo:
--   · Sin marca: se usa siempre (matcha, leche, todo lo que no cambia).
--   · Con marca: se usa sólo si el renglón del ticket trae esa temperatura.
--   · Si el producto no ofrece frío/caliente, el ticket no guarda temperatura
--     y se usa todo; por eso la pantalla de Productos sólo deja marcar
--     renglones en productos que sí la ofrecen.
-- La temperatura se lee de los modificadores grabados en el ticket, así que
-- quitar un renglón o cambiar su cantidad devuelve el mismo empaque que se
-- descontó.
--
-- Se redefinen create_order y delete_order_item (vigentes en …0012) y
-- line_recipe_usage, add_order_lines y set_order_item_qty (…0016). Sólo cambia
-- el filtro de la receta; el resto es idéntico.
-- ============================================================================

alter table product_recipe_items
  add column if not exists temperature text
  check (temperature is null or temperature in ('frio', 'caliente'));

-- La leche no depende de la temperatura: el renglón «leche» nunca se marca.
alter table product_recipe_items
  drop constraint if exists product_recipe_items_milk_temperature;
alter table product_recipe_items
  add constraint product_recipe_items_milk_temperature
  check (not is_milk or temperature is null);

-- La firma cambia (nuevo parámetro): se quita la anterior para no dejar dos.
drop function if exists line_recipe_usage(uuid, uuid, jsonb, service_mode, numeric);

create or replace function line_recipe_usage(
  p_product_id uuid,
  p_milk_ing   uuid,
  p_extras     jsonb,
  p_service    service_mode,
  p_qty        numeric,
  p_temperature text default null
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
       and (pri.temperature is null
            or p_temperature is null
            or pri.temperature = p_temperature)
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
        -- Servido en el local: el empaque no se gasta.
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

  -- Consumo con descuento aplicado. La propina se suma después, para que una
  -- promoción no le recorte al equipo lo que el cliente quiso dejarle.
  v_consumo := round(v_subtotal * (1 - v_discount / 100), 2);

  v_tip := round(greatest(0, coalesce((payload->>'tip')::numeric, 0)), 2);
  if v_tip > v_consumo then
    raise exception 'La propina no puede ser mayor que el consumo';
  end if;

  v_total := round(v_consumo + v_tip, 2);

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
         customer_id = v_customer.id,
         customer_name = v_customer.name,
         points_earned = v_points
   where id = v_order_id;

  -- Se descuenta exactamente lo que dice la receta, aunque la existencia quede
  -- en negativo: un negativo significa «se vendió más de lo registrado, hay que
  -- contar», y es información. Topar en cero la borraba.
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

  /* ------------------- Devolución de insumos del renglón ------------------- */
  select coalesce(jsonb_object_agg(ingredient_id::text, qty), '{}'::jsonb)
    into v_net
    from order_net_usage(v_order.id);

  if v_net <> '{}'::jsonb then
    -- La leche que se eligió quedó grabada en los modificadores del renglón.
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
      -- Nunca más de lo que este ticket todavía tiene consumido de ese insumo.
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

  /* --------------------------- Cuentas del ticket -------------------------- */

  select coalesce(sum((unit_price + mods_price) * qty), 0)
    into v_subtotal
    from order_items
   where order_id = v_order.id;

  v_consumo := round(v_subtotal * (1 - v_order.discount_pct / 100), 2);

  -- La propina se respeta; sólo se recorta si ya no cabe en el consumo.
  v_tip := least(coalesce(v_order.tip, 0), v_consumo);
  v_total := round(v_consumo + v_tip, 2);

  /* ------------------------------- Lealtad --------------------------------- */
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
   where id = v_order.id;

  return v_order.id;
end;
$$;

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
                                        v_order.service_mode, v_qty,
                                        v_mods->>'temperature');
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
                               v_order.service_mode, abs(v_diff),
                               v_item.modifiers->>'temperature');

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

do $$
declare
  f text;
begin
  foreach f in array array[
    'create_order(jsonb, uuid)',
    'delete_order_item(uuid, uuid)',
    'line_recipe_usage(uuid, uuid, jsonb, service_mode, numeric, text)',
    'add_order_lines(uuid, jsonb, uuid)',
    'set_order_item_qty(uuid, integer, uuid)'
  ] loop
    execute format('revoke all on function %s from public', f);
    execute format('revoke all on function %s from anon, authenticated', f);
    execute format('grant execute on function %s to service_role, postgres', f);
  end loop;
end $$;
