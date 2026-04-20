-- Módulo: Licencias Médicas
-- Tipos de licencia según normativa COMPIN/SII Chile:
--   1  = Enfermedad o accidente común
--   2  = Prórroga licencia tipo 1
--   3  = Medicina preventiva
--   4  = Licencia maternal (pre y post natal)
--   5  = Enfermedad grave hijo menor de 1 año
--   6  = Accidente del trabajo o del trayecto
--   7  = Enfermedad profesional
--   8  = Patología del embarazo
--   10 = Enfermedad o accidente común (trabajador independiente)
--   11 = Prórroga licencia tipo 10

CREATE TABLE IF NOT EXISTS `user_licencias_medicas` (
  `id`                      INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_personal_info_id`   INT UNSIGNED NOT NULL,
  `contract_id`             INT UNSIGNED NULL,           -- contrato vigente al momento de la licencia
  `tipo_licencia`           TINYINT NOT NULL DEFAULT 1,  -- 1-11 según COMPIN
  `folio`                   VARCHAR(30) NULL,             -- folio de la licencia emitida
  `fecha_inicio`            DATE NOT NULL,
  `fecha_fin`               DATE NOT NULL,
  `dias_totales`            INT NOT NULL DEFAULT 0,       -- calculado automáticamente
  `diagnostico`             VARCHAR(255) NULL,
  `medico`                  VARCHAR(150) NULL,
  `entidad_pagadora`        ENUM('isapre','fonasa','mutual','empleador') NOT NULL DEFAULT 'isapre',
  -- Subsidio
  `remuneracion_promedio`   DECIMAL(12,2) NULL,           -- promedio últimos 3 meses
  `monto_subsidio_diario`   DECIMAL(12,2) NULL,           -- subsidio diario calculado
  `monto_subsidio_total`    DECIMAL(12,2) NULL,           -- subsidio total período
  `dias_con_goce`           INT NOT NULL DEFAULT 0,       -- días pagados por el empleador
  -- Estado
  `status`                  ENUM('pendiente','autorizada','rechazada','pagada') NOT NULL DEFAULT 'pendiente',
  `observaciones`           TEXT NULL,
  -- Auditoría
  `created_by`              INT UNSIGNED NULL,
  `created_at`              DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`              DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `deleted_at`              DATETIME NULL,
  PRIMARY KEY (`id`),
  KEY `idx_employee`  (`user_personal_info_id`),
  KEY `idx_fechas`    (`fecha_inicio`, `fecha_fin`),
  KEY `idx_status`    (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
