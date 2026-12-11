-- Tasas de cotización AFP por período (cargo del trabajador y aporte del empleador de la Ley 21.735).
-- BD: CENTRAL (remunerate_tenancy). No destructiva e idempotente.
--
-- Previred las publica cada mes ("Tasa Cotización AFP"). Para un período se usa la vigencia
-- con mayor vigente_desde <= primer día del período. "Traer desde Previred" crea una vigencia
-- nueva solo si las tasas cambian. Reemplaza el % fijo guardado en sys_institutions.value.

CREATE TABLE IF NOT EXISTS param_tasas_afp (
    id               INT AUTO_INCREMENT PRIMARY KEY,
    vigente_desde    DATE          NOT NULL,
    codigo           CHAR(2)       NOT NULL COMMENT 'Código Previred (Tabla 10): 03 Cuprum, 05 Habitat, 08 Provida, 29 PlanVital, 33 Capital, 34 Modelo, 35 Uno',
    nombre           VARCHAR(40)   NOT NULL,
    tasa_trabajador  DECIMAL(5,2)  NOT NULL COMMENT '10% + comisión (%)',
    tasa_empleador   DECIMAL(5,2)  NOT NULL DEFAULT 0 COMMENT 'Aporte del empleador a la cuenta individual (Ley 21.735) (%)',
    origen           VARCHAR(20)   NOT NULL DEFAULT 'manual',
    fuente           VARCHAR(255)  NULL,
    created_at       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_param_tasas_afp (vigente_desde, codigo)
);

-- Previred, remuneraciones octubre 2026 (iguales en noviembre 2026)
INSERT IGNORE INTO param_tasas_afp (vigente_desde, codigo, nombre, tasa_trabajador, tasa_empleador, origen, fuente) VALUES
    ('2026-10-01', '33', 'Capital',   11.44, 0.10, 'manual', 'Previred, remuneraciones oct-2026'),
    ('2026-10-01', '03', 'Cuprum',    11.44, 0.10, 'manual', 'Previred, remuneraciones oct-2026'),
    ('2026-10-01', '05', 'Habitat',   11.27, 0.10, 'manual', 'Previred, remuneraciones oct-2026'),
    ('2026-10-01', '29', 'PlanVital', 11.16, 0.10, 'manual', 'Previred, remuneraciones oct-2026'),
    ('2026-10-01', '08', 'Provida',   11.45, 0.10, 'manual', 'Previred, remuneraciones oct-2026'),
    ('2026-10-01', '34', 'Modelo',    10.58, 0.10, 'manual', 'Previred, remuneraciones oct-2026'),
    ('2026-10-01', '35', 'Uno',       10.46, 0.10, 'manual', 'Previred, remuneraciones oct-2026');
