/* =============================================================================
 * Vida útil de las preparaciones
 * -----------------------------------------------------------------------------
 * En Producción y Repostería la «duración estimada» calculada con el consumo
 * no le servía a TOMO: lo que necesitan saber de un jarabe o un merengue es
 * cuánto dura en buen estado una vez hecho (jarabe de limón 1 mes, merengue
 * 2 semanas). Cada insumo puede guardar esos días (`shelf_days`). Si los
 * tiene, Inventario muestra eso en lugar del cálculo y Preparados llena sola
 * la caducidad del lote que se suma a ese insumo. Nulo = no aplica.
 * ===========================================================================*/

alter table ingredients
  add column if not exists shelf_days integer
    check (shelf_days is null or (shelf_days > 0 and shelf_days <= 730));
