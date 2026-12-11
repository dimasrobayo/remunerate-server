/**
 * Mes de proceso e indicadores (variables generales) por período.
 *
 * - sys_procesos:       meses de remuneraciones; uno solo con is_current = 1 por tenant.
 * - sys_general_values: un registro de indicadores por (year, month).
 *
 * Todas las funciones reciben la conexión knex del tenant (req.db).
 */

const MESES = ['', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio',
    'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

// Campos de indicadores editables (DECIMAL en BD → MariaDB los devuelve como string)
const VALUE_FIELDS = [
    'value_uf', 'value_uf_anterior', 'value_utm', 'renta_minima',
    'tope_imponible_afp', 'tope_imponible_seguro_cesantia', 'tope_imponible_sistema_antiguo',
    'seguro_invalidez_sobrevivencia', 'escala_1a',
    'expectativa_vida', 'rentabilidad_protegida', 'pct_ccaf_salud',
];

// Campos que pueden quedar en null (columnas NULL en BD: aún no informados para el período)
const NULLABLE_FIELDS = ['value_uf_anterior', 'expectativa_vida', 'rentabilidad_protegida', 'pct_ccaf_salud'];

const nombrePeriodo = (year, month) => `${MESES[month]} ${year}`;

/**
 * Rangos posibles de cada indicador. Fuera de rango es casi seguro un error de digitación
 * (ej. UTM 72,15 en vez de 72.151) y se rechaza: un valor así multiplica el impuesto por mil.
 */
const RANGOS = {
    value_uf:                       { min: 10000,  max: 200000,  etiqueta: 'UF' },
    value_uf_anterior:              { min: 10000,  max: 200000,  etiqueta: 'UF mes anterior' },
    value_utm:                      { min: 10000,  max: 500000,  etiqueta: 'UTM' },
    renta_minima:                   { min: 100000, max: 5000000, etiqueta: 'Ingreso mínimo' },
    escala_1a:                      { min: 0,      max: 5000000, etiqueta: 'Escala 1 A' },
    tope_imponible_afp:             { min: 10,     max: 500,     etiqueta: 'Tope AFP (UF)' },
    tope_imponible_seguro_cesantia: { min: 10,     max: 500,     etiqueta: 'Tope cesantía (UF)' },
    tope_imponible_sistema_antiguo: { min: 10,     max: 500,     etiqueta: 'Tope sistema antiguo (UF)' },
    seguro_invalidez_sobrevivencia: { min: 0,      max: 10,      etiqueta: 'SIS (%)' },
    expectativa_vida:               { min: 0,      max: 10,      etiqueta: 'Expectativa de Vida (%)' },
    rentabilidad_protegida:         { min: 0,      max: 10,      etiqueta: 'Rentabilidad Protegida (%)' },
    pct_ccaf_salud:                 { min: 0,      max: 7,       etiqueta: 'CCAF del 7% salud (%)' },
};
// Indicadores que mes a mes cambian poco: una variación mayor se advierte (no se bloquea)
const VARIACION_MAXIMA = { value_uf: 0.05, value_utm: 0.05, renta_minima: 0.15 };

/**
 * Valida indicadores antes de guardarlos.
 * @param {Object} valores   indicadores a guardar (solo los presentes se validan)
 * @param {Object} anterior  indicadores del mes anterior (para advertir variaciones), o null
 * @returns {{ errores: string[], advertencias: string[] }}
 */
const validarIndicadores = (valores, anterior = null) => {
    const errores = [];
    const advertencias = [];
    const fmt = (n) => Number(n).toLocaleString('es-CL', { maximumFractionDigits: 2 });
    for (const [campo, r] of Object.entries(RANGOS)) {
        const v = valores[campo];
        if (v === undefined || v === null || v === '') continue;
        const n = parseFloat(v);
        if (isNaN(n) || n < r.min || n > r.max) {
            errores.push(`${r.etiqueta}: ${isNaN(n) ? 'valor no numérico' : fmt(n)} está fuera del rango posible (${fmt(r.min)} a ${fmt(r.max)}). Revise si faltan o sobran dígitos.`);
        }
    }
    if (anterior) {
        for (const [campo, max] of Object.entries(VARIACION_MAXIMA)) {
            const v = parseFloat(valores[campo]);
            const a = parseFloat(anterior[campo]);
            if (!v || !a) continue;
            const variacion = (v - a) / a;
            if (Math.abs(variacion) > max) {
                advertencias.push(`${RANGOS[campo].etiqueta} varía ${fmt(variacion * 100)} % respecto del mes anterior (${fmt(a)} → ${fmt(v)}). Verifique el valor.`);
            }
        }
    }
    return { errores, advertencias };
};

/** Suma `delta` meses a un período. shiftMonth(2026, 12, 1) → { year: 2027, month: 1 } */
const shiftMonth = (year, month, delta) => {
    const index = year * 12 + (month - 1) + delta;
    return { year: Math.floor(index / 12), month: (index % 12) + 1 };
};

const isValidPeriodo = (year, month) =>
    Number.isInteger(year) && year >= 2000 && year <= 2100 &&
    Number.isInteger(month) && month >= 1 && month <= 12;

/** Convierte los DECIMAL a número. Los NULLABLE_FIELDS pueden quedar null. */
const normalizeValues = (row) => {
    if (!row) return null;
    const out = { ...row };
    for (const f of VALUE_FIELDS) {
        if (NULLABLE_FIELDS.includes(f)) {
            out[f] = row[f] === null || row[f] === undefined ? null : parseFloat(row[f]) || 0;
        } else {
            out[f] = parseFloat(row[f]) || 0;
        }
    }
    return out;
};

/**
 * Toma solo los campos de indicadores presentes y numéricos en `data`.
 * Solo los NULLABLE_FIELDS aceptan null (el resto son NOT NULL en BD y se ignoran si vienen vacíos).
 */
const pickValues = (data) => {
    const out = {};
    for (const f of VALUE_FIELDS) {
        const v = data[f];
        if (v === null && NULLABLE_FIELDS.includes(f)) { out[f] = null; continue; }
        if (v === undefined || v === null || v === '') continue;
        const n = parseFloat(v);
        if (!isNaN(n)) out[f] = n;
    }
    return out;
};

/** Mes de proceso vigente. Si no existe (tenant nuevo), crea el mes anterior al calendario. */
const getCurrentProceso = async (db) => {
    const current = await db('sys_procesos').where({ is_current: 1 }).first();
    if (current) return current;

    const now = new Date();
    const { year, month } = shiftMonth(now.getFullYear(), now.getMonth() + 1, -1);
    await db('sys_procesos')
        .insert({ year, month, is_current: 1 })
        .onConflict(['year', 'month'])
        .merge({ is_current: 1 });
    return db('sys_procesos').where({ is_current: 1 }).first();
};

/** Indicadores de un período, o null si no hay. */
const getGeneralValues = async (db, year, month) => {
    const row = await db('sys_general_values')
        .where({ year, month })
        .whereNull('deleted_at')
        .first();
    return normalizeValues(row);
};

/** Indicadores del período más cercano anterior a (year, month); si no hay, el más reciente. */
const findNearestValues = async (db, year, month) => {
    const previous = await db('sys_general_values')
        .whereNull('deleted_at')
        .whereNotNull('year')
        .where(q => q.where('year', '<', year).orWhere(q2 => q2.where('year', year).where('month', '<', month)))
        .orderBy([{ column: 'year', order: 'desc' }, { column: 'month', order: 'desc' }])
        .first();
    if (previous) return normalizeValues(previous);

    const latest = await db('sys_general_values')
        .whereNull('deleted_at')
        .orderBy([{ column: 'year', order: 'desc' }, { column: 'month', order: 'desc' }, { column: 'id', order: 'desc' }])
        .first();
    return normalizeValues(latest);
};

/**
 * Crea o actualiza los indicadores de un período.
 * En una creación, los campos no enviados se completan con el período más cercano (o 0).
 */
const saveGeneralValues = async (db, year, month, data, origen = 'manual') => {
    const values = pickValues(data);
    const existing = await db('sys_general_values').where({ year, month }).first();

    if (existing) {
        await db('sys_general_values')
            .where({ id: existing.id })
            .update({ ...values, origen, deleted_at: null });
    } else {
        const base = (await findNearestValues(db, year, month)) || {};
        const row = { year, month, origen, deleted_at: null };
        for (const f of VALUE_FIELDS) {
            row[f] = values[f] !== undefined ? values[f] : (base[f] ?? (NULLABLE_FIELDS.includes(f) ? null : 0));
        }
        await db('sys_general_values').insert(row);
    }
    return getGeneralValues(db, year, month);
};

/**
 * Cambia el mes de proceso vigente. Crea el proceso si no existe y, si el período
 * no tiene indicadores, copia los del período más cercano con origen = 'copia'.
 */
const goToPeriodo = async (db, year, month) => {
    let copied = false;

    await db.transaction(async (trx) => {
        await trx('sys_procesos').where({ is_current: 1 }).update({ is_current: 0 });
        await trx('sys_procesos')
            .insert({ year, month, is_current: 1 })
            .onConflict(['year', 'month'])
            .merge({ is_current: 1 });

        const values = await getGeneralValues(trx, year, month);
        if (!values) {
            const source = await findNearestValues(trx, year, month);
            if (source) {
                const row = { year, month, origen: 'copia', deleted_at: null };
                for (const f of VALUE_FIELDS) row[f] = source[f];
                await trx('sys_general_values').insert(row);
                copied = true;
            }
        }
    });

    const proceso = await db('sys_procesos').where({ is_current: 1 }).first();
    const generalValues = await getGeneralValues(db, year, month);
    return { proceso, generalValues, copied };
};

/** Lista de procesos con conteo de liquidaciones por estado y origen de sus indicadores. */
const listProcesos = async (db) => {
    const [procesos, values, payrolls] = await Promise.all([
        db('sys_procesos').orderBy([{ column: 'year', order: 'desc' }, { column: 'month', order: 'desc' }]),
        db('sys_general_values').whereNull('deleted_at').whereNotNull('year').select('year', 'month', 'origen'),
        db('monthly_payrolls').select('year', 'month', 'status').count('id as total').groupBy('year', 'month', 'status'),
    ]);

    return procesos.map((p) => {
        const gv = values.find(v => v.year === p.year && v.month === p.month);
        const liq = { draft: 0, approved: 0, paid: 0 };
        payrolls
            .filter(r => r.year === p.year && r.month === p.month && liq[r.status] !== undefined)
            .forEach(r => { liq[r.status] = parseInt(r.total) || 0; });
        return {
            ...p,
            nombre: nombrePeriodo(p.year, p.month),
            indicadores: gv ? gv.origen : null,
            liquidaciones: liq,
        };
    });
};

module.exports = {
    MESES,
    VALUE_FIELDS,
    validarIndicadores,
    nombrePeriodo,
    shiftMonth,
    isValidPeriodo,
    normalizeValues,
    pickValues,
    getCurrentProceso,
    getGeneralValues,
    findNearestValues,
    saveGeneralValues,
    goToPeriodo,
    listProcesos,
};
