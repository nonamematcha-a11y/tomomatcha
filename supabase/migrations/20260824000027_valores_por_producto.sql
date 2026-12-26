/* =============================================================================
 * Leche y temperatura de cada producto, y comandas viejas que se cierran solas
 * -----------------------------------------------------------------------------
 * 1. La caja abría todas las bebidas con la primera leche de la lista
 *    (Deslactosada) y en caliente. Los matcha se venden casi siempre con Oatly
 *    y fríos, así que un descuido cobraba y descontaba la leche equivocada.
 *    Cada producto guarda ahora con qué abre. Nulo = la regla de antes: la
 *    primera leche disponible y caliente. Es solo lo que sale elegido; quien
 *    cobra lo puede cambiar y el precio lo sigue poniendo `create_order`.
 *
 * 2. Una comanda que nadie marcó como entregada se quedaba en el tablero para
 *    siempre. Al hacer el corte, y al abrir un turno, las que quedaron de ese
 *    día o de días anteriores pasan a «entregado». Va en un disparador y no en
 *    `close_cash` ni `open_shift` para no volver a definir funciones de dinero
 *    por algo que solo ordena el tablero. No toca ventas, inventario ni puntos.
 * ===========================================================================*/

alter table products
  add column if not exists default_milk_id uuid references milk_options(id) on delete set null,
  add column if not exists default_temperature text
    check (default_temperature is null or default_temperature in ('frio', 'caliente'));

create or replace function close_stale_orders()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $$
begin
  update orders
     set status = 'entregado',
         delivered_at = coalesce(delivered_at, now())
   where status in ('nuevo', 'preparando', 'listo')
     and case when tg_table_name = 'cash_closes'
              then business_day(created_at) <= new.date_key
              else business_day(created_at) < new.date_key
         end;
  return new;
end;
$$;

revoke execute on function close_stale_orders() from public, anon, authenticated;

drop trigger if exists cash_closes_stale_orders on cash_closes;
create trigger cash_closes_stale_orders
  after insert on cash_closes
  for each row execute function close_stale_orders();

drop trigger if exists shift_opens_stale_orders on shift_opens;
create trigger shift_opens_stale_orders
  after insert on shift_opens
  for each row execute function close_stale_orders();
