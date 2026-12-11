const { calcularLiquidacion } = require('../utils/calculateEngine');
const {
    lineasTrabajador, armarArchivo, separarRut, alfabetico, tasa, fecha, periodo,
} = require('../utils/previred/generador');

// ─── Fixtures: liquidación real calculada con el motor ───────────────────────

const TRAMOS = [
    { desde: 0, hasta: 13.5, tasa: 0, rebaja: 0 },
    { desde: 13.5, hasta: 30, tasa: 0.04, rebaja: 0.54 },
    { desde: 30, hasta: 50, tasa: 0.08, rebaja: 1.74 },
    { desde: 50, hasta: Infinity, tasa: 0.135, rebaja: 4.49 },
];
const parametros = {
    fecha: '2026-11-01',
    valores: {
        pct_salud_legal: 7,
        pct_cesantia_trabajador_indefinido: 0.6, pct_cesantia_empleador_indefinido: 2.4,
        pct_cesantia_trabajador_plazo_fijo: 0,   pct_cesantia_empleador_plazo_fijo: 3,
        pct_cesantia_trabajador_11_anios: 0,     pct_cesantia_empleador_11_anios: 0.8,
        anios_cesantia_reducida: 11,
    },
    impuestoUnico: TRAMOS,
    asignacionFamiliar: { A: { monto: 22601 }, B: { monto: 13870 }, C: { monto: 4382 }, D: { monto: 0 } },
};
const generalValues = {
    value_uf: 40000, value_utm: 70000, renta_minima: 550000,
    tope_imponible_afp: 90, tope_imponible_seguro_cesantia: 135.2, tope_imponible_sistema_antiguo: 60,
    seguro_invalidez_sobrevivencia: 1.79, expectativa_vida: 0.71, rentabilidad_protegida: 0.9, pct_ccaf_salud: 4.2,
};
const concepto = (code, type, extra = {}) => ({
    payroll_templates_type: type, amount: null,
    sysConcept: { name: code, formula: null, value_contract: null, remunerationBook: { code } }, ...extra,
});
const plantilla = [
    concepto('2101', 1, { sysConcept: { name: 'Sueldo', formula: null, value_contract: 1, remunerationBook: { code: '2101' } } }),
    concepto('3141', 3), concepto('3143', 3), concepto('3151', 3), concepto('3161', 3),
];
const AFP_HABITAT = { name: 'AFP Habitat', value: 11.27, equivalencia_previred: '05' };
const FONASA      = { name: 'FONASA', value: 7, equivalencia_previred: '07' };
const COLMENA     = { name: 'ISAPRE Colmena', value: 0, equivalencia_previred: '04' };

const contratoBase = { sueldo_base: 1000000, tipo_contrato: 'indefinido', fecha_inicio: '2020-03-01', jornada_parcial: 'false', seguro_cesantia: 'true' };

/** Arma el contexto del generador a partir de un cálculo real del motor. */
const ctx = ({ contrato = contratoBase, hp = {}, salud = FONASA, afp = AFP_HABITAT, novedades = {}, empresa, ...resto } = {}) => {
    const healthPension = { pension_system: 'nuevo', tipo_trabajador: 0, family_allowance_section: 'tramo_d', ...hp };
    const emp = empresa || { codigoCcaf: '01', codigoMutual: '02' };
    const { templates, resumen } = calcularLiquidacion(plantilla, contrato, healthPension, generalValues, afp, salud,
        { empresa: { tieneCcaf: emp.codigoCcaf !== '00', tasaAccidentes: 0.93 }, ...novedades }, parametros);
    return {
        periodo: { year: 2026, month: 11 },
        liquidacion: {
            employee: { document_number: '12.345.678-5', name: 'Juan Andrés', lastname: 'Pérez', mother_lastname: 'Núñez' },
            templates, resumen, afp, salud, contrato,
        },
        empleado: { gender: 'masculino', nacionalidad: 'Chile' },
        healthPension,
        empresa: emp,
        licencias: [],
        finiquito: null,
        rimaAnterior: null,
        ...resto,
    };
};
const campo = (linea, n) => linea[n - 1];

// ─── Formatos ────────────────────────────────────────────────────────────────

