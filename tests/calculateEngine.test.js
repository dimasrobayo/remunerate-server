const { calculatePayroll, calcularLiquidacion, calcularImpuestoUnico, evalFormula, diasContratadosEnPeriodo } = require('../utils/calculateEngine');

// ─── Fixtures reutilizables ───────────────────────────────────────────────────

const contract = { sueldo_base: 1000000, company_id: 1 };

const generalValues = {
    value_uf:                         39000,
    value_utm:                        68000,
    renta_minima:                    500000,
    tope_imponible_afp:                82.7,   // UF → $3.225.300
    tope_imponible_seguro_cesantia:   123.8,   // UF → $4.828.200
    tope_imponible_sistema_antiguo:    60.3,
};

const healthPension = { afp_box: 1, isapre_health: 2, afp_pct: 11.45, isapre_pct: 7 };
const afpInstitution   = { id: 1, name: 'AFP Habitat', value: 11.45 };
const saludInstitution = { id: 2, name: 'Fonasa',      value: 7 };

// Parámetros legales vigentes (en producción vienen de la BD central, ver utils/parametrosLegales.js)
const TRAMOS = [
    { tramo: 1, desde: 0,     hasta: 13.5,     tasa: 0,     rebaja: 0     },
    { tramo: 2, desde: 13.5,  hasta: 30,       tasa: 0.04,  rebaja: 0.54  },
    { tramo: 3, desde: 30,    hasta: 50,       tasa: 0.08,  rebaja: 1.74  },
    { tramo: 4, desde: 50,    hasta: 70,       tasa: 0.135, rebaja: 4.49  },
    { tramo: 5, desde: 70,    hasta: 90,       tasa: 0.23,  rebaja: 11.14 },
    { tramo: 6, desde: 90,    hasta: 120,      tasa: 0.304, rebaja: 17.8  },
    { tramo: 7, desde: 120,   hasta: 310,      tasa: 0.35,  rebaja: 23.32 },
    { tramo: 8, desde: 310,   hasta: Infinity, tasa: 0.40,  rebaja: 38.82 },
];
const parametros = {
    fecha: '2026-12-01',
    valores: {
        pct_salud_legal:                    7,
        pct_cesantia_trabajador_indefinido: 0.6,
        pct_cesantia_trabajador_plazo_fijo: 0,
        pct_cesantia_trabajador_11_anios:   0,
        pct_cesantia_empleador_indefinido:  2.4,
        pct_cesantia_empleador_plazo_fijo:  3,
        pct_cesantia_empleador_11_anios:    0.8,
        anios_cesantia_reducida:            11,
    },
    impuestoUnico: TRAMOS,
    asignacionFamiliar: {
        A: { monto: 22601, desde: 0,       hasta: 649039  },
        B: { monto: 13870, desde: 649039,  hasta: 947990  },
        C: { monto: 4382,  desde: 947990,  hasta: 1478539 },
        D: { monto: 0,     desde: 1478539, hasta: null    },
    },
    vigencias: {},
};

// Helper para construir un concepto de plantilla
const makePT = (overrides) => ({
    id: 1,
    payroll_templates_type: 1,
    amount: null,
    sysConcept: {
        name: 'Test',
        formula: null,
        value_contract: null,
        remunerationBook: { code: '2101' },
    },
    ...overrides,
});

// ─── evalFormula ─────────────────────────────────────────────────────────────

describe('evalFormula', () => {
    const vars = { sueldoBase: 1000000, uf: 39000, pctAfp: 11.45 };

    test('evalúa expresión simple', () => {
        expect(evalFormula('$sueldoBase / 4', vars)).toBe(250000);
    });

    test('evalúa con min()', () => {
        expect(evalFormula('min($sueldoBase, 500000)', vars)).toBe(500000);
    });

    test('evalúa con max()', () => {
        expect(evalFormula('max($sueldoBase, 500000)', vars)).toBe(1000000);
    });

    test('redondea al entero más cercano', () => {
        expect(evalFormula('$sueldoBase / 3', vars)).toBe(333333);
    });

    test('retorna null con fórmula vacía', () => {
        expect(evalFormula('', vars)).toBeNull();
        expect(evalFormula(null, vars)).toBeNull();
    });

    test('retorna null con fórmula inválida', () => {
        expect(evalFormula('$sueldoBase / $inexistente', vars)).toBeNull();
    });
});

// ─── calculatePayroll — haberes ───────────────────────────────────────────────

