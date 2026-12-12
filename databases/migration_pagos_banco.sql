-- Pago de remuneraciones por banco: códigos oficiales de bancos, formas de pago y lotes de pago.
-- BD: cada TENANT. No destructiva e idempotente.
--
-- 1. Lista "Bancos" (sys_lists_id = 1): value_a = código oficial de la institución (CMF/SBIF),
--    el que exigen las nóminas bancarias. Se agregan los bancos que faltaban. Tenpo, prepago
--    Los Héroes y TAP Los Andes quedan en 0 (código sin confirmar: la revisión lo marca como error).
-- 2. Lista "Formas de Pago" (sys_lists_id = 19): tipos reales de abono y pagos fuera de nómina.
-- 3. pagos_lotes / pagos_lote_detalle: cada archivo generado es un lote; una liquidación no puede
--    estar en dos lotes vigentes (control de pago duplicado).

-- 1. Bancos: códigos oficiales
UPDATE sys_values_lists SET value_a = CASE item
    WHEN 'internacional' THEN 9   WHEN 'scotia'      THEN 14  WHEN 'mach'      THEN 16
    WHEN 'santander'     THEN 37  WHEN 'itau'        THEN 39  WHEN 'security'  THEN 49
    WHEN 'falabella'     THEN 51  WHEN 'ripley'      THEN 53  WHEN 'mercadopago' THEN 875
    ELSE value_a END
WHERE sys_lists_id = 1 AND item IN ('internacional','scotia','mach','santander','itau','security','falabella','ripley','mercadopago');

INSERT INTO sys_values_lists (sys_lists_id, item, name, value_a, value_b, value_c)
SELECT 1, b.item, b.name, b.codigo, 0, 0 FROM (
    SELECT 'bancochile'  item, 'Banco de Chile'         name, 1   codigo UNION ALL
    SELECT 'bancoestado',      'BancoEstado',                 12         UNION ALL
    SELECT 'bci',              'Banco BCI',                   16         UNION ALL
    SELECT 'bice',             'Banco BICE',                  28         UNION ALL
    SELECT 'hsbc',             'HSBC Bank Chile',             31         UNION ALL
    SELECT 'consorcio',        'Banco Consorcio',             55         UNION ALL
    SELECT 'coopeuch',         'Coopeuch',                    672
) b
WHERE NOT EXISTS (SELECT 1 FROM sys_values_lists v WHERE v.sys_lists_id = 1 AND v.item = b.item AND v.deleted_at IS NULL);

-- 2. Formas de pago (value_a: 1 = va en la nómina bancaria, 0 = se paga fuera de la nómina)
UPDATE sys_values_lists SET value_a = 1 WHERE sys_lists_id = 19 AND item = 'actacorr';
INSERT INTO sys_values_lists (sys_lists_id, item, name, value_a, value_b, value_c)
SELECT 19, f.item, f.name, f.nomina, 0, 0 FROM (
    SELECT 'actavista'  item, 'Abono en Cuenta Vista'   name, 1 nomina UNION ALL
    SELECT 'actarut',         'Abono en CuentaRUT',           1        UNION ALL
    SELECT 'actaahorro',      'Abono en Cuenta de Ahorro',    1        UNION ALL
    SELECT 'valevista',       'Vale Vista',                   0        UNION ALL
    SELECT 'cheque',          'Cheque',                       0        UNION ALL
    SELECT 'efectivo',        'Efectivo',                     0
) f
WHERE NOT EXISTS (SELECT 1 FROM sys_values_lists v WHERE v.sys_lists_id = 19 AND v.item = f.item AND v.deleted_at IS NULL);

-- 3. Lotes de pago
CREATE TABLE IF NOT EXISTS pagos_lotes (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    year            SMALLINT      NOT NULL,
    month           TINYINT       NOT NULL,
    company_id      INT           NOT NULL,
    formato         VARCHAR(40)   NOT NULL,
    banco_origen    SMALLINT      NULL COMMENT 'Código oficial del banco de la empresa',
    cuenta_origen   VARCHAR(30)   NULL,
    cantidad        INT           NOT NULL DEFAULT 0,
    total           DECIMAL(14,0) NOT NULL DEFAULT 0,
    archivo_nombre  VARCHAR(120)  NULL,
    archivo_hash    CHAR(64)      NULL COMMENT 'SHA-256 del archivo generado',
    status          VARCHAR(20)   NOT NULL DEFAULT 'generado' COMMENT 'generado | pagado | anulado',
    motivo_anulacion VARCHAR(255) NULL,
    created_by      INT           NULL,
    created_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY idx_lotes_periodo (year, month, company_id)
);

CREATE TABLE IF NOT EXISTS pagos_lote_detalle (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    lote_id         INT           NOT NULL,
    payroll_id      INT           NOT NULL,
    employee_id     INT           NOT NULL,
    rut             VARCHAR(15)   NOT NULL,
    nombre          VARCHAR(150)  NOT NULL,
    banco_codigo    SMALLINT      NOT NULL,
    tipo_cuenta     VARCHAR(20)   NOT NULL,
    numero_cuenta   VARCHAR(30)   NOT NULL,
    monto           DECIMAL(14,0) NOT NULL,
    KEY idx_detalle_lote (lote_id),
    KEY idx_detalle_payroll (payroll_id),
    CONSTRAINT fk_pagos_detalle_lote FOREIGN KEY (lote_id) REFERENCES pagos_lotes(id) ON DELETE CASCADE
);
