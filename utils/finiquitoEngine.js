/**
 * Motor de cálculo de finiquitos chilenos — Art. 159, 160 y 161 Código del Trabajo.
 *
 * Causales:
 *   159_1  Mutuo acuerdo
 *   159_2  Renuncia voluntaria
 *   159_3  Muerte del trabajador
 *   159_4  Vencimiento del plazo (contrato plazo fijo)
 *   159_5  Conclusión del trabajo o servicio
 *   159_6  Caso fortuito o fuerza mayor
 *   160    Despido por causal grave (sin indemnización)
 *   161_1  Necesidades de la empresa (con indemnización + aviso previo)
 *   161_2  Desahucio (empleados de casa particular u otros — con indemnización)
 */

const CAUSALES_CON_INDEM     = ['161_1', '161_2'];
const CAUSALES_CON_AVISO     = ['161_1', '161_2'];
const TOPE_ANIOS             = 11;        // máximo 11 meses de indemnización
const TOPE_UF_MES            = 90;        // tope 90 UF por mes de indemnización
const DIAS_FERIADO_ANUAL     = 15;        // días hábiles de vacaciones por año (art. 67)

/**
 * Calcula días entre dos fechas (fecha_inicio → fecha_termino inclusive).
 */
const diasEntre = (inicio, termino) => {
    const d1 = new Date(inicio);
    const d2 = new Date(termino);
    return Math.max(0, Math.round((d2 - d1) / (1000 * 60 * 60 * 24)));
};

/**
 * Calcula años completos entre dos fechas.
 */
const aniosCompletos = (inicio, termino) => {
    const d1 = new Date(inicio);
    const d2 = new Date(termino);
    let anios = d2.getFullYear() - d1.getFullYear();
    const mes  = d2.getMonth()   - d1.getMonth();
    const dia  = d2.getDate()    - d1.getDate();
    if (mes < 0 || (mes === 0 && dia < 0)) anios--;
    return Math.max(0, anios);
};

/**
 * Calcula meses completos entre dos fechas.
 */
const mesesCompletos = (inicio, termino) => {
    const d1 = new Date(inicio);
    const d2 = new Date(termino);
    let meses = (d2.getFullYear() - d1.getFullYear()) * 12 + (d2.getMonth() - d1.getMonth());
    if (d2.getDate() < d1.getDate()) meses--;
    return Math.max(0, meses);
};

/**
 * Calcula el finiquito completo.
 *
 * @param {Object} params
 * @param {string} params.fechaInicio        - fecha inicio contrato (YYYY-MM-DD)
 * @param {string} params.fechaTermino       - fecha término (YYYY-MM-DD)
 * @param {string} params.causal             - código causal (ej: '161_1')
 * @param {number} params.ultimaRemuneracion - última remuneración mensual (base + haberes afectos)
 * @param {number} params.sueldoBase         - sueldo base del contrato
 * @param {number} params.ufValue            - valor UF vigente
 * @param {number} params.otrosHaberes       - otros montos a pagar (opcional)
 * @returns {Object} resultado del cálculo
 */
const calcularFiniquito = ({ fechaInicio, fechaTermino, causal, ultimaRemuneracion, sueldoBase, ufValue, otrosHaberes = 0 }) => {
    const dias   = diasEntre(fechaInicio, fechaTermino);
    const meses  = mesesCompletos(fechaInicio, fechaTermino);
    const anios  = aniosCompletos(fechaInicio, fechaTermino);

    const topeUFPesos = TOPE_UF_MES * ufValue;
    const baseIndem   = Math.min(ultimaRemuneracion, topeUFPesos);

    // Indemnización por años de servicio (solo causales 161)
    let indemAnios = 0;
    if (CAUSALES_CON_INDEM.includes(causal) && anios >= 1) {
        const aniosTope = Math.min(anios, TOPE_ANIOS);
        indemAnios = baseIndem * aniosTope;
    }

    // Indemnización sustitutiva de aviso previo (1 mes — asumimos siempre sin aviso)
    let indemAviso = 0;
    if (CAUSALES_CON_AVISO.includes(causal)) {
        indemAviso = baseIndem;
    }

    // Feriado proporcional: (días trabajados en el año en curso / 365) * 15 días hábiles * (remuneración diaria)
    const diasTrabajadosAnioActual = dias % 365;
    const remDiaria = ultimaRemuneracion / 30;
    const feriadoProporcional = Math.round((diasTrabajadosAnioActual / 365) * DIAS_FERIADO_ANUAL * remDiaria);

    const totalFiniquito = Math.round(indemAnios + indemAviso + feriadoProporcional + otrosHaberes);

    return {
        dias,
        meses,
        anios,
        baseIndem,
        indemAniosServicio:  Math.round(indemAnios),
        indemAvisoPrevio:    Math.round(indemAviso),
        feriadoProporcional: Math.round(feriadoProporcional),
        otrosHaberes:        Math.round(otrosHaberes),
        totalFiniquito,
        topeUFAplicado:      ultimaRemuneracion > topeUFPesos,
    };
};

module.exports = { calcularFiniquito };
