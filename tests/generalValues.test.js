jest.mock('../utils/procesoService', () => {
    const actual = jest.requireActual('../utils/procesoService');
    return {
        ...actual,
        getCurrentProceso: jest.fn(),
        getGeneralValues:  jest.fn(),
        saveGeneralValues: jest.fn(),
    };
});

const { getValoresFromDB, updateValoresPrevired, parsePrevired } = require('../controllers/scrapingController');
const procesoService       = require('../utils/procesoService');
const { mockReq, mockRes } = require('./helpers/mockReq');

const procesoNov = { id: 1, year: 2026, month: 11, is_current: 1 };

const valoresFixture = {
    id: 1,
    year: 2026,
    month: 11,
    value_uf: 39000,
    value_uf_anterior: 38900,
    value_utm: 68000,
    renta_minima: 500000,
    tope_imponible_afp: 82.7,
    tope_imponible_seguro_cesantia: 123.8,
    seguro_invalidez_sobrevivencia: 1.49,
    tope_imponible_sistema_antiguo: 60.3,
    escala_1a: 264500,
    origen: 'manual',
    deleted_at: null,
};

beforeEach(() => {
    jest.clearAllMocks();
    procesoService.getCurrentProceso.mockResolvedValue(procesoNov);
    procesoService.getGeneralValues.mockResolvedValue(null);  // sin mes anterior por defecto
});

// ─── getValoresFromDB ─────────────────────────────────────────────────────────

