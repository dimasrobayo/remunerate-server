const {
    getAllConcepts, listConcepts, getConceptById,
    createConcept, updateConcept, deleteConcept,
    createAttribute, getAllAttributes, getAttributeById,
    updateAttribute, deleteAttribute,
} = require('../controllers/ConceptsController');

const { mockReq, mockRes } = require('./helpers/mockReq');
const Concepts    = require('../models/Concepts');
const Attributes  = require('../models/Attributes');

// ─── fixtures ────────────────────────────────────────────────────────────────

const concept1 = {
    id: 1, name: 'Sueldo Base', deleted_at: null,
    typesConcept: { id: 1, name: 'Haber Imponible' },
    remunerationBook: { id: 1, code: '2101' },
    attributes: [],
    internalCategory: null,
};
const concept2 = {
    id: 2, name: 'Colación', deleted_at: null,
    typesConcept: { id: 2, name: 'Haber No Imponible' },
    remunerationBook: { id: 2, code: '2301' },
    attributes: [],
    internalCategory: null,
};
const attr1 = { id: 1, sys_concepts_id: 1, name: 'porcentaje', value: '100' };

// ─── getAllConcepts ───────────────────────────────────────────────────────────

describe('getAllConcepts', () => {
    test('retorna 200 con conceptos y relaciones anidadas', async () => {
        jest.spyOn(Concepts, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                withGraphFetched: jest.fn().mockReturnValue({
                    whereNull: jest.fn().mockResolvedValue([concept1, concept2]),
                }),
            }),
        });
        const res = mockRes();
        await getAllConcepts(mockReq(), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
            success: true,
            data: [concept1, concept2],
        }));
    });

    test('retorna 200 con lista vacía', async () => {
        jest.spyOn(Concepts, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                withGraphFetched: jest.fn().mockReturnValue({
                    whereNull: jest.fn().mockResolvedValue([]),
                }),
            }),
        });
        const res = mockRes();
        await getAllConcepts(mockReq(), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ data: [] }));
    });

    test('solo retorna conceptos no eliminados (whereNull deleted_at)', async () => {
        const whereNullSpy = jest.fn().mockResolvedValue([concept1]);
        jest.spyOn(Concepts, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                withGraphFetched: jest.fn().mockReturnValue({ whereNull: whereNullSpy }),
            }),
        });
        const res = mockRes();
        await getAllConcepts(mockReq(), res);
        expect(whereNullSpy).toHaveBeenCalledWith('deleted_at');
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(Concepts, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                withGraphFetched: jest.fn().mockReturnValue({
                    whereNull: jest.fn().mockRejectedValue(new Error('DB error')),
                }),
            }),
        });
        const res = mockRes();
        await getAllConcepts(mockReq(), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── listConcepts ─────────────────────────────────────────────────────────────

describe('listConcepts', () => {
    test('retorna 200 solo con remunerationBook anidado', async () => {
        jest.spyOn(Concepts, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                withGraphFetched: jest.fn().mockReturnValue({
                    whereNull: jest.fn().mockResolvedValue([concept1]),
                }),
            }),
        });
        const res = mockRes();
        await listConcepts(mockReq(), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });
});

// ─── getConceptById ───────────────────────────────────────────────────────────

