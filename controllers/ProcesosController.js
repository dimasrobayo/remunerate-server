const {
    nombrePeriodo, shiftMonth, isValidPeriodo, getCurrentProceso, getGeneralValues, goToPeriodo, listProcesos,
} = require('../utils/procesoService');
const { calcularLiquidacion } = require('./LiquidationController');
const { getParametrosLegales, ParametrosLegalesError } = require('../utils/parametrosLegales');
const { asegurarAbierto, responderSiCerrado } = require('../utils/periodoCerrado');

/** Respuesta común: mes de proceso + sus indicadores */
const procesoPayload = (proceso, generalValues) => ({
    proceso: { ...proceso, nombre: nombrePeriodo(proceso.year, proceso.month) },
    generalValues,
});

/**
 * GET /api/procesos/actual
 * Mes de proceso vigente y sus indicadores.
 */
const actual = async (req, res) => {
    try {
        const proceso = await getCurrentProceso(req.db);
        const generalValues = await getGeneralValues(req.db, proceso.year, proceso.month);
        return res.status(200).json({ success: true, data: procesoPayload(proceso, generalValues) });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al obtener el mes de proceso.', error: error.message });
    }
};

/**
 * GET /api/procesos
 * Listado de procesos con conteo de liquidaciones por estado.
 */
const index = async (req, res) => {
    try {
        await getCurrentProceso(req.db); // asegura que exista al menos uno
        const data = await listProcesos(req.db);
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al listar los procesos.', error: error.message });
    }
};

/** Cambia el mes de proceso y responde con el nuevo estado. */
const cambiarA = async (req, res, year, month) => {
    const { proceso, generalValues, copied } = await goToPeriodo(req.db, year, month);
    const nombre = nombrePeriodo(year, month);

    let message = `Mes de proceso cambiado a ${nombre}.`;
    if (copied) message += ' Se copiaron los indicadores del mes anterior: actualícelos antes de calcular.';
    if (!generalValues) message += ' No hay indicadores cargados: ingréselos antes de calcular.';

    return res.status(200).json({
        success: true,
        message,
        copied,
        data: procesoPayload(proceso, generalValues),
    });
};

/**
 * POST /api/procesos/siguiente  |  POST /api/procesos/anterior
 */
const mover = (delta) => async (req, res) => {
    try {
        const current = await getCurrentProceso(req.db);
        const { year, month } = shiftMonth(current.year, current.month, delta);
        return await cambiarA(req, res, year, month);
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al cambiar el mes de proceso.', error: error.message });
    }
};

/**
 * POST /api/procesos/ir   body: { year, month }
 */
const ir = async (req, res) => {
    try {
        const year = parseInt(req.body.year);
        const month = parseInt(req.body.month);
        if (!isValidPeriodo(year, month)) {
            return res.status(400).json({ success: false, message: 'Período inválido. Indique año y mes (1-12).' });
        }
        return await cambiarA(req, res, year, month);
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al cambiar el mes de proceso.', error: error.message });
    }
};

/**
 * POST /api/procesos/actualizar
 * "Actualizar datos del proceso con los valores de los indicadores":
 * recalcula las liquidaciones en borrador del mes de proceso. Aprobadas y pagadas no se tocan.
 */
const actualizar = async (req, res) => {
    try {
        const proceso = await getCurrentProceso(req.db);
        const { year, month } = proceso;
        const nombre = nombrePeriodo(year, month);
        await asegurarAbierto(req.db, year, month);

        const generalValues = await getGeneralValues(req.db, year, month);
        if (!generalValues) {
            return res.status(422).json({ success: false, message: `No hay indicadores cargados para ${nombre}.` });
        }

        const drafts = await req.db('monthly_payrolls')
            .where({ year, month, status: 'draft' })
            .select('employee_id');

        const errores = [];
        let recalculadas = 0;
        for (const { employee_id } of drafts) {
            const result = await calcularLiquidacion(req, { userId: employee_id, year, month });
            if (result.status === 200) {
                recalculadas += 1;
            } else {
                errores.push({ employee_id, message: result.payload?.message || 'Error desconocido.' });
            }
        }

        const message = drafts.length === 0
            ? `No hay liquidaciones en borrador en ${nombre}.`
            : `${recalculadas} de ${drafts.length} liquidaciones en borrador de ${nombre} recalculadas.`;

        return res.status(200).json({
            success: errores.length === 0,
            message,
            data: { total: drafts.length, recalculadas, errores },
        });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: 'Error al actualizar los datos del proceso.', error: error.message });
    }
};

/**
 * GET /api/procesos/parametros-legales?year=&month=
 * Parámetros legales vigentes para el período (por defecto, el mes de proceso):
 * tasas, tabla del impuesto único y asignación familiar. Solo lectura: son normas
 * nacionales administradas en la BD central.
 */
const parametrosLegales = async (req, res) => {
    try {
        let year  = parseInt(req.query.year);
        let month = parseInt(req.query.month);
        if (!year && !month) ({ year, month } = await getCurrentProceso(req.db));
        if (!isValidPeriodo(year, month)) {
            return res.status(400).json({ success: false, message: 'Período inválido. Indique año y mes (1-12).' });
        }

        const data = await getParametrosLegales(year, month);
        return res.status(200).json({
            success: true,
            periodo: { year, month, nombre: nombrePeriodo(year, month) },
            // Infinity no existe en JSON: el último tramo se envía con hasta = null
            data: { ...data, impuestoUnico: data.impuestoUnico.map(t => ({ ...t, hasta: isFinite(t.hasta) ? t.hasta : null })) },
        });
    } catch (error) {
        if (error instanceof ParametrosLegalesError) {
            return res.status(422).json({ success: false, message: error.message });
        }
        return res.status(500).json({ success: false, message: 'Error al obtener los parámetros legales.', error: error.message });
    }
};

module.exports = {
    parametrosLegales,
    actual,
    index,
    siguiente: mover(1),
    anterior: mover(-1),
    ir,
    actualizar,
};
