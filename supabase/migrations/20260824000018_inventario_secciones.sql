-- ============================================================================
-- Inventario con las secciones de TomoMatcha
-- ----------------------------------------------------------------------------
-- El inventario real vive en un Excel de Valeria (01/12) organizado en cuatro
-- secciones (materia prima, preparaciones, postres y merch), con una
-- categoría por renglón (líquido, insumo, empaque, producción, repostería,
-- venta) y el proveedor al que se le compra. Para que el sistema pueda
-- reemplazar ese Excel sin que nadie cambie su forma de pensar el almacén, el
-- insumo guarda esas tres cosas:
--
--   section  · en qué bloque del Excel va. Ordena la lista y el archivo.
--   kind     · la etiqueta de color de su columna CATEGORIA.
--   supplier · a quién se le compra. La compra sugerida sale por proveedor
--              («lo de Costco», «lo de Multi E»).
--
-- Y una cuarta, `review_note`: al pasar el Excel había cantidades en texto
-- («tupper lleno», «por terminarse», «Completos»). Se cargaron con un número
-- aproximado y aquí queda lo que decía el Excel, para que se vea «Revisar»
-- hasta que alguien lo cuente. Contar (uno o todos) la borra.
--
-- Son datos descriptivos: ninguna regla de existencias cambia. Las listas de
-- valores se validan en la base para que un dato mal escrito no invente una
-- sección nueva.
-- ============================================================================

alter table ingredients
  add column if not exists section text not null default 'materia_prima'
    check (section in ('materia_prima', 'preparaciones', 'postres', 'merch')),
  add column if not exists kind text not null default 'insumo'
    check (kind in ('liquido', 'insumo', 'empaque', 'produccion', 'reposteria', 'venta')),
  add column if not exists supplier text
    check (supplier is null or char_length(supplier) <= 80),
  add column if not exists review_note text
    check (review_note is null or char_length(review_note) <= 200);

-- Lo que ya estaba marcado como empaque queda en su categoría.
update ingredients set kind = 'empaque' where is_packaging and kind = 'insumo';

-- ---------------------------------------------------------------------------
-- count_stock · igual que en …0017, y además quita la marca «Revisar» de todo
-- lo que se contó, aunque la cifra no haya cambiado.
-- ---------------------------------------------------------------------------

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

    if v_ing.review_note is not null then
      update ingredients set review_note = null where id = v_ing.id;
    end if;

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

revoke all on function count_stock(jsonb, uuid) from public;
revoke all on function count_stock(jsonb, uuid) from anon, authenticated;
grant execute on function count_stock(jsonb, uuid) to service_role, postgres;
