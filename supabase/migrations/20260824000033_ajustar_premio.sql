-- ============================================================================
-- El premio de la tarjeta se ajusta desde «Tarjeta de sellos».
-- ----------------------------------------------------------------------------
-- Cuántos sellos pide y qué productos entran viven en `settings.card_design`,
-- junto al diseño: son parte de la misma tarjeta y de todas las sucursales.
--
-- Pedir más sellos no le quita avance a nadie: a quien ya llevaba se le suman
-- los de diferencia, así le faltan los mismos que antes y el premio ganado sigue
-- ganado. Esos sellos van como si fueran de otra sucursal, `~ajuste`.
--
-- Sólo agrega una función: el sistema anterior sigue funcionando. Para deshacerla:
--   drop function save_card_design(jsonb, integer);
-- ============================================================================

-- Devuelve si cambió el número de sellos.
create or replace function save_card_design(p_design jsonb, p_default_goal integer)
returns boolean language plpgsql set search_path = public as $$
declare
  v_old integer;
  v_new integer := coalesce((p_design->>'goal')::integer, p_default_goal);
begin
  select coalesce((card_design->>'goal')::integer, p_default_goal)
    into v_old from settings where id = 1 for update;
  update settings set card_design = p_design where id = 1;

  if v_new > v_old then
    -- Uno por cada premio ya ganado y otro por la vuelta que va a medias.
    insert into card_stamps as s (card_token, branch, stamps)
    select card_token, '~ajuste', (v_new - v_old) * (sum(stamps) / v_old + 1)
      from card_stamps
     group by card_token
    having sum(stamps) > 0
    on conflict (card_token, branch) do update
       set stamps = s.stamps + excluded.stamps, updated_at = now();
  end if;
  return v_new <> v_old;
end $$;

revoke all on function save_card_design(jsonb, integer) from public, anon, authenticated;
grant execute on function save_card_design(jsonb, integer) to service_role, postgres;