describe('calculatePayroll — haberes', () => {
    test('sueldo base viene del contrato cuando value_contract=1', () => {
        const templates = [
            makePT({ sysConcept: { name: 'Sueldo Base', formula: null, value_contract: 1, remunerationBook: { code: '2101' } } }),
        ];
        const result = calculatePayroll(templates, contract, healthPension, generalValues, afpInstitution, saludInstitution, {}, parametros);
        expect(result[0].amount).toBe(1000000);
    });

    test('gratificación calculada por fórmula min(sueldoBase/4.75, ingresoMini/4.75)', () => {
        // ingresoMini = 500.000 < sueldoBase = 1.000.000 → min toma ingresoMini
        const templates = [
            makePT({ sysConcept: { name: 'Sueldo Base', formula: null, value_contract: 1, remunerationBook: { code: '2101' } } }),
            makePT({ id: 2, sysConcept: { name: 'Gratificación', formula: 'min($sueldoBase / 4.75, $ingresoMini / 4.75)', value_contract: null, remunerationBook: { code: '2106' } } }),
        ];
        const result = calculatePayroll(templates, contract, healthPension, generalValues, afpInstitution, saludInstitution, {}, parametros);
        const grat = result.find(r => r.sysConcept.name === 'Gratificación');
        expect(grat.amount).toBe(Math.round(500000 / 4.75)); // limitado por ingresoMini
    });

    test('haber exento con monto fijo se respeta', () => {
        const templates = [
            makePT({ id: 1, payroll_templates_type: 2, amount: 160000, sysConcept: { name: 'Colación', formula: null, value_contract: null, remunerationBook: { code: '2301' } } }),
        ];
        const result = calculatePayroll(templates, contract, healthPension, generalValues, afpInstitution, saludInstitution, {}, parametros);
        expect(result[0].amount).toBe(160000);
    });

    test('plantilla vacía retorna array vacío', () => {
        const result = calculatePayroll([], contract, healthPension, generalValues, afpInstitution, saludInstitution, {}, parametros);
        expect(result).toEqual([]);
    });
});

// ─── calculatePayroll — descuentos legales ────────────────────────────────────

describe('calculatePayroll — descuentos legales', () => {
    const baseTemplates = [
        makePT({ sysConcept: { name: 'Sueldo Base', formula: null, value_contract: 1, remunerationBook: { code: '2101' } } }),
    ];

    test('AFP = sueldoBase * pctAfp / 100 (sin tope)', () => {
        const templates = [
            ...baseTemplates,
            makePT({ id: 2, payroll_templates_type: 3, sysConcept: { name: 'AFP', formula: null, value_contract: null, remunerationBook: { code: '3141' } } }),
        ];
        const result = calculatePayroll(templates, contract, healthPension, generalValues, afpInstitution, saludInstitution, {}, parametros);
        const afp = result.find(r => r.sysConcept.remunerationBook.code === '3141');
        expect(afp.amount).toBe(Math.round(1000000 * 0.1145));
    });

    test('AFP respeta tope imponible cuando sueldo > tope', () => {
        const contratoAlto = { sueldo_base: 5000000 };
        const topeAfpPesos = Math.round(82.7 * 39000); // $3.225.300
        const templates = [
            makePT({ sysConcept: { name: 'Sueldo Base', formula: null, value_contract: 1, remunerationBook: { code: '2101' } } }),
            makePT({ id: 2, payroll_templates_type: 3, sysConcept: { name: 'AFP', formula: null, value_contract: null, remunerationBook: { code: '3141' } } }),
        ];
        const result = calculatePayroll(templates, contratoAlto, healthPension, generalValues, afpInstitution, saludInstitution, {}, parametros);
        const afp = result.find(r => r.sysConcept.remunerationBook.code === '3141');
        expect(afp.amount).toBe(Math.round(topeAfpPesos * 0.1145));
    });

    test('Salud = sueldoBase * 7% (sin tope)', () => {
        const templates = [
            ...baseTemplates,
            makePT({ id: 2, payroll_templates_type: 3, sysConcept: { name: 'Salud', formula: null, value_contract: null, remunerationBook: { code: '3143' } } }),
        ];
        const result = calculatePayroll(templates, contract, healthPension, generalValues, afpInstitution, saludInstitution, {}, parametros);
        const salud = result.find(r => r.sysConcept.remunerationBook.code === '3143');
        expect(salud.amount).toBe(Math.round(1000000 * 0.07));
    });

    test('Cesantía = sueldoBase * 0.6%', () => {
        const templates = [
            ...baseTemplates,
            makePT({ id: 2, payroll_templates_type: 3, sysConcept: { name: 'Cesantía', formula: null, value_contract: null, remunerationBook: { code: '3151' } } }),
        ];
        const result = calculatePayroll(templates, contract, healthPension, generalValues, afpInstitution, saludInstitution, {}, parametros);
        const ces = result.find(r => r.sysConcept.remunerationBook.code === '3151');
        expect(ces.amount).toBe(Math.round(1000000 * 0.006));
    });

    test('Impuesto = 0 cuando base imponible < 13.5 UTM', () => {
        // Sueldo 1.000.000 → base imponible aprox 885k < 13.5 * 68.000 = 918.000 → exento
        const templates = [
            ...baseTemplates,
            makePT({ id: 2, payroll_templates_type: 3, sysConcept: { name: 'AFP', formula: null, value_contract: null, remunerationBook: { code: '3141' } } }),
            makePT({ id: 3, payroll_templates_type: 3, sysConcept: { name: 'Salud', formula: null, value_contract: null, remunerationBook: { code: '3143' } } }),
            makePT({ id: 4, payroll_templates_type: 3, sysConcept: { name: 'Impuesto', formula: null, value_contract: null, remunerationBook: { code: '3161' } } }),
        ];
        const result = calculatePayroll(templates, contract, healthPension, generalValues, afpInstitution, saludInstitution, {}, parametros);
        const imp = result.find(r => r.sysConcept.remunerationBook.code === '3161');
        expect(imp.amount).toBeNull();
    });

    test('Impuesto > 0 cuando sueldo alto supera tramo exento', () => {
        const contratoAlto = { sueldo_base: 3000000 };
        const templates = [
            makePT({ sysConcept: { name: 'Sueldo Base', formula: null, value_contract: 1, remunerationBook: { code: '2101' } } }),
            makePT({ id: 2, payroll_templates_type: 3, sysConcept: { name: 'AFP', formula: null, value_contract: null, remunerationBook: { code: '3141' } } }),
            makePT({ id: 3, payroll_templates_type: 3, sysConcept: { name: 'Salud', formula: null, value_contract: null, remunerationBook: { code: '3143' } } }),
            makePT({ id: 4, payroll_templates_type: 3, sysConcept: { name: 'Impuesto', formula: null, value_contract: null, remunerationBook: { code: '3161' } } }),
        ];
        const result = calculatePayroll(templates, contratoAlto, healthPension, generalValues, afpInstitution, saludInstitution, {}, parametros);
        const imp = result.find(r => r.sysConcept.remunerationBook.code === '3161');
        expect(imp.amount).toBeGreaterThan(0);
    });
});

