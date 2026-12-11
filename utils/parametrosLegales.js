/**
 * Parámetros legales con vigencia (BD central): tasas, tabla del impuesto único y asignación familiar.
 *
 * Son normas nacionales, iguales para todos los tenants. Para un período se usa, por cada
 * parámetro, la fila con la mayor `vigente_desde` <= primer día del período. Así, recalcular
 * un mes antiguo aplica las reglas de ese momento y un cambio legal es solo una nueva vigencia.
 */
const centralDb = require('../config/centralDb');

const CLAVES_REQUERIDAS = [
    'pct_salud_legal',
    'pct_cesantia_trabajador_indefinido',
    'pct_cesantia_trabajador_plazo_fijo',
    'pct_cesantia_trabajador_11_anios',
    'pct_cesantia_empleador_indefinido',
    'pct_cesantia_empleador_plazo_fijo',
    'pct_cesantia_empleador_11_anios',
    'anios_cesantia_reducida',
];

const TRAMOS_ASIGNACION = ['A', 'B', 'C', 'D'];

const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map(); // 'YYYY-MM-01' -> { at, data }

class ParametrosLegalesError extends Error {}

const fechaPeriodo = (year, month) => `${year}-${String(month).padStart(2, '0')}-01`;

const vigenteDesde = (db) => db.raw("DATE_FORMAT(vigente_desde, '%Y-%m-%d') as vigente_desde");

/**
 * Arma el objeto de parámetros a partir de las filas vigentes (función pura).
 */
const buildParametros = (fecha, { legales = [], impuesto = [], asignacion = [], afp = [] }) => {
    const valores  = {};
    const vigencias = {};
    for (const row of legales) {
        if (!vigencias[row.clave] || row.vigente_desde > vigencias[row.clave]) {
            valores[row.clave]   = parseFloat(row.valor);
            vigencias[row.clave] = row.vigente_desde;
        }
    }

    const faltantes = CLAVES_REQUERIDAS.filter(c => valores[c] === undefined);
    if (faltantes.length) {
        throw new ParametrosLegalesError(`Faltan parámetros legales vigentes al ${fecha}: ${faltantes.join(', ')}.`);
    }
    if (!impuesto.length) {
        throw new ParametrosLegalesError(`No hay tabla de impuesto único vigente al ${fecha}.`);
    }

    const impuestoUnico = impuesto
        .map(r => ({
            tramo:  r.tramo,
            desde:  parseFloat(r.desde_utm),
            hasta:  r.hasta_utm === null ? Infinity : parseFloat(r.hasta_utm),
            tasa:   parseFloat(r.factor),
            rebaja: parseFloat(r.rebaja_utm),
        }))
        .sort((a, b) => a.desde - b.desde);

    let asignacionFamiliar = null;
    if (asignacion.length) {
        asignacionFamiliar = {};
        for (const r of asignacion) {
            asignacionFamiliar[r.tramo] = {
                monto: parseFloat(r.monto) || 0,
                desde: parseFloat(r.renta_desde) || 0,
                hasta: r.renta_hasta === null ? null : parseFloat(r.renta_hasta),
            };
        }
    }

    // Tasas AFP del período por código Previred: { '08': { nombre, trabajador, empleador } }
    let tasasAfp = null;
    if (afp.length) {
        tasasAfp = {};
        for (const r of afp) {
            tasasAfp[r.codigo] = {
                nombre:     r.nombre,
                trabajador: parseFloat(r.tasa_trabajador) || 0,
                empleador:  parseFloat(r.tasa_empleador) || 0,
            };
        }
    }

    return {
        fecha,
        valores,
        impuestoUnico,
        asignacionFamiliar,
        tasasAfp,
        vigencias: {
            valores:            vigencias,
            impuestoUnico:      impuesto[0].vigente_desde,
            asignacionFamiliar: asignacion[0]?.vigente_desde || null,
            tasasAfp:           afp[0]?.vigente_desde || null,
        },
        fuentes: {
            impuestoUnico:      impuesto[0].fuente || null,
            asignacionFamiliar: asignacion[0]?.fuente || null,
            tasasAfp:           afp[0]?.fuente || null,
        },
    };
};

/**
 * Filas de la última vigencia <= fecha de una tabla con varias filas por vigencia.
 */
const filasVigentes = async (db, table, fecha) => {
    const ultima = await db(table)
        .where('vigente_desde', '<=', fecha)
        .select(db.raw("DATE_FORMAT(MAX(vigente_desde), '%Y-%m-%d') as v"))
        .first();
    if (!ultima?.v) return [];
    return db(table)
        .where('vigente_desde', ultima.v)
        .select('*', vigenteDesde(db));
};

