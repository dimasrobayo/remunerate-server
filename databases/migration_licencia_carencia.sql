-- Licencias médicas: si la empresa paga los 3 primeros días ("carencia") de las licencias de
-- 10 días o menos por enfermedad o accidente común. Por ley no los paga nadie (DFL 44, art. 14);
-- algunas empresas los pagan por contrato o convenio colectivo.
-- BD: cada TENANT. No destructiva e idempotente. Por defecto 0 = regla legal (se descuentan).
ALTER TABLE sys_companies
    ADD COLUMN IF NOT EXISTS licencia_paga_carencia TINYINT(1) NOT NULL DEFAULT 0
    COMMENT 'Empresa paga los 3 primeros días de licencias de 10 días o menos' AFTER tipo_cuenta;
