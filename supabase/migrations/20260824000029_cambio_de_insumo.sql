/* =============================================================================
 * Un extra puede cambiar un insumo por otro
 * -----------------------------------------------------------------------------
 * «Cambio a No Name Matcha» se cobraba bien, pero la bebida seguía restando
 * Hikari y nunca No Name. No se arregla con una receta: sumar No Name dejaría
 * el Hikari descontado de más, y los gramos dependen de cada bebida (2 o 3).
 *
 * Por eso el cambio vive en el extra: «donde la receta pida A, usa B, en la
 * misma cantidad». Solo toca la receta del producto. Un «Hikari Matcha 1g»
 * pedido aparte sigue siendo Hikari, porque alguien lo pidió por su nombre.
 *
 * Si falta alguno de los dos insumos no hay cambio, y si la bebida no lleva A
 * tampoco. Los dos insumos deben medirse en la misma unidad.
 *
 * El extra se queda sin receta a propósito: así la caja no le pone − y +.
 *
 * Se redefinen line_recipe_usage, create_order y delete_order_item (vigentes
 * en …0028); lo único distinto es que el insumo pasa por swap_ingredient.
 * ===========================================================================*/

alter table public.extras
  add column if not exists swap_from_ingredient_id uuid references public.ingredients(id) on delete set null,
  add column if not exists swap_to_ingredient_id   uuid references public.ingredients(id) on delete set null;

update public.extras e
   set swap_from_ingredient_id = a.id,
       swap_to_ingredient_id   = b.id
  from public.ingredients a, public.ingredients b
 where e.name = 'Cambio a No Name Matcha'
   and a.name = 'Hikari matcha'
   and b.name = 'No Name matcha'
   and a.unit = b.unit;

create or replace function public.swap_ingredient(p_extras jsonb, p_ingredient uuid)
 returns uuid
 language sql
 stable
 set search_path to 'public', 'pg_temp'
as $function$
  select coalesce(
    (select x.swap_to_ingredient_id
       from jsonb_array_elements(coalesce(p_extras, '[]'::jsonb)) e
       join extras x on x.id = (e->>'id')::uuid
      where x.swap_from_ingredient_id = p_ingredient
        and x.swap_to_ingredient_id is not null
      order by x.id
      limit 1),
    p_ingredient);
$function$;

revoke all on function public.swap_ingredient(jsonb, uuid) from public, anon, authenticated;
grant execute on function public.swap_ingredient(jsonb, uuid) to service_role;

