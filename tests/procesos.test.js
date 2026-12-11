jest.mock('../utils/procesoService', () => {
    const actual = jest.requireActual('../utils/procesoService');
    return {
        ...actual,
        getCurrentProceso: jest.fn(),
        getGeneralValues:  jest.fn(),
        goToPeriodo:       jest.fn(),
        listProcesos:      jest.fn(),
    };
});
jest.mock('../controllers/LiquidationController', () => ({ calcularLiquidacion: jest.fn() }));
// El período del mes de proceso está abierto (el bloqueo de períodos cerrados se prueba en periodoCerrado.test.js)
jest.mock('../utils/periodoCerrado', () => ({
    ...jest.requireActual('../utils/periodoCerrado'),
    asegurarAbierto: jest.fn().mockResolvedValue(undefined),
}));

const Procesos             = require('../controllers/ProcesosController');
const procesoService       = require('../utils/procesoService');
const { calcularLiquidacion } = require('../controllers/LiquidationController');
const { mockReq, mockRes } = require('./helpers/mockReq');

const procesoDic = { id: 2, year: 2026, month: 12, is_current: 1 };
const valores    = { year: 2026, month: 12, value_uf: 41439.89, origen: 'copia' };

beforeEach(() => {
    jest.clearAllMocks();
    procesoService.getCurrentProceso.mockResolvedValue(procesoDic);
});

describe('actual', () => {
    test('retorna el mes de proceso con nombre e indicadores', async () => {
        procesoService.getGeneralValues.mockResolvedValue(valores);
        const res = mockRes();
        await Procesos.actual(mockReq(), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
            data: { proceso: { ...procesoDic, nombre: 'Diciembre 2026' }, generalValues: valores },
        }));
    });
});

describe('siguiente / anterior', () => {
    test('siguiente cruza el año', async () => {
        procesoService.goToPeriodo.mockResolvedValue({ proceso: { year: 2027, month: 1 }, generalValues: valores, copied: true });
        const res = mockRes();
        await Procesos.siguiente(mockReq(), res);
        expect(procesoService.goToPeriodo).toHaveBeenCalledWith({}, 2027, 1);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
            success: true, copied: true, message: expect.stringContaining('Se copiaron'),
        }));
    });

    test('anterior retrocede un mes', async () => {
        procesoService.goToPeriodo.mockResolvedValue({ proceso: { year: 2026, month: 11 }, generalValues: valores, copied: false });
        await Procesos.anterior(mockReq(), mockRes());
        expect(procesoService.goToPeriodo).toHaveBeenCalledWith({}, 2026, 11);
    });
});

describe('ir', () => {
    test('retorna 400 con período inválido', async () => {
        const res = mockRes();
        await Procesos.ir(mockReq({ body: { year: 2026, month: 0 } }), res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(procesoService.goToPeriodo).not.toHaveBeenCalled();
    });

    test('va al período indicado', async () => {
        procesoService.goToPeriodo.mockResolvedValue({ proceso: { year: 2026, month: 5 }, generalValues: null, copied: false });
        const res = mockRes();
        await Procesos.ir(mockReq({ body: { year: '2026', month: '5' } }), res);
        expect(procesoService.goToPeriodo).toHaveBeenCalledWith({}, 2026, 5);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('No hay indicadores') }));
    });
});

describe('actualizar', () => {
    const dbWithDrafts = (rows) => {
        const select = jest.fn().mockResolvedValue(rows);
        return jest.fn(() => ({ where: jest.fn(() => ({ select })) }));
    };

    test('retorna 422 si el mes de proceso no tiene indicadores', async () => {
        procesoService.getGeneralValues.mockResolvedValue(null);
        const res = mockRes();
        await Procesos.actualizar(mockReq(), res);
        expect(res.status).toHaveBeenCalledWith(422);
    });

    test('recalcula solo los borradores e informa errores', async () => {
        procesoService.getGeneralValues.mockResolvedValue(valores);
        calcularLiquidacion
            .mockResolvedValueOnce({ status: 200, payload: { success: true } })
            .mockResolvedValueOnce({ status: 422, payload: { message: 'Sin contrato' } });
        const res = mockRes();
        await Procesos.actualizar(mockReq({ db: dbWithDrafts([{ employee_id: 1 }, { employee_id: 2 }]) }), res);
        expect(calcularLiquidacion).toHaveBeenCalledWith(expect.anything(), { userId: 1, year: 2026, month: 12 });
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
            success: false,
            data: { total: 2, recalculadas: 1, errores: [{ employee_id: 2, message: 'Sin contrato' }] },
        }));
    });
});