describe('getConceptById', () => {
    test('retorna 200 cuando el concepto existe', async () => {
        jest.spyOn(Concepts, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                findById: jest.fn().mockReturnValue({
                    withGraphFetched: jest.fn().mockResolvedValue(concept1),
                }),
            }),
        });
        const res = mockRes();
        await getConceptById(mockReq({ params: { id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: concept1 }));
    });

    test('retorna 404 cuando no existe', async () => {
        jest.spyOn(Concepts, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                findById: jest.fn().mockReturnValue({
                    withGraphFetched: jest.fn().mockResolvedValue(undefined),
                }),
            }),
        });
        const res = mockRes();
        await getConceptById(mockReq({ params: { id: 999 } }), res);
        expect(res.status).toHaveBeenCalledWith(404);
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(Concepts, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                findById: jest.fn().mockReturnValue({
                    withGraphFetched: jest.fn().mockRejectedValue(new Error('DB error')),
                }),
            }),
        });
        const res = mockRes();
        await getConceptById(mockReq({ params: { id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── createConcept ────────────────────────────────────────────────────────────

describe('createConcept', () => {
    test('retorna 200 con el concepto creado sin atributos', async () => {
        const newConcept = { id: 3, name: 'Gratificación' };
        jest.spyOn(Concepts, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ insert: jest.fn().mockResolvedValue(newConcept) }),
        });
        // Attributes.bindKnex debe existir aunque no se use (el controller lo instancia siempre)
        jest.spyOn(Attributes, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ insert: jest.fn().mockResolvedValue(null) }),
        });
        const res = mockRes();
        await createConcept(mockReq({ body: { name: 'Gratificación' } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: newConcept }));
    });

    test('inserta atributos cuando se envían con el concepto', async () => {
        const newConcept = { id: 3, name: 'Gratificación' };
        const insertAttrSpy = jest.fn().mockResolvedValue({ id: 1, sys_concepts_id: 3 });
        jest.spyOn(Concepts, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ insert: jest.fn().mockResolvedValue(newConcept) }),
        });
        jest.spyOn(Attributes, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ insert: insertAttrSpy }),
        });
        const res = mockRes();
        await createConcept(mockReq({ body: { name: 'Gratificación', attributes: { name: 'pct', value: '25' } } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(insertAttrSpy).toHaveBeenCalledWith(expect.objectContaining({ sys_concepts_id: 3 }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(Concepts, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ insert: jest.fn().mockRejectedValue(new Error('DB error')) }),
        });
        const res = mockRes();
        await createConcept(mockReq({ body: { name: 'X' } }), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── updateConcept ────────────────────────────────────────────────────────────

describe('updateConcept', () => {
    test('retorna 200 con el concepto actualizado', async () => {
        const updated = { id: 1, name: 'Sueldo Base Actualizado' };
        jest.spyOn(Concepts, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ patchAndFetchById: jest.fn().mockResolvedValue(updated) }),
        });
        const res = mockRes();
        await updateConcept(mockReq({ params: { id: 1 }, body: { name: 'Sueldo Base Actualizado' } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: updated }));
    });

    test('actualiza atributos cuando se envían', async () => {
        const updated = { id: 1, name: 'Sueldo Base' };
        const patchAttrSpy = jest.fn().mockReturnValue({ where: jest.fn().mockResolvedValue(1) });
        jest.spyOn(Concepts, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ patchAndFetchById: jest.fn().mockResolvedValue(updated) }),
        });
        jest.spyOn(Attributes, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ patch: patchAttrSpy }),
        });
        const res = mockRes();
        await updateConcept(mockReq({ params: { id: 1 }, body: { name: 'Sueldo Base', attributes: { value: '50' } } }), res);
        expect(patchAttrSpy).toHaveBeenCalled();
    });

    test('retorna 404 cuando el concepto no existe', async () => {
        jest.spyOn(Concepts, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ patchAndFetchById: jest.fn().mockResolvedValue(undefined) }),
        });
        const res = mockRes();
        await updateConcept(mockReq({ params: { id: 999 }, body: {} }), res);
        expect(res.status).toHaveBeenCalledWith(404);
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(Concepts, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ patchAndFetchById: jest.fn().mockRejectedValue(new Error('DB error')) }),
        });
        const res = mockRes();
        await updateConcept(mockReq({ params: { id: 1 }, body: {} }), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── deleteConcept ────────────────────────────────────────────────────────────

describe('deleteConcept', () => {
    test('retorna 200 con soft delete', async () => {
        const deleted = { id: 1, name: 'Sueldo Base', deleted_at: '2026-04-24 10:00:00' };
        jest.spyOn(Concepts, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ patchAndFetchById: jest.fn().mockResolvedValue(deleted) }),
        });
        const res = mockRes();
        await deleteConcept(mockReq({ params: { id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        const jsonArg = res.json.mock.calls[0][0];
        expect(jsonArg.data.deleted_at).not.toBeNull();
    });

    test('retorna 404 cuando no existe', async () => {
        jest.spyOn(Concepts, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ patchAndFetchById: jest.fn().mockResolvedValue(undefined) }),
        });
        const res = mockRes();
        await deleteConcept(mockReq({ params: { id: 999 } }), res);
        expect(res.status).toHaveBeenCalledWith(404);
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(Concepts, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ patchAndFetchById: jest.fn().mockRejectedValue(new Error('DB error')) }),
        });
        const res = mockRes();
        await deleteConcept(mockReq({ params: { id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── createAttribute ──────────────────────────────────────────────────────────

describe('createAttribute', () => {
    test('retorna 201 con el atributo creado', async () => {
        jest.spyOn(Attributes, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ insert: jest.fn().mockResolvedValue(attr1) }),
        });
        const res = mockRes();
        await createAttribute(mockReq({ body: attr1 }), res);
        expect(res.status).toHaveBeenCalledWith(201);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: attr1 }));
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(Attributes, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ insert: jest.fn().mockRejectedValue(new Error('DB error')) }),
        });
        const res = mockRes();
        await createAttribute(mockReq({ body: {} }), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});

