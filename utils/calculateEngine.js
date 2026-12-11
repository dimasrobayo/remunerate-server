/**
 * Motor de cálculo de remuneraciones chileno.
 * Resuelve fórmulas de conceptos y calcula descuentos legales.
 *
 * Variables disponibles en fórmulas:
 *   $sueldoBase      - sueldo base del contrato
 *   $totalHabe       - suma de haberes afectos (21xx) — base imponible AFP/Salud/Cesantía.
 *                      Incluye horas extra y descuenta días no trabajados y atrasos.
 *   $totalHabeExento - suma de haberes exentos (23xx)
 *   $ingresoMini     - renta mínima (sys_general_values)
 *   $uf              - valor UF (sys_general_values)
 *   $utm             - valor UTM (sys_general_values)
 *   $topAfp          - tope imponible AFP en UF * UF
 *   $topCesantia     - tope imponible cesantía en UF * UF
 *   $pctAfp          - porcentaje AFP del empleado (ej: 11.45)
 *   $pctSalud        - porcentaje salud del empleado (ej: 7)
 *
 * Funciones disponibles: min(a, b, ...), max(a, b, ...)
 */

// payroll_templates_type: 1=Haberes Afectos, 2=Haberes Exentos, 3=Descuentos Legales, 4=Otros Descuentos
// Esta categoría es la fuente de verdad para clasificar cada concepto de la planilla.
const TYPES = {
    HABER_AFECTO:   1,
    HABER_EXENTO:   2,
    DESC_LEGAL:     3,
    OTRO_DESCUENTO: 4,
};

// Códigos LRE de los conceptos que calcula el motor
const CODES = {
    AFP:                 '3141',
    SALUD:               '3143',
    CESANTIA:            '3151',
    IMPUESTO:            '3161',
    ASIGNACION_FAMILIAR: '2311',
};

// Las tasas legales (salud, cesantía, impuesto, asignación familiar) NO están aquí:
// vienen de los parámetros legales con vigencia (utils/parametrosLegales.js).
const DIAS_MES    = 30;
const MINUTOS_DIA = 480;   // 1 día laboral = 8 horas

// Clasificación por payroll_templates_type (definido en la planilla del empleado)
// Es la fuente de verdad: el usuario eligió explícitamente la categoría al cargar el concepto.
const isHaberAfecto   = (pt) => pt.payroll_templates_type === TYPES.HABER_AFECTO;
const isHaberExento   = (pt) => pt.payroll_templates_type === TYPES.HABER_EXENTO;

const num = (v) => {
    const n = parseFloat(String(v ?? '').replace(',', '.'));
    return isNaN(n) ? 0 : n;
};

// ─── Evaluador de fórmulas ────────────────────────────────────────────────────
// Parser aritmético propio (sin eval/Function): solo números, variables $nombre,
// + - * / ( ) y las funciones min/max. Cualquier otra cosa es un error.

const FUNCTIONS = { min: Math.min, max: Math.max };

const tokenize = (formula) => {
    const tokens = [];
    const re = /\s*(?:(\d+(?:\.\d+)?|\.\d+)|\$([A-Za-z_]\w*)|([A-Za-z_]\w*)|([-+*/(),]))/y;
    let pos = 0;
    while (pos < formula.length) {
        if (/^\s*$/.test(formula.slice(pos))) break;
        re.lastIndex = pos;
        const m = re.exec(formula);
        if (!m) throw new Error(`carácter inválido en posición ${pos}`);
        if (m[1] !== undefined)      tokens.push({ type: 'num', value: parseFloat(m[1]) });
        else if (m[2] !== undefined) tokens.push({ type: 'var', value: m[2].toLowerCase() });
        else if (m[3] !== undefined) tokens.push({ type: 'fn',  value: m[3].toLowerCase() });
        else                         tokens.push({ type: 'op',  value: m[4] });
        pos = re.lastIndex;
    }
    return tokens;
};

