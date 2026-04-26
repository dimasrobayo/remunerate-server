const {
    getAllInternalCategories,
    getInternalCategoryById,
    createInternalCategory,
    updateInternalCategory,
    deleteInternalCategory,
} = require('../controllers/internalCategoriesController');

const { mockReq, mockRes } = require('./helpers/mockReq');
const { mockModel }        = require('./helpers/mockModel');
const InternalCategory     = require('../models/InternalCategories');

// ─── fixtures ────────────────────────────────────────────────────────────────

const category1 = { id: 1, name: 'Docente',      deleted_at: null };
const category2 = { id: 2, name: 'Administrativo', deleted_at: null };

// ─── getAllInternalCategories ─────────────────────────────────────────────────

describe('getAllInternalCategories', () => {
    test('retorna 200 con lista de categorías', async () => {
        mockModel(InternalCategory, { rows: [category1, category2] });
        const req = mockReq();
        const res = mockRes();

        await getAllInternalCategories(req, res);

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
            success: true,
            data: [category1, category2],
        }));
    });

    test('retorna 200 con lista vacía cuando no hay categorías', async () => {
        mockModel(InternalCategory, { rows: [] });
        const req = mockReq();
        const res = mockRes();

        await getAllInternalCategories(req, res);

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
            success: true,
            data: [],
        }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(InternalCategory, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                whereNull: jest.fn().mockRejectedValue(new Error('DB error')),
            }),
        });
        const req = mockReq();
        const res = mockRes();

        await getAllInternalCategories(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    });
});

// ─── getInternalCategoryById ──────────────────────────────────────────────────

describe('getInternalCategoryById', () => {
    test('retorna 200 con la categoría cuando existe', async () => {
        mockModel(InternalCategory, { row: category1 });
        const req = mockReq({ params: { id: 1 } });
        const res = mockRes();

        await getInternalCategoryById(req, res);

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
            success: true,
            data: category1,
        }));
    });

    test('retorna 404 cuando la categoría no existe', async () => {
        mockModel(InternalCategory, { row: undefined });
        const req = mockReq({ params: { id: 999 } });
        const res = mockRes();

        await getInternalCategoryById(req, res);

        expect(res.status).toHaveBeenCalledWith(404);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(InternalCategory, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                findById: jest.fn().mockReturnValue({
                    whereNull: jest.fn().mockRejectedValue(new Error('DB error')),
                }),
            }),
        });
        const req = mockReq({ params: { id: 1 } });
        const res = mockRes();

        await getInternalCategoryById(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── createInternalCategory ───────────────────────────────────────────────────

describe('createInternalCategory', () => {
    test('retorna 200 con la categoría creada', async () => {
        const newCategory = { id: 3, name: 'Auxiliar' };
        mockModel(InternalCategory, { insertResult: newCategory });
        const req = mockReq({ body: { name: 'Auxiliar' } });
        const res = mockRes();

        await createInternalCategory(req, res);

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
            success: true,
            data: newCategory,
        }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(InternalCategory, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                insert: jest.fn().mockRejectedValue(new Error('DB error')),
            }),
        });
        const req = mockReq({ body: { name: 'Auxiliar' } });
        const res = mockRes();

        await createInternalCategory(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── updateInternalCategory ───────────────────────────────────────────────────

describe('updateInternalCategory', () => {
    test('retorna 200 con la categoría actualizada', async () => {
        const updated = { id: 1, name: 'Docente Titular' };
        mockModel(InternalCategory, { row: updated });
        const req = mockReq({ params: { id: 1 }, body: { name: 'Docente Titular' } });
        const res = mockRes();

        await updateInternalCategory(req, res);

        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
            success: true,
            data: updated,
        }));
    });

    test('retorna 404 cuando la categoría no existe', async () => {
        mockModel(InternalCategory, { row: undefined });
        const req = mockReq({ params: { id: 999 }, body: { name: 'X' } });
        const res = mockRes();

        await updateInternalCategory(req, res);

        expect(res.status).toHaveBeenCalledWith(404);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(InternalCategory, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                patchAndFetchById: jest.fn().mockRejectedValue(new Error('DB error')),
            }),
        });
        const req = mockReq({ params: { id: 1 }, body: { name: 'X' } });
        const res = mockRes();

        await updateInternalCategory(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── deleteInternalCategory ───────────────────────────────────────────────────

describe('deleteInternalCategory', () => {
    test('retorna 200 y setea deleted_at (soft delete)', async () => {
        const deleted = { id: 1, name: 'Docente', deleted_at: '2026-04-24 10:00:00' };
        mockModel(InternalCategory, { row: deleted });
        const req = mockReq({ params: { id: 1 } });
        const res = mockRes();

        await deleteInternalCategory(req, res);

        expect(res.status).toHaveBeenCalledWith(200);
        // La respuesta contiene el registro con deleted_at seteado
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
            success: true,
            data: expect.objectContaining({ deleted_at: expect.any(String) }),
        }));
    });

    test('retorna 404 cuando la categoría no existe', async () => {
        mockModel(InternalCategory, { row: undefined });
        const req = mockReq({ params: { id: 999 } });
        const res = mockRes();

        await deleteInternalCategory(req, res);

        expect(res.status).toHaveBeenCalledWith(404);
    });

    test('no borra físicamente — la respuesta incluye el registro con deleted_at', async () => {
        const deleted = { id: 1, name: 'Docente', deleted_at: '2026-04-24 10:00:00' };
        mockModel(InternalCategory, { row: deleted });
        const req = mockReq({ params: { id: 1 } });
        const res = mockRes();

        await deleteInternalCategory(req, res);

        // El registro sigue existiendo (retornado en data) con deleted_at seteado
        const jsonArg = res.json.mock.calls[0][0];
        expect(jsonArg.data).toBeDefined();
        expect(jsonArg.data.deleted_at).not.toBeNull();
        expect(jsonArg.data.id).toBe(1);
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(InternalCategory, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                patchAndFetchById: jest.fn().mockRejectedValue(new Error('DB error')),
            }),
        });
        const req = mockReq({ params: { id: 1 } });
        const res = mockRes();

        await deleteInternalCategory(req, res);

        expect(res.status).toHaveBeenCalledWith(500);
    });
});
