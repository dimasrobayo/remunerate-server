-- Cargas familiares del colaborador, para calcular la asignación familiar.
-- BD: cada TENANT. No destructiva e idempotente.
-- El tramo (A-D) ya existe en user_health_pension.family_allowance_section.

ALTER TABLE user_health_pension
    ADD COLUMN IF NOT EXISTS cargas_simples    TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Cargas simples (hijos, cónyuge, etc.)',
    ADD COLUMN IF NOT EXISTS cargas_maternales TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Cargas maternales',
    ADD COLUMN IF NOT EXISTS cargas_invalidez  TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'Cargas inválidas (monto doble)';
