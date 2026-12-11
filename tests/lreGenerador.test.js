const { calcularLiquidacion } = require('../utils/calculateEngine');
const { filaTrabajador, armarCsv, nombreArchivo, decimal } = require('../utils/lre/generador');
const { CONCEPTOS, codigoComuna, regionDeComuna, ipsDesdePrevired } = require('../utils/lre/codigos');

// ─── Fixtures: liquidación real calculada con el motor ───────────────────────

const parametros = {
    fecha: '2026-11-01',
    valores: {
        pct_salud_legal: 7,
        pct_cesantia_trabajador_indefinido: 0.6, pct_cesantia_empleador_indefinido: 2.4,
        pct_cesantia_trabajador_plazo_fijo: 0,   pct_cesantia_empleador_plazo_fijo: 3,
        pct_cesantia_trabajador_11_anios: 0,     pct_cesantia_empleador_11_anios: 0.8,
        anios_cesantia_reducida: 11,
    },
    impuestoUnico: [
        { desde: 0, hasta: 13.5, tasa: 0, rebaja: 0 },
        { desde: 13.5, hasta: 30, tasa: 0.04, rebaja: 0.54 },
        { desde: 30, hasta: Infinity, tasa: 0.08, rebaja: 1.74 },
    ],
    asignacionFamiliar: { A: { monto: 22601 }, B: { monto: 13870 }, C: { monto: 4382 }, D: { monto: 0 } },
};
const generalValues = {
    value_uf: 40000, value_utm: 70000, renta_minima: 550000,
    tope_imponible_afp: 90, tope_imponible_seguro_cesantia: 135.2, tope_imponible_sistema_antiguo: 60,
    seguro_invalidez_sobrevivencia: 1.79, expectativa_vida: 0.71, rentabilidad_protegida: 0.9, pct_ccaf_salud: 4.2,
};
const concepto = (code, type, extra = {}) => ({
    payroll_templates_type: type, amount: null,
    sysConcept: { name: `Concepto ${code}`, formula: null, value_contract: null, remunerationBook: { code } }, ...extra,
});
const plantilla = [
    concepto('2101', 1, { sysConcept: { name: 'Sueldo', formula: null, value_contract: 1, remunerationBook: { code: '2101' } } }),
    concepto('2301', 2, { amount: 50000 }),
    concepto('3141', 3), concepto('3143', 3), concepto('3151', 3), concepto('3161', 3),
];
const contrato = { sueldo_base: 1000000, tipo_contrato: 'indefinido', fecha_inicio: '2020-03-01', jornada_parcial: 'false', seguro_cesantia: 'true' };
const AFP_HABITAT = { name: 'AFP Habitat', value: 11.27, equivalencia_previred: '05' };
const FONASA = { name: 'FONASA', value: 7, equivalencia_previred: '07' };

const ctx = ({ templates = plantilla, novedades = {}, totales = {}, ...resto } = {}) => {
    const hp = { pension_system: 'nuevo', tipo_trabajador: 0, family_allowance_section: 'tramo_b', cargas_simples: 1 };
    const calc = calcularLiquidacion(templates, contrato, hp, generalValues, AFP_HABITAT, FONASA,
        { empresa: { tieneCcaf: true, tasaAccidentes: 0.93 }, ...novedades }, parametros);
    const haberes = calc.templates.filter(t => [1, 2].includes(t.payroll_templates_type)).reduce((s, t) => s + (t.amount || 0), 0);
    const descuentos = calc.templates.filter(t => [3, 4].includes(t.payroll_templates_type)).reduce((s, t) => s + (t.amount || 0), 0);
    return {
        periodo: { year: 2026, month: 11 },
        liquidacion: {
            employee: { document_number: '12.345.678-5' },
            templates: calc.templates, resumen: calc.resumen, afp: AFP_HABITAT, salud: FONASA, contrato,
            totales: { liquido: haberes - descuentos, ...totales },
        },
        healthPension: hp,
        empresa: { comuna: 'Ñuñoa', codigoCcaf: '01', codigoMutual: '02' },
        finiquito: null,
        ...resto,
    };
};

// ─── Catálogos ───────────────────────────────────────────────────────────────

describe('catálogos LRE (manual DT v8.0)', () => {
    test('147 conceptos en el orden del Anexo 1, sin duplicados', () => {
        expect(CONCEPTOS).toHaveLength(147);
        expect(CONCEPTOS[0]).toMatchObject({ codigo: 1101, obligatorio: true });
        expect(new Set(CONCEPTOS.map(c => c.codigo)).size).toBe(147);
        expect(CONCEPTOS.filter(c => c.obligatorio)).toHaveLength(38);
    });
    test('comunas por nombre (con o sin tildes) y región desde el código', () => {
        expect(codigoComuna('Ñuñoa')).toBe(13120);
        expect(codigoComuna('Iquique')).toBe(1101);
        expect(codigoComuna('Llaillay')).toBe(5703);
        expect(regionDeComuna(13120)).toBe(13);
        expect(regionDeComuna(1101)).toBe(1);
    });
    test('ex cajas IPS: Previred → LRE', () => {
        expect(ipsDesdePrevired('0101')).toBe(85);  // Empart - Régimen 1
        expect(ipsDesdePrevired('0901')).toBe(105); // Servicios de Seguro Social - Régimen 1
    });
});

// ─── Fila de un trabajador ───────────────────────────────────────────────────

