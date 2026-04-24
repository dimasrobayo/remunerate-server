const Lists = require('../models/Lists');
const ValuesLists = require('../models/ValuesLists');

const getAllLists = async (request, response) => {
    try {
        const L = Lists.bindKnex(request.db);
        const lists = await L.query().withGraphFetched('values').orderBy('name');
        return response.status(200).json({ success: true, message: 'Listado de listas.', data: lists });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error al recuperar la lista.', error: error.message });
    }
};

const getOnlyLists = async (request, response) => {
    try {
        const L = Lists.bindKnex(request.db);
        const lists = await L.query().orderBy('name');
        return response.status(200).json({ success: true, message: 'Listado de listas.', data: lists });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error al recuperar la lista.', error: error.message });
    }
};

const getListById = async (request, response) => {
    const { id } = request.params;
    try {
        const VL = ValuesLists.bindKnex(request.db);
        const list = await VL.query().findById(id);
        if (!list) return response.status(404).json({ success: false, message: 'Lista no encontrada.' });
        return response.status(200).json({ success: true, message: 'Lista encontrada con exito.', data: list });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error retrieving list.', error: error.message });
    }
};

const getListValuesById = async (request, response) => {
    try {
        const { id } = request.params;
        if (!id || isNaN(id)) {
            return response.status(400).json({ success: false, message: 'ID de la lista es requerido.' });
        }
        const L = Lists.bindKnex(request.db);
        const list = await L.query()
            .findById(id)
            .withGraphFetched('values')
            .modifyGraph('values', builder => { builder.whereNull('deleted_at'); });
        if (!list) return response.status(404).json({ success: false, message: 'Lista no encontrada.' });
        return response.status(200).json({ success: true, message: 'Listado de la lista.', data: list });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error al recuperar la lista.', error: error.message });
    }
};

const createList = async (request, response) => {
    try {
        const VL = ValuesLists.bindKnex(request.db);
        const newList = await VL.query().insert(request.body);
        return response.status(200).json({ success: true, message: 'Lista creada con exito.', data: newList });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error creando la lista.', error: error.message });
    }
};

const updateList = async (request, response) => {
    const { id } = request.params;
    const { item, name, value_a, value_b, value_c } = request.body;
    try {
        const VL = ValuesLists.bindKnex(request.db);
        const valueList = await VL.query().findById(id);
        if (!valueList) return response.status(404).json({ success: false, message: 'Lista no encontrada.' });
        const updatedValueList = await VL.query().patchAndFetchById(id, { item, name, value_a, value_b, value_c });
        return response.status(200).json({ success: true, message: 'Lista actualizada con exito.', data: updatedValueList });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error actualizando la lista.', error: error.message });
    }
};

const deleteList = async (request, response) => {
    const { id } = request.params;
    const deletedAt = new Date().toISOString().slice(0, 19).replace('T', ' ');
    try {
        const VL = ValuesLists.bindKnex(request.db);
        const deletedList = await VL.query().findById(id).patch({ deleted_at: deletedAt });
        if (!deletedList) return response.status(404).json({ success: false, message: 'Lista no encontrada.' });
        return response.status(200).json({ success: true, message: 'List eliminada con exito.' });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error eliminando lista.', error: error.message });
    }
};

module.exports = { getAllLists, getOnlyLists, getListById, getListValuesById, createList, updateList, deleteList };
