-- Módulo: Control de Asistencia (Opción A — ausencias y atrasos)
CREATE TABLE IF NOT EXISTS `user_asistencia` (
  `id`                    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_personal_info_id` INT UNSIGNED NOT NULL,
  `year`                  SMALLINT     NOT NULL,
  `month`                 TINYINT      NOT NULL,
  `tipo`                  ENUM('ausencia','atraso') NOT NULL DEFAULT 'ausencia',
  `dias`                  DECIMAL(5,2) NOT NULL DEFAULT 0,   -- días de ausencia (puede ser 0.5)
  `minutos_atraso`        INT          NOT NULL DEFAULT 0,   -- minutos acumulados de atraso
  `motivo`                VARCHAR(255) NULL,
  `con_justificacion`     TINYINT(1)   NOT NULL DEFAULT 0,   -- 1=justificado (no descuenta)
  `created_by`            INT UNSIGNED NULL,
  `created_at`            DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`            DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `deleted_at`            DATETIME     NULL,
  PRIMARY KEY (`id`),
  KEY `idx_employee` (`user_personal_info_id`),
  KEY `idx_periodo`  (`year`, `month`),
  KEY `idx_tipo`     (`tipo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