// ─── calculatePayroll — otros descuentos ─────────────────────────────────────

describe('calculatePayroll — otros descuentos', () => {
    test('monto fijo de otro descuento se respeta sin calcular', () => {
        const templates = [
            makePT({ id: 1, payroll_templates_type: 4, amount: 150000, sysConcept: { name: 'Préstamo', formula: null, value_contract: null, remunerationBook: { code: '3185' } } }),
        ];
        const result = calculatePayroll(templates, contract, healthPension, generalValues, afpInstitution, saludInstitution, {}, parametros);
        expect(result[0].amount).toBe(150000);
    });

    test('código 3185 no se trata como descuento legal (AFP/Salud/Cesantía)', () => {
        const templates = [
            makePT({ id: 1, payroll_templates_type: 4, amount: null, sysConcept: { name: 'Préstamo', formula: null, value_contract: null, remunerationBook: { code: '3185' } } }),
        ];
        const result = calculatePayroll(templates, contract, healthPension, generalValues, afpInstitution, saludInstitution, {}, parametros);
        // Sin monto y sin fórmula y no es código legal → amount null
        expect(result[0].amount).toBeNull();
    });
});

// ─── calculatePayroll — datos faltantes ──────────────────────────────────────

describe('calculatePayroll — datos faltantes', () => {
    test('sin contrato usa sueldoBase = 0 → amount null', () => {
        // value_contract=1 toma sueldo_base=0 → 0 || null = null
        // En producción el LiquidationController valida que exista contrato antes de llamar al engine
        const templates = [
            makePT({ sysConcept: { name: 'Sueldo Base', formula: null, value_contract: 1, remunerationBook: { code: '2101' } } }),
        ];
        const result = calculatePayroll(templates, null, healthPension, generalValues, afpInstitution, saludInstitution, {}, parametros);
        expect(result[0].amount).toBeNull();
    });

    test('sin generalValues usa uf/utm/topes = 0', () => {
        const templates = [
            makePT({ id: 2, payroll_templates_type: 3, sysConcept: { name: 'AFP', formula: null, value_contract: null, remunerationBook: { code: '3141' } } }),
        ];
        const result = calculatePayroll(templates, contract, healthPension, null, afpInstitution, saludInstitution, {}, parametros);
        // tope AFP = 0, sueldoImponible = min(1000000, 0) = 0 → AFP = 0
        expect(result[0].amount).toBeNull();
    });

    test('sin afpInstitution usa pctAfp = 0', () => {
        const templates = [
            makePT({ sysConcept: { name: 'Sueldo Base', formula: null, value_contract: 1, remunerationBook: { code: '2101' } } }),
            makePT({ id: 2, payroll_templates_type: 3, sysConcept: { name: 'AFP', formula: null, value_contract: null, remunerationBook: { code: '3141' } } }),
        ];
        const result = calculatePayroll(templates, contract, healthPension, generalValues, null, saludInstitution, {}, parametros);
        const afp = result.find(r => r.sysConcept.remunerationBook.code === '3141');
        expect(afp.amount).toBeNull();
    });
});

// ─── evalFormula — evaluador seguro ──────────────────────────────────────────

describe('evalFormula — evaluador seguro', () => {
    test('$totalHabeExento no se confunde con $totalHabe', () => {
        expect(evalFormula('$totalHabeExento * 2', { totalHabe: 1000, totalHabeExento: 50 })).toBe(100);
    });

    test('variables sin distinguir mayúsculas', () => {
        expect(evalFormula('($SueldoBase * 10)/100', { sueldoBase: 1000000 })).toBe(100000);
    });

    test('menos unario y precedencia', () => {
        expect(evalFormula('-2 + 3 * (4 - 1)', {})).toBe(7);
    });

    test('rechaza código arbitrario', () => {
        expect(evalFormula('process.exit(1)', {})).toBeNull();
        expect(evalFormula('this.constructor', {})).toBeNull();
        expect(evalFormula('1; while(true){}', {})).toBeNull();
    });

    test('división por cero devuelve null', () => {
        expect(evalFormula('$sueldoBase / 0', { sueldoBase: 100 })).toBeNull();
    });
});

