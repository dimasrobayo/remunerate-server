-- Migración: Eliminar columnas de término de contrato de contracts_employees
-- Fecha: 2026-04-26
-- Motivo: La terminación de contratos se gestiona exclusivamente desde el módulo
--         de Finiquitos (user_finiquitos). Las columnas fecha_termino, causal_termino,
--         fecha_primera_renovacion y fecha_segunda_renovacion eran redundantes y
--         generaban ambigüedad en la fuente de verdad.
--
-- IMPORTANTE: Ejecutar en cada base de datos de tenant (remunerate_developer, remunerate_production, etc.)
-- NO ejecutar en la base de datos central de tenancy (remunerate_tenancy).
--
-- Antes de ejecutar, verificar que ninguna fila tenga datos relevantes en estas columnas:
--   SELECT id, fecha_termino, causal_termino, fecha_primera_renovacion, fecha_segunda_renovacion
--   FROM contracts_employees
--   WHERE fecha_termino IS NOT NULL OR causal_termino IS NOT NULL
--      OR fecha_primera_renovacion IS NOT NULL OR fecha_segunda_renovacion IS NOT NULL;

ALTER TABLE contracts_employees
  DROP COLUMN fecha_termino,
  DROP COLUMN causal_termino,
  DROP COLUMN fecha_primera_renovacion,
  DROP COLUMN fecha_segunda_renovacion;
