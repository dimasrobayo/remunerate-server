const {
    getAllLists, getOnlyLists, getListById,
    getListValuesById, createList, updateList, deleteList,
} = require('../controllers/listsController');

const { mockReq, mockRes } = require('./helpers/mockReq');
const { mockModel }        = require('./helpers/mockModel');
const Lists      = require('../models/Lists');
const ValuesLists = require('../models/ValuesLists');

const list1 = { id: 1, name: 'Bancos',   values: [{ id: 1, name: 'BCI', deleted_at: null }] };
const list2 = { id: 2, name: 'Comunas',  values: [] };
const value1 = { id: 1, sys_lists_id: 1, name: 'BCI', deleted_at: null };

// ─── getAllLists ──────────────────────────────────────────────────────────────

describe('getAllLists', () => {
    test('retorna 200 con listas y valores anidados', async () => {
        mockModel(Lists, { rows: [list1, list2] });
        const res = mockRes();
        await getAllLists(mockReq(), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: [list1, list2] }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(Lists, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                withGraphFetched: jest.fn().mockReturnValue({
                    orderBy: jest.fn().mockRejectedValue(new Error('DB error')),
                }),
            }),
        });
        const res = mockRes();
        await getAllLists(mockReq(), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── getOnlyLists ─────────────────────────────────────────────────────────────

describe('getOnlyLists', () => {
    test('retorna 200 sin valores anidados', async () => {
        mockModel(Lists, { rows: [{ id: 1, name: 'Bancos' }, { id: 2, name: 'Comunas' }] });
        const res = mockRes();
        await getOnlyLists(mockReq(), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });
});

// ─── getListValuesById ────────────────────────────────────────────────────────

describe('getListValuesById', () => {
    test('retorna 400 cuando el id es NaN', async () => {
        const res = mockRes();
        await getListValuesById(mockReq({ params: { id: 'abc' } }), res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    });

    test('retorna 404 cuando la lista no existe', async () => {
        mockModel(Lists, { row: undefined });
        const res = mockRes();
        await getListValuesById(mockReq({ params: { id: '999' } }), res);
        expect(res.status).toHaveBeenCalledWith(404);
    });

    test('retorna 200 con la lista y sus valores no eliminados', async () => {
        mockModel(Lists, { row: list1 });
        const res = mockRes();
        await getListValuesById(mockReq({ params: { id: '1' } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: list1 }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(Lists, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                findById: jest.fn().mockReturnValue({
                    withGraphFetched: jest.fn().mockReturnValue({
                        modifyGraph: jest.fn().mockRejectedValue(new Error('DB error')),
                    }),
                }),
            }),
        });
        const res = mockRes();
        await getListValuesById(mockReq({ params: { id: '1' } }), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── getListById ──────────────────────────────────────────────────────────────

describe('getListById', () => {
    test('retorna 200 cuando existe', async () => {
        mockModel(ValuesLists, { row: value1 });
        const res = mockRes();
        await getListById(mockReq({ params: { id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: value1 }));
    });

    test('retorna 404 cuando no existe', async () => {
        mockModel(ValuesLists, { row: undefined });
        const res = mockRes();
        await getListById(mockReq({ params: { id: 999 } }), res);
        expect(res.status).toHaveBeenCalledWith(404);
    });
});

// ─── createList ───────────────────────────────────────────────────────────────

describe('createList', () => {
    test('retorna 200 con el valor creado', async () => {
        const newValue = { id: 5, name: 'Scotiabank', sys_lists_id: 1 };
        mockModel(ValuesLists, { insertResult: newValue });
        const res = mockRes();
        await createList(mockReq({ body: { name: 'Scotiabank', sys_lists_id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: newValue }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(ValuesLists, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                insert: jest.fn().mockRejectedValue(new Error('DB error')),
            }),
        });
        const res = mockRes();
        await createList(mockReq({ body: {} }), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── updateList ───────────────────────────────────────────────────────────────

describe('updateList', () => {
    test('retorna 200 con el valor actualizado', async () => {
        const updated = { id: 1, name: 'BCI Actualizado' };
        // findById retorna el registro existente, patchAndFetchById retorna el actualizado
        jest.spyOn(ValuesLists, 'bindKnex').mockReturnValue({
            query: jest.fn()
                .mockReturnValueOnce({ findById: jest.fn().mockResolvedValue(value1) })
                .mockReturnValueOnce({ patchAndFetchById: jest.fn().mockResolvedValue(updated) }),
        });
        const res = mockRes();
        await updateList(mockReq({ params: { id: 1 }, body: { name: 'BCI Actualizado' } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: updated }));
    });

    test('retorna 404 cuando el valor no existe', async () => {
        jest.spyOn(ValuesLists, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ findById: jest.fn().mockResolvedValue(undefined) }),
        });
        const res = mockRes();
        await updateList(mockReq({ params: { id: 999 }, body: { name: 'X' } }), res);
        expect(res.status).toHaveBeenCalledWith(404);
    });
});

// ─── deleteList ───────────────────────────────────────────────────────────────

describe('deleteList', () => {
    test('retorna 200 en soft delete exitoso', async () => {
        // patch retorna 1 (filas afectadas)
        jest.spyOn(ValuesLists, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                findById: jest.fn().mockReturnValue({
                    patch: jest.fn().mockResolvedValue(1),
                }),
            }),
        });
        const res = mockRes();
        await deleteList(mockReq({ params: { id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
    });

    test('retorna 404 cuando no existe (patch retorna 0)', async () => {
        jest.spyOn(ValuesLists, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                findById: jest.fn().mockReturnValue({
                    patch: jest.fn().mockResolvedValue(0),
                }),
            }),
        });
        const res = mockRes();
        await deleteList(mockReq({ params: { id: 999 } }), res);
        expect(res.status).toHaveBeenCalledWith(404);
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(ValuesLists, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                findById: jest.fn().mockReturnValue({
                    patch: jest.fn().mockRejectedValue(new Error('DB error')),
                }),
            }),
        });
        const res = mockRes();
        await deleteList(mockReq({ params: { id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});