// ─── Impuesto único ──────────────────────────────────────────────────────────

describe('calcularImpuestoUnico — tabla vigente', () => {
    const utm = 68000;

    test('tramo 35% llega hasta 310 UTM', () => {
        expect(calcularImpuestoUnico(200 * utm, utm, TRAMOS)).toBe(Math.round((200 * 0.35 - 23.32) * utm));
    });

    test('sobre 310 UTM: 40% con rebaja 38,82', () => {
        expect(calcularImpuestoUnico(400 * utm, utm, TRAMOS)).toBe(Math.round((400 * 0.40 - 38.82) * utm));
    });

    test('exento hasta 13,5 UTM', () => {
        expect(calcularImpuestoUnico(13.5 * utm, utm, TRAMOS)).toBe(0);
    });
});

// ─── calcularLiquidacion — reglas legales ───────────────────────────────────

const pt = (id, type, code, extra = {}) => makePT({
    id,
    payroll_templates_type: type,
    sysConcept: { name: code, formula: null, value_contract: null, remunerationBook: { code } },
    ...extra,
});
const sueldoPT = makePT({ sysConcept: { name: 'Sueldo Base', formula: null, value_contract: 1, remunerationBook: { code: '2101' } } });
const legales  = [pt(2, 3, '3141'), pt(3, 3, '3143'), pt(4, 3, '3151'), pt(5, 3, '3161')];
const monto    = (templates, code) => templates.find(t => t.sysConcept.remunerationBook.code === code).amount;

describe('calcularLiquidacion — reglas legales', () => {
    const sueldo = { sueldo_base: 2000000, tipo_contrato: 'indefinido' };

    test('base tributable rebaja AFP, salud y cesantía', () => {
        const { templates, resumen } = calcularLiquidacion([sueldoPT, ...legales], sueldo, healthPension, generalValues, afpInstitution, saludInstitution, {}, parametros);
        const esperado = 2000000 - monto(templates, '3141') - monto(templates, '3143') - monto(templates, '3151');
        expect(resumen.rentaTributable).toBe(esperado);
        expect(monto(templates, '3161')).toBe(calcularImpuestoUnico(esperado, generalValues.value_utm, TRAMOS));
    });

    test('cesantía trabajador 0% en plazo fijo', () => {
        const { templates } = calcularLiquidacion([sueldoPT, ...legales], { ...sueldo, tipo_contrato: 'plazo_fijo' }, healthPension, generalValues, afpInstitution, saludInstitution, {}, parametros);
        expect(monto(templates, '3151')).toBeNull();
    });

    test('Isapre: cobra plan en UF si supera el 7%', () => {
        const isapre = { id: 13, name: 'ISAPRE Colmena', value: 0, equivalencia_previred: '04' };
        const hp     = { ...healthPension, money: 'uf', uf: '5' };
        const { templates } = calcularLiquidacion([sueldoPT, ...legales], sueldo, hp, generalValues, afpInstitution, isapre, {}, parametros);
        expect(monto(templates, '3143')).toBe(5 * 39000); // 195.000 > 7% (140.000)
    });

    test('Isapre: el exceso sobre el 7% no rebaja impuesto', () => {
        const isapre = { id: 13, name: 'ISAPRE Colmena', value: 0, equivalencia_previred: '04' };
        const hp     = { ...healthPension, money: 'uf', uf: '5' };
        const { templates, resumen } = calcularLiquidacion([sueldoPT, ...legales], sueldo, hp, generalValues, afpInstitution, isapre, {}, parametros);
        expect(resumen.rentaTributable).toBe(2000000 - monto(templates, '3141') - 140000 - monto(templates, '3151'));
    });

    test('Isapre: mínimo legal 7% aunque el plan sea menor', () => {
        const isapre = { id: 13, name: 'ISAPRE Colmena', value: 0, equivalencia_previred: '04' };
        const hp     = { ...healthPension, money: 'uf', uf: '1' };
        const { templates } = calcularLiquidacion([sueldoPT, ...legales], sueldo, hp, generalValues, afpInstitution, isapre, {}, parametros);
        expect(monto(templates, '3143')).toBe(140000);
    });

    test('horas extra son imponibles', () => {
        const { templates, resumen } = calcularLiquidacion([sueldoPT, ...legales], sueldo, healthPension, generalValues, afpInstitution, saludInstitution, { montoHorasExtra: 100000 }, parametros);
        expect(resumen.rentaImponible).toBe(2100000);
        expect(monto(templates, '3141')).toBe(Math.round(2100000 * 0.1145));
    });

    test('inasistencias y licencias sin goce reducen la base imponible', () => {
        const { templates, resumen } = calcularLiquidacion([sueldoPT, ...legales], sueldo, healthPension, generalValues, afpInstitution, saludInstitution, { diasAusencia: 3, diasLicenciaSinGoce: 6 }, parametros);
        expect(resumen.descuentoAusencia).toBe(200000);
        expect(resumen.descuentoLicencias).toBe(400000);
        expect(resumen.rentaImponible).toBe(1400000);
        expect(monto(templates, '3141')).toBe(Math.round(1400000 * 0.1145));
    });

    test('gratificación se calcula sobre la base ajustada', () => {
        const grat = makePT({ id: 9, sysConcept: { name: 'Gratificación', formula: 'min($totalHabe * 0.25, 4.75 * $ingresoMini / 12)', value_contract: null, remunerationBook: { code: '2106' } } });
        const { templates } = calcularLiquidacion([{ ...sueldoPT, amount: null }, grat], { sueldo_base: 600000 }, healthPension, generalValues, afpInstitution, saludInstitution, { diasAusencia: 15 }, parametros);
        expect(monto(templates, '2106')).toBe(75000); // 25% de 300.000
    });

    test('sistema antiguo usa su propio tope imponible', () => {
        const hp = { ...healthPension, pension_system: 'antiguo con fonasa' };
        const { templates } = calcularLiquidacion([sueldoPT, ...legales], { sueldo_base: 5000000 }, hp, generalValues, afpInstitution, saludInstitution, {}, parametros);
        expect(monto(templates, '3141')).toBe(Math.round(Math.round(60.3 * 39000) * 0.1145));
    });
});