const parseExpression = (tokens, vars) => {
    let i = 0;
    const peek   = () => tokens[i];
    const isOp   = (op) => peek()?.type === 'op' && peek().value === op;
    const expect = (op) => {
        if (!isOp(op)) throw new Error(`se esperaba "${op}"`);
        i++;
    };

    const expr = () => {
        let v = term();
        while (isOp('+') || isOp('-')) {
            const op = tokens[i++].value;
            const r  = term();
            v = op === '+' ? v + r : v - r;
        }
        return v;
    };

    const term = () => {
        let v = factor();
        while (isOp('*') || isOp('/')) {
            const op = tokens[i++].value;
            const r  = factor();
            v = op === '*' ? v * r : v / r;
        }
        return v;
    };

    const factor = () => {
        const t = peek();
        if (!t) throw new Error('fórmula incompleta');
        if (isOp('-')) { i++; return -factor(); }
        if (isOp('+')) { i++; return factor(); }
        if (isOp('(')) { i++; const v = expr(); expect(')'); return v; }
        if (t.type === 'num') { i++; return t.value; }
        if (t.type === 'var') {
            i++;
            if (!(t.value in vars)) throw new Error(`variable desconocida $${t.value}`);
            return vars[t.value];
        }
        if (t.type === 'fn') {
            const fn = FUNCTIONS[t.value];
            if (!fn) throw new Error(`función desconocida ${t.value}`);
            i++;
            expect('(');
            const args = [expr()];
            while (isOp(',')) { i++; args.push(expr()); }
            expect(')');
            return fn(...args);
        }
        throw new Error(`token inesperado "${t.value}"`);
    };

    const result = expr();
    if (i < tokens.length) throw new Error(`token inesperado "${tokens[i].value}"`);
    return result;
};

/**
 * Evalúa una fórmula string reemplazando variables y funciones.
 * @param {string} formula
 * @param {Object} vars
 * @returns {number|null} resultado redondeado, o null si la fórmula es vacía o inválida
 */
const evalFormula = (formula, vars) => {
    if (!formula || formula.trim() === '') return null;

    const lowerVars = {};
    Object.entries(vars || {}).forEach(([key, value]) => { lowerVars[key.toLowerCase()] = num(value); });

    try {
        const result = parseExpression(tokenize(formula), lowerVars);
        if (!isFinite(result)) throw new Error('resultado no numérico');
        return Math.round(result);
    } catch (e) {
        console.error('Error evaluando fórmula:', formula, '->', e.message);
        return null;
    }
};

// ─── Reglas legales ───────────────────────────────────────────────────────────

/**
 * Años completos de contrato al último día del período.
 */
const aniosContrato = (contract, fechaPeriodo) => {
    const inicio = new Date(`${String(contract?.fecha_inicio || '').slice(0, 10)}T00:00:00`);
    if (isNaN(inicio) || !fechaPeriodo) return 0;
    const [y, m] = fechaPeriodo.split('-').map(Number);
    const finPeriodo = new Date(y, m, 0);
    let anios = finPeriodo.getFullYear() - inicio.getFullYear();
    const cumple = new Date(finPeriodo.getFullYear(), inicio.getMonth(), inicio.getDate());
    if (finPeriodo < cumple) anios -= 1;
    return Math.max(0, anios);
};

/**
 * Tasas del seguro de cesantía (%) según tipo de contrato y antigüedad (Ley 19.728):
 * plazo fijo / obra o faena, indefinido, o indefinido con N años o más.
 * @returns {{ trabajador: number, empleador: number, tipo: string }}
 */
const tasasCesantia = (contract, parametros) => {
    const v    = parametros.valores;
    const tipo = String(contract?.tipo_contrato || '').toLowerCase();
    if (/plazo|obra|faena/.test(tipo)) {
        return { tipo: 'plazo_fijo', trabajador: v.pct_cesantia_trabajador_plazo_fijo, empleador: v.pct_cesantia_empleador_plazo_fijo };
    }
    if (aniosContrato(contract, parametros.fecha) >= v.anios_cesantia_reducida) {
        return { tipo: 'indefinido_11', trabajador: v.pct_cesantia_trabajador_11_anios, empleador: v.pct_cesantia_empleador_11_anios };
    }
    return { tipo: 'indefinido', trabajador: v.pct_cesantia_trabajador_indefinido, empleador: v.pct_cesantia_empleador_indefinido };
};

