const cheerio = require('cheerio');
const { parsePdfTexto, parseTasasAfpHtml, enlacePdfArchivo } = require('../utils/previred/indicadores');
const { buildParametros, CLAVES_REQUERIDAS } = require('../utils/parametrosLegales');

// Texto del PDF oficial de Previred de octubre 2026, reconstruido por filas (celdas separadas por " | ")
const PDF_OCTUBRE_2026 = `Indicadores Previsionales PREVIRED
Para Cotizaciones a Pagar en Noviembre 2026 (Remuneraciones Octubre 2026)
Valor UF | Valor | UTM | UTA
Al 31 de Octubre del 2026: | $ 41.247,63 | Octubre 2026 | $ 72.151 | $ 865.812
Al 30 de Septiembre del 2026: | $ 41.057,20
Para afiliados a una AFP (90 UF): | $ 3.712.287 | Trab. Dependientes e Independientes: | $553.553
Para afiliados al INP (60 UF): | $ 2.463.432 | Menores de 18 y Mayores de 65: | $412.938
Para Seguro de Cesantía(135,2 UF): | $ 5.576.680 | Trabajadores de Casa Particular: | $553.553
Cargo del Trabajador (*) | Cargo del Empleador | Total a Pagar(**) | Rentabilidad Protegida | 0,90%
Capital | 11,44% | 0,1% | 11,54% | Expectativa de Vida | 0,72%
Cuprum | 11,44% | 0,1% | 11,54% | Seguro de Invalidez y Sobrevivencia (SIS) (*) | 1,78%
Habitat | 11,27% | 0,1% | 11,37%
PlanVital | 11,16% | 0,1% | 11,26% | (*) SIS aplica para trabajadores activos
Provida | 11,45% | 0,1% | 11,55% | y trabajadores dependientes.
Modelo | 10,58% | 0,1% | 10,68%
Uno | 10,46% | 0,1% | 10,56% | Distribución del 7% Salud, para empleadores
optan no cotizar al Seguro Social. | CCAF | 4,2%  R.I.
FONASA | 2,8%  R.I.
Tope Mensual (50 UF): | $ 2.062.382 | Tramo | Monto | Requisito de Renta
Tope Anual (600 UF): | $ 24.748.578 | 1 (A) | $ 22.601 | Renta < ó = $ 649.039
2 (B) | $ 13.870 | Renta > $ 649.039 < = $ 947.990
Depósito Convenido | 3 (C) | $ 4.382 | Renta > $ 947.990 < = $ 1.478.539
Tope Anual (900 UF): | $ 37.122.867 | 4 (D) | - | Renta > $ 1.478.539`;

describe('parsePdfTexto — PDF mensual de Previred', () => {
    const r = parsePdfTexto(PDF_OCTUBRE_2026);

    test('período e indicadores del mes', () => {
        expect(r.periodo).toEqual({ year: 2026, month: 10 });
        expect(r.indicators).toEqual({
            value_uf: 41247.63, value_uf_anterior: 41057.2, value_utm: 72151, renta_minima: 553553,
            tope_imponible_afp: 90, tope_imponible_sistema_antiguo: 60, tope_imponible_seguro_cesantia: 135.2,
            rentabilidad_protegida: 0.9, expectativa_vida: 0.72, seguro_invalidez_sobrevivencia: 1.78, pct_ccaf_salud: 4.2,
        });
    });

    test('tasas AFP: trabajador y aporte del empleador, por código Previred', () => {
        expect(Object.keys(r.tasasAfp)).toHaveLength(7);
        expect(r.tasasAfp['08']).toEqual({ nombre: 'Provida', trabajador: 11.45, empleador: 0.1 });
        expect(r.tasasAfp['35']).toEqual({ nombre: 'Uno', trabajador: 10.46, empleador: 0.1 });
    });

    test('asignación familiar por tramo', () => {
        expect(r.asignacionFamiliar.A).toEqual({ monto: 22601, desde: 0, hasta: 649039 });
        expect(r.asignacionFamiliar.D).toEqual({ monto: 0, desde: 1478539, hasta: null });
    });

    test('formato anterior: "Tasa SIS" y sin Rentabilidad Protegida (0 %)', () => {
        const anterior = `Para Cotizaciones a Pagar en Julio 2026 (Remuneraciones Junio 2026)
AFP | Dependiente | Independiente | Expectativa de Vida | 0,9%
Cuprum | 11,44% | 0,1% | 11,54% | 13,06% | Tasa SIS | 1,62%`;
        const x = parsePdfTexto(anterior);
        expect(x.periodo).toEqual({ year: 2026, month: 6 });
        expect(x.indicators).toMatchObject({ seguro_invalidez_sobrevivencia: 1.62, expectativa_vida: 0.9, rentabilidad_protegida: 0 });
    });
});