// ─── Parámetros legales ──────────────────────────────────────────────────────

describe('calcularLiquidacion — parámetros legales', () => {
    const sueldo = { sueldo_base: 2000000, tipo_contrato: 'indefinido', fecha_inicio: '2024-01-01' };

    test('sin parámetros legales lanza error', () => {
        expect(() => calcularLiquidacion([sueldoPT], sueldo, healthPension, generalValues, afpInstitution, saludInstitution, {})).toThrow(/Parámetros legales/);
    });

    test('un cambio en la tabla de impuesto se aplica sin tocar código', () => {
        const otraTabla = { ...parametros, impuestoUnico: [{ tramo: 1, desde: 0, hasta: Infinity, tasa: 0.10, rebaja: 0 }] };
        const { templates, resumen } = calcularLiquidacion([sueldoPT, ...legales], sueldo, healthPension, generalValues, afpInstitution, saludInstitution, {}, otraTabla);
        expect(monto(templates, '3161')).toBe(Math.round(resumen.rentaTributable * 0.10));
    });

    test('cesantía: indefinido con 11 años o más → trabajador 0%, empleador 0,8%', () => {
        const antiguo = { ...sueldo, fecha_inicio: '2015-12-31' }; // 11 años al 31-12-2026
        const { templates, resumen } = calcularLiquidacion([sueldoPT, ...legales], antiguo, healthPension, generalValues, afpInstitution, saludInstitution, {}, parametros);
        expect(monto(templates, '3151')).toBeNull();
        expect(resumen.cesantia).toMatchObject({ tipo: 'indefinido_11', trabajador: 0, empleador: 0.8 });
    });

    test('cesantía: indefinido con menos de 11 años → 0,6% / 2,4%', () => {
        const casi = { ...sueldo, fecha_inicio: '2016-01-01' }; // 10 años al 31-12-2026
        const { resumen } = calcularLiquidacion([sueldoPT, ...legales], casi, healthPension, generalValues, afpInstitution, saludInstitution, {}, parametros);
        expect(resumen.cesantia).toMatchObject({ tipo: 'indefinido', trabajador: 0.6, empleador: 2.4 });
    });
});

describe('calcularLiquidacion — asignación familiar', () => {
    const sueldo = { sueldo_base: 600000, tipo_contrato: 'indefinido', fecha_inicio: '2024-01-01' };
    const hpCargas = { ...healthPension, family_allowance_section: 'tramo_a', cargas_simples: 2, cargas_maternales: 0, cargas_invalidez: 1 };

    test('agrega línea automática 2311 como haber exento (inválida cuenta doble)', () => {
        const { templates, resumen } = calcularLiquidacion([sueldoPT, ...legales], sueldo, hpCargas, generalValues, afpInstitution, saludInstitution, {}, parametros);
        const linea = templates.find(t => t.sysConcept.remunerationBook.code === '2311');
        expect(linea.amount).toBe(22601 * 4);
        expect(linea.payroll_templates_type).toBe(2);
        expect(linea.automatico).toBe(true);
        expect(resumen.asignacionFamiliar.pagada).toBe(22601 * 4);
    });

    test('no es imponible ni tributable', () => {
        const sin = calcularLiquidacion([sueldoPT, ...legales], sueldo, healthPension, generalValues, afpInstitution, saludInstitution, {}, parametros);
        const con = calcularLiquidacion([sueldoPT, ...legales], sueldo, hpCargas, generalValues, afpInstitution, saludInstitution, {}, parametros);
        expect(con.resumen.rentaImponible).toBe(sin.resumen.rentaImponible);
        expect(con.resumen.rentaTributable).toBe(sin.resumen.rentaTributable);
    });

    test('tramo D no paga asignación', () => {
        const hp = { ...hpCargas, family_allowance_section: 'tramo_d' };
        const { templates } = calcularLiquidacion([sueldoPT, ...legales], sueldo, hp, generalValues, afpInstitution, saludInstitution, {}, parametros);
        expect(templates.find(t => t.sysConcept.remunerationBook.code === '2311')).toBeUndefined();
    });

    test('si la plantilla tiene el concepto 2311 lo calcula ahí, sin duplicar', () => {
        const conConcepto = [sueldoPT, pt(8, 2, '2311'), ...legales];
        const { templates } = calcularLiquidacion(conConcepto, sueldo, hpCargas, generalValues, afpInstitution, saludInstitution, {}, parametros);
        const lineas = templates.filter(t => t.sysConcept.remunerationBook.code === '2311');
        expect(lineas).toHaveLength(1);
        expect(lineas[0].amount).toBe(22601 * 4);
    });

    test('monto manual en la plantilla se respeta', () => {
        const manual = [sueldoPT, pt(8, 2, '2311', { amount: 5000 }), ...legales];
        const { templates } = calcularLiquidacion(manual, sueldo, hpCargas, generalValues, afpInstitution, saludInstitution, {}, parametros);
        expect(monto(templates, '2311')).toBe(5000);
    });

    test('sin tabla de asignación vigente no agrega línea', () => {
        const sinTabla = { ...parametros, asignacionFamiliar: null };
        const { templates } = calcularLiquidacion([sueldoPT, ...legales], sueldo, hpCargas, generalValues, afpInstitution, saludInstitution, {}, sinTabla);
        expect(templates.find(t => t.sysConcept.remunerationBook.code === '2311')).toBeUndefined();
    });
});

