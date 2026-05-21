-- Agrega columnas de licencias médicas a monthly_payrolls
ALTER TABLE monthly_payrolls
    ADD COLUMN IF NOT EXISTS descuento_prestamos   DECIMAL(12,2) NOT NULL DEFAULT 0   AFTER total_descuentos,
    ADD COLUMN IF NOT EXISTS monto_horas_extra      DECIMAL(12,2) NOT NULL DEFAULT 0   AFTER descuento_prestamos,
    ADD COLUMN IF NOT EXISTS descuento_licencias    DECIMAL(12,2) NOT NULL DEFAULT 0   AFTER monto_horas_extra,
    ADD COLUMN IF NOT EXISTS dias_licencia          INT          NOT NULL DEFAULT 0   AFTER descuento_licencias,
    ADD COLUMN IF NOT EXISTS licencias_data         JSON                     NULL       AFTER dias_licencia;
