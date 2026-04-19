-- Préstamos otorgados a empleados
CREATE TABLE IF NOT EXISTS `user_prestamos` (
    `id`                    INT NOT NULL AUTO_INCREMENT,
    `user_personal_info_id` INT NOT NULL,
    `contract_id`           INT NOT NULL,
    `monto_total`           DECIMAL(12,2) NOT NULL,
    `cuotas_total`          INT NOT NULL,
    `cuota_mensual`         DECIMAL(12,2) NOT NULL,
    `cuotas_pagadas`        INT NOT NULL DEFAULT 0,
    `saldo_pendiente`       DECIMAL(12,2) NOT NULL,
    `fecha_inicio`          DATE NOT NULL COMMENT 'Mes desde el que empieza el descuento',
    `descripcion`           VARCHAR(255) NULL,
    `status`                VARCHAR(20) NOT NULL DEFAULT 'activo' COMMENT 'activo, pagado, anulado',
    `created_at`            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at`            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    `deleted_at`            TIMESTAMP NULL,
    PRIMARY KEY (`id`),
    FOREIGN KEY (`user_personal_info_id`) REFERENCES `user_personal_info`(`id`) ON UPDATE CASCADE ON DELETE CASCADE,
    FOREIGN KEY (`contract_id`) REFERENCES `contracts_employees`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Cuotas pagadas de cada préstamo
CREATE TABLE IF NOT EXISTS `user_prestamos_cuotas` (
    `id`            INT NOT NULL AUTO_INCREMENT,
    `prestamo_id`   INT NOT NULL,
    `payroll_id`    INT NULL COMMENT 'monthly_payrolls.id que generó el descuento',
    `numero_cuota`  INT NOT NULL,
    `monto`         DECIMAL(12,2) NOT NULL,
    `year`          INT NOT NULL,
    `month`         INT NOT NULL,
    `created_at`    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    FOREIGN KEY (`prestamo_id`) REFERENCES `user_prestamos`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