/**
 * Cargas familiares del colaborador.
 */
const cargasFamiliares = (healthPension) => ({
    simples:    parseInt(healthPension?.cargas_simples)    || 0,
    maternales: parseInt(healthPension?.cargas_maternales) || 0,
    invalidez:  parseInt(healthPension?.cargas_invalidez)  || 0,
});

const totalCargas = (healthPension) => {
    const c = cargasFamiliares(healthPension);
    return c.simples + c.maternales + c.invalidez;
};

/**
 * Asignación familiar (DFL 150): monto del tramo por carga; las cargas inválidas reciben el doble.
 * El tramo (A-D) se toma de healthPension.family_allowance_section (ej: 'tramo_a').
 */
const calcularAsignacionFamiliar = (healthPension, parametros) => {
    const tramo = String(healthPension?.family_allowance_section || '').replace(/^tramo_/i, '').toUpperCase();
    const monto = parametros.asignacionFamiliar?.[tramo]?.monto || 0;
    const c     = cargasFamiliares(healthPension);
    return { tramo, montoPorCarga: monto, total: Math.round(monto * (c.simples + c.maternales + 2 * c.invalidez)) };
};

const isFonasa = (saludInstitution) =>
    !saludInstitution
    || saludInstitution.equivalencia_previred === '07'
    || /fonasa/i.test(saludInstitution.name || '');

/**
 * Cotización de salud.
 * Fonasa: 7% de la base topada.
 * Isapre: el plan pactado (healthPension.money = uf | pesos | 7+uf | 7+pesos | uf+pesos | 7+uf+pesos),
 * con mínimo legal del 7%.
 */
const calcularSalud = (baseImponibleSalud, healthPension, saludInstitution, uf, pctSaludLegal) => {
    const pctSalud = saludInstitution?.value || pctSaludLegal;
    const legal    = Math.round(baseImponibleSalud * (pctSalud / 100));

    const money = String(healthPension?.money || '').toLowerCase();
    if (isFonasa(saludInstitution) || !money) return legal;

    const partes = money.split('+');
    let plan = 0;
    if (partes.includes('7'))     plan += legal;
    if (partes.includes('uf'))    plan += num(healthPension.uf) * uf;
    if (partes.includes('pesos')) plan += num(healthPension.pesos);

    return Math.max(legal, Math.round(plan));
};

// ─── Cálculo ──────────────────────────────────────────────────────────────────

/**
 * Calcula todos los montos de una plantilla de remuneración y el resumen de bases.
 *
 * @param {Array}  payrollTemplates - conceptos del empleado con sysConcept y remunerationBook
 * @param {Object} contract         - contrato activo del empleado
 * @param {Object} healthPension    - datos AFP/salud del empleado
 * @param {Object} generalValues    - sys_general_values
 * @param {Object} afpInstitution   - institución AFP del empleado { name, value }
 * @param {Object} saludInstitution - institución salud del empleado { name, value }
 * @param {Object} novedades        - novedades del período que afectan la base imponible:
 *   { montoHorasExtra, diasAusencia, diasLicenciaSinGoce, minutosAtraso }
 * @param {Object} parametros       - parámetros legales vigentes del período (getParametrosLegales)
 * @returns {{ templates: Array, resumen: Object }}
 */
