const { buildParametros, ParametrosLegalesError, CLAVES_REQUERIDAS } = require('../utils/parametrosLegales');

const legales = CLAVES_REQUERIDAS.map(clave => ({ clave, valor: '1.0000', vigente_desde: '2002-10-01' }));
const impuesto = [
    { tramo: 2, desde_utm: '13.50', hasta_utm: '30.00', factor: '0.0400', rebaja_utm: '0.54', vigente_desde: '2020-01-01' },
    { tramo: 1, desde_utm: '0.00', hasta_utm: '13.50', factor: '0.0000', rebaja_utm: '0.00', vigente_desde: '2020-01-01' },
    { tramo: 3, desde_utm: '30.00', hasta_utm: null, factor: '0.0800', rebaja_utm: '1.74', vigente_desde: '2020-01-01' },
];

describe('buildParametros', () => {
    test('toma la vigencia más reciente de cada clave', () => {
        const rows = [...legales, { clave: 'pct_salud_legal', valor: '8.0000', vigente_desde: '2030-01-01' }];
        const p = buildParametros('2030-02-01', { legales: rows, impuesto });
        expect(p.valores.pct_salud_legal).toBe(8);
        expect(p.vigencias.valores.pct_salud_legal).toBe('2030-01-01');
    });

    test('ordena tramos y convierte el último hasta en Infinity', () => {
        const p = buildParametros('2026-12-01', { legales, impuesto });
        expect(p.impuestoUnico.map(t => t.tramo)).toEqual([1, 2, 3]);
        expect(p.impuestoUnico[2].hasta).toBe(Infinity);
        expect(p.impuestoUnico[1]).toMatchObject({ desde: 13.5, hasta: 30, tasa: 0.04, rebaja: 0.54 });
    });

    test('asignación familiar ausente queda en null', () => {
        expect(buildParametros('2026-12-01', { legales, impuesto }).asignacionFamiliar).toBeNull();
    });

    test('asignación familiar por tramo', () => {
        const asignacion = [
            { tramo: 'A', monto: '22601', renta_desde: '0', renta_hasta: '649039', vigente_desde: '2026-11-01' },
            { tramo: 'D', monto: '0', renta_desde: '1478539', renta_hasta: null, vigente_desde: '2026-11-01' },
        ];
        const p = buildParametros('2026-12-01', { legales, impuesto, asignacion });
        expect(p.asignacionFamiliar.A).toEqual({ monto: 22601, desde: 0, hasta: 649039 });
        expect(p.asignacionFamiliar.D.hasta).toBeNull();
        expect(p.vigencias.asignacionFamiliar).toBe('2026-11-01');
    });

    test('falta una tasa → error', () => {
        expect(() => buildParametros('2026-12-01', { legales: legales.slice(1), impuesto })).toThrow(ParametrosLegalesError);
    });

    test('sin tabla de impuesto → error', () => {
        expect(() => buildParametros('2026-12-01', { legales, impuesto: [] })).toThrow(/impuesto único/);
    });
});
