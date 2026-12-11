const { asegurarAbierto, estaCerrado, responderSiCerrado, PeriodoCerradoError } = require('../utils/periodoCerrado');
const { mockRes } = require('./helpers/mockReq');

/** db falso: db('sys_procesos').where(...).first() devuelve `fila`. */
const dbCon = (fila) => jest.fn(() => ({ where: () => ({ first: async () => fila }) }));

describe('periodoCerrado', () => {
    test('período abierto o sin registro: no bloquea', async () => {
        await expect(asegurarAbierto(dbCon({ status: 'abierto' }), 2026, 11)).resolves.toBeUndefined();
        await expect(asegurarAbierto(dbCon(undefined), 2026, 11)).resolves.toBeUndefined();
        expect(await estaCerrado(dbCon({ status: 'abierto' }), 2026, 11)).toBe(false);
    });

    test('período cerrado: lanza error con el nombre del mes', async () => {
        await expect(asegurarAbierto(dbCon({ status: 'cerrado' }), 2026, 11)).rejects.toThrow(/Noviembre 2026 está cerrado/);
        await expect(asegurarAbierto(dbCon({ status: 'cerrado' }), '2026', '11')).rejects.toBeInstanceOf(PeriodoCerradoError);
    });

    test('responderSiCerrado responde 423 solo para períodos cerrados', () => {
        const res = mockRes();
        expect(responderSiCerrado(res, new PeriodoCerradoError(2026, 11))).toBe(true);
        expect(res.status).toHaveBeenCalledWith(423);
        expect(responderSiCerrado(mockRes(), new Error('otro'))).toBe(false);
    });
});
