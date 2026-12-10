-- Agrega datos bancarios de la empresa a sys_companies
ALTER TABLE sys_companies
    ADD COLUMN IF NOT EXISTS banco_codigo       SMALLINT     NULL COMMENT 'Código SII del banco (ej: 37 = Santander)',
    ADD COLUMN IF NOT EXISTS numero_cuenta      VARCHAR(30)  NULL COMMENT 'Número de cuenta corriente de la empresa',
    ADD COLUMN IF NOT EXISTS tipo_cuenta        VARCHAR(20)  NULL COMMENT 'cuenta_corriente | cuenta_vista';