describe('getValoresFromDB', () => {
    test('sin período usa el mes de proceso vigente', async () => {
        procesoService.getGeneralValues.mockResolvedValue(valoresFixture);
        const res = mockRes();
        await getValoresFromDB(mockReq(), res);
        expect(procesoService.getGeneralValues).toHaveBeenCalledWith({}, 2026, 11);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
            success: true,
            periodo: { year: 2026, month: 11 },
            data: valoresFixture,
        }));
    });

    test('con year/month en la query usa ese período', async () => {
        procesoService.getGeneralValues.mockResolvedValue(valoresFixture);
        const res = mockRes();
        await getValoresFromDB(mockReq({ query: { year: '2026', month: '10' } }), res);
        expect(procesoService.getCurrentProceso).not.toHaveBeenCalled();
        expect(procesoService.getGeneralValues).toHaveBeenCalledWith({}, 2026, 10);
    });

    test('retorna 400 con período inválido', async () => {
        const res = mockRes();
        await getValoresFromDB(mockReq({ query: { year: '2026', month: '13' } }), res);
        expect(res.status).toHaveBeenCalledWith(400);
    });

    test('retorna 404 cuando el período no tiene indicadores', async () => {
        procesoService.getGeneralValues.mockResolvedValue(null);
        const res = mockRes();
        await getValoresFromDB(mockReq(), res);
        expect(res.status).toHaveBeenCalledWith(404);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
            success: false,
            message: expect.stringContaining('Noviembre 2026'),
        }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        procesoService.getGeneralValues.mockRejectedValue(new Error('DB error'));
        const res = mockRes();
        await getValoresFromDB(mockReq(), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── updateValoresPrevired ────────────────────────────────────────────────────

describe('updateValoresPrevired', () => {
    const body = {
        value_uf: 39500, value_utm: 68500, renta_minima: 510000,
        tope_imponible_afp: 83.0, tope_imponible_seguro_cesantia: 124.0,
        seguro_invalidez_sobrevivencia: 1.49, tope_imponible_sistema_antiguo: 60.5,
        escala_1a: 264500,
    };

    test('guarda en el mes de proceso vigente con origen manual', async () => {
        const saved = { ...valoresFixture, ...body };
        procesoService.saveGeneralValues.mockResolvedValue(saved);
        const res = mockRes();
        await updateValoresPrevired(mockReq({ body }), res);
        expect(procesoService.saveGeneralValues).toHaveBeenCalledWith({}, 2026, 11, body, 'manual');
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: saved }));
    });

    test('guarda en el período enviado en el body', async () => {
        procesoService.saveGeneralValues.mockResolvedValue(valoresFixture);
        const res = mockRes();
        await updateValoresPrevired(mockReq({ body: { ...body, year: 2026, month: 10 } }), res);
        expect(procesoService.saveGeneralValues).toHaveBeenCalledWith({}, 2026, 10, expect.any(Object), 'manual');
    });

    test('retorna 400 si falta UF o UTM', async () => {
        const res = mockRes();
        await updateValoresPrevired(mockReq({ body: { ...body, value_uf: '' } }), res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(procesoService.saveGeneralValues).not.toHaveBeenCalled();
    });

    test('retorna 500 cuando la BD falla', async () => {
        procesoService.saveGeneralValues.mockRejectedValue(new Error('DB error'));
        const res = mockRes();
        await updateValoresPrevired(mockReq({ body }), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── parsePrevired ────────────────────────────────────────────────────────────

describe('parsePrevired', () => {
    // Estructura reducida de https://www.previred.com/indicadores-previsionales/ (diciembre 2026)
    const html = `
        <table><tr><td>Para cotizaciones a pagar en diciembre 2026 (remuneraciones noviembre 2026).</td><td>Descargar</td></tr></table>
        <table>
            <tr><th>VALOR UF</th></tr>
            <tr><td>Al 30 de Noviembre del 2026:</td><td>$ 41.439,89</td></tr>
            <tr><td>Al 31 de Octubre del 2026:</td><td>$ 41.247,63</td></tr>
        </table>
        <table>
            <tr><th>RENTAS TOPES IMPONIBLES</th></tr>
            <tr><td>Para afiliados a una AFP (90 UF):</td><td>$ 3.729.590</td></tr>
            <tr><td>Para afiliados al IPS (ex INP) (60 UF):</td><td>$ 2.474.858</td></tr>
            <tr><td>Para Seguro de Cesantía (135,2 UF):</td><td>$ 5.602.673</td></tr>
        </table>
        <table>
            <tr><th>VALOR</th><th>UTM</th><th>UTA</th></tr>
            <tr><td>Noviembre 2026</td><td>$ 72.440</td><td>$ 869.280</td></tr>
        </table>
        <table>
            <tr><th>RENTAS MÍNIMAS IMPONIBLES</th></tr>
            <tr><td>Trab. Dependientes e Independientes:</td><td>$ 553.553</td></tr>
            <tr><td>Menores de 18 y Mayores de 65:</td><td>$ 412.938</td></tr>
        </table>
        <table>
            <tr><th>SEGURO SOCIAL</th></tr>
            <tr><td>Seguro de Invalidez y Sobrevivencia (SIS) (*)</td><td>1,79%</td></tr>
        </table>`;

    test('obtiene el período de remuneraciones y todos los indicadores', () => {
        const { indicators, periodo } = parsePrevired(html);
        expect(periodo).toEqual({ year: 2026, month: 11 });
        expect(indicators).toEqual({
            value_uf: 41439.89,
            value_uf_anterior: 41247.63,
            value_utm: 72440,
            renta_minima: 553553,
            tope_imponible_afp: 90,
            tope_imponible_sistema_antiguo: 60,
            tope_imponible_seguro_cesantia: 135.2,
            seguro_invalidez_sobrevivencia: 1.79,
        });
    });

    test('lee la tabla de asignación familiar', () => {
        const conAsignacion = html + `
        <table>
            <tr><td rowspan="2"><strong>TRAMO</strong></td><td colspan="2"><strong>ASIGNACIÓN FAMILIAR</strong></td></tr>
            <tr><td><strong>MONTO</strong></td><td><strong>REQUISITO DE RENTA</strong></td></tr>
            <tr><td>1 (A)</td><td><strong>$ 22.601</strong></td><td><strong>Renta &lt; ó = $ 649.039</strong></td></tr>
            <tr><td>2 (B)</td><td><strong>$ 13.870</strong></td><td><strong>Renta &gt; $ 649.039 &lt; = $ 947.990</strong></td></tr>
            <tr><td>3 (C)</td><td><strong>$ 4.382</strong></td><td><strong>Renta &gt; $ 947.990 &lt; = $ 1.478.539</strong></td></tr>
            <tr><td>4 (D)</td><td><strong>&#8211;</strong></td><td><strong>Renta &gt; $ 1.478.539</strong></td></tr>
        </table>`;
        const { asignacionFamiliar } = parsePrevired(conAsignacion);
        expect(asignacionFamiliar).toEqual({
            A: { monto: 22601, desde: 0,       hasta: 649039 },
            B: { monto: 13870, desde: 649039,  hasta: 947990 },
            C: { monto: 4382,  desde: 947990,  hasta: 1478539 },
            D: { monto: 0,     desde: 1478539, hasta: null },
        });
    });

    test('lee las tasas de Seguro Social y la distribución CCAF', () => {
        const conTasas = html + `
        <table>
            <tr><td colspan="2"><strong>SEGURO SOCIAL</strong></td></tr>
            <tr><td>Rentabilidad Protegida</td><td><strong>0.90%</strong></td></tr>
            <tr><td>Expectativa de Vida</td><td><strong>0.71%</strong></td></tr>
        </table>
        <table>
            <tr><td colspan="2"><strong>DISTRIBUCIÓN DEL 7% SALUD, PARA EMPLEADORES AFILIADO A CCAF (*)</strong></td></tr>
            <tr><td>CCAF</td><td><strong>4,2% R.I.</strong></td></tr>
            <tr><td>FONASA</td><td><strong>2,8% R.I.</strong></td></tr>
        </table>`;
        const { indicators } = parsePrevired(conTasas);
        expect(indicators).toMatchObject({ rentabilidad_protegida: 0.9, expectativa_vida: 0.71, pct_ccaf_salud: 4.2, seguro_invalidez_sobrevivencia: 1.79 });
    });

    test('sin tabla de asignación familiar retorna null', () => {
        expect(parsePrevired(html).asignacionFamiliar).toBeNull();
    });

    test('sin texto de período retorna periodo null', () => {
        const { periodo } = parsePrevired('<table><tr><td>Otra cosa</td><td>1</td></tr></table>');
        expect(periodo).toBeNull();
    });
});

// ─── validarIndicadores ──────────────────────────────────────────────────────

describe('validarIndicadores', () => {
    const { validarIndicadores } = jest.requireActual('../utils/procesoService');

    test('UTM con mil veces menos (72,15) se rechaza', () => {
        const { errores } = validarIndicadores({ value_uf: 41247.63, value_utm: 72.15 });
        expect(errores).toHaveLength(1);
        expect(errores[0]).toMatch(/UTM/);
    });

    test('valores reales pasan', () => {
        expect(validarIndicadores({ value_uf: 41247.63, value_utm: 72151, renta_minima: 553553, seguro_invalidez_sobrevivencia: 1.79 }).errores).toEqual([]);
    });

    test('variación mayor a 5% respecto del mes anterior se advierte', () => {
        const { errores, advertencias } = validarIndicadores({ value_uf: 41247.63, value_utm: 80000 }, { value_uf: 41000, value_utm: 72151 });
        expect(errores).toEqual([]);
        expect(advertencias.join()).toMatch(/UTM varía/);
    });

    test('porcentaje fuera de rango (ej. SIS 179) se rechaza', () => {
        expect(validarIndicadores({ seguro_invalidez_sobrevivencia: 179 }).errores.join()).toMatch(/SIS/);
    });
});