// ─── Fase 1 Previred: días, tipo de trabajador y aportes del empleador ───────

describe('diasContratadosEnPeriodo (mes comercial de 30 días)', () => {
    test('contrato vigente todo el mes → 30', () => {
        expect(diasContratadosEnPeriodo('2020-01-01', null, 2026, 11)).toBe(30);
    });
    test('ingreso el día 15 → 16 días', () => {
        expect(diasContratadosEnPeriodo('2026-11-15', null, 2026, 11)).toBe(16);
    });
    test('finiquito el día 10 → 10 días', () => {
        expect(diasContratadosEnPeriodo('2020-01-01', '2026-11-10', 2026, 11)).toBe(10);
    });
    test('término el último día de febrero cuenta el mes completo', () => {
        expect(diasContratadosEnPeriodo('2020-01-01', '2026-02-28', 2026, 2)).toBe(30);
    });
    test('ingreso posterior al período → 0', () => {
        expect(diasContratadosEnPeriodo('2026-12-01', null, 2026, 11)).toBe(0);
    });
    test('ingreso el 5 y término el 20 → 16 días', () => {
        expect(diasContratadosEnPeriodo('2026-11-05', '2026-11-20', 2026, 11)).toBe(16);
    });
});

describe('calcularLiquidacion — mes incompleto y días trabajados', () => {
    const sueldo = { sueldo_base: 600000, tipo_contrato: 'indefinido', fecha_inicio: '2026-11-16' };
    const colacion = pt(7, 2, '2301', { amount: 60000 });

    test('haberes fijos proporcionales a los días de contrato', () => {
        const { templates, resumen } = calcularLiquidacion([sueldoPT, colacion, ...legales], sueldo, healthPension, generalValues, afpInstitution, saludInstitution, { diasContratados: 15 }, parametros);
        expect(monto(templates, '2101')).toBe(300000);
        expect(monto(templates, '2301')).toBe(30000);
        expect(resumen.rentaImponible).toBe(300000);
        expect(resumen.diasTrabajados).toBe(15);
    });

    test('inasistencias se valorizan sobre el sueldo mensual', () => {
        const { resumen } = calcularLiquidacion([sueldoPT, ...legales], sueldo, healthPension, generalValues, afpInstitution, saludInstitution, { diasContratados: 15, diasAusencia: 1 }, parametros);
        expect(resumen.descuentoAusencia).toBe(20000);
        expect(resumen.diasTrabajados).toBe(14);
    });

    test('asignación familiar proporcional con menos de 25 días trabajados', () => {
        const hp = { ...healthPension, family_allowance_section: 'tramo_a', cargas_simples: 2 };
        const { templates, resumen } = calcularLiquidacion([sueldoPT, ...legales], sueldo, hp, generalValues, afpInstitution, saludInstitution, { diasContratados: 15 }, parametros);
        expect(monto(templates, '2311')).toBe(Math.round(22601 * 2 / 30 * 15));
        expect(resumen.asignacionFamiliar.proporcional).toBe(true);
    });

    test('con licencia médica la asignación familiar va completa', () => {
        const hp = { ...healthPension, family_allowance_section: 'tramo_a', cargas_simples: 2 };
        const { templates } = calcularLiquidacion([sueldoPT, ...legales], { ...sueldo, fecha_inicio: '2020-01-01' }, hp, generalValues, afpInstitution, saludInstitution, { diasLicencia: 10, diasLicenciaSinGoce: 7 }, parametros);
        expect(monto(templates, '2311')).toBe(22601 * 2);
    });
});

