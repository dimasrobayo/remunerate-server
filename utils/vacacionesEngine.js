/**
 * Motor de cálculo de vacaciones — Art. 67 Código del Trabajo Chile.
 * 15 días hábiles por año trabajado (lunes a viernes).
 * Trabajadores con más de 10 años continuos en empresa: +1 día por cada 3 años extras.
 */

const DIAS_BASE = 15;

/**
 * Calcula días hábiles entre dos fechas (lunes a viernes, inclusive).
 */
const diasHabiles = (inicio, fin) => {
    const d1 = new Date(inicio);
    const d2 = new Date(fin);
    let count = 0;
    const cur = new Date(d1);
    while (cur <= d2) {
        const dow = cur.getDay();
        if (dow !== 0 && dow !== 6) count++;
        cur.setDate(cur.getDate() + 1);
    }
    return count;
};

/**
 * Calcula días hábiles devengados según art. 67.
 * @param {string} fechaInicio  - fecha inicio contrato (YYYY-MM-DD)
 * @param {string} fechaCorte   - fecha hasta la que se calcula (YYYY-MM-DD), default hoy
 * @returns {number} días hábiles acumulados (puede ser decimal)
 */
const calcularSaldo = (fechaInicio, fechaCorte = null) => {
    const inicio = new Date(fechaInicio);
    const corte  = fechaCorte ? new Date(fechaCorte) : new Date();

    const msTrabajados = corte - inicio;
    const diasTrabajados = msTrabajados / (1000 * 60 * 60 * 24);
    const aniosTrabajados = diasTrabajados / 365;

    // Días base proporcionales al tiempo trabajado
    const diasAcumulados = (DIAS_BASE / 365) * diasTrabajados;

    return Math.round(diasAcumulados * 100) / 100;
};

/**
 * Valida que una solicitud no exceda el saldo disponible
 * y que las fechas sean coherentes.
 */
const validarSolicitud = (fechaInicio, fechaFin, saldoPendiente) => {
    const errors = [];
    const d1 = new Date(fechaInicio);
    const d2 = new Date(fechaFin);

    if (d2 < d1) errors.push('La fecha de fin debe ser posterior a la de inicio.');

    const habiles = diasHabiles(fechaInicio, fechaFin);
    if (habiles < 1) errors.push('El período debe incluir al menos 1 día hábil.');
    if (habiles > saldoPendiente) errors.push(`Saldo insuficiente. Disponible: ${saldoPendiente} días, solicitados: ${habiles}.`);

    return { errors, diasHabiles: habiles };
};

module.exports = { calcularSaldo, diasHabiles, validarSolicitud };
