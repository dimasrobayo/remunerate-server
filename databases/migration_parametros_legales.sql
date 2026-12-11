-- Parámetros legales con vigencia: tasas, tabla del impuesto único y asignación familiar.
-- BD: CENTRAL (remunerate_tenancy). Son normas nacionales, iguales para todos los tenants.
-- No destructiva e idempotente (CREATE TABLE IF NOT EXISTS + INSERT IGNORE).
--
-- El motor toma, para cada período, la fila con la mayor vigente_desde <= primer día del período.
-- Un cambio legal se registra como una nueva vigencia; nunca se editan las filas antiguas.

CREATE TABLE IF NOT EXISTS param_legales (
    id             INT AUTO_INCREMENT PRIMARY KEY,
    clave          VARCHAR(60)   NOT NULL,
    valor          DECIMAL(12,4) NOT NULL,
    vigente_desde  DATE          NOT NULL,
    descripcion    VARCHAR(255)  NULL,
    fuente         VARCHAR(255)  NULL,
    created_at     TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at     TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_param_legales (clave, vigente_desde)
);

CREATE TABLE IF NOT EXISTS param_impuesto_unico (
    id             INT AUTO_INCREMENT PRIMARY KEY,
    vigente_desde  DATE          NOT NULL,
    tramo          TINYINT       NOT NULL,
    desde_utm      DECIMAL(8,2)  NOT NULL,
    hasta_utm      DECIMAL(8,2)  NULL COMMENT 'NULL = sin límite superior',
    factor         DECIMAL(6,4)  NOT NULL,
    rebaja_utm     DECIMAL(8,2)  NOT NULL,
    fuente         VARCHAR(255)  NULL,
    created_at     TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_param_impuesto (vigente_desde, tramo)
);

CREATE TABLE IF NOT EXISTS param_asignacion_familiar (
    id             INT AUTO_INCREMENT PRIMARY KEY,
    vigente_desde  DATE          NOT NULL,
    tramo          CHAR(1)       NOT NULL COMMENT 'A, B, C, D',
    renta_desde    DECIMAL(12,0) NOT NULL DEFAULT 0,
    renta_hasta    DECIMAL(12,0) NULL COMMENT 'NULL = sin límite superior',
    monto          DECIMAL(10,0) NOT NULL COMMENT 'Monto por carga; inválidas reciben el doble',
    origen         VARCHAR(20)   NOT NULL DEFAULT 'manual' COMMENT 'manual | previred',
    fuente         VARCHAR(255)  NULL,
    created_at     TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_param_asignacion (vigente_desde, tramo)
);

-- Tasas (Ley 19.728 seguro de cesantía; DL 3.500 / Ley 18.469 salud)
INSERT IGNORE INTO param_legales (clave, valor, vigente_desde, descripcion, fuente) VALUES
    ('pct_salud_legal',                   7.0000, '1981-05-01', 'Cotización legal de salud (%) y tope de rebaja tributaria', 'DL 3.500 / Ley 18.469'),
    ('pct_cesantia_trabajador_indefinido', 0.6000, '2002-10-01', 'Seguro de cesantía, aporte trabajador, contrato indefinido (%)', 'Ley 19.728 — verificado Previred nov-2026'),
    ('pct_cesantia_trabajador_plazo_fijo', 0.0000, '2002-10-01', 'Seguro de cesantía, aporte trabajador, plazo fijo / obra o faena (%)', 'Ley 19.728 — verificado Previred nov-2026'),
    ('pct_cesantia_trabajador_11_anios',   0.0000, '2002-10-01', 'Seguro de cesantía, aporte trabajador, indefinido con 11 años o más (%)', 'Ley 19.728 — verificado Previred nov-2026'),
    ('pct_cesantia_empleador_indefinido',  2.4000, '2002-10-01', 'Seguro de cesantía, aporte empleador, contrato indefinido (%)', 'Ley 19.728 — verificado Previred nov-2026'),
    ('pct_cesantia_empleador_plazo_fijo',  3.0000, '2002-10-01', 'Seguro de cesantía, aporte empleador, plazo fijo / obra o faena (%)', 'Ley 19.728 — verificado Previred nov-2026'),
    ('pct_cesantia_empleador_11_anios',    0.8000, '2002-10-01', 'Seguro de cesantía, aporte empleador, indefinido con 11 años o más (%)', 'Ley 19.728 — verificado Previred nov-2026'),
    ('anios_cesantia_reducida',           11.0000, '2002-10-01', 'Años de contrato indefinido desde los que rige la tasa reducida', 'Ley 19.728');

-- Impuesto único de segunda categoría, art. 43 N°1 LIR (tabla Ley 21.210).
-- Verificada contra la tabla mensual del SII de diciembre 2026.
INSERT IGNORE INTO param_impuesto_unico (vigente_desde, tramo, desde_utm, hasta_utm, factor, rebaja_utm, fuente) VALUES
    ('2020-01-01', 1,   0.00,  13.50, 0.0000,  0.00, 'Ley 21.210 — verificado SII dic-2026'),
    ('2020-01-01', 2,  13.50,  30.00, 0.0400,  0.54, 'Ley 21.210 — verificado SII dic-2026'),
    ('2020-01-01', 3,  30.00,  50.00, 0.0800,  1.74, 'Ley 21.210 — verificado SII dic-2026'),
    ('2020-01-01', 4,  50.00,  70.00, 0.1350,  4.49, 'Ley 21.210 — verificado SII dic-2026'),
    ('2020-01-01', 5,  70.00,  90.00, 0.2300, 11.14, 'Ley 21.210 — verificado SII dic-2026'),
    ('2020-01-01', 6,  90.00, 120.00, 0.3040, 17.80, 'Ley 21.210 — verificado SII dic-2026'),
    ('2020-01-01', 7, 120.00, 310.00, 0.3500, 23.32, 'Ley 21.210 — verificado SII dic-2026'),
    ('2020-01-01', 8, 310.00,   NULL, 0.4000, 38.82, 'Ley 21.210 — verificado SII dic-2026');

-- Asignación familiar (DFL 150). Montos publicados por Previred para remuneraciones de noviembre 2026.
-- Se actualiza sola al traer indicadores desde Previred cuando los montos cambian.
INSERT IGNORE INTO param_asignacion_familiar (vigente_desde, tramo, renta_desde, renta_hasta, monto, origen, fuente) VALUES
    ('2026-11-01', 'A',       0,  649039, 22601, 'manual', 'Previred, remuneraciones nov-2026'),
    ('2026-11-01', 'B',  649039,  947990, 13870, 'manual', 'Previred, remuneraciones nov-2026'),
    ('2026-11-01', 'C',  947990, 1478539,  4382, 'manual', 'Previred, remuneraciones nov-2026'),
    ('2026-11-01', 'D', 1478539,    NULL,     0, 'manual', 'Previred, remuneraciones nov-2026');
