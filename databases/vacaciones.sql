-- Saldo de vacaciones por empleado/contrato
CREATE TABLE IF NOT EXISTS `user_vacaciones_saldo` (
    `id`                    INT NOT NULL AUTO_INCREMENT,
    `user_personal_info_id` INT NOT NULL,
    `contract_id`           INT NOT NULL,
    `dias_habiles_acumulados` DECIMAL(8,2) NOT NULL DEFAULT 0 COMMENT 'Días hábiles devengados según art. 67',
    `dias_tomados`          DECIMAL(8,2) NOT NULL DEFAULT 0,
    `dias_pendientes`       DECIMAL(8,2) GENERATED ALWAYS AS (`dias_habiles_acumulados` - `dias_tomados`) STORED,
    `updated_at`            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_saldo` (`user_personal_info_id`, `contract_id`),
    FOREIGN KEY (`user_personal_info_id`) REFERENCES `user_personal_info`(`id`) ON UPDATE CASCADE ON DELETE CASCADE,
    FOREIGN KEY (`contract_id`) REFERENCES `contracts_employees`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Solicitudes de vacaciones
CREATE TABLE IF NOT EXISTS `user_vacaciones_solicitudes` (
    `id`                    INT NOT NULL AUTO_INCREMENT,
    `user_personal_info_id` INT NOT NULL,
    `contract_id`           INT NOT NULL,
    `fecha_inicio`          DATE NOT NULL,
    `fecha_fin`             DATE NOT NULL,
    `dias_habiles`          INT NOT NULL DEFAULT 0 COMMENT 'Días hábiles del período (excluye sábados y domingos)',
    `motivo`                VARCHAR(255) NULL,
    `status`                VARCHAR(20) NOT NULL DEFAULT 'pendiente' COMMENT 'pendiente, aprobada, rechazada',
    `aprobado_por`          INT NULL COMMENT 'users.id del admin que aprobó/rechazó',
    `nota_rechazo`          VARCHAR(255) NULL,
    `created_at`            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at`            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `deleted_at`            TIMESTAMP NULL,
    PRIMARY KEY (`id`),
    FOREIGN KEY (`user_personal_info_id`) REFERENCES `user_personal_info`(`id`) ON UPDATE CASCADE ON DELETE CASCADE,
    FOREIGN KEY (`contract_id`) REFERENCES `contracts_employees`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
