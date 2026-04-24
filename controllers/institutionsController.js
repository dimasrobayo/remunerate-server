const Institution = require('../models/Institutions');
const InstitutionType = require('../models/InstitutionsTypes');

const getAllInstitutions = async (request, response) => {
    try {
        const IT = InstitutionType.bindKnex(request.db);
        const data = await IT.query().withGraphFetched('institutions');
        return response.status(200).json({ success: true, message: 'List of institutions.', data });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error retrieving institutions.', error: error.message });
    }
};

const getInstitutionById = async (request, response) => {
    const { id } = request.params;
    try {
        const I = Institution.bindKnex(request.db);
        const institution = await I.query().findById(id);
        if (!institution) return response.status(404).json({ success: false, message: 'Institution not found.' });
        return response.status(200).json({ success: true, message: 'Institution found.', data: institution });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error retrieving institution.', error: error.message });
    }
};

const getListInstitutionsById = async (request, response) => {
    const { id } = request.params;
    try {
        const IT = InstitutionType.bindKnex(request.db);
        const I = Institution.bindKnex(request.db);
        const institutionType = await IT.query().findById(id);
        if (!institutionType) return response.status(404).json({ success: false, message: 'Institution type not found.' });
        const institutions = await I.query().where('sys_details_institutions_id', institutionType.id);
        return response.status(200).json({ success: true, message: 'Institutions found.', data: institutions });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error retrieving institutions.', error: error.message });
    }
};

const createInstitution = async (request, response) => {
    const { sys_details_institutions_id, rut_institution, name, value, aditional_data, equivalencia_previred } = request.body;
    try {
        const I = Institution.bindKnex(request.db);
        const newInstitution = await I.query().insert({
            sys_details_institutions_id, rut_institution, name, value, aditional_data, equivalencia_previred
        });
        return response.status(200).json({ success: true, message: 'Institution created successfully.', data: newInstitution });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error creating institution.', error: error.message });
    }
};

const updateInstitution = async (request, response) => {
    const { id } = request.params;
    const { sys_details_institutions_id, rut_institution, name, value, aditional_data, equivalencia_previred } = request.body;
    try {
        const I = Institution.bindKnex(request.db);
        const updatedInstitution = await I.query().patchAndFetchById(id, {
            sys_details_institutions_id, rut_institution, name, value, aditional_data, equivalencia_previred
        });
        return response.status(200).json({ success: true, message: 'Institution updated successfully.', data: updatedInstitution });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error updating institution.', error: error.message });
    }
};

const deleteInstitution = async (request, response) => {
    const { id } = request.params;
    const deletedAt = new Date().toISOString().slice(0, 19).replace('T', ' ');
    try {
        const I = Institution.bindKnex(request.db);
        const deletedInstitution = await I.query().patchAndFetchById(id, { deleted_at: deletedAt });
        if (!deletedInstitution) return response.status(404).json({ success: false, message: 'Institution not found.' });
        return response.status(200).json({ success: true, message: 'Institution deleted successfully.' });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error deleting institution.', error: error.message });
    }
};

module.exports = { getAllInstitutions, getInstitutionById, createInstitution, updateInstitution, deleteInstitution, getListInstitutionsById };
