const {
    getAllTypesConcepts,
    getTypeConceptById,
    createTypeConcept,
    updateTypeConcept,
    deleteTypeConcept,
} = require('../controllers/typesConceptsController');

const { mockReq, mockRes } = require('./helpers/mockReq');
const { mockModel }        = require('./helpers/mockModel');
const TypesConcept         = require('../models/TypesConcepts');

// ─── fixtures ────────────────────────────────────────────────────────────────

const type1 = { id: 1, name: 'Haber Imponible',  deleted_at: null };
const type2 = { id: 2, name: 'Haber No Imponible', deleted_at: null };

// ─── getAllTypesConcepts ──────────────────────────────────────────────────────

describe('getAllTypesConcepts', () => {
    test('retorna 200 con lista de tipos', async () => {
        mockModel(TypesConcept, { rows: [type1, type2] });
        const req = mockReq();
        const res = mockRes();

        await getAllTypesConcepts(req, res);

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
            success: true,
            data: [type1, type2],
        }));
    });

    test('retorna 200 con lista vacía', async () => {
        mockModel(TypesConcept, { rows: [] });
        const req = mockReq();
        const res = mockRes();

        await getAllTypesConcepts(req, res);

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: [] }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(TypesConcept, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                whereNull: jest.fn().mockRejectedValue(new Error('DB error')),
            }),
        });
        const req = mockReq();
        const res = mockRes();

        await getAllTypesConcepts(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    });
});

// ─── getTypeConceptById ───────────────────────────────────────────────────────

describe('getTypeConceptById', () => {
    test('retorna 200 cuando existe', async () => {
        mockModel(TypesConcept, { row: type1 });
        const req = mockReq({ params: { id: 1 } });
        const res = mockRes();

        await getTypeConceptById(req, res);

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
            success: true,
            data: type1,
        }));
    });

    test('retorna 404 cuando no existe', async () => {
        mockModel(TypesConcept, { row: undefined });
        const req = mockReq({ params: { id: 999 } });
        const res = mockRes();

        await getTypeConceptById(req, res);

        expect(res.status).toHaveBeenCalledWith(404);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(TypesConcept, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                findById: jest.fn().mockReturnValue({
                    whereNull: jest.fn().mockRejectedValue(new Error('DB error')),
                }),
            }),
        });
        const req = mockReq({ params: { id: 1 } });
        const res = mockRes();

        await getTypeConceptById(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── createTypeConcept ────────────────────────────────────────────────────────

describe('createTypeConcept', () => {
    test('retorna 200 con el tipo creado', async () => {
        const newType = { id: 3, name: 'Descuento Legal' };
        mockModel(TypesConcept, { insertResult: newType });
        const req = mockReq({ body: { name: 'Descuento Legal' } });
        const res = mockRes();

        await createTypeConcept(req, res);

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
            success: true,
            data: newType,
        }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(TypesConcept, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                insert: jest.fn().mockRejectedValue(new Error('DB error')),
            }),
        });
        const req = mockReq({ body: { name: 'X' } });
        const res = mockRes();

        await createTypeConcept(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── updateTypeConcept ────────────────────────────────────────────────────────

describe('updateTypeConcept', () => {
    test('retorna 200 con el tipo actualizado', async () => {
        const updated = { id: 1, name: 'Haber Imponible Modificado' };
        mockModel(TypesConcept, { row: updated });
        const req = mockReq({ params: { id: 1 }, body: { name: 'Haber Imponible Modificado' } });
        const res = mockRes();

        await updateTypeConcept(req, res);

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
            success: true,
            data: updated,
        }));
    });

    test('retorna 404 cuando no existe', async () => {
        mockModel(TypesConcept, { row: undefined });
        const req = mockReq({ params: { id: 999 }, body: { name: 'X' } });
        const res = mockRes();

        await updateTypeConcept(req, res);

        expect(res.status).toHaveBeenCalledWith(404);
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(TypesConcept, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                patchAndFetchById: jest.fn().mockRejectedValue(new Error('DB error')),
            }),
        });
        const req = mockReq({ params: { id: 1 }, body: { name: 'X' } });
        const res = mockRes();

        await updateTypeConcept(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── deleteTypeConcept ────────────────────────────────────────────────────────

describe('deleteTypeConcept', () => {
    test('retorna 200 con deleted_at seteado (soft delete)', async () => {
        const deleted = { id: 1, name: 'Haber Imponible', deleted_at: '2026-04-24 10:00:00' };
        mockModel(TypesConcept, { row: deleted });
        const req = mockReq({ params: { id: 1 } });
        const res = mockRes();

        await deleteTypeConcept(req, res);

        expect(res.status).toHaveBeenCalledWith(200);
        const jsonArg = res.json.mock.calls[0][0];
        expect(jsonArg.success).toBe(true);
    });

    test('retorna 404 cuando no existe', async () => {
        mockModel(TypesConcept, { row: undefined });
        const req = mockReq({ params: { id: 999 } });
        const res = mockRes();

        await deleteTypeConcept(req, res);

        expect(res.status).toHaveBeenCalledWith(404);
    });

    test('no borra físicamente — retorna el registro con deleted_at', async () => {
        const deleted = { id: 1, name: 'Haber Imponible', deleted_at: '2026-04-24 10:00:00' };
        mockModel(TypesConcept, { row: deleted });
        const req = mockReq({ params: { id: 1 } });
        const res = mockRes();

        await deleteTypeConcept(req, res);

        const jsonArg = res.json.mock.calls[0][0];
        expect(jsonArg.data).toBeDefined();
        expect(jsonArg.data.deleted_at).not.toBeNull();
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(TypesConcept, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                patchAndFetchById: jest.fn().mockRejectedValue(new Error('DB error')),
            }),
        });
        const req = mockReq({ params: { id: 1 } });
        const res = mockRes();

        await deleteTypeConcept(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
    });
});