const calcularLiquidacion = (payrollTemplates, contract, healthPension, generalValues, afpInstitution, saludInstitution, novedades = {}, parametros) => {
    if (!parametros?.valores || !parametros?.impuestoUnico) {
        throw new Error('Parámetros legales no cargados para el período.');
    }
    const pctSaludLegal = parametros.valores.pct_salud_legal;

    const sueldoBase  = contract?.sueldo_base || 0;
    const uf          = generalValues?.value_uf || 0;
    const utm         = generalValues?.value_utm || 0;
    const ingresoMini = generalValues?.renta_minima || 0;
    const topAfp      = Math.round(generalValues?.tope_imponible_afp * uf) || 0;
    const topCesantia = Math.round(generalValues?.tope_imponible_seguro_cesantia * uf) || 0;
    const pctAfp      = afpInstitution?.value || 0;
    const pctSalud    = saludInstitution?.value || pctSaludLegal;

    // Sistema antiguo (IPS / ex cajas): tope imponible propio para pensión y salud
    const sistemaAntiguo = /antiguo/i.test(healthPension?.pension_system || '');
    const topAntiguo     = Math.round((generalValues?.tope_imponible_sistema_antiguo || 0) * uf);
    const topPension     = sistemaAntiguo && topAntiguo ? topAntiguo : topAfp;

    // Paso 1: resolver conceptos con value_contract=1 y sumar haberes fijos
    const resolved = payrollTemplates.map(pt => {
        const concept = pt.sysConcept;
        const code    = concept?.remunerationBook?.code || '';
        let amount    = pt.amount;

        if (concept?.value_contract === 1) {
            amount = sueldoBase;
        }

        return { ...pt, amount, _code: code };
    });

    let haberesAfectosFijos = 0;
    let totalHabeExento     = 0;
    resolved.forEach(pt => {
        if (!pt.sysConcept?.formula && pt.amount) {
            if (isHaberAfecto(pt)) haberesAfectosFijos += pt.amount;
            if (isHaberExento(pt)) totalHabeExento     += pt.amount;
        }
    });

    // Paso 2: novedades del período. Las horas extra suman a la base imponible;
    // los días no trabajados (inasistencias, licencias sin goce) y los atrasos la reducen.
    const montoHorasExtra    = Math.round(num(novedades.montoHorasExtra));
    const valorDia           = haberesAfectosFijos / DIAS_MES;
    const descuentoAusencia  = Math.round(num(novedades.diasAusencia) * valorDia);
    const descuentoLicencias = Math.round(num(novedades.diasLicenciaSinGoce) * valorDia);
    const descuentoAtraso    = Math.round((num(novedades.minutosAtraso) / MINUTOS_DIA) * valorDia);

    let totalHabe = haberesAfectosFijos + montoHorasExtra - descuentoAusencia - descuentoLicencias - descuentoAtraso;

    // Paso 3: evaluar fórmulas (ej. gratificación) sobre la base ya ajustada
    const vars = {
        sueldoBase, totalHabe, totalHabeExento,
        ingresoMini, uf, utm,
        topAfp, topCesantia,
        pctAfp, pctSalud,
    };

    const withFormulas = resolved.map(pt => {
        const formula = pt.sysConcept?.formula;

        if (formula && formula.trim() !== '') {
            const calculated = evalFormula(formula, vars);
            if (calculated !== null) {
                if (isHaberAfecto(pt)) totalHabe       += calculated;
                if (isHaberExento(pt)) totalHabeExento += calculated;
                return { ...pt, amount: calculated };
            }
        }
        return pt;
    });

    // Asignación familiar: haber exento, no imponible ni tributable. Si la plantilla
    // no tiene el concepto 2311 y corresponde pago, se agrega una línea automática.
    const asignacion = calcularAsignacionFamiliar(healthPension, parametros);
    const tieneConcepto = withFormulas.some(pt => pt._code === CODES.ASIGNACION_FAMILIAR);
    if (!tieneConcepto && asignacion.total > 0) {
        withFormulas.push({
            id:                     null,
            sys_concept_id:         null,
            payroll_templates_type: TYPES.HABER_EXENTO,
            amount:                 null,
            automatico:             true,
            sysConcept: {
                name:             'Asignación familiar legal',
                formula:          null,
                value_contract:   null,
                remunerationBook: { code: CODES.ASIGNACION_FAMILIAR, description: 'Asignación familiar legal' },
            },
            _code: CODES.ASIGNACION_FAMILIAR,
        });
    }

    // Paso 4: descuentos previsionales sobre la renta imponible topada
    const rentaImponible        = Math.max(0, totalHabe);
    const baseImponibleAfp      = Math.min(rentaImponible, topPension);
    const baseImponibleCesantia = Math.min(rentaImponible, topCesantia);

    const isAuto = (pt) => !pt.amount && !pt.sysConcept?.formula;
    const cesantia = tasasCesantia(contract, parametros);

    const conPrevision = withFormulas.map(pt => {
        if (!isAuto(pt)) return pt;
        let amount = pt.amount;
        if (pt._code === CODES.AFP) {
            amount = Math.round(baseImponibleAfp * (pctAfp / 100));
        } else if (pt._code === CODES.SALUD) {
            amount = calcularSalud(baseImponibleAfp, healthPension, saludInstitution, uf, pctSaludLegal);
        } else if (pt._code === CODES.CESANTIA) {
            amount = Math.round(baseImponibleCesantia * (cesantia.trabajador / 100));
        } else if (pt._code === CODES.ASIGNACION_FAMILIAR) {
            amount = asignacion.total;
        }
        return { ...pt, amount };
    });

    // Paso 5: impuesto único sobre la renta tributable.
    // Se rebajan las cotizaciones efectivamente descontadas; salud solo hasta el 7% legal.
    const montoCodigo = (code) => conPrevision
        .filter(pt => pt._code === code)
        .reduce((s, pt) => s + (pt.amount || 0), 0);

    const rebajaAfp      = montoCodigo(CODES.AFP);
    const rebajaSalud    = Math.min(montoCodigo(CODES.SALUD), Math.round(baseImponibleAfp * (pctSaludLegal / 100)));
    const rebajaCesantia = montoCodigo(CODES.CESANTIA);
    const rentaTributable = Math.max(0, rentaImponible - rebajaAfp - rebajaSalud - rebajaCesantia);

    const templates = conPrevision.map(pt => {
        let amount = pt.amount;
        if (isAuto(pt) && pt._code === CODES.IMPUESTO) {
            amount = calcularImpuestoUnico(rentaTributable, utm, parametros.impuestoUnico);
        }
        const { _code, ...rest } = pt;
        return { ...rest, amount: amount || null };
    });

    return {
        templates,
        resumen: {
            haberesAfectosFijos,
            montoHorasExtra,
            descuentoAusencia,
            descuentoLicencias,
            descuentoAtraso,
            rentaImponible,
            baseImponibleAfp,
            baseImponibleSalud: baseImponibleAfp,
            baseImponibleCesantia,
            rentaTributable,
            sistemaAntiguo,
            cesantia,
            asignacionFamiliar: {
                ...asignacion,
                cargas: cargasFamiliares(healthPension),
                pagada: montoCodigo(CODES.ASIGNACION_FAMILIAR) || 0,
            },
            parametrosLegales: {
                fecha:     parametros.fecha,
                vigencias: parametros.vigencias,
            },
        },
    };
};

