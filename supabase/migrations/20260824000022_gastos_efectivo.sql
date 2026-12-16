/* =============================================================================
 * Gastos en efectivo
 * -----------------------------------------------------------------------------
 * A veces sale dinero del cajón durante el día (una compra de último momento,
 * un pago a proveedor). El sistema no lo sabía, así que el corte esperaba ese
 * efectivo y marcaba faltante; TOMO lo llevaba aparte en Excel.
 *
 * Ahora cada gasto se registra con monto y concepto. El efectivo esperado del
 * cierre y del cambio de turno resta los gastos del día (o del turno). El
 * corte guarda el total de gastos en su propia columna; `expected_cash` sigue
 * siendo sólo lo vendido en efectivo, para que los reportes no cambien.
 *
 * Un gasto sólo se registra o se quita mientras el día no se ha cerrado: con
 * el corte hecho, mover el efectivo esperado descuadraría lo ya guardado.
 * ===========================================================================*/

create table if not exists cash_expenses (
  id              uuid primary key default gen_random_uuid(),
  date_key        date not null,
  amount          numeric(12,2) not null check (amount > 0),
  concept         text not null check (char_length(concept) between 1 and 120),
  created_at      timestamptz not null default now(),
  created_by      uuid references staff(id) on delete set null,
  created_by_name text not null default 'Equipo'
);
create index if not exists cash_expenses_date_idx on cash_expenses (date_key);
alter table cash_expenses enable row level security;

alter table cash_closes
  add column if not exists expenses numeric(12,2) not null default 0;

create or replace function register_expense(p_amount numeric, p_concept text, p_staff_id uuid default null)
returns uuid
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_day  date := business_day();
  v_name text;
  v_id   uuid;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'El gasto debe ser mayor a cero';
  end if;
  if nullif(trim(coalesce(p_concept, '')), '') is null then
    raise exception 'Escribe en qué se gastó';
  end if;
  if exists (select 1 from cash_closes where date_key = v_day) then
    raise exception 'El día de hoy ya se cerró; el gasto ya no se puede registrar';
  end if;

  select full_name into v_name from staff where id = p_staff_id;
  insert into cash_expenses (date_key, amount, concept, created_by, created_by_name)
  values (v_day, round(p_amount, 2), left(trim(p_concept), 120), p_staff_id, coalesce(v_name, 'Equipo'))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function delete_expense(p_id uuid)
returns void
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_row cash_expenses%rowtype;
begin
  select * into v_row from cash_expenses where id = p_id for update;
  if not found then
    raise exception 'El gasto ya no existe';
  end if;
  if exists (select 1 from cash_closes where date_key = v_row.date_key) then
    raise exception 'El día de ese gasto ya se cerró; quitarlo descuadraría el corte';
  end if;
  delete from cash_expenses where id = p_id;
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
  v_expenses   numeric(12,2);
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

  select coalesce(sum(amount), 0) into v_expenses
    from cash_expenses where date_key = v_day;

  select full_name into v_name from staff where id = p_staff_id;

  insert into cash_closes (
    date_key, expected_cash, expected_card, counted_cash, difference,
    tips_cash, tips_total, orders_count, notes, closed_by, closed_by_name, expenses
  ) values (
    v_day, v_cash, v_card, p_counted, round(p_counted - (v_cash - v_expenses), 2),
    v_tips_cash, v_tips_total,
    v_count, nullif(trim(coalesce(p_notes, '')), ''), p_staff_id, coalesce(v_name, 'Equipo'),
    v_expenses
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
  v_expenses numeric(12,2);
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

  select coalesce(sum(amount), 0) into v_expenses
    from cash_expenses
   where date_key = v_day and created_at >= v_shift.opened_at;

  select full_name into v_name from staff where id = p_staff_id;

  update shift_opens
     set closed_at = now(),
         closed_by_name = coalesce(v_name, 'Equipo'),
         counted_drawer = round(p_counted, 2),
         expected_drawer = round(v_shift.opening_float + v_cash - v_expenses, 2)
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

do $$
declare
  f text;
begin
  foreach f in array array[
    'register_expense(numeric, text, uuid)',
    'delete_expense(uuid)',
    'close_cash(numeric, text, uuid)',
    'handover_shift(numeric, uuid, text)'
  ] loop
    execute format('revoke all on function %s from public', f);
    execute format('revoke all on function %s from anon, authenticated', f);
    execute format('grant execute on function %s to service_role, postgres', f);
  end loop;
end $$;