describe('calcularLiquidacion — tipo de trabajador (Tabla 5 Previred)', () => {
    const sueldo = { sueldo_base: 1000000, tipo_contrato: 'indefinido', fecha_inicio: '2024-01-01' };
    const gv = { ...generalValues, seguro_invalidez_sobrevivencia: 1.79, expectativa_vida: 0.71, rentabilidad_protegida: 0.9 };
    const calc = (hp, contrato = sueldo) =>
        calcularLiquidacion([sueldoPT, ...legales], contrato, { ...healthPension, ...hp }, gv, afpInstitution, saludInstitution, {}, parametros);

    test('activo: cotiza AFP y cesantía; empleador paga SIS, Expectativa de Vida y Rentabilidad Protegida', () => {
        const { templates, resumen } = calc({ tipo_trabajador: 0 });
        expect(monto(templates, '3141')).toBe(Math.round(1000000 * 0.1145));
        expect(monto(templates, '3151')).toBe(6000);
        expect(resumen.aportesEmpleador).toMatchObject({ sis: 17900, expectativaVida: 7100, rentabilidadProtegida: 9000, cesantia: 24000 });
        expect(resumen.regimen).toBe('AFP');
    });

    test('pensionado que no cotiza: sin AFP, sin SIS, sin cesantía', () => {
        const { templates, resumen } = calc({ tipo_trabajador: 2 });
        expect(monto(templates, '3141')).toBeNull();
        expect(monto(templates, '3151')).toBeNull();
        expect(resumen.aportesEmpleador).toMatchObject({ sis: 0, expectativaVida: 0, rentabilidadProtegida: 0, cesantia: 0 });
    });

    test('pensionado que cotiza: AFP sí, cesantía no, sin SIS', () => {
        const { templates, resumen } = calc({ tipo_trabajador: 1 });
        expect(monto(templates, '3141')).toBe(Math.round(1000000 * 0.1145));
        expect(monto(templates, '3151')).toBeNull();
        expect(resumen.aportesEmpleador.sis).toBe(0);
    });

    test('pensionado por invalidez parcial: Rentabilidad Protegida sí, SIS y Expectativa no', () => {
        const { resumen } = calc({ tipo_trabajador: 9 });
        expect(resumen.aportesEmpleador).toMatchObject({ sis: 0, expectativaVida: 0, rentabilidadProtegida: 9000 });
    });

    test('exento (tipo 8): régimen SIP, sin AFP', () => {
        const { templates, resumen } = calc({ tipo_trabajador: 8 });
        expect(resumen.regimen).toBe('SIP');
        expect(monto(templates, '3141')).toBeNull();
    });

    test('contrato sin seguro de cesantía: sin aportes AFC', () => {
        const { templates, resumen } = calc({ tipo_trabajador: 0 }, { ...sueldo, seguro_cesantia: 'false' });
        expect(monto(templates, '3151')).toBeNull();
        expect(resumen.aportesEmpleador.cesantia).toBe(0);
    });

    test('tasa del período sin informar queda registrada como faltante', () => {
        const { resumen } = calcularLiquidacion([sueldoPT, ...legales], sueldo, healthPension, { ...gv, expectativa_vida: null }, afpInstitution, saludInstitution, {}, parametros);
        expect(resumen.aportesEmpleador.expectativaVida).toBe(0);
        expect(resumen.aportesEmpleador.faltantes).toContain('expectativa_vida');
    });
});

describe('calcularLiquidacion — empleador (accidentes y CCAF)', () => {
    const sueldo = { sueldo_base: 1000000, tipo_contrato: 'indefinido', fecha_inicio: '2024-01-01' };
    const gv = { ...generalValues, pct_ccaf_salud: 4.2 };

    test('accidentes del trabajo con la tasa de la empresa', () => {
        const { resumen } = calcularLiquidacion([sueldoPT, ...legales], sueldo, healthPension, gv, afpInstitution, saludInstitution, { empresa: { tasaAccidentes: 1.27 } }, parametros);
        expect(resumen.aportesEmpleador.accidentesTrabajo).toBe(12700);
    });

    test('Fonasa con empresa en CCAF: el 7% se reparte entre CCAF y Fonasa', () => {
        const { resumen } = calcularLiquidacion([sueldoPT, ...legales], sueldo, healthPension, gv, afpInstitution, saludInstitution, { empresa: { tieneCcaf: true } }, parametros);
        expect(resumen.salud).toMatchObject({ institucion: 'fonasa', total: 70000, ccaf: 42000, fonasa: 28000 });
    });

    test('Fonasa sin CCAF: todo a Fonasa', () => {
        const { resumen } = calcularLiquidacion([sueldoPT, ...legales], sueldo, healthPension, gv, afpInstitution, saludInstitution, {}, parametros);
        expect(resumen.salud).toMatchObject({ fonasa: 70000, ccaf: 0 });
    });

    test('Isapre: separa cotización obligatoria y adicional', () => {
        const isapre = { id: 13, name: 'ISAPRE Colmena', value: 0, equivalencia_previred: '04' };
        const hp = { ...healthPension, money: 'uf', uf: '3' };
        const { resumen } = calcularLiquidacion([sueldoPT, ...legales], sueldo, hp, gv, afpInstitution, isapre, {}, parametros);
        expect(resumen.salud).toMatchObject({ institucion: 'isapre', total: 117000, obligatoria: 70000, adicional: 47000 });
    });
});

// ─── Tasas AFP del período (Previred) y aporte del empleador ─────────────────