/**
 * Compatibilidad: devuelve solo la plantilla calculada (sin novedades del período).
 */
const calculatePayroll = (payrollTemplates, contract, healthPension, generalValues, afpInstitution, saludInstitution, novedades, parametros) =>
    calcularLiquidacion(payrollTemplates, contract, healthPension, generalValues, afpInstitution, saludInstitution, novedades, parametros).templates;

/**
 * Impuesto único de segunda categoría (art. 43 N°1 LIR).
 * @param {number} rentaTributable - en pesos
 * @param {number} utm             - UTM del período
 * @param {Array}  tramos          - [{ desde, hasta, tasa, rebaja }] en UTM, de los parámetros legales
 */
const calcularImpuestoUnico = (rentaTributable, utm, tramos) => {
    if (!utm || !rentaTributable || rentaTributable <= 0 || !tramos?.length) return 0;

    const enUTM = rentaTributable / utm;

    const tramo = tramos.find(t => enUTM > t.desde && enUTM <= t.hasta)
        || (enUTM > tramos[tramos.length - 1].desde ? tramos[tramos.length - 1] : null);
    if (!tramo || tramo.tasa === 0) return 0;

    const impuesto = (enUTM * tramo.tasa - tramo.rebaja) * utm;
    return Math.max(0, Math.round(impuesto));
};

module.exports = {
    calculatePayroll, calcularLiquidacion, calcularImpuestoUnico, evalFormula,
    tasasCesantia, totalCargas, aniosContrato,
};
