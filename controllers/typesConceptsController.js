const TypesConcept = require('../models/TypesConcepts');

const getAllTypesConcepts = async (request, response) => {
  try {
    const TC = TypesConcept.bindKnex(request.db);
    const typesConcepts = await TC.query().whereNull('deleted_at');
    return response.status(200).json({ success: true, data: typesConcepts });
  } catch (error) {
    return response.status(500).json({ success: false, message: 'Error fetching types concepts.', error: error.message });
  }
};

const getTypeConceptById = async (request, response) => {
  const { id } = request.params;
  try {
    const TC = TypesConcept.bindKnex(request.db);
    const typeConcept = await TC.query().findById(id).whereNull('deleted_at');
    if (!typeConcept) return response.status(404).json({ success: false, message: 'Type concept not found.' });
    return response.status(200).json({ success: true, data: typeConcept });
  } catch (error) {
    return response.status(500).json({ success: false, message: 'Error fetching type concept.', error: error.message });
  }
};

const createTypeConcept = async (request, response) => {
  const { name } = request.body;
  try {
    const TC = TypesConcept.bindKnex(request.db);
    const newTypeConcept = await TC.query().insert({ name });
    return response.status(200).json({ success: true, message: 'Type concept created successfully.', data: newTypeConcept });
  } catch (error) {
    return response.status(500).json({ success: false, message: 'Error creating type concept.', error: error.message });
  }
};

const updateTypeConcept = async (request, response) => {
  const { id } = request.params;
  const { name } = request.body;
  try {
    const TC = TypesConcept.bindKnex(request.db);
    const updatedTypeConcept = await TC.query().patchAndFetchById(id, { name });
    if (!updatedTypeConcept) return response.status(404).json({ success: false, message: 'Type concept not found.' });
    return response.status(200).json({ success: true, message: 'Type concept updated successfully.', data: updatedTypeConcept });
  } catch (error) {
    return response.status(500).json({ success: false, message: 'Error updating type concept.', error: error.message });
  }
};

const deleteTypeConcept = async (request, response) => {
  const { id } = request.params;
  const deletedAt = new Date().toISOString().slice(0, 19).replace('T', ' ');
  try {
    const TC = TypesConcept.bindKnex(request.db);
    const deletedTypeConcept = await TC.query().patchAndFetchById(id, { deleted_at: deletedAt });
    if (!deletedTypeConcept) return response.status(404).json({ success: false, message: 'Type concept not found.' });
    return response.status(200).json({ success: true, message: 'Type concept deleted successfully.', data: deletedTypeConcept });
  } catch (error) {
    return response.status(500).json({ success: false, message: 'Error deleting type concept.', error: error.message });
  }
};

module.exports = { getAllTypesConcepts, getTypeConceptById, createTypeConcept, updateTypeConcept, deleteTypeConcept };
