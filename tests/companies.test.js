const { index, getCompanybyid, create, update, softDelete } = require('../controllers/companiesController');

const { mockReq, mockRes } = require('./helpers/mockReq');
const { mockModel }        = require('./helpers/mockModel');
const Companies            = require('../models/Companies');

const company1 = { id: 1, business_name: 'Colegio Los Andes', rut: '76.123.456-7', deleted_at: null };
const company2 = { id: 2, business_name: 'Instituto Norte',   rut: '77.654.321-0', deleted_at: null };

// ─── index ────────────────────────────────────────────────────────────────────

describe('index (todas las empresas)', () => {
    test('retorna 200 con lista de empresas activas', async () => {
        mockModel(Companies, { rows: [company1, company2] });
        const res = mockRes();
        await index(mockReq(), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: [company1, company2] }));
    });

    test('retorna 200 con lista vacía cuando no hay empresas', async () => {
        mockModel(Companies, { rows: [] });
        const res = mockRes();
        await index(mockReq(), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: [] }));
    });

    test('solo retorna empresas no eliminadas (whereNull deleted_at)', async () => {
        // El builder chain verifica que whereNull fue llamado
        const whereNullSpy = jest.fn().mockReturnThis();
        const withGraphSpy = jest.fn().mockResolvedValue([company1]);
        jest.spyOn(Companies, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                whereNull: whereNullSpy,
                withGraphFetched: withGraphSpy,
            }),
        });
        const res = mockRes();
        await index(mockReq(), res);
        expect(whereNullSpy).toHaveBeenCalledWith('deleted_at');
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(Companies, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                whereNull: jest.fn().mockReturnThis(),
                withGraphFetched: jest.fn().mockRejectedValue(new Error('DB error')),
            }),
        });
        const res = mockRes();
        await index(mockReq(), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── getCompanybyid ───────────────────────────────────────────────────────────

describe('getCompanybyid', () => {
    test('retorna 200 con la empresa y sus relaciones', async () => {
        const companyWithRelations = { ...company1, community: { name: 'Santiago', province: { region: { name: 'RM' } } } };
        mockModel(Companies, { row: companyWithRelations });
        const res = mockRes();
        await getCompanybyid(mockReq({ params: { id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: companyWithRelations }));
    });

    test('retorna 200 con undefined cuando no existe (comportamiento actual)', async () => {
        mockModel(Companies, { row: undefined });
        const res = mockRes();
        await getCompanybyid(mockReq({ params: { id: 999 } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(Companies, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                findById: jest.fn().mockReturnValue({
                    whereNull: jest.fn().mockReturnThis(),
                    withGraphFetched: jest.fn().mockRejectedValue(new Error('DB error')),
                }),
            }),
        });
        const res = mockRes();
        await getCompanybyid(mockReq({ params: { id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── create ───────────────────────────────────────────────────────────────────

describe('create', () => {
    test('retorna 200 con la empresa creada', async () => {
        const newCompany = { id: 3, business_name: 'Escuela Nueva' };
        mockModel(Companies, { insertResult: newCompany });
        const res = mockRes();
        await create(mockReq({ body: { business_name: 'Escuela Nueva' } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: newCompany }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(Companies, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ insert: jest.fn().mockRejectedValue(new Error('DB error')) }),
        });
        const res = mockRes();
        await create(mockReq({ body: {} }), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── update ───────────────────────────────────────────────────────────────────

describe('update', () => {
    test('retorna 200 con la empresa actualizada', async () => {
        const updated = { id: 1, business_name: 'Colegio Los Andes SA' };
        mockModel(Companies, { row: updated });
        const res = mockRes();
        await update(mockReq({ params: { id: 1 }, body: { business_name: 'Colegio Los Andes SA' } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: updated }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(Companies, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ patchAndFetchById: jest.fn().mockRejectedValue(new Error('DB error')) }),
        });
        const res = mockRes();
        await update(mockReq({ params: { id: 1 }, body: {} }), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── softDelete ───────────────────────────────────────────────────────────────

describe('softDelete', () => {
    test('retorna 200 en soft delete exitoso', async () => {
        const deleted = { id: 1, business_name: 'Colegio Los Andes', deleted_at: '2026-04-24 10:00:00' };
        mockModel(Companies, { row: deleted });
        const res = mockRes();
        await softDelete(mockReq({ params: { id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });

    test('no borra físicamente — usa patchAndFetchById con deleted_at', async () => {
        const patchSpy = jest.fn().mockResolvedValue({ id: 1, deleted_at: '2026-04-24 10:00:00' });
        jest.spyOn(Companies, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ patchAndFetchById: patchSpy }),
        });
        const res = mockRes();
        await softDelete(mockReq({ params: { id: 1 } }), res);
        expect(patchSpy).toHaveBeenCalledWith(1, expect.objectContaining({ deleted_at: expect.any(String) }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(Companies, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ patchAndFetchById: jest.fn().mockRejectedValue(new Error('DB error')) }),
        });
        const res = mockRes();
        await softDelete(mockReq({ params: { id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});
