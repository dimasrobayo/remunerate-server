const {
    index, list, getUserById, create, update, softDelete,
    getAccess, saveAccess,
} = require('../controllers/EmployeesController');

const { mockReq, mockRes } = require('./helpers/mockReq');
const UserPersonalInfo = require('../models/UserPersonalInfo');

// ─── fixtures ────────────────────────────────────────────────────────────────

const employee1 = {
    id: 1, name: 'Juan', lastname: 'Pérez', mother_lastname: 'López',
    document_number: '12.345.678-9', status: 1, deleted_at: null,
    has_template: '1', has_contract: '1',
    socialInformation: { email: 'juan@test.com' },
    addressInformation: [],
};
const employee2 = {
    id: 2, name: 'Ana', lastname: 'García', mother_lastname: 'Ruiz',
    document_number: '9.876.543-2', status: 1, deleted_at: null,
    has_template: '0', has_contract: '0',
    socialInformation: { email: 'ana@test.com' },
    addressInformation: [],
};

// Helper para mockear req.db con las operaciones raw que usa EmployeesController
const makeDb = () => {
    const db = jest.fn().mockReturnValue({
        whereRaw: jest.fn().mockReturnThis(),
        whereNull: jest.fn().mockReturnThis(),
    });
    db.raw = jest.fn().mockReturnValue('raw_subquery');
    return db;
};

// El controller usa UserPersonalInfo.bindKnex(req.db).query(): se devuelve la propia
// clase para que los spyOn sobre UserPersonalInfo.query sigan aplicando.
beforeEach(() => {
    jest.spyOn(UserPersonalInfo, 'bindKnex').mockReturnValue(UserPersonalInfo);
});
afterEach(() => {
    jest.restoreAllMocks();
});

// ─── index ────────────────────────────────────────────────────────────────────

