-- Proceso del mes: cierre de período y registro de eventos.
-- BD: cada TENANT. No destructiva e idempotente.
--
-- sys_procesos.status: 'abierto' | 'cerrado'. Un mes cerrado no admite recalcular, aprobar,
-- pagar ni eliminar liquidaciones, ni cambiar asistencia u horas extra del período.
-- sys_procesos_eventos: cierre, reapertura (con motivo) y descargas de archivos del mes.

ALTER TABLE sys_procesos
    ADD COLUMN IF NOT EXISTS closed_at   DATETIME NULL AFTER status,
    ADD COLUMN IF NOT EXISTS closed_by   INT(11)  NULL AFTER closed_at,
    ADD COLUMN IF NOT EXISTS reopened_at DATETIME NULL AFTER closed_by,
    ADD COLUMN IF NOT EXISTS reopened_by INT(11)  NULL AFTER reopened_at;

CREATE TABLE IF NOT EXISTS sys_procesos_eventos (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    year        SMALLINT     NOT NULL,
    month       TINYINT      NOT NULL,
    tipo        VARCHAR(40)  NOT NULL COMMENT 'cierre | reapertura | archivo_previred | archivo_lre | archivo_banco',
    company_id  INT          NULL,
    user_id     INT          NULL,
    detalle     VARCHAR(255) NULL,
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_eventos_periodo (year, month, tipo)
);