describe('formatos Previred', () => {
    test('RUT: separa número y DV y valida módulo 11', () => {
        expect(separarRut('12.345.678-5')).toEqual({ numero: '12345678', dv: '5', valido: true });
        expect(separarRut('12.345.678-9').valido).toBe(false);
        expect(separarRut('11.111.111-1').valido).toBe(true);
        expect(separarRut('7.654.321-6').valido).toBe(true);
    });
    test('tasa con dos enteros y dos decimales', () => {
        expect(tasa(13.18)).toBe('13,18');
        expect(tasa(0)).toBe('00,00');
        expect(tasa(4.11)).toBe('04,11');
    });
    test('fecha dd-mm-aaaa y período mmaaaa', () => {
        expect(fecha('2026-11-05')).toBe('05-11-2026');
        expect(periodo(2026, 3)).toBe('032026');
    });
    test('nombres: solo letras, mayúsculas, máximo 30', () => {
        expect(alfabetico('  josé  maría (2) ').valor).toBe('JOSÉ MARÍA');
        expect(alfabetico('A'.repeat(35))).toMatchObject({ valor: 'A'.repeat(30), truncado: true });
    });
});

// ─── Línea principal ─────────────────────────────────────────────────────────

describe('lineasTrabajador — trabajador activo, AFP y Fonasa, empresa con CCAF y mutual', () => {
    const { lineas, errores } = lineasTrabajador(ctx());
    const l = lineas[0];

    test('una línea de exactamente 105 campos y sin errores', () => {
        expect(errores).toEqual([]);
        expect(lineas).toHaveLength(1);
        expect(l).toHaveLength(105);
    });

    test('datos del trabajador (1-15)', () => {
        expect(l.slice(0, 15)).toEqual(['12345678', '5', 'PÉREZ', 'NÚÑEZ', 'JUAN ANDRÉS', 'M', '0', '01', '112026', '112026', 'AFP', '0', '30', '00', '0']);
    });

    test('AFP: código, renta imponible, cotización y SIS', () => {
        expect(campo(l, 26)).toBe('05');
        expect(campo(l, 27)).toBe('1000000');
        expect(campo(l, 28)).toBe('112700');
        expect(campo(l, 29)).toBe('17900');
    });

    test('Fonasa con CCAF: 7% repartido entre campos 70 (Fonasa) y 90 (CCAF)', () => {
        expect(campo(l, 64)).toBe('1000000');
        expect(campo(l, 70)).toBe('28000');
        expect(campo(l, 75)).toBe('07');
        expect(campo(l, 83)).toBe('01');
        expect(campo(l, 84)).toBe('1000000');
        expect(campo(l, 90)).toBe('42000');
    });

    test('jornada, Expectativa de Vida, Rentabilidad Protegida y mutual', () => {
        expect(campo(l, 93)).toBe('1');
        expect(campo(l, 94)).toBe('7100');
        expect(campo(l, 95)).toBe('9000');
        expect(campo(l, 96)).toBe('02');
        expect(campo(l, 97)).toBe('1000000');
        expect(campo(l, 98)).toBe('9300');
        expect(campo(l, 71)).toBe('0');
    });

    test('seguro de cesantía (100-102)', () => {
        expect(campo(l, 100)).toBe('1000000');
        expect(campo(l, 101)).toBe('6000');
        expect(campo(l, 102)).toBe('24000');
    });

    test('campos que no aplican: 0 numérico, blanco alfanumérico, tasas 00,00', () => {
        expect(campo(l, 32)).toBe('00,00');
        expect(campo(l, 40)).toBe('000');
        expect(campo(l, 41)).toBe('');
        expect(campo(l, 62)).toBe('0000');
        expect(campo(l, 103)).toBe('0');
        expect(campo(l, 105)).toBe('');
    });
});

