/**
 * Cierre de período (Proceso del mes). Un mes cerrado (sys_procesos.status = 'cerrado')
 * no admite cambios en liquidaciones ni en las novedades que las alimentan.
 */
const { nombrePeriodo } = require('./procesoService');

class PeriodoCerradoError extends Error {
    constructor(year, month) {
        super(`${nombrePeriodo(year, month)} está cerrado: no se puede modificar. Un administrador puede reabrirlo desde Proceso del mes.`);
        this.status = 423;
    }
}

const estaCerrado = async (db, year, month) => {
    const p = await db('sys_procesos').where({ year: parseInt(year, 10), month: parseInt(month, 10) }).first();
    return p?.status === 'cerrado';
};

/** Lanza PeriodoCerradoError si el período está cerrado. */
const asegurarAbierto = async (db, year, month) => {
    if (await estaCerrado(db, year, month)) throw new PeriodoCerradoError(parseInt(year, 10), parseInt(month, 10));
};

/** Responde 423 si el error es de período cerrado; devuelve true si respondió. */
const responderSiCerrado = (res, error) => {
    if (error instanceof PeriodoCerradoError) {
        res.status(423).json({ success: false, cerrado: true, message: error.message });
        return true;
    }
    return false;
};

/** Registra un evento del proceso del mes (cierre, reapertura, descarga de archivo). */
const registrarEvento = (db, { year, month, tipo, companyId = null, userId = null, detalle = null }) =>
    db('sys_procesos_eventos').insert({ year, month, tipo, company_id: companyId, user_id: userId, detalle });

module.exports = { PeriodoCerradoError, estaCerrado, asegurarAbierto, responderSiCerrado, registrarEvento };
