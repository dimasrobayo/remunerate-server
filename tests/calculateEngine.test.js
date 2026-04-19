const { calculatePayroll, evalFormula } = require('../utils/calculateEngine');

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
        const result = calculatePayroll(templates, contract, healthPension, generalValues, afpInstitution, saludInstitution);
        expect(result[0].amount).toBe(1000000);
    });

    test('gratificación calculada por fórmula min(sueldoBase/4.75, ingresoMini/4.75)', () => {
        // ingresoMini = 500.000 < sueldoBase = 1.000.000 → min toma ingresoMini
        const templates = [
            makePT({ sysConcept: { name: 'Sueldo Base', formula: null, value_contract: 1, remunerationBook: { code: '2101' } } }),
            makePT({ id: 2, sysConcept: { name: 'Gratificación', formula: 'min($sueldoBase / 4.75, $ingresoMini / 4.75)', value_contract: null, remunerationBook: { code: '2106' } } }),
        ];
        const result = calculatePayroll(templates, contract, healthPension, generalValues, afpInstitution, saludInstitution);
        const grat = result.find(r => r.sysConcept.name === 'Gratificación');
        expect(grat.amount).toBe(Math.round(500000 / 4.75)); // limitado por ingresoMini
    });

    test('haber exento con monto fijo se respeta', () => {
        const templates = [
            makePT({ id: 1, payroll_templates_type: 2, amount: 160000, sysConcept: { name: 'Colación', formula: null, value_contract: null, remunerationBook: { code: '2301' } } }),
        ];
        const result = calculatePayroll(templates, contract, healthPension, generalValues, afpInstitution, saludInstitution);
        expect(result[0].amount).toBe(160000);
    });

    test('plantilla vacía retorna array vacío', () => {
        const result = calculatePayroll([], contract, healthPension, generalValues, afpInstitution, saludInstitution);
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
        const result = calculatePayroll(templates, contract, healthPension, generalValues, afpInstitution, saludInstitution);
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
        const result = calculatePayroll(templates, contratoAlto, healthPension, generalValues, afpInstitution, saludInstitution);
        const afp = result.find(r => r.sysConcept.remunerationBook.code === '3141');
        expect(afp.amount).toBe(Math.round(topeAfpPesos * 0.1145));
    });

    test('Salud = sueldoBase * 7% (sin tope)', () => {
        const templates = [
            ...baseTemplates,
            makePT({ id: 2, payroll_templates_type: 3, sysConcept: { name: 'Salud', formula: null, value_contract: null, remunerationBook: { code: '3143' } } }),
        ];
        const result = calculatePayroll(templates, contract, healthPension, generalValues, afpInstitution, saludInstitution);
        const salud = result.find(r => r.sysConcept.remunerationBook.code === '3143');
        expect(salud.amount).toBe(Math.round(1000000 * 0.07));
    });

    test('Cesantía = sueldoBase * 0.6%', () => {
        const templates = [
            ...baseTemplates,
            makePT({ id: 2, payroll_templates_type: 3, sysConcept: { name: 'Cesantía', formula: null, value_contract: null, remunerationBook: { code: '3151' } } }),
        ];
        const result = calculatePayroll(templates, contract, healthPension, generalValues, afpInstitution, saludInstitution);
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
        const result = calculatePayroll(templates, contract, healthPension, generalValues, afpInstitution, saludInstitution);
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
        const result = calculatePayroll(templates, contratoAlto, healthPension, generalValues, afpInstitution, saludInstitution);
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
        const result = calculatePayroll(templates, contract, healthPension, generalValues, afpInstitution, saludInstitution);
        expect(result[0].amount).toBe(150000);
    });

    test('código 3185 no se trata como descuento legal (AFP/Salud/Cesantía)', () => {
        const templates = [
            makePT({ id: 1, payroll_templates_type: 4, amount: null, sysConcept: { name: 'Préstamo', formula: null, value_contract: null, remunerationBook: { code: '3185' } } }),
        ];
        const result = calculatePayroll(templates, contract, healthPension, generalValues, afpInstitution, saludInstitution);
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
        const result = calculatePayroll(templates, null, healthPension, generalValues, afpInstitution, saludInstitution);
        expect(result[0].amount).toBeNull();
    });

    test('sin generalValues usa uf/utm/topes = 0', () => {
        const templates = [
            makePT({ id: 2, payroll_templates_type: 3, sysConcept: { name: 'AFP', formula: null, value_contract: null, remunerationBook: { code: '3141' } } }),
        ];
        const result = calculatePayroll(templates, contract, healthPension, null, afpInstitution, saludInstitution);
        // tope AFP = 0, sueldoImponible = min(1000000, 0) = 0 → AFP = 0
        expect(result[0].amount).toBeNull();
    });

    test('sin afpInstitution usa pctAfp = 0', () => {
        const templates = [
            makePT({ sysConcept: { name: 'Sueldo Base', formula: null, value_contract: 1, remunerationBook: { code: '2101' } } }),
            makePT({ id: 2, payroll_templates_type: 3, sysConcept: { name: 'AFP', formula: null, value_contract: null, remunerationBook: { code: '3141' } } }),
        ];
        const result = calculatePayroll(templates, contract, healthPension, generalValues, null, saludInstitution);
        const afp = result.find(r => r.sysConcept.remunerationBook.code === '3141');
        expect(afp.amount).toBeNull();
    });
});
