/**
 * Motor de cálculo de remuneraciones chileno.
 * Resuelve fórmulas de conceptos y calcula descuentos legales.
 *
 * Variables disponibles en fórmulas:
 *   $sueldoBase      - sueldo base del contrato
 *   $totalHabe       - suma de haberes afectos (21xx) — base imponible AFP/Salud/Cesantía
 *   $totalHabeExento - suma de haberes exentos (23xx)
 *   $ingresoMini     - renta mínima (sys_general_values)
 *   $uf              - valor UF (sys_general_values)
 *   $utm             - valor UTM (sys_general_values)
 *   $topAfp          - tope imponible AFP en UF * UF
 *   $topCesantia     - tope imponible cesantía en UF * UF
 *   $pctAfp          - porcentaje AFP del empleado (ej: 11.45)
 *   $pctSalud        - porcentaje salud del empleado (ej: 7)
 */

// payroll_templates_type: 1=Haberes Afectos, 2=Haberes Exentos, 3=Descuentos Legales, 4=Otros Descuentos
// Esta categoría es la fuente de verdad para clasificar cada concepto de la planilla.
const TYPES = {
    HABER_AFECTO:   1,
    HABER_EXENTO:   2,
    DESC_LEGAL:     3,
    OTRO_DESCUENTO: 4,
};

// Clasificación por payroll_templates_type (definido en la planilla del empleado)
// Es la fuente de verdad: el usuario eligió explícitamente la categoría al cargar el concepto.
const isHaberAfecto   = (pt) => pt.payroll_templates_type === TYPES.HABER_AFECTO;
const isHaberExento   = (pt) => pt.payroll_templates_type === TYPES.HABER_EXENTO;
const isDescLegal     = (pt) => pt.payroll_templates_type === TYPES.DESC_LEGAL;
const isOtroDescuento = (pt) => pt.payroll_templates_type === TYPES.OTRO_DESCUENTO;

/**
 * Evalúa una fórmula string reemplazando variables y funciones.
 * @param {string} formula
 * @param {Object} vars
 * @returns {number}
 */
const evalFormula = (formula, vars) => {
    if (!formula || formula.trim() === '') return null;

    let expr = formula;

    // Reemplazar variables $nombre (case-insensitive)
    Object.entries(vars).forEach(([key, value]) => {
        expr = expr.replace(new RegExp('\\$' + key, 'gi'), value);
    });

    // Soporte para min() y max()
    expr = expr.replace(/min\(([^,]+),([^)]+)\)/g, (_, a, b) => {
        return `Math.min(${a},${b})`;
    });
    expr = expr.replace(/max\(([^,]+),([^)]+)\)/g, (_, a, b) => {
        return `Math.max(${a},${b})`;
    });

    try {
        // eslint-disable-next-line no-new-func
        const result = Function('"use strict"; return (' + expr + ')')();
        return Math.round(result);
    } catch (e) {
        console.error('Error evaluando fórmula:', formula, '->', expr, e.message);
        return null;
    }
};

/**
 * Calcula todos los montos de una plantilla de remuneración.
 *
 * @param {Array}  payrollTemplates - conceptos del empleado con sysConcept y remunerationBook
 * @param {Object} contract         - contrato activo del empleado
 * @param {Object} healthPension    - datos AFP/salud del empleado
 * @param {Object} generalValues    - sys_general_values
 * @param {Object} afpInstitution   - institución AFP del empleado { name, value }
 * @param {Object} saludInstitution - institución salud del empleado { name, value }
 * @returns {Array} payrollTemplates con amount calculado
 */