describe('calcularLiquidacion — tasas AFP del período', () => {
    const sueldo = { sueldo_base: 1000000, tipo_contrato: 'indefinido', fecha_inicio: '2024-01-01' };
    const afp = { name: 'AFP Provida', value: 11.45, equivalencia_previred: '08' };
    const conTasas = { ...parametros, tasasAfp: { '08': { nombre: 'Provida', trabajador: 11.40, empleador: 0.1 } } };

    test('usa la tasa del período de Previred por sobre la de Instituciones', () => {
        const { templates, resumen } = calcularLiquidacion([sueldoPT, ...legales], sueldo, healthPension, generalValues, afp, saludInstitution, {}, conTasas);
        expect(monto(templates, '3141')).toBe(114000);
        expect(resumen.tasaAfp).toEqual({ trabajador: 11.40, empleador: 0.1, origen: 'previred' });
    });

    test('aporte del empleador 0,1% para trabajadores activos', () => {
        const { resumen } = calcularLiquidacion([sueldoPT, ...legales], sueldo, healthPension, generalValues, afp, saludInstitution, {}, conTasas);
        expect(resumen.aportesEmpleador.afpEmpleador).toBe(1000);
    });

    test('pensionado que cotiza: sin aporte del empleador', () => {
        const { resumen } = calcularLiquidacion([sueldoPT, ...legales], sueldo, { ...healthPension, tipo_trabajador: 1 }, generalValues, afp, saludInstitution, {}, conTasas);
        expect(resumen.aportesEmpleador.afpEmpleador).toBe(0);
    });

    test('sin tabla del período: usa Instituciones y lo informa como faltante', () => {
        const { templates, resumen } = calcularLiquidacion([sueldoPT, ...legales], sueldo, healthPension, generalValues, afp, saludInstitution, {}, parametros);
        expect(monto(templates, '3141')).toBe(114500);
        expect(resumen.tasaAfp.origen).toBe('institucion');
        expect(resumen.aportesEmpleador.faltantes).toContain('tasas_afp');
    });
});

// ─── Licencia médica: SIS y Expectativa de Vida sobre la RIMA ────────────────

describe('calcularLiquidacion — aportes durante licencia médica', () => {
    const sueldo = { sueldo_base: 1000000, tipo_contrato: 'indefinido', fecha_inicio: '2024-01-01' };
    const gv = { ...generalValues, seguro_invalidez_sobrevivencia: 1.78, expectativa_vida: 0.72, rentabilidad_protegida: 0.9 };
    const afp = { name: 'AFP Provida', value: 11.45, equivalencia_previred: '08' };
    const conTasas = { ...parametros, tasasAfp: { '08': { nombre: 'Provida', trabajador: 11.45, empleador: 0.1 } } };
    const calc = (nov) => calcularLiquidacion([sueldoPT, ...legales], sueldo, healthPension, gv, afp, saludInstitution, nov, conTasas).resumen;

    test('licencia parcial: SIS y EV sobre días trabajados + RIMA/30 × días de licencia; RP y 0,1% solo días trabajados', () => {
        const r = calc({ diasLicencia: 10, diasLicenciaSinGoce: 10, rima: 900000 });
        // RI días trabajados = 1.000.000 − 10/30 → 666.667 ; base licencia = 900.000/30 × 10 = 300.000
        expect(r.baseLicencia).toBe(300000);
        expect(r.aportesEmpleador.sis).toBe(Math.round((r.baseImponibleAfp + 300000) * 0.0178));
        expect(r.aportesEmpleador.expectativaVida).toBe(Math.round((r.baseImponibleAfp + 300000) * 0.0072));
        expect(r.aportesEmpleador.rentabilidadProtegida).toBe(Math.round(r.baseImponibleAfp * 0.009));
        expect(r.aportesEmpleador.afpEmpleador).toBe(Math.round(r.baseImponibleAfp * 0.001));
    });

    test('licencia de mes completo: SIS > 0 (Previred rechaza SIS = 0 con movimiento 3); RP y 0,1% en 0', () => {
        const r = calc({ diasLicencia: 30, diasLicenciaSinGoce: 30, rima: 1000000 });
        expect(r.rentaImponible).toBe(0);
        expect(r.aportesEmpleador.sis).toBe(17800);
        expect(r.aportesEmpleador.expectativaVida).toBe(7200);
        expect(r.aportesEmpleador.rentabilidadProtegida).toBe(0);
        expect(r.aportesEmpleador.afpEmpleador).toBe(0);
    });

    test('sin liquidación del mes anterior: estima la RIMA con el sueldo mensual y lo informa', () => {
        const r = calc({ diasLicencia: 30, diasLicenciaSinGoce: 30 });
        expect(r.aportesEmpleador.sis).toBe(17800);
        expect(r.aportesEmpleador.faltantes).toContain('rima');
    });

    test('la base con licencia respeta el tope imponible AFP', () => {
        const r = calcularLiquidacion([sueldoPT, ...legales], { ...sueldo, sueldo_base: 5000000 }, healthPension, gv, afp, saludInstitution,
            { diasLicencia: 10, diasLicenciaSinGoce: 10, rima: 5000000 }, conTasas).resumen;
        const tope = Math.round(generalValues.tope_imponible_afp * generalValues.value_uf);
        expect(r.baseImponibleAfp + r.baseLicencia).toBe(tope);
    });
});
