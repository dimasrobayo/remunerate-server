const internalCategoriesController = require("../controllers/internalCategoriesController");
const passport = require('passport');
const { requireRole } = require('../middleware/roleMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/internalcategories', auth, internalCategoriesController.getAllInternalCategories);
    app.get('/api/internalcategories/internalcategoriesbyid/:id', auth, internalCategoriesController.getInternalCategoryById);
    app.post('/api/internalcategories/create', auth, requireRole('admin'), internalCategoriesController.createInternalCategory);
    app.put('/api/internalcategories/update/:id', auth, requireRole('admin'), internalCategoriesController.updateInternalCategory);
    app.delete('/api/internalcategories/delete/:id', auth, requireRole('admin'), internalCategoriesController.deleteInternalCategory);
}