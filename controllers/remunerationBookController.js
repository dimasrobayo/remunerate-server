const createRemunerationBook = async (request, response) => {
    try {
        const { type, code, description } = request.body;

        const typeExists = await request.db('sys_types_lre').where('id', type).first();
        if (!typeExists) {
            return response.status(400).json({ success: false, message: 'Type does not exist.' });
        }

        const [id] = await request.db('sys_libro_remuneraciones_electrico').insert({ type, code, description });
        const newRecord = await request.db('sys_libro_remuneraciones_electrico').where('id', id).first();

        return response.status(201).json({ success: true, message: 'Record created successfully.', data: newRecord });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error creating record.', error: error.message });
    }
};

const getAllRemunerationBook = async (request, response) => {
    try {
        const records = await request.db('sys_libro_remuneraciones_electrico as r')
            .leftJoin('sys_types_lre as t', 'r.type', 't.id')
            .select('r.*', 't.description as typeLRE_name', 't.id as typeLRE_id');

        const data = records.map(r => ({
            ...r,
            typeLRE: r.typeLRE_id ? { id: r.typeLRE_id, name: r.typeLRE_name } : null,
        }));

        return response.status(200).json({ success: true, message: 'List of all records.', data });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error retrieving records.', error: error.message });
    }
};

const listbynottype = async (request, response) => {
    try {
        const { type } = request.params;

        const records = await request.db('sys_libro_remuneraciones_electrico as r')
            .leftJoin('sys_types_lre as t', 'r.type', 't.id')
            .whereNot('r.type', type)
            .select('r.*', 't.description as typeLRE_name', 't.id as typeLRE_id');

        const data = records.map(r => ({
            ...r,
            typeLRE: r.typeLRE_id ? { id: r.typeLRE_id, name: r.typeLRE_name } : null,
        }));

        return response.status(200).json({ success: true, message: 'List of all records.', data });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error retrieving records.', error: error.message });
    }
};

const getAllTypeLRE = async (request, response) => {
    try {
        const records = await request.db('sys_types_lre');
        return response.status(200).json({ success: true, message: 'List of all records.', data: records });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error retrieving records.', error: error.message });
    }
};

const getRemunerationBookById = async (request, response) => {
    try {
        const { id } = request.params;

        const records = await request.db('sys_libro_remuneraciones_electrico as r')
            .leftJoin('sys_types_lre as t', 'r.type', 't.id')
            .where('r.id', id)
            .select('r.*', 't.description as typeLRE_name', 't.id as typeLRE_id')
            .first();

        if (!records) {
            return response.status(404).json({ success: false, message: 'Record not found.' });
        }

        const data = {
            ...records,
            typeLRE: records.typeLRE_id ? { id: records.typeLRE_id, name: records.typeLRE_name } : null,
        };

        return response.status(200).json({ success: true, message: 'Record retrieved successfully.', data });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error retrieving record.', error: error.message });
    }
};

const updateRemunerationBook = async (request, response) => {
    try {
        const { id } = request.params;
        const { type, code, description } = request.body;

        if (type) {
            const typeExists = await request.db('sys_types_lre').where('id', type).first();
            if (!typeExists) {
                return response.status(400).json({ success: false, message: 'Type does not exist.' });
            }
        }

        await request.db('sys_libro_remuneraciones_electrico').where('id', id).update({ type, code, description });
        const updatedRecord = await request.db('sys_libro_remuneraciones_electrico').where('id', id).first();

        if (!updatedRecord) {
            return response.status(404).json({ success: false, message: 'Record not found.' });
        }

        return response.status(200).json({ success: true, message: 'Record updated successfully.', data: updatedRecord });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error updating record.', error: error.message });
    }
};

const deleteRemunerationBook = async (request, response) => {
    try {
        const { id } = request.params;
        const deletedRows = await request.db('sys_libro_remuneraciones_electrico').where('id', id).delete();

        if (deletedRows === 0) {
            return response.status(404).json({ success: false, message: 'Record not found.' });
        }

        return response.status(200).json({ success: true, message: 'Record deleted successfully.' });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error deleting record.', error: error.message });
    }
};

module.exports = {
    createRemunerationBook,
    getAllTypeLRE,
    listbynottype,
    getAllRemunerationBook,
    getRemunerationBookById,
    updateRemunerationBook,
    deleteRemunerationBook,
};
