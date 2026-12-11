-- Fase 1 del archivo Previred (formato 105 campos) y empresa por contrato.
-- BD: cada TENANT. No destructiva e idempotente.
--
-- 1. contracts_employees.company_id: empleador del contrato (antes solo se sabía por
--    user_payment_method.sys_companies_id). Se rellena desde ahí.
-- 2. user_health_pension.tipo_trabajador: Tabla N°5 de Previred (0 activo, 1 pensionado y cotiza,
--    2 pensionado y no cotiza, 3 activo desde 65 años, 8 exento, 9 pensionado invalidez parcial).
--    Reemplaza el campo de texto libre "retired" en la ficha.
-- 3. sys_general_values: tasas que Previred publica cada mes.

ALTER TABLE contracts_employees
    ADD COLUMN IF NOT EXISTS company_id INT(11) NULL COMMENT 'Empleador (sys_companies.id)' AFTER user_personal_info_id;

UPDATE contracts_employees c
JOIN user_payment_method pm ON pm.user_personal_info_id = c.user_personal_info_id
SET c.company_id = pm.sys_companies_id
WHERE c.company_id IS NULL;

ALTER TABLE contracts_employees
    ADD INDEX IF NOT EXISTS idx_contracts_company (company_id);

ALTER TABLE user_health_pension
    ADD COLUMN IF NOT EXISTS tipo_trabajador TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Previred Tabla 5';

ALTER TABLE sys_general_values
    ADD COLUMN IF NOT EXISTS expectativa_vida       DECIMAL(5,2) NULL COMMENT 'Aporte empleador Expectativa de Vida (%)' AFTER seguro_invalidez_sobrevivencia,
    ADD COLUMN IF NOT EXISTS rentabilidad_protegida DECIMAL(5,2) NULL COMMENT 'Aporte empleador Rentabilidad Protegida (%)' AFTER expectativa_vida,
    ADD COLUMN IF NOT EXISTS pct_ccaf_salud         DECIMAL(5,2) NULL COMMENT 'Parte del 7% de salud que va a la CCAF (empleador afiliado)' AFTER rentabilidad_protegida;
