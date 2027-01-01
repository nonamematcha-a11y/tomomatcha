-- ============================================================================
-- Diseño de la tarjeta de sellos, editable desde «Tarjeta de sellos».
-- ----------------------------------------------------------------------------
-- Un solo jsonb porque nadie consulta sus partes: se lee y se guarda entero.
-- Vacío significa «el diseño de siempre» (ver lib/card-design.ts).
--
-- Sólo agrega una columna: el sistema anterior sigue funcionando igual. Para
-- deshacerla: alter table settings drop column card_design;
-- ============================================================================

alter table settings add column if not exists card_design jsonb not null default '{}'::jsonb;
