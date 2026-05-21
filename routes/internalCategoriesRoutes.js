const internalCategoriesController = require("../controllers/internalCategoriesController");
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/internalcategories',                          auth, requirePermission('internalcategories', 'list'),   internalCategoriesController.getAllInternalCategories);
    app.get('/api/internalcategories/internalcategoriesbyid/:id', auth, requirePermission('internalcategories', 'list'),   internalCategoriesController.getInternalCategoryById);
    app.post('/api/internalcategories/create',                  auth, requirePermission('internalcategories', 'create'), internalCategoriesController.createInternalCategory);
    app.put('/api/internalcategories/update/:id',               auth, requirePermission('internalcategories', 'update'), internalCategoriesController.updateInternalCategory);
    app.delete('/api/internalcategories/delete/:id',            auth, requirePermission('internalcategories', 'delete'), internalCategoriesController.deleteInternalCategory);
};