describe('lineasTrabajador — Isapre y empresa sin CCAF ni mutual', () => {
    const c = ctx({
        salud: COLMENA,
        hp: { money: 'uf', uf: '3', fun: 'FUN-123' },
        empresa: { codigoCcaf: '00', codigoMutual: '00' },
    });
    const { lineas, errores } = lineasTrabajador(c);
    const l = lineas[0];

    test('Isapre: código, FUN, renta, plan pactado, obligatoria y adicional', () => {
        expect(errores).toEqual([]);
        expect(campo(l, 75)).toBe('04');
        expect(campo(l, 76)).toBe('FUN-123');
        expect(campo(l, 77)).toBe('1000000');
        expect(campo(l, 79)).toBe('120000');
        expect(campo(l, 80)).toBe('70000');
        expect(campo(l, 81)).toBe('50000');
        expect(campo(l, 70)).toBe('0');
    });

    test('sin mutual: accidentes del trabajo al ISL (campos 64 y 71)', () => {
        expect(campo(l, 96)).toBe('00');
        expect(campo(l, 64)).toBe('1000000');
        expect(campo(l, 71)).toBe('9300');
        expect(campo(l, 98)).toBe('0');
    });
});

describe('lineasTrabajador — aporte del empleador a la AFP (Ley 21.735)', () => {
    test('campo 28 = cotización del trabajador + 0,1% del empleador', () => {
        const c = ctx();
        c.liquidacion.resumen = { ...c.liquidacion.resumen, aportesEmpleador: { ...c.liquidacion.resumen.aportesEmpleador, afpEmpleador: 1000 } };
        expect(lineasTrabajador(c).lineas[0][27]).toBe(String(112700 + 1000));
    });
});

describe('lineasTrabajador — FUN del mes', () => {
    const isapre = { salud: COLMENA, hp: { money: 'uf', uf: '3', fun: 'FUN-ACTUAL' } };

    test('usa el FUN guardado en la liquidación, no el de la ficha actual', () => {
        const c = ctx(isapre);
        c.liquidacion.saludPlan = { fun: 'FUN-DEL-MES' };
        expect(lineasTrabajador(c).lineas[0][75]).toBe('FUN-DEL-MES');
    });

    test('liquidaciones sin copia del plan usan el FUN de la ficha', () => {
        const c = ctx(isapre);
        expect(lineasTrabajador(c).lineas[0][75]).toBe('FUN-ACTUAL');
    });
});

// ─── Movimientos de personal ─────────────────────────────────────────────────

describe('lineasTrabajador — movimientos de personal', () => {
    test('licencia médica: movimiento 3, fechas, RIMA y pagador del subsidio', () => {
        const c = ctx({
            novedades: { diasLicencia: 10, diasLicenciaSinGoce: 7 },
            licencias: [{ tipo_licencia: 1, fecha_inicio: '2026-11-11', fecha_fin: '2026-11-20' }],
            rimaAnterior: 980000,
        });
        const { lineas, errores } = lineasTrabajador(c);
        const l = lineas[0];
        expect(errores).toEqual([]);
        expect(campo(l, 13)).toBe('20');
        expect([campo(l, 15), campo(l, 16), campo(l, 17)]).toEqual(['3', '11-11-2026', '20-11-2026']);
        expect(campo(l, 92)).toBe('980000');
        expect([campo(l, 103), campo(l, 104)]).toEqual(['61603000', '0']); // Fonasa
    });

    test('accidente del trabajo: movimiento 6, subsidio pagado por la mutual', () => {
        const c = ctx({
            novedades: { diasLicencia: 5, diasLicenciaSinGoce: 5 },
            licencias: [{ tipo_licencia: 6, fecha_inicio: '2026-11-03', fecha_fin: '2026-11-07' }],
            rimaAnterior: 1000000,
        });
        const l = lineasTrabajador(c).lineas[0];
        expect(campo(l, 15)).toBe('6');
        expect([campo(l, 103), campo(l, 104)]).toEqual(['70285100', '9']); // Mutual CChC
    });

    test('ingreso a plazo fijo y licencia en el mismo mes: línea principal + línea 01', () => {
        const contrato = { ...contratoBase, tipo_contrato: 'plazo_fijo', fecha_inicio: '2026-11-04' };
        const c = ctx({
            contrato,
            novedades: { diasContratados: 27, diasLicencia: 3, diasLicenciaSinGoce: 0 },
            licencias: [{ tipo_licencia: 1, fecha_inicio: '2026-11-20', fecha_fin: '2026-11-22' }],
            rimaAnterior: 0,
        });
        const { lineas, advertencias } = lineasTrabajador(c);
        expect(lineas).toHaveLength(2);
        expect([campo(lineas[0], 14), campo(lineas[0], 15), campo(lineas[0], 16)]).toEqual(['00', '7', '04-11-2026']);
        const extra = lineas[1];
        expect(extra).toHaveLength(105);
        expect([campo(extra, 14), campo(extra, 15), campo(extra, 16), campo(extra, 17)]).toEqual(['01', '3', '20-11-2026', '22-11-2026']);
        expect(campo(extra, 1)).toBe('12345678');
        expect(campo(extra, 27)).toBe('0'); // montos solo en la línea principal
        expect(advertencias.some(a => a.includes('RIMA'))).toBe(true);
    });

    test('finiquito en el período: movimiento 2 con fecha hasta', () => {
        const c = ctx({ novedades: { diasContratados: 15 }, finiquito: { fecha_termino: '2026-11-15' } });
        const l = lineasTrabajador(c).lineas[0];
        expect([campo(l, 13), campo(l, 15), campo(l, 16), campo(l, 17)]).toEqual(['15', '2', '', '15-11-2026']);
    });
});

