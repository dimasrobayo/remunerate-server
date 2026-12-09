-- ============================================================
-- MIGRACIÓN MES DE PROCESO — Indicadores por período + mes de proceso global
-- Ejecutar en cada tenant DB (no en la DB central de tenancy). Requiere MariaDB.
-- Es idempotente: se puede ejecutar más de una vez.
-- ============================================================

-- 1. Tabla de indicadores (se crea si el tenant aún no la tiene)
CREATE TABLE IF NOT EXISTS sys_general_values (
    id                              INT PRIMARY KEY AUTO_INCREMENT,
    year                            SMALLINT      NULL COMMENT 'Año del mes de remuneraciones',
    month                           TINYINT       NULL COMMENT 'Mes de remuneraciones (1-12)',
    value_uf                        DECIMAL(12,2) NOT NULL,
    value_uf_anterior               DECIMAL(12,2) NULL,
    value_utm                       DECIMAL(12,2) NOT NULL,
    renta_minima                    DECIMAL(12,2) NOT NULL,
    tope_imponible_afp              DECIMAL(8,2)  NOT NULL,
    tope_imponible_seguro_cesantia  DECIMAL(8,2)  NOT NULL,
    seguro_invalidez_sobrevivencia  DECIMAL(8,2)  NOT NULL,
    tope_imponible_sistema_antiguo  DECIMAL(8,2)  NOT NULL,
    escala_1a                       DECIMAL(12,2) NOT NULL,
    origen                          VARCHAR(20)   NOT NULL DEFAULT 'manual',
    created_at                      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at                      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    deleted_at                      TIMESTAMP NULL DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 2. Columnas nuevas (tenants que ya tenían la tabla)
ALTER TABLE sys_general_values
    ADD COLUMN IF NOT EXISTS year              SMALLINT      NULL COMMENT 'Año del mes de remuneraciones' AFTER id,
    ADD COLUMN IF NOT EXISTS month             TINYINT       NULL COMMENT 'Mes de remuneraciones (1-12)'  AFTER year,
    ADD COLUMN IF NOT EXISTS value_uf_anterior DECIMAL(12,2) NULL COMMENT 'UF del último día del mes previo' AFTER value_uf,
    ADD COLUMN IF NOT EXISTS origen            VARCHAR(20)   NOT NULL DEFAULT 'manual'
        COMMENT 'manual | previred | copia (copiado del mes anterior, pendiente de actualizar)' AFTER escala_1a;

-- 3. FLOAT → DECIMAL (FLOAT redondea la UF: 41439.89 queda 41439.9)
--    y created_at sin ON UPDATE (antes se pisaba en cada edición)
ALTER TABLE sys_general_values
    MODIFY value_uf                       DECIMAL(12,2) NOT NULL,
    MODIFY value_utm                      DECIMAL(12,2) NOT NULL,
    MODIFY renta_minima                   DECIMAL(12,2) NOT NULL,
    MODIFY tope_imponible_afp             DECIMAL(8,2)  NOT NULL,
    MODIFY tope_imponible_seguro_cesantia DECIMAL(8,2)  NOT NULL,
    MODIFY seguro_invalidez_sobrevivencia DECIMAL(8,2)  NOT NULL COMMENT 'Porcentaje SIS (ej: 1.79)',
    MODIFY tope_imponible_sistema_antiguo DECIMAL(8,2)  NOT NULL,
    MODIFY escala_1a                      DECIMAL(12,2) NOT NULL,
    MODIFY created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- 4. Un solo registro de indicadores por período (NULL = registros históricos sin período)
ALTER TABLE sys_general_values
    ADD UNIQUE INDEX IF NOT EXISTS uq_general_values_periodo (year, month);

-- 5. Procesos (meses de remuneraciones). Un solo mes de proceso vigente por tenant.
CREATE TABLE IF NOT EXISTS sys_procesos (
    id          INT PRIMARY KEY AUTO_INCREMENT,
    year        SMALLINT    NOT NULL,
    month       TINYINT     NOT NULL,
    is_current  TINYINT(1)  NOT NULL DEFAULT 0 COMMENT '1 = mes de proceso vigente',
    status      VARCHAR(20) NOT NULL DEFAULT 'abierto' COMMENT 'abierto | cerrado (reservado, navegación libre)',
    -- Permite un único is_current = 1 (los NULL no chocan en el índice único)
    current_key TINYINT AS (IF(is_current = 1, 1, NULL)) PERSISTENT,
    created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_procesos_periodo (year, month),
    UNIQUE KEY uq_procesos_current (current_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 6. Backfill: el registro vigente pasa a ser el mes de remuneraciones anterior al actual
--    (en diciembre 2026 → noviembre 2026, igual que Previred). Solo si aún no hay períodos asignados.
SET @periodo_year  = YEAR(CURDATE()  - INTERVAL 1 MONTH);
SET @periodo_month = MONTH(CURDATE() - INTERVAL 1 MONTH);

SET @ultimo_id = (
    SELECT id FROM sys_general_values
    WHERE deleted_at IS NULL
    ORDER BY id DESC LIMIT 1
);

UPDATE sys_general_values
SET year = @periodo_year, month = @periodo_month
WHERE id = @ultimo_id
  AND NOT EXISTS (SELECT 1 FROM (SELECT id FROM sys_general_values WHERE year IS NOT NULL) AS t);

-- 7. Mes de proceso inicial
INSERT INTO sys_procesos (year, month, is_current)
SELECT @periodo_year, @periodo_month, 1
WHERE NOT EXISTS (SELECT 1 FROM sys_procesos);