// ─── getAllAttributes ─────────────────────────────────────────────────────────

describe('getAllAttributes', () => {
    test('retorna 200 con atributos y concepto anidado', async () => {
        const attrWithConcept = { ...attr1, concept: concept1 };
        jest.spyOn(Attributes, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                withGraphFetched: jest.fn().mockResolvedValue([attrWithConcept]),
            }),
        });
        const res = mockRes();
        await getAllAttributes(mockReq(), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: [attrWithConcept] }));
    });
});

// ─── getAttributeById ─────────────────────────────────────────────────────────

describe('getAttributeById', () => {
    test('retorna 200 cuando existe', async () => {
        jest.spyOn(Attributes, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                findById: jest.fn().mockReturnValue({
                    withGraphFetched: jest.fn().mockResolvedValue(attr1),
                }),
            }),
        });
        const res = mockRes();
        await getAttributeById(mockReq({ params: { id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: attr1 }));
    });

    test('retorna 404 cuando no existe', async () => {
        jest.spyOn(Attributes, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({
                findById: jest.fn().mockReturnValue({
                    withGraphFetched: jest.fn().mockResolvedValue(undefined),
                }),
            }),
        });
        const res = mockRes();
        await getAttributeById(mockReq({ params: { id: 999 } }), res);
        expect(res.status).toHaveBeenCalledWith(404);
    });
});

// ─── updateAttribute ──────────────────────────────────────────────────────────

describe('updateAttribute', () => {
    test('retorna 200 con el atributo actualizado', async () => {
        const updated = { id: 1, name: 'porcentaje', value: '200' };
        jest.spyOn(Attributes, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ patchAndFetchById: jest.fn().mockResolvedValue(updated) }),
        });
        const res = mockRes();
        await updateAttribute(mockReq({ params: { id: 1 }, body: { value: '200' } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true, data: updated }));
    });

    test('retorna 404 cuando no existe', async () => {
        jest.spyOn(Attributes, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ patchAndFetchById: jest.fn().mockResolvedValue(undefined) }),
        });
        const res = mockRes();
        await updateAttribute(mockReq({ params: { id: 999 }, body: {} }), res);
        expect(res.status).toHaveBeenCalledWith(404);
    });
});

// ─── deleteAttribute ──────────────────────────────────────────────────────────

describe('deleteAttribute', () => {
    test('retorna 200 cuando se elimina físicamente', async () => {
        jest.spyOn(Attributes, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ deleteById: jest.fn().mockResolvedValue(1) }),
        });
        const res = mockRes();
        await deleteAttribute(mockReq({ params: { id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));
    });

    test('retorna 404 cuando no existe (deleteById retorna 0)', async () => {
        jest.spyOn(Attributes, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ deleteById: jest.fn().mockResolvedValue(0) }),
        });
        const res = mockRes();
        await deleteAttribute(mockReq({ params: { id: 999 } }), res);
        expect(res.status).toHaveBeenCalledWith(404);
    });

    test('retorna 500 cuando la BD falla', async () => {
        jest.spyOn(Attributes, 'bindKnex').mockReturnValue({
            query: jest.fn().mockReturnValue({ deleteById: jest.fn().mockRejectedValue(new Error('DB error')) }),
        });
        const res = mockRes();
        await deleteAttribute(mockReq({ params: { id: 1 } }), res);
        expect(res.status).toHaveBeenCalledWith(500);
    });
});
