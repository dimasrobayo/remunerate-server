const InternalCategory = require('../models/InternalCategories');

const getAllInternalCategories = async (request, response) => {
  try {
    const IC = InternalCategory.bindKnex(request.db);
    const internalCategories = await IC.query().whereNull('deleted_at');
    return response.status(200).json({ success: true, data: internalCategories });
  } catch (error) {
    return response.status(500).json({ success: false, message: 'Error fetching internal categories.', error: error.message });
  }
};

const getInternalCategoryById = async (request, response) => {
  const { id } = request.params;
  try {
    const IC = InternalCategory.bindKnex(request.db);
    const internalCategory = await IC.query().findById(id).whereNull('deleted_at');
    if (!internalCategory) return response.status(404).json({ success: false, message: 'Internal category not found.' });
    return response.status(200).json({ success: true, data: internalCategory });
  } catch (error) {
    return response.status(500).json({ success: false, message: 'Error fetching internal category.', error: error.message });
  }
};

const createInternalCategory = async (request, response) => {
  const { name } = request.body;
  try {
    const IC = InternalCategory.bindKnex(request.db);
    const newInternalCategory = await IC.query().insert({ name });
    return response.status(200).json({ success: true, message: 'Internal category created successfully.', data: newInternalCategory });
  } catch (error) {
    return response.status(500).json({ success: false, message: 'Error creating internal category.', error: error.message });
  }
};

const updateInternalCategory = async (request, response) => {
  const { id } = request.params;
  const { name } = request.body;
  try {
    const IC = InternalCategory.bindKnex(request.db);
    const updatedInternalCategory = await IC.query().patchAndFetchById(id, { name });
    if (!updatedInternalCategory) return response.status(404).json({ success: false, message: 'Internal category not found.' });
    return response.status(200).json({ success: true, message: 'Internal category updated successfully.', data: updatedInternalCategory });
  } catch (error) {
    return response.status(500).json({ success: false, message: 'Error updating internal category.', error: error.message });
  }
};

const deleteInternalCategory = async (request, response) => {
  const { id } = request.params;
  const deletedAt = new Date().toISOString().slice(0, 19).replace('T', ' ');
  try {
    const IC = InternalCategory.bindKnex(request.db);
    const deletedInternalCategory = await IC.query().patchAndFetchById(id, { deleted_at: deletedAt });
    if (!deletedInternalCategory) return response.status(404).json({ success: false, message: 'Internal category not found.' });
    return response.status(200).json({ success: true, message: 'Internal category deleted successfully.', data: deletedInternalCategory });
  } catch (error) {
    return response.status(500).json({ success: false, message: 'Error deleting internal category.', error: error.message });
  }
};

module.exports = { getAllInternalCategories, getInternalCategoryById, createInternalCategory, updateInternalCategory, deleteInternalCategory };
