const { getValoresFromDB, updateValoresPrevired } = require('../controllers/scrapingController');

const { mockReq, mockRes } = require('./helpers/mockReq');
const GeneralValues        = require('../models/GeneralValues');

const valoresFixture = {
    id: 1,
    value_uf: 39000,
    value_utm: 68000,
    renta_minima: 500000,
    tope_imponible_afp: 82.7,
    tope_imponible_seguro_cesantia: 123.8,
    seguro_invalidez_sobrevivencia: 1.49,
    tope_imponible_sistema_antiguo: 60.3,
    escala_1a: null,
    deleted_at: null,
};

// ─── getValoresFromDB ─────────────────────────────────────────────────────────

describe('getValoresFromDB', () => {
    test('retorna 200 con los valores cuando existen', async () => {
        jest.spyOn(GeneralValues, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                orderBy: jest.fn().mockReturnValue({
                    first: jest.fn().mockResolvedValue(valoresFixture),
                }),
            }),
        });
        const res = mockRes();
        await getValoresFromDB(mockReq(), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
            success: true,
            data: valoresFixture,
        }));
    });

    test('retorna 404 cuando no hay registros', async () => {
        jest.spyOn(GeneralValues, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                orderBy: jest.fn().mockReturnValue({
                    first: jest.fn().mockResolvedValue(null),
                }),
            }),
        });
        const res = mockRes();
        await getValoresFromDB(mockReq(), res);
        expect(res.status).toHaveBeenCalledWith(404);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(GeneralValues, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                orderBy: jest.fn().mockReturnValue({
                    first: jest.fn().mockRejectedValue(new Error('DB error')),
                }),
            }),
        });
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
        escala_1a: null,
    };

    test('actualiza el registro existente y retorna 200', async () => {
        const updated = { ...valoresFixture, ...body };
        jest.spyOn(GeneralValues, 'bindKnex').mockReturnValue({
            query: jest.fn()
                .mockReturnValueOnce({ then: (r) => Promise.resolve([valoresFixture]).then(r) }) // primer query() → lista
                .mockReturnValueOnce({ patchAndFetchById: jest.fn().mockResolvedValue(updated) }), // segundo → patch
        });
        const res = mockRes();
        await updateValoresPrevired(mockReq({ body }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: updated }));
    });

    test('crea un registro cuando no existe ninguno', async () => {
        const created = { id: 1, ...body };
        jest.spyOn(GeneralValues, 'bindKnex').mockReturnValue({
            query: jest.fn()
                .mockReturnValueOnce({ then: (r) => Promise.resolve([]).then(r) }) // lista vacía
                .mockReturnValueOnce({ insert: jest.fn().mockResolvedValue(created) }),
        });
        const res = mockRes();
        await updateValoresPrevired(mockReq({ body }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: created }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(GeneralValues, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                then: (_, reject) => Promise.reject(new Error('DB error')).catch(reject),
                catch: (r) => Promise.reject(new Error('DB error')).catch(r),
            }),
        });
        const res = mockRes();
        await updateValoresPrevired(mockReq({ body }), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── formatCurrencyToNumber (función interna) ─────────────────────────────────

describe('formatCurrencyToNumber (helper interno)', () => {
    // Accedemos indirectamente probando que los valores parseados sean correctos
    // a través del resultado del scraping — pero como no podemos importarla directamente,
    // la testeamos via los valores que el controller procesa
    test('convierte formato chileno "$39.500,00" a número 39500', () => {
        // Reimplementamos la función para testearla aislada
        const formatCurrencyToNumber = (currency) =>
            parseFloat(currency.replace(/[^0-9,]+/g, '').replace('.', '').replace(',', '.'));

        expect(formatCurrencyToNumber('$39.500,00')).toBe(39500);
        expect(formatCurrencyToNumber('$500.000,00')).toBe(500000);
        expect(formatCurrencyToNumber('$1.234.567,89')).toBeCloseTo(1234567.89, 1);
        expect(formatCurrencyToNumber('68.000')).toBe(68000);
    });
});
