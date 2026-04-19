-- Tabla de finiquitos
CREATE TABLE IF NOT EXISTS `user_finiquitos` (
    `id`                        INT NOT NULL AUTO_INCREMENT,
    `user_personal_info_id`     INT NOT NULL,
    `contract_id`               INT NOT NULL,
    `fecha_termino`             DATE NOT NULL,
    `causal`                    VARCHAR(20) NOT NULL COMMENT '159_1,159_2,159_3,159_4,159_5,159_6,160,161_1,161_2',
    `descripcion_causal`        VARCHAR(255) NULL,

    -- Datos de cálculo
    `sueldo_base`               DECIMAL(12,2) NOT NULL DEFAULT 0,
    `ultima_remuneracion`       DECIMAL(12,2) NOT NULL DEFAULT 0 COMMENT 'Base + haberes afectos último mes',
    `anios_servicio`            DECIMAL(5,2)  NOT NULL DEFAULT 0,
    `meses_servicio`            INT           NOT NULL DEFAULT 0,
    `dias_servicio`             INT           NOT NULL DEFAULT 0,

    -- Indemnizaciones
    `indem_anios_servicio`      DECIMAL(12,2) NOT NULL DEFAULT 0,
    `indem_aviso_previo`        DECIMAL(12,2) NOT NULL DEFAULT 0,
    `feriado_proporcional`      DECIMAL(12,2) NOT NULL DEFAULT 0,
    `otros_haberes`             DECIMAL(12,2) NOT NULL DEFAULT 0,
    `total_finiquito`           DECIMAL(12,2) NOT NULL DEFAULT 0,

    -- UF al momento del cálculo
    `uf_value`                  DECIMAL(10,2) NOT NULL DEFAULT 0,

    -- Estado
    `status`                    VARCHAR(20)   NOT NULL DEFAULT 'draft' COMMENT 'draft, signed',
    `notes`                     TEXT NULL,

    `created_at`                TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at`                TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `deleted_at`                TIMESTAMP NULL,

    PRIMARY KEY (`id`),
    FOREIGN KEY (`user_personal_info_id`) REFERENCES `user_personal_info`(`id`) ON UPDATE CASCADE ON DELETE CASCADE,
    FOREIGN KEY (`contract_id`) REFERENCES `contracts_employees`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