describe('parsePdfTexto — PDF con espacios irregulares (exportado desde Illustrator, ej. agosto 2026)', () => {
    const fragmentado = `Par  a   Cot  izaciones   a   Pagar en Septiembr  e   2026 (Remuneraciones   Agosto   2026)
Al   31 de Agosto del 2026: | $ 40.873,77 | Agosto 2026 | $ 71.649 | $ 859.788
Para  afiliados a una AFP   (90 UF): | $ 3.678.639 | Trab. Dependientes   e Independientes: | $553.553
Cuprum | 11,44% | 0,1% | 11,54% | Seguro de Invalidez y Sobrevivencia (SIS) (* ) | 1,78%
Tope Anual (900 UF): | $ 36.786.393 | 4 (D ) | - | Renta  >   $ 1.478.539`;
    const r = parsePdfTexto(fragmentado);

    test('lee período, UF, UTM, tope, ingreso mínimo, SIS y tramo D', () => {
        expect(r.periodo).toEqual({ year: 2026, month: 8 });
        expect(r.indicators).toMatchObject({ value_uf: 40873.77, value_utm: 71649, tope_imponible_afp: 90, renta_minima: 553553, seguro_invalidez_sobrevivencia: 1.78 });
    });
});

describe('página de indicadores', () => {
    const $ = cheerio.load(`
        <table><tr><td>AFP</td><td>TASA COTIZACIÓN AFP</td></tr>
            <tr><td>ProVida</td><td>11,45%</td><td>0,1%</td><td>11,55%</td></tr>
            <tr><td>Uno</td><td>10,46%</td><td>0,1%</td><td>10,56%</td></tr></table>
        <p>Años anteriores</p>
        <a href="/wp-content/uploads/2026/10/Indicadores-Previsionales-Previred-Octubre-2026.pdf">Octubre 2026</a>
        <a href="/wp-content/uploads/2026/02/Indicadores-Previsionales-Previred-Febrero-2026-2.pdf">Febrero 2026</a>`);

    test('tabla de tasas AFP', () => {
        expect(parseTasasAfpHtml($)).toEqual({
            '08': { nombre: 'ProVida', trabajador: 11.45, empleador: 0.1 },
            '35': { nombre: 'Uno', trabajador: 10.46, empleador: 0.1 },
        });
    });

    test('enlace al PDF de un mes del archivo (nombres irregulares incluidos)', () => {
        expect(enlacePdfArchivo($, { year: 2026, month: 10 })).toBe('/wp-content/uploads/2026/10/Indicadores-Previsionales-Previred-Octubre-2026.pdf');
        expect(enlacePdfArchivo($, { year: 2026, month: 2 })).toMatch(/Febrero-2026-2\.pdf$/);
        expect(enlacePdfArchivo($, { year: 2026, month: 12 })).toBeNull();
    });
});

describe('buildParametros — tasas AFP', () => {
    const legales = CLAVES_REQUERIDAS.map(clave => ({ clave, valor: '1', vigente_desde: '2002-10-01' }));
    const impuesto = [{ tramo: 1, desde_utm: '0', hasta_utm: null, factor: '0', rebaja_utm: '0', vigente_desde: '2020-01-01' }];

    test('por código, con vigencia', () => {
        const afp = [{ codigo: '08', nombre: 'Provida', tasa_trabajador: '11.45', tasa_empleador: '0.10', vigente_desde: '2026-10-01', fuente: 'Previred' }];
        const p = buildParametros('2026-11-01', { legales, impuesto, afp });
        expect(p.tasasAfp['08']).toEqual({ nombre: 'Provida', trabajador: 11.45, empleador: 0.1 });
        expect(p.vigencias.tasasAfp).toBe('2026-10-01');
    });

    test('sin tabla del período → null', () => {
        expect(buildParametros('2026-11-01', { legales, impuesto }).tasasAfp).toBeNull();
    });
});