// ─── Errores que bloquean la descarga ────────────────────────────────────────

describe('lineasTrabajador — errores', () => {
    test('liquidación calculada con el motor anterior', () => {
        const c = ctx();
        c.liquidacion.resumen = { rentaImponible: 1000000 };
        expect(lineasTrabajador(c).errores[0]).toMatch(/recalcúlela/);
    });

    test('RUT inválido', () => {
        const c = ctx();
        c.liquidacion.employee.document_number = '12.345.678-9';
        expect(lineasTrabajador(c).errores.join()).toMatch(/RUT inválido/);
    });

    test('CCAF de la empresa fuera de la Tabla 18 (ej. Gabriela Mistral = 05)', () => {
        expect(lineasTrabajador(ctx({ empresa: { codigoCcaf: '05', codigoMutual: '02' } })).errores.join()).toMatch(/Tabla 18/);
    });

    test('AFP sin código Previred', () => {
        expect(lineasTrabajador(ctx({ afp: { name: 'X', value: 11, equivalencia_previred: null } })).errores.join()).toMatch(/Código AFP/);
    });

    test('sistema antiguo (IPS) con una AFP asignada en vez de una ex caja', () => {
        const c = ctx({ hp: { pension_system: 'antiguo con fonasa' }, afp: { name: 'AFP UNO', value: 10.49, equivalencia_previred: '35' } });
        expect(lineasTrabajador(c).errores.join()).toMatch(/no es una ex caja/);
    });

    test('sistema antiguo (IPS) con ex caja válida: régimen INP, código y tasa', () => {
        const c = ctx({ hp: { pension_system: 'antiguo con fonasa' }, afp: { name: 'Empart', value: 21.84, equivalencia_previred: '0101' } });
        const { lineas, errores } = lineasTrabajador(c);
        expect(errores).toEqual([]);
        const l = lineas[0];
        expect([campo(l, 11), campo(l, 26), campo(l, 62), campo(l, 63)]).toEqual(['INP', '00', '0101', '21,84']);
        expect(campo(l, 28)).toBe('0');
        expect(Number(campo(l, 65))).toBeGreaterThan(0);
        expect(campo(l, 29)).toBe('0'); // sin SIS
    });

    test('descuento legal clasificado como haber en la plantilla', () => {
        const c = ctx();
        c.liquidacion.templates = c.liquidacion.templates.map(t => (t.sysConcept.remunerationBook.code === '3141' ? { ...t, payroll_templates_type: 2 } : t));
        expect(lineasTrabajador(c).errores.join()).toMatch(/clasificado como haber/);
    });

    test('sexo sin informar', () => {
        const c = ctx();
        c.empleado.gender = '';
        expect(lineasTrabajador(c).errores.join()).toMatch(/Sexo/);
    });
});

describe('armarArchivo', () => {
    test('campos separados por ; y líneas terminadas en CRLF', () => {
        const { lineas } = lineasTrabajador(ctx());
        const archivo = armarArchivo([...lineas, ...lineas]);
        expect(archivo.split('\r\n')).toHaveLength(3);
        expect(archivo.split('\r\n')[0].split(';')).toHaveLength(105);
    });

    test('rechaza una línea con menos de 105 campos', () => {
        expect(() => armarArchivo([['1', '2']])).toThrow(/105/);
    });
});