/**
 * Parámetros legales vigentes para un período.
 * @throws {ParametrosLegalesError} si faltan tasas o la tabla de impuesto
 */
const getParametrosLegales = async (year, month, db = centralDb) => {
    const fecha  = fechaPeriodo(year, month);
    const cached = cache.get(fecha);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.data;

    const [legales, impuesto, asignacion, afp] = await Promise.all([
        db('param_legales').where('vigente_desde', '<=', fecha).select('clave', 'valor', vigenteDesde(db)),
        filasVigentes(db, 'param_impuesto_unico', fecha),
        filasVigentes(db, 'param_asignacion_familiar', fecha),
        filasVigentes(db, 'param_tasas_afp', fecha),
    ]);

    const data = buildParametros(fecha, { legales, impuesto, asignacion, afp });
    cache.set(fecha, { at: Date.now(), data });
    return data;
};

const clearCache = () => cache.clear();

/**
 * Registra los montos de asignación familiar leídos desde Previred para un período.
 * Solo crea una nueva vigencia si los montos o rangos difieren de los vigentes.
 *
 * @param {Object} tramos { A: { monto, desde, hasta }, ... }
 * @returns {{ actualizado: boolean, vigente_desde: string }}
 */
const saveAsignacionFamiliar = async (year, month, tramos, db = centralDb) => {
    const fecha = fechaPeriodo(year, month);
    if (!TRAMOS_ASIGNACION.every(t => tramos?.[t])) {
        throw new ParametrosLegalesError('Tabla de asignación familiar incompleta (se esperan tramos A, B, C y D).');
    }

    const actuales = await filasVigentes(db, 'param_asignacion_familiar', fecha);
    const iguales = actuales.length === TRAMOS_ASIGNACION.length && actuales.every(r => {
        const t = tramos[r.tramo];
        const hasta = r.renta_hasta === null ? null : parseFloat(r.renta_hasta);
        return t && parseFloat(r.monto) === t.monto && parseFloat(r.renta_desde) === t.desde && hasta === t.hasta;
    });
    if (iguales) return { actualizado: false, vigente_desde: actuales[0].vigente_desde };

    const filas = TRAMOS_ASIGNACION.map(tramo => ({
        vigente_desde: fecha,
        tramo,
        renta_desde: tramos[tramo].desde,
        renta_hasta: tramos[tramo].hasta,
        monto:       tramos[tramo].monto,
        origen:      'previred',
        fuente:      `Previred, remuneraciones ${String(month).padStart(2, '0')}-${year}`,
    }));
    await db('param_asignacion_familiar').insert(filas).onConflict(['vigente_desde', 'tramo']).merge();
    clearCache();
    return { actualizado: true, vigente_desde: fecha };
};

/**
 * Registra las tasas AFP leídas desde Previred para un período (nueva vigencia solo si cambian).
 * @param {Object} tasas { '08': { nombre, trabajador, empleador }, ... }
 */
const saveTasasAfp = async (year, month, tasas, origen = 'previred', db = centralDb) => {
    const fecha = fechaPeriodo(year, month);
    const codigos = Object.keys(tasas || {});
    if (codigos.length < 5) throw new ParametrosLegalesError('Tabla de tasas AFP incompleta.');

    const actuales = await filasVigentes(db, 'param_tasas_afp', fecha);
    const iguales = actuales.length === codigos.length && actuales.every(r => {
        const t = tasas[r.codigo];
        return t && parseFloat(r.tasa_trabajador) === t.trabajador && parseFloat(r.tasa_empleador) === t.empleador;
    });
    if (iguales) return { actualizado: false, vigente_desde: actuales[0].vigente_desde };

    const filas = codigos.map(codigo => ({
        vigente_desde:   fecha,
        codigo,
        nombre:          tasas[codigo].nombre,
        tasa_trabajador: tasas[codigo].trabajador,
        tasa_empleador:  tasas[codigo].empleador,
        origen,
        fuente:          `Previred, remuneraciones ${String(month).padStart(2, '0')}-${year}`,
    }));
    await db('param_tasas_afp').insert(filas).onConflict(['vigente_desde', 'codigo']).merge();
    clearCache();
    return { actualizado: true, vigente_desde: fecha };
};

module.exports = {
    saveTasasAfp,
    getParametrosLegales,
    buildParametros,
    saveAsignacionFamiliar,
    clearCache,
    ParametrosLegalesError,
    CLAVES_REQUERIDAS,
};
