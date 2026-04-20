-- Módulo: Horas Extra / Sobresueldo
-- Art. 30 Código del Trabajo Chile
-- Recargo mínimo: 50% sobre valor hora (tasa 1.5x)
-- Valor hora = sueldo_base / (horas_semanales * 4.33)

CREATE TABLE IF NOT EXISTS `user_horas_extra` (
  `id`                    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_personal_info_id` INT UNSIGNED NOT NULL,
  `contract_id`           INT UNSIGNED NULL,
  `year`                  SMALLINT NOT NULL,
  `month`                 TINYINT NOT NULL,
  `horas`                 DECIMAL(6,2) NOT NULL DEFAULT 0,   -- cantidad de horas
  `valor_hora`            DECIMAL(12,2) NULL,                -- calculado al registrar
  `tasa`                  DECIMAL(4,2) NOT NULL DEFAULT 1.5, -- 1.5x mínimo legal
  `monto`                 DECIMAL(12,2) NULL,                -- horas * valor_hora * tasa
  `concepto`              VARCHAR(255) NULL,                 -- descripción libre
  `status`                ENUM('pendiente','aprobado','rechazado') NOT NULL DEFAULT 'pendiente',
  `created_by`            INT UNSIGNED NULL,
  `created_at`            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `deleted_at`            DATETIME NULL,
  PRIMARY KEY (`id`),
  KEY `idx_employee_period` (`user_personal_info_id`, `year`, `month`),
  KEY `idx_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
