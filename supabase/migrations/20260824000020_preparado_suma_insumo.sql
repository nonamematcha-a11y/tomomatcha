/* =============================================================================
 * Un lote preparado puede sumarse a un insumo
 * -----------------------------------------------------------------------------
 * Hasta aquí un lote (mermelada, jarabe, galletas) descontaba lo que se usó
 * para hacerlo, pero lo que salía no entraba a ningún lado: hacer 500 ml de
 * mermelada no subía el insumo «Mermelada de fresa», así que las ventas que lo
 * llevan en receta lo dejaban en negativo para siempre.
 *
 * Ahora el lote puede decir qué insumo produce. Al registrarlo, en la misma
 * transacción:
 *   1. salen los insumos que se usaron (motivo «preparado», como antes);
 *   2. entra la cantidad del lote a ese insumo (motivo «entrada»).
 *
 * Es «entrada» y no «preparado» a propósito: `stock_usage` cuenta los
 * movimientos «preparado» como consumo, y una entrada contada ahí haría que el
 * insumo pareciera gastarse menos de lo que se vende.
 *
 * El enlace es opcional. Sólo se aceptan insumos de Producción o Repostería,
 * y el lote toma la unidad del insumo para no sumar gramos a mililitros.
 * Las ventas siguen descontando del insumo, no de un lote en particular; la
 * caducidad se sigue viendo por lote en Preparados.
 * ===========================================================================*/

alter table prepared_items
  add column if not exists output_ingredient_id uuid
    references ingredients(id) on delete set null;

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
  v_out      ingredients%rowtype;
  v_out_id   uuid;
  v_qty      numeric(12,3);
  v_lot_qty  numeric(12,3);
  v_unit     unit_type;
  v_inputs   jsonb := '[]'::jsonb;
  v_name     text;
begin
  select * into v_settings from settings where id = 1;
  v_name := trim(coalesce(p_payload->>'name', ''));
  if v_name = '' then
    raise exception 'El lote necesita nombre';
  end if;

  v_lot_qty := round(coalesce((p_payload->>'qty')::numeric, 0), 3);
  v_unit := coalesce((p_payload->>'unit')::unit_type, 'pza');
  v_out_id := nullif(p_payload->>'outputIngredientId', '')::uuid;

  if v_out_id is not null then
    select * into v_out from ingredients where id = v_out_id for update;
    if not found then
      raise exception 'El insumo al que se suma el lote ya no existe';
    end if;
    if v_out.kind not in ('produccion', 'reposteria') then
      raise exception 'Un lote solo se puede sumar a un insumo de Producción o Repostería';
    end if;
    v_unit := v_out.unit;
  end if;

  insert into prepared_items (name, qty, unit, produced_on, expires_on, notes, created_by, output_ingredient_id)
  values (
    v_name,
    v_lot_qty,
    v_unit,
    (p_payload->>'producedOn')::date,
    (p_payload->>'expiresOn')::date,
    nullif(trim(coalesce(p_payload->>'notes', '')), ''),
    p_staff_id,
    v_out_id
  ) returning id into v_id;

  for v_input in select * from jsonb_array_elements(coalesce(p_payload->'inputs', '[]'::jsonb)) loop
    v_qty := round(coalesce((v_input->>'qty')::numeric, 0), 3);
    continue when v_qty <= 0;

    select * into v_ing from ingredients where id = (v_input->>'ingredientId')::uuid for update;
    if not found then
      raise exception 'Uno de los insumos del lote ya no existe';
    end if;
    if v_ing.id = v_out_id then
      raise exception 'El lote no puede usar el mismo insumo que produce';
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

  if v_out_id is not null and v_settings.flag_inventario and v_lot_qty > 0 then
    update ingredients set stock = round(stock + v_lot_qty, 3) where id = v_out_id
    returning * into v_out;
    insert into inventory_movements (ingredient_id, delta, stock_after, reason, staff_id, note)
    values (v_out_id, v_lot_qty, v_out.stock, 'entrada', p_staff_id, 'Lote preparado: ' || v_name);
  end if;

  update prepared_items set inputs = v_inputs where id = v_id;
  return v_id;
end;
$$;

revoke all on function register_prepared(jsonb, uuid) from public;
revoke all on function register_prepared(jsonb, uuid) from anon, authenticated;
grant execute on function register_prepared(jsonb, uuid) to service_role, postgres;