const calculatePayroll = (payrollTemplates, contract, healthPension, generalValues, afpInstitution, saludInstitution) => {
    const sueldoBase  = contract?.sueldo_base || 0;
    const uf          = generalValues?.value_uf || 0;
    const utm         = generalValues?.value_utm || 0;
    const ingresoMini = generalValues?.renta_minima || 0;
    const topAfp      = Math.round(generalValues?.tope_imponible_afp * uf) || 0;
    const topCesantia = Math.round(generalValues?.tope_imponible_seguro_cesantia * uf) || 0;
    const pctAfp      = afpInstitution?.value || 0;
    const pctSalud    = saludInstitution?.value || 7;

    // Paso 1: resolver conceptos con value_contract=1 y calcular haberes fijos
    let totalHabe      = 0;
    let totalHabeExento = 0;

    // Primera pasada: haberes (necesitamos totalHabe para fórmulas que dependen de él)
    const resolved = payrollTemplates.map(pt => {
        const concept = pt.sysConcept;
        const code    = concept?.remunerationBook?.code || '';
        let amount    = pt.amount;

        if (concept?.value_contract === 1) {
            amount = sueldoBase;
        }

        return { ...pt, amount, _code: code };
    });

    // Sumar haberes fijos para tener totalHabe base (sin fórmulas)
    resolved.forEach(pt => {
        if (!pt.sysConcept?.formula && pt.amount) {
            if (isHaberAfecto(pt))  totalHabe       += pt.amount;
            if (isHaberExento(pt))  totalHabeExento += pt.amount;
        }
    });

    // Paso 2: evaluar fórmulas con el contexto completo
    const vars = {
        sueldoBase, totalHabe, totalHabeExento,
        ingresoMini, uf, utm,
        topAfp, topCesantia,
        pctAfp, pctSalud
    };

    const withFormulas = resolved.map(pt => {
        const formula = pt.sysConcept?.formula;

        if (formula && formula.trim() !== '') {
            const calculated = evalFormula(formula, vars);
            if (calculated !== null) {
                // Actualizar totales con el valor calculado
                if (isHaberAfecto(pt))  totalHabe       += calculated;
                if (isHaberExento(pt))  totalHabeExento += calculated;
                return { ...pt, amount: calculated };
            }
        }
        return pt;
    });

    // Paso 3: calcular descuentos legales por código
    // Base imponible = totalHabe (todos los haberes afectos, incluye gratificación y otros)
    // topado al tope imponible AFP según art. 16 DL 3.500
    const baseImponibleAfp      = Math.min(totalHabe, topAfp);
    const baseImponibleCesantia = Math.min(totalHabe, topCesantia);

    const final = withFormulas.map(pt => {
        const code = pt._code;
        let amount = pt.amount;

        // Solo calcular si no tiene monto manual ni fórmula
        if (!amount && !pt.sysConcept?.formula) {
            if (code === '3141') { // Cotización AFP (base: totalHabe afectos topado)
                amount = Math.round(baseImponibleAfp * (pctAfp / 100));
            } else if (code === '3143') { // Cotización Salud (base: totalHabe afectos topado)
                amount = Math.round(baseImponibleAfp * (pctSalud / 100));
            } else if (code === '3151') { // Seguro Cesantía trabajador 0.6% (base: totalHabe topado)
                amount = Math.round(baseImponibleCesantia * 0.006);
            } else if (code === '3161') { // Impuesto Único (base imponible = totalHabe - AFP - Salud)
                const descAfp   = Math.round(baseImponibleAfp * (pctAfp / 100));
                const descSalud = Math.round(baseImponibleAfp * (pctSalud / 100));
                const baseImpuesto = totalHabe - descAfp - descSalud;
                amount = calcularImpuestoUnico(baseImpuesto, utm);
            }
        }

        const { _code, ...rest } = pt;
        return { ...rest, amount: amount || null };
    });

    return final;
};

/**
 * Tabla de impuesto único 2024 (art. 43 LIR) — tramos en UTM.
 * Fuente: SII Chile
 */
const calcularImpuestoUnico = (baseImponible, utm) => {
    if (!utm || !baseImponible || baseImponible <= 0) return 0;

    const enUTM = baseImponible / utm;

    const tramos = [
        { desde: 0,     hasta: 13.5,  tasa: 0,     rebaja: 0       },
        { desde: 13.5,  hasta: 30,    tasa: 0.04,  rebaja: 0.54    },
        { desde: 30,    hasta: 50,    tasa: 0.08,  rebaja: 1.74    },
        { desde: 50,    hasta: 70,    tasa: 0.135, rebaja: 4.49    },
        { desde: 70,    hasta: 90,    tasa: 0.23,  rebaja: 11.14   },
        { desde: 90,    hasta: 120,   tasa: 0.304, rebaja: 17.8    },
        { desde: 120,   hasta: 150,   tasa: 0.35,  rebaja: 23.32   },
        { desde: 150,   hasta: Infinity, tasa: 0.40, rebaja: 30.82 },
    ];

    const tramo = tramos.find(t => enUTM > t.desde && enUTM <= t.hasta);
    if (!tramo || tramo.tasa === 0) return 0;

    const impuesto = (enUTM * tramo.tasa - tramo.rebaja) * utm;
    return Math.max(0, Math.round(impuesto));
};

module.exports = { calculatePayroll, evalFormula };