describe('index (listado completo)', () => {
    test('retorna 200 con todos los empleados incluyendo sin contrato', async () => {
        jest.spyOn(UserPersonalInfo, 'query').mockReturnValue({
            withGraphFetched: jest.fn().mockReturnThis(),
            whereNull: jest.fn().mockReturnThis(),
            select: jest.fn().mockResolvedValue([employee1, employee2]),
        });
        const res = mockRes();
        await index(mockReq({ db: makeDb() }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
            success: true,
            data: [employee1, employee2],
        }));
    });

    test('incluye has_contract y has_template en la respuesta', async () => {
        jest.spyOn(UserPersonalInfo, 'query').mockReturnValue({
            withGraphFetched: jest.fn().mockReturnThis(),
            whereNull: jest.fn().mockReturnThis(),
            select: jest.fn().mockResolvedValue([employee1, employee2]),
        });
        const res = mockRes();
        await index(mockReq({ db: makeDb() }), res);
        const data = res.json.mock.calls[0][0].data;
        expect(data[0]).toHaveProperty('has_contract');
        expect(data[0]).toHaveProperty('has_template');
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(UserPersonalInfo, 'query').mockReturnValue({
            withGraphFetched: jest.fn().mockReturnThis(),
            whereNull: jest.fn().mockReturnThis(),
            select: jest.fn().mockRejectedValue(new Error('DB error')),
        });
        const res = mockRes();
        await index(mockReq({ db: makeDb() }), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── list ─────────────────────────────────────────────────────────────────────

describe('list (selector simplificado)', () => {
    test('retorna 200 con campos básicos', async () => {
        const simplifiedList = [
            { id: 1, name: 'Juan', lastname: 'Pérez', document_number: '12.345.678-9', has_template: '1' },
        ];
        jest.spyOn(UserPersonalInfo, 'query').mockReturnValue({
            select: jest.fn().mockReturnThis(),
            whereNull: jest.fn().mockReturnThis(),
            whereExists: jest.fn().mockResolvedValue(simplifiedList),
        });
        const res = mockRes();
        await list(mockReq({ db: makeDb() }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: simplifiedList }));
    });
});

// ─── getUserById ──────────────────────────────────────────────────────────────

describe('getUserById', () => {
    test('retorna 200 con el empleado y sus relaciones', async () => {
        jest.spyOn(UserPersonalInfo, 'query').mockReturnValue({
            findById: jest.fn().mockReturnValue({
                whereNull: jest.fn().mockReturnValue({
                    withGraphFetched: jest.fn().mockResolvedValue(employee1),
                }),
            }),
        });
        const res = mockRes();
        await getUserById(mockReq({ params: { id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: employee1 }));
    });

    test('retorna 404 cuando no existe', async () => {
        jest.spyOn(UserPersonalInfo, 'query').mockReturnValue({
            findById: jest.fn().mockReturnValue({
                whereNull: jest.fn().mockReturnValue({
                    withGraphFetched: jest.fn().mockResolvedValue(undefined),
                }),
            }),
        });
        const res = mockRes();
        await getUserById(mockReq({ params: { id: 999 } }), res);
        expect(res.status).toHaveBeenCalledWith(404);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(UserPersonalInfo, 'query').mockReturnValue({
            findById: jest.fn().mockReturnValue({
                whereNull: jest.fn().mockReturnValue({
                    withGraphFetched: jest.fn().mockRejectedValue(new Error('DB error')),
                }),
            }),
        });
        const res = mockRes();
        await getUserById(mockReq({ params: { id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── create ───────────────────────────────────────────────────────────────────

describe('create (validaciones de entrada)', () => {
    const validBody = {
        name: 'Juan', lastname: 'Pérez', document_number: '12.345.678-9',
        socialInformation: { email: 'juan@test.com' },
    };

    test('retorna 400 cuando falta el nombre', async () => {
        const res = mockRes();
        await create(mockReq({ body: { lastname: 'Pérez', document_number: '123', socialInformation: { email: 'a@b.com' } } }), res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false }));
    });

    test('retorna 400 cuando falta el apellido', async () => {
        const res = mockRes();
        await create(mockReq({ body: { name: 'Juan', document_number: '123', socialInformation: { email: 'a@b.com' } } }), res);
        expect(res.status).toHaveBeenCalledWith(400);
    });

    test('retorna 400 cuando falta el número de documento', async () => {
        const res = mockRes();
        await create(mockReq({ body: { name: 'Juan', lastname: 'Pérez', socialInformation: { email: 'a@b.com' } } }), res);
        expect(res.status).toHaveBeenCalledWith(400);
    });

    test('retorna 400 cuando falta el email', async () => {
        const res = mockRes();
        await create(mockReq({ body: { name: 'Juan', lastname: 'Pérez', document_number: '123' } }), res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ message: 'El correo electrónico es requerido.' }));
    });

    test('retorna 200 con datos válidos completos', async () => {
        const newEmployee = { id: 10, ...validBody };
        jest.spyOn(UserPersonalInfo, 'query').mockReturnValue({
            insertGraph: jest.fn().mockResolvedValue(newEmployee),
        });
        const res = mockRes();
        await create(mockReq({ body: validBody }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: newEmployee }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(UserPersonalInfo, 'query').mockReturnValue({
            insertGraph: jest.fn().mockRejectedValue(new Error('DB error')),
        });
        const res = mockRes();
        await create(mockReq({ body: validBody }), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── softDelete ───────────────────────────────────────────────────────────────

describe('softDelete', () => {
    test('retorna 200 con soft delete exitoso', async () => {
        const deleted = { id: 1, deleted_at: '2026-04-24 10:00:00' };
        jest.spyOn(UserPersonalInfo, 'query').mockReturnValue({
            patchAndFetchById: jest.fn().mockResolvedValue(deleted),
        });
        const res = mockRes();
        await softDelete(mockReq({ params: { id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
    });

    test('retorna 404 cuando no existe', async () => {
        jest.spyOn(UserPersonalInfo, 'query').mockReturnValue({
            patchAndFetchById: jest.fn().mockResolvedValue(undefined),
        });
        const res = mockRes();
        await softDelete(mockReq({ params: { id: 999 } }), res);
        expect(res.status).toHaveBeenCalledWith(404);
    });

    test('usa patchAndFetchById con deleted_at (no borra físicamente)', async () => {
        const patchSpy = jest.fn().mockResolvedValue({ id: 1, deleted_at: '2026-04-24 10:00:00' });
        jest.spyOn(UserPersonalInfo, 'query').mockReturnValue({
            patchAndFetchById: patchSpy,
        });
        const res = mockRes();
        await softDelete(mockReq({ params: { id: 1 } }), res);
        expect(patchSpy).toHaveBeenCalledWith(1, expect.objectContaining({ deleted_at: expect.any(String) }));
    });
});

// ─── getAccess ────────────────────────────────────────────────────────────────

describe('getAccess', () => {
    test('retorna 200 con user null cuando no tiene acceso vinculado', async () => {
        const db = jest.fn().mockReturnValue({
            leftJoin: jest.fn().mockReturnThis(),
            where: jest.fn().mockReturnThis(),
            select: jest.fn().mockReturnThis(),
            first: jest.fn().mockResolvedValue(undefined),
        });
        // segundo call a db('roles')
        let callCount = 0;
        const mockDb = jest.fn().mockImplementation(() => {
            callCount++;
            if (callCount === 1) {
                return {
                    leftJoin: jest.fn().mockReturnThis(),
                    where: jest.fn().mockReturnThis(),
                    select: jest.fn().mockReturnThis(),
                    first: jest.fn().mockResolvedValue(undefined),
                };
            }
            return {
                select: jest.fn().mockReturnThis(),
                orderBy: jest.fn().mockResolvedValue([{ id: 1, name: 'admin' }, { id: 2, name: 'user' }]),
            };
        });

        const res = mockRes();
        await getAccess(mockReq({ params: { id: 1 }, db: mockDb }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        const jsonArg = res.json.mock.calls[0][0];
        expect(jsonArg.data.user).toBeNull();
        expect(Array.isArray(jsonArg.data.roles)).toBe(true);
    });

    test('retorna 200 con datos del usuario cuando tiene acceso', async () => {
        const userAccess = { id: 5, email: 'juan@test.com', role_id: 1, role_name: 'admin' };
        let callCount = 0;
        const mockDb = jest.fn().mockImplementation(() => {
            callCount++;
            if (callCount === 1) {
                return {
                    leftJoin: jest.fn().mockReturnThis(),
                    where: jest.fn().mockReturnThis(),
                    select: jest.fn().mockReturnThis(),
                    first: jest.fn().mockResolvedValue(userAccess),
                };
            }
            return {
                select: jest.fn().mockReturnThis(),
                orderBy: jest.fn().mockResolvedValue([{ id: 1, name: 'admin' }]),
            };
        });

        const res = mockRes();
        await getAccess(mockReq({ params: { id: 1 }, db: mockDb }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        const jsonArg = res.json.mock.calls[0][0];
        expect(jsonArg.data.user).toEqual(userAccess);
    });
});

// ─── saveAccess ───────────────────────────────────────────────────────────────

describe('saveAccess', () => {
    test('retorna 400 cuando falta el email', async () => {
        const res = mockRes();
        await saveAccess(mockReq({ params: { id: 1 }, body: { password: 'abc123' } }), res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ message: 'Email es requerido.' }));
    });

    test('retorna 400 cuando la contraseña tiene menos de 6 caracteres (usuario nuevo)', async () => {
        const mockDb = jest.fn().mockReturnValue({
            where: jest.fn().mockReturnThis(),
            first: jest.fn().mockResolvedValue(undefined), // no existe usuario vinculado
        });
        const res = mockRes();
        await saveAccess(mockReq({ params: { id: 1 }, body: { email: 'test@test.com', password: '123' }, db: mockDb }), res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('6') }));
    });

    test('retorna 400 cuando el email ya está en uso por otro usuario', async () => {
        let callCount = 0;
        const mockDb = jest.fn().mockImplementation(() => {
            callCount++;
            return {
                where: jest.fn().mockReturnThis(),
                first: jest.fn().mockResolvedValue(callCount === 1 ? undefined : { id: 99, email: 'test@test.com' }),
            };
        });
        const res = mockRes();
        await saveAccess(mockReq({ params: { id: 1 }, body: { email: 'test@test.com', password: 'abc123' }, db: mockDb }), res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ message: 'El email ya está en uso.' }));
    });

    test('retorna 200 al crear acceso nuevo con datos válidos', async () => {
        let callCount = 0;
        const mockDb = jest.fn().mockImplementation(() => {
            callCount++;
            if (callCount <= 2) {
                return { where: jest.fn().mockReturnThis(), first: jest.fn().mockResolvedValue(undefined) };
            }
            return { insert: jest.fn().mockResolvedValue([10]) };
        });
        const res = mockRes();
        await saveAccess(mockReq({ params: { id: 1 }, body: { email: 'nuevo@test.com', password: 'abc123', roleId: 2 }, db: mockDb }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });

    test('retorna 200 al actualizar acceso existente sin cambiar contraseña', async () => {
        const existingUser = { id: 5, email: 'juan@test.com' };
        let callCount = 0;
        const mockDb = jest.fn().mockImplementation(() => {
            callCount++;
            if (callCount === 1) {
                return { where: jest.fn().mockReturnThis(), first: jest.fn().mockResolvedValue(existingUser) };
            }
            return { where: jest.fn().mockReturnThis(), update: jest.fn().mockResolvedValue(1), delete: jest.fn().mockResolvedValue(1), insert: jest.fn().mockResolvedValue(1) };
        });
        const res = mockRes();
        await saveAccess(mockReq({ params: { id: 1 }, body: { email: 'juan@test.com' }, db: mockDb }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ message: 'Acceso actualizado.' }));
    });
});
