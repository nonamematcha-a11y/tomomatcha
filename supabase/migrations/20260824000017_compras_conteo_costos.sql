-- ============================================================================
-- Compras con costo, conteo de golpe e historial por insumo
-- ----------------------------------------------------------------------------
-- Rediseño de Inventario (30/11). Tres cosas que no se podían hacer:
--
--   1. Registrar lo que llega del proveedor con lo que costó. Cada insumo
--      guarda un costo por unidad (por gramo, mililitro o pieza) como
--      promedio ponderado: lo que ya había vale lo que costó, lo que entra
--      vale lo que se pagó. Con ese costo la app calcula cuánto cuesta cada
--      bebida según su receta y cuánto margen deja.
--   2. Contar todo el inventario de una vez. `count_stock` recibe la lista
--      completa, deja cada insumo en lo contado y registra la diferencia como
--      un ajuste «Conteo», todo en una transacción. Devuelve qué cambió.
--   3. Ver por qué se movió un insumo: `ingredient_movements` trae su
--      historial con quién lo hizo, el folio de la venta y el proveedor.
--
-- Igual que el resto del inventario: la existencia es la suma de sus
-- movimientos. Nada de esto la toca sin dejar su movimiento.
-- ============================================================================

alter table ingredients
  add column if not exists unit_cost numeric(12,4) not null default 0
  check (unit_cost >= 0);

alter table inventory_movements
  add column if not exists unit_cost numeric(12,4),
  add column if not exists supplier text;

-- ---------------------------------------------------------------------------
-- receive_purchase · entrada de compra con costo
-- ---------------------------------------------------------------------------
-- p_items: [{ingredientId, qty, total}] · qty en la unidad del insumo, total
-- es lo que se pagó por esa cantidad (opcional: sin total no cambia el costo).

create or replace function receive_purchase(
  p_items    jsonb,
  p_supplier text default null,
  p_staff_id uuid default null
)
returns integer
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_item     jsonb;
  v_ing      ingredients%rowtype;
  v_qty      numeric(12,3);
  v_total    numeric(12,2);
  v_cost     numeric(12,4);
  v_base     numeric(12,3);
  v_count    integer := 0;
  v_supplier text := nullif(trim(coalesce(p_supplier, '')), '');
begin
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'La compra no tiene insumos';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := round(coalesce((v_item->>'qty')::numeric, 0), 3);
    continue when v_qty <= 0;
    v_total := nullif(v_item->>'total', '')::numeric;

    select * into v_ing from ingredients where id = (v_item->>'ingredientId')::uuid for update;
    if not found then
      raise exception 'Uno de los insumos de la compra ya no existe';
    end if;

    v_cost := v_ing.unit_cost;
    if v_total is not null and v_total >= 0 then
      -- Promedio ponderado; una existencia negativa no cuenta como inventario
      -- con valor.
      v_base := greatest(v_ing.stock, 0);
      v_cost := round((v_base * v_ing.unit_cost + v_total) / (v_base + v_qty), 4);
    end if;

    update ingredients
       set stock = round(stock + v_qty, 3),
           unit_cost = v_cost
     where id = v_ing.id
    returning * into v_ing;

    insert into inventory_movements (ingredient_id, delta, stock_after, reason, staff_id, note, unit_cost, supplier)
    values (
      v_ing.id, v_qty, v_ing.stock, 'entrada', p_staff_id,
      'Compra' || coalesce(' · ' || v_supplier, ''),
      case when v_total is not null then round(v_total / v_qty, 4) end,
      v_supplier
    );
    v_count := v_count + 1;
  end loop;

  if v_count = 0 then
    raise exception 'Escribe cuánto llegó de al menos un insumo';
  end if;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- count_stock · conteo físico de varios insumos a la vez
-- ---------------------------------------------------------------------------
-- p_counts: [{ingredientId, counted}] · devuelve [{ingredientId, before, counted, delta}]
-- sólo de los que cambiaron.

create or replace function count_stock(p_counts jsonb, p_staff_id uuid default null)
returns jsonb
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_item    jsonb;
  v_ing     ingredients%rowtype;
  v_counted numeric(12,3);
  v_delta   numeric(12,3);
  v_out     jsonb := '[]'::jsonb;
begin
  for v_item in select * from jsonb_array_elements(coalesce(p_counts, '[]'::jsonb)) loop
    continue when nullif(v_item->>'counted', '') is null;
    v_counted := round((v_item->>'counted')::numeric, 3);
    if v_counted < 0 then
      raise exception 'Un conteo no puede ser negativo';
    end if;

    select * into v_ing from ingredients where id = (v_item->>'ingredientId')::uuid for update;
    continue when not found;

    v_delta := round(v_counted - v_ing.stock, 3);
    continue when v_delta = 0;

    update ingredients set stock = v_counted where id = v_ing.id;
    insert into inventory_movements (ingredient_id, delta, stock_after, reason, staff_id, note)
    values (v_ing.id, v_delta, v_counted, 'ajuste', p_staff_id, 'Conteo físico');

    v_out := v_out || jsonb_build_object(
      'ingredientId', v_ing.id, 'before', v_ing.stock, 'counted', v_counted, 'delta', v_delta);
  end loop;
  return v_out;
end;
$$;

-- ---------------------------------------------------------------------------
-- ingredient_movements · historial de un insumo
-- ---------------------------------------------------------------------------

create or replace function ingredient_movements(p_ingredient_id uuid, p_limit integer default 60)
returns table (
  id          uuid,
  created_at  timestamptz,
  delta       numeric,
  stock_after numeric,
  reason      text,
  note        text,
  staff_name  text,
  folio       integer,
  unit_cost   numeric,
  supplier    text
)
language sql
stable
set search_path = public, pg_temp
as $$
  select m.id, m.created_at, m.delta, m.stock_after, m.reason::text, m.note,
         s.full_name, o.folio, m.unit_cost, m.supplier
    from inventory_movements m
    left join staff s on s.id = m.staff_id
    left join orders o on o.id = m.order_id
   where m.ingredient_id = p_ingredient_id
   order by m.created_at desc
   limit greatest(1, least(p_limit, 200));
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'receive_purchase(jsonb, text, uuid)',
    'count_stock(jsonb, uuid)',
    'ingredient_movements(uuid, integer)'
  ] loop
    execute format('revoke all on function %s from public', f);
    execute format('revoke all on function %s from anon, authenticated', f);
    execute format('grant execute on function %s to service_role, postgres', f);
  end loop;
end $$;