CREATE OR REPLACE FUNCTION public.line_recipe_usage(p_product_id uuid, p_milk_ing uuid, p_extras jsonb, p_service service_mode, p_qty numeric, p_temperature text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_usage  jsonb := '{}'::jsonb;
  v_recipe record;
  v_target uuid;
  v_key    text;
begin
  for v_recipe in
    select pri.ingredient_id, pri.is_milk, pri.qty,
           pri.services
      from product_recipe_items pri
      left join ingredients ing on ing.id = pri.ingredient_id
     where pri.product_id = p_product_id
       and (pri.temperature is null
            or p_temperature is null
            or pri.temperature = p_temperature)
  loop
    continue when v_recipe.services is not null
          and not (p_service::text = any(v_recipe.services));
    v_target := case when v_recipe.is_milk then p_milk_ing else swap_ingredient(p_extras, v_recipe.ingredient_id) end;
    if v_target is not null then
      v_key := v_target::text;
      v_usage := jsonb_set(v_usage, array[v_key],
        to_jsonb(coalesce((v_usage->>v_key)::numeric, 0) + v_recipe.qty * p_qty / coalesce((select piece_size from ingredients where id = v_target), 1)));
    end if;
  end loop;

  for v_recipe in
    select eri.ingredient_id, eri.qty,
           eri.services
      from extra_recipe_items eri
      join jsonb_array_elements(coalesce(p_extras, '[]'::jsonb)) e on (e->>'id')::uuid = eri.extra_id
      left join ingredients ing on ing.id = eri.ingredient_id
  loop
    continue when v_recipe.services is not null
          and not (p_service::text = any(v_recipe.services));
    v_key := v_recipe.ingredient_id::text;
    v_usage := jsonb_set(v_usage, array[v_key],
      to_jsonb(coalesce((v_usage->>v_key)::numeric, 0) + v_recipe.qty * p_qty / coalesce((select piece_size from ingredients where id = v_recipe.ingredient_id), 1)));
  end loop;

  return v_usage;
end;
$function$;


CREATE OR REPLACE FUNCTION public.create_order(payload jsonb, p_staff_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
               pri.services
          from product_recipe_items pri
          left join ingredients ing on ing.id = pri.ingredient_id
         where pri.product_id = v_product.id
           and (pri.temperature is null
                or v_mods->>'temperature' is null
                or pri.temperature = v_mods->>'temperature')
      loop
        continue when v_recipe.services is not null
          and not (v_service::text = any(v_recipe.services));

        v_target := case when v_recipe.is_milk then v_milk.ingredient_id else swap_ingredient(v_extras_json, v_recipe.ingredient_id) end;
        if v_target is not null then
          v_key := v_target::text;
          v_usage := jsonb_set(
            v_usage, array[v_key],
            to_jsonb(coalesce((v_usage->>v_key)::numeric, 0) + v_recipe.qty * v_qty / coalesce((select piece_size from ingredients where id = v_target), 1))
          );
        end if;
      end loop;

      for v_recipe in
        select eri.ingredient_id,
               eri.qty,
               eri.services
          from extra_recipe_items eri
          join jsonb_array_elements(v_extras_json) e on (e->>'id')::uuid = eri.extra_id
          left join ingredients ing on ing.id = eri.ingredient_id
      loop
        continue when v_recipe.services is not null
          and not (v_service::text = any(v_recipe.services));

        v_key := v_recipe.ingredient_id::text;
        v_usage := jsonb_set(
          v_usage, array[v_key],
          to_jsonb(coalesce((v_usage->>v_key)::numeric, 0) + v_recipe.qty * v_qty / coalesce((select piece_size from ingredients where id = v_recipe.ingredient_id), 1))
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
$function$;


CREATE OR REPLACE FUNCTION public.delete_order_item(p_item_id uuid, p_staff_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
             pri.services
        from product_recipe_items pri
        left join ingredients ing on ing.id = pri.ingredient_id
       where pri.product_id = v_item.product_id
         and (pri.temperature is null
              or v_item.modifiers->>'temperature' is null
              or pri.temperature = v_item.modifiers->>'temperature')
    loop
      continue when v_recipe.services is not null
          and not (v_order.service_mode::text = any(v_recipe.services));

      v_target := case when v_recipe.is_milk then v_milk_ing else swap_ingredient(v_item.modifiers->'extras', v_recipe.ingredient_id) end;
      if v_target is not null then
        v_key := v_target::text;
        v_usage := jsonb_set(
          v_usage, array[v_key],
          to_jsonb(coalesce((v_usage->>v_key)::numeric, 0) + v_recipe.qty * v_item.qty / coalesce((select piece_size from ingredients where id = v_target), 1))
        );
      end if;
    end loop;

    for v_recipe in
      select eri.ingredient_id,
             eri.qty,
             eri.services
        from extra_recipe_items eri
        join jsonb_array_elements(coalesce(v_item.modifiers->'extras', '[]'::jsonb)) e on (e->>'id')::uuid = eri.extra_id
        left join ingredients ing on ing.id = eri.ingredient_id
    loop
      continue when v_recipe.services is not null
          and not (v_order.service_mode::text = any(v_recipe.services));

      v_key := v_recipe.ingredient_id::text;
      v_usage := jsonb_set(
        v_usage, array[v_key],
        to_jsonb(coalesce((v_usage->>v_key)::numeric, 0) + v_recipe.qty * v_item.qty / coalesce((select piece_size from ingredients where id = v_recipe.ingredient_id), 1))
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
$function$;
