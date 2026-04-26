const {
    getAllInstitutions, getInstitutionById, getListInstitutionsById,
    createInstitution, updateInstitution, deleteInstitution,
} = require('../controllers/institutionsController');

const { mockReq, mockRes } = require('./helpers/mockReq');
const { mockModel }        = require('./helpers/mockModel');
const Institution     = require('../models/Institutions');
const InstitutionType = require('../models/InstitutionsTypes');

const instType1 = { id: 1, name: 'AFP', institutions: [{ id: 1, name: 'AFP Habitat' }] };
const instType2 = { id: 2, name: 'ISAPRE', institutions: [] };
const inst1 = { id: 1, sys_details_institutions_id: 1, name: 'AFP Habitat', value: 11.45 };

// ─── getAllInstitutions ───────────────────────────────────────────────────────

describe('getAllInstitutions', () => {
    test('retorna 200 con tipos e instituciones anidadas', async () => {
        mockModel(InstitutionType, { rows: [instType1, instType2] });
        const res = mockRes();
        await getAllInstitutions(mockReq(), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: [instType1, instType2] }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(InstitutionType, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                withGraphFetched: jest.fn().mockRejectedValue(new Error('DB error')),
            }),
        });
        const res = mockRes();
        await getAllInstitutions(mockReq(), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── getInstitutionById ───────────────────────────────────────────────────────

describe('getInstitutionById', () => {
    test('retorna 200 cuando existe', async () => {
        mockModel(Institution, { row: inst1 });
        const res = mockRes();
        await getInstitutionById(mockReq({ params: { id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: inst1 }));
    });

    test('retorna 404 cuando no existe', async () => {
        mockModel(Institution, { row: undefined });
        const res = mockRes();
        await getInstitutionById(mockReq({ params: { id: 999 } }), res);
        expect(res.status).toHaveBeenCalledWith(404);
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(Institution, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                findById: jest.fn().mockRejectedValue(new Error('DB error')),
            }),
        });
        const res = mockRes();
        await getInstitutionById(mockReq({ params: { id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── getListInstitutionsById ──────────────────────────────────────────────────

describe('getListInstitutionsById', () => {
    test('retorna 404 cuando el tipo no existe', async () => {
        mockModel(InstitutionType, { row: undefined });
        const res = mockRes();
        await getListInstitutionsById(mockReq({ params: { id: 99 } }), res);
        expect(res.status).toHaveBeenCalledWith(404);
    });

    test('retorna 200 con las instituciones del tipo', async () => {
        jest.spyOn(InstitutionType, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ findById: jest.fn().mockResolvedValue(instType1) }),
        });
        jest.spyOn(Institution, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                where: jest.fn().mockResolvedValue([inst1]),
            }),
        });
        const res = mockRes();
        await getListInstitutionsById(mockReq({ params: { id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: [inst1] }));
    });

    test('retorna lista vacía cuando el tipo no tiene instituciones', async () => {
        jest.spyOn(InstitutionType, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ findById: jest.fn().mockResolvedValue(instType2) }),
        });
        jest.spyOn(Institution, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue([]) }),
        });
        const res = mockRes();
        await getListInstitutionsById(mockReq({ params: { id: 2 } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: [] }));
    });
});

// ─── createInstitution ────────────────────────────────────────────────────────

describe('createInstitution', () => {
    test('retorna 200 con la institución creada', async () => {
        const newInst = { id: 5, name: 'AFP Capital', value: 10.77 };
        mockModel(Institution, { insertResult: newInst });
        const req = mockReq({ body: { sys_details_institutions_id: 1, name: 'AFP Capital', value: 10.77 } });
        const res = mockRes();
        await createInstitution(req, res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: newInst }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(Institution, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ insert: jest.fn().mockRejectedValue(new Error('DB error')) }),
        });
        const res = mockRes();
        await createInstitution(mockReq({ body: {} }), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── updateInstitution ────────────────────────────────────────────────────────

describe('updateInstitution', () => {
    test('retorna 200 con la institución actualizada', async () => {
        const updated = { id: 1, name: 'AFP Habitat Actualizada', value: 11.45 };
        mockModel(Institution, { row: updated });
        const res = mockRes();
        await updateInstitution(mockReq({ params: { id: 1 }, body: { name: 'AFP Habitat Actualizada' } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: updated }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(Institution, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ patchAndFetchById: jest.fn().mockRejectedValue(new Error('DB error')) }),
        });
        const res = mockRes();
        await updateInstitution(mockReq({ params: { id: 1 }, body: {} }), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── deleteInstitution ────────────────────────────────────────────────────────

describe('deleteInstitution', () => {
    test('retorna 200 con soft delete', async () => {
        const deleted = { id: 1, name: 'AFP Habitat', deleted_at: '2026-04-24 10:00:00' };
        mockModel(Institution, { row: deleted });
        const res = mockRes();
        await deleteInstitution(mockReq({ params: { id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        const jsonArg = res.json.mock.calls[0][0];
        expect(jsonArg.success).toBe(true);
    });

    test('retorna 404 cuando no existe', async () => {
        mockModel(Institution, { row: undefined });
        const res = mockRes();
        await deleteInstitution(mockReq({ params: { id: 999 } }), res);
        expect(res.status).toHaveBeenCalledWith(404);
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(Institution, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ patchAndFetchById: jest.fn().mockRejectedValue(new Error('DB error')) }),
        });
        const res = mockRes();
        await deleteInstitution(mockReq({ params: { id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});