describe('filaTrabajador — activo AFP/Fonasa, empresa con CCAF y mutual', () => {
    const { valores: v, errores, advertencias } = filaTrabajador(ctx());

    test('sin errores; advierte que los aportes de la Ley 21.735 no tienen código LRE', () => {
        expect(errores).toEqual([]);
        expect(advertencias.join()).toMatch(/Ley 21.735/);
    });

    test('identificación del trabajador', () => {
        expect(v[1101]).toBe('12345678-5');
        expect(v[1102]).toBe('01/03/2020');
        expect([v[1103], v[1104]]).toEqual(['', '']);
        expect([v[1105], v[1106]]).toEqual(['13', '13120']);
        expect([v[1170], v[1107], v[1108], v[1109]]).toEqual(['1', '101', '0', '0']);
        expect([v[1141], v[1142], v[1143], v[1151], v[1110], v[1152]]).toEqual(['14', '0', '102', '1', '1', '2']);
        expect([v[1111], v[1114], v[1115]]).toEqual(['1', 'B', '30']);
    });

    test('haberes, descuentos y aportes por código LRE', () => {
        expect(v[2101]).toBe('1000000');
        expect(v[2301]).toBe('50000');
        expect(v[2311]).toBe('13870');            // asignación familiar automática
        expect(v[3141]).toBe('112700');
        expect(v[3143]).toBe('70000');
        expect(v[3151]).toBe('6000');
        expect([v[4151], v[4152], v[4155]]).toEqual(['24000', '9300', '17900']);
        expect(v[2102]).toBe('');                  // opcional sin monto → vacío
    });

    test('totales cuadran con la liquidación', () => {
        expect(v[5210]).toBe('1000000');
        expect(v[5230]).toBe(String(50000 + 13870));
        expect(v[5201]).toBe(String(1000000 + 50000 + 13870));
        expect(v[5341]).toBe(String(112700 + 70000 + 6000));
        expect(v[5410]).toBe(String(24000 + 9300 + 17900));
        expect(Number(v[5501])).toBe(Number(v[5201]) - Number(v[5301]));
    });
});

describe('filaTrabajador — novedades y errores', () => {
    test('horas extra van a sobresueldo (2102) y las inasistencias reducen el sueldo', () => {
        const c = ctx({ novedades: { montoHorasExtra: 40000, diasAusencia: 3 }, totales: { horasExtra: 40000, asistencia: 100000 } });
        c.liquidacion.totales.liquido += 40000 - 100000;
        const { valores: v, errores } = filaTrabajador(c);
        expect(errores).toEqual([]);
        expect(v[2102]).toBe('40000');
        expect(v[2101]).toBe('900000');
        expect(v[1115]).toBe('27');
    });

    test('préstamos van a 3188', () => {
        const c = ctx({ totales: { prestamos: 62500 } });
        c.liquidacion.totales.liquido -= 62500;
        const { valores: v, errores } = filaTrabajador(c);
        expect(errores).toEqual([]);
        expect(v[3188]).toBe('62500');
    });

    test('finiquito en el período: fecha y causal de término', () => {
        const { valores: v } = filaTrabajador(ctx({ finiquito: { fecha_termino: '2026-11-30', causal: '161_1' } }));
        expect([v[1103], v[1104]]).toEqual(['30/11/2026', '18']);
    });

    test('causal Art. 160 sin numeral → error', () => {
        expect(filaTrabajador(ctx({ finiquito: { fecha_termino: '2026-11-30', causal: '160' } })).errores.join()).toMatch(/Art. 160/);
    });

    test('concepto con código que no existe en el LRE (ej. 3210) → error', () => {
        const templates = [...plantilla, concepto('3210', 4, { amount: 1000, sysConcept: { name: 'Anticipo', formula: null, remunerationBook: { code: '3210' } } })];
        expect(filaTrabajador(ctx({ templates })).errores.join()).toMatch(/3210/);
    });

    test('descuento legal clasificado como haber en la plantilla → error', () => {
        const templates = plantilla.map(t => (t.sysConcept.remunerationBook.code === '3141' ? { ...t, payroll_templates_type: 2 } : t));
        expect(filaTrabajador(ctx({ templates })).errores.join()).toMatch(/clasificado como haber/);
    });

    test('comuna sin código → error', () => {
        expect(filaTrabajador(ctx({ empresa: { comuna: 'Gotham', codigoCcaf: '00', codigoMutual: '00' } })).errores.join()).toMatch(/Comuna/);
    });

    test('líquido que no cuadra con la liquidación → error', () => {
        const c = ctx();
        c.liquidacion.totales.liquido += 5000;
        expect(filaTrabajador(c).errores.join()).toMatch(/no cuadra/);
    });

    test('liquidación del motor anterior → pide recalcular', () => {
        const c = ctx();
        c.liquidacion.resumen = {};
        expect(filaTrabajador(c).errores[0]).toMatch(/recalcúlela/);
    });
});

describe('archivo', () => {
    test('encabezado + filas de 147 columnas con ";" y CRLF', () => {
        const { valores } = filaTrabajador(ctx());
        const csv = armarCsv([valores, valores]);
        const lineas = csv.split('\r\n');
        expect(lineas).toHaveLength(4);
        expect(lineas[0].split(';')).toHaveLength(147);
        expect(lineas[0].startsWith('Rut trabajador(1101);Fecha inicio contrato(1102)')).toBe(true);
        expect(lineas[1].split(';')).toHaveLength(147);
    });
    test('nombre rutempleador_aaaamm', () => {
        expect(nombreArchivo('61.502.000-1', { year: 2021, month: 3 })).toBe('615020001_202103.csv');
    });
    test('decimales con coma para días', () => {
        expect(decimal(29.5)).toBe('29,5');
        expect(decimal(30)).toBe('30');
    });
});
