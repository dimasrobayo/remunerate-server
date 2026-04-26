const Concepts    = require('../models/Concepts');
const Attributes  = require('../models/Attributes');

const getAllConcepts = async (request, res) => {
  try {
    const C = Concepts.bindKnex(request.db);
    const concepts = await C.query()
      .withGraphFetched('[attributes, internalCategory, remunerationBook, typesConcept]')
      .whereNull('deleted_at');
    return res.status(200).json({ success: true, message: 'List of all concepts.', data: concepts });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Error retrieving concepts.', error: error.message });
  }
};

const listConcepts = async (request, res) => {
  try {
    const C = Concepts.bindKnex(request.db);
    const concepts = await C.query()
      .withGraphFetched('[remunerationBook]')
      .whereNull('deleted_at');
    return res.status(200).json({ success: true, message: 'List of all concepts.', data: concepts });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Error retrieving concepts.', error: error.message });
  }
};

const getConceptById = async (request, res) => {
  try {
    const { id } = request.params;
    const C = Concepts.bindKnex(request.db);
    const concept = await C.query().findById(id).withGraphFetched('[attributes]');
    if (!concept) return res.status(404).json({ success: false, message: 'Concept not found.' });
    return res.status(200).json({ success: true, message: 'Concept retrieved successfully.', data: concept });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Error retrieving concept.', error: error.message });
  }
};

const createConcept = async (request, res) => {
  try {
    const { attributes, ...conceptData } = request.body;
    const C = Concepts.bindKnex(request.db);
    const A = Attributes.bindKnex(request.db);
    const newConcept = await C.query().insert(conceptData);
    if (attributes) {
      await A.query().insert({ ...attributes, sys_concepts_id: newConcept.id });
    }
    return res.status(200).json({ success: true, message: 'Concept created successfully', data: newConcept });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Error creating concept', error: error.message });
  }
};

const updateConcept = async (request, response) => {
  try {
    const { id } = request.params;
    const { attributes } = request.body;
    const C = Concepts.bindKnex(request.db);
    const A = Attributes.bindKnex(request.db);
    const updatedConcept = await C.query().patchAndFetchById(id, request.body);
    if (!updatedConcept) return response.status(404).json({ success: false, message: 'Concept not found.' });
    if (attributes) {
      await A.query().patch(attributes).where('sys_concepts_id', id);
    }
    return response.status(200).json({ success: true, message: 'Concept updated successfully.', data: updatedConcept });
  } catch (error) {
    return response.status(500).json({ success: false, message: 'Error updating concept.', error: error.message });
  }
};

const deleteConcept = async (request, res) => {
  try {
    const { id } = request.params;
    const deletedAt = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const C = Concepts.bindKnex(request.db);
    const updatedRows = await C.query().patchAndFetchById(id, { deleted_at: deletedAt });
    if (!updatedRows) return res.status(404).json({ success: false, message: 'Concept not found.' });
    return res.status(200).json({ success: true, message: 'Concept soft deleted successfully.', data: updatedRows });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Error soft deleting concept.', error: error.message });
  }
};

const createAttribute = async (request, res) => {
  try {
    const A = Attributes.bindKnex(request.db);
    const newAttribute = await A.query().insert(request.body);
    return res.status(201).json({ success: true, message: 'Attribute created successfully.', data: newAttribute });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Error creating attribute.', error: error.message });
  }
};

const getAllAttributes = async (request, res) => {
  try {
    const A = Attributes.bindKnex(request.db);
    const attributes = await A.query().withGraphFetched('concept');
    return res.status(200).json({ success: true, message: 'List of all attributes.', data: attributes });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Error retrieving attributes.', error: error.message });
  }
};

const getAttributeById = async (request, res) => {
  try {
    const { id } = request.params;
    const A = Attributes.bindKnex(request.db);
    const attribute = await A.query().findById(id).withGraphFetched('concept');
    if (!attribute) return res.status(404).json({ success: false, message: 'Attribute not found.' });
    return res.status(200).json({ success: true, message: 'Attribute retrieved successfully.', data: attribute });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Error retrieving attribute.', error: error.message });
  }
};

const updateAttribute = async (request, res) => {
  try {
    const { id } = request.params;
    const A = Attributes.bindKnex(request.db);
    const updatedAttribute = await A.query().patchAndFetchById(id, request.body);
    if (!updatedAttribute) return res.status(404).json({ success: false, message: 'Attribute not found.' });
    return res.status(200).json({ success: true, message: 'Attribute updated successfully.', data: updatedAttribute });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Error updating attribute.', error: error.message });
  }
};

const deleteAttribute = async (request, res) => {
  try {
    const { id } = request.params;
    const A = Attributes.bindKnex(request.db);
    const deletedRows = await A.query().deleteById(id);
    if (deletedRows === 0) return res.status(404).json({ success: false, message: 'Attribute not found.' });
    return res.status(200).json({ success: true, message: 'Attribute deleted successfully.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Error deleting attribute.', error: error.message });
  }
};

module.exports = {
  createConcept, getAllConcepts, listConcepts, getConceptById, updateConcept, deleteConcept,
  createAttribute, getAllAttributes, getAttributeById, updateAttribute, deleteAttribute
};
