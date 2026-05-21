const institutionsController = require("../controllers/institutionsController");
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/institutions',                                auth, requirePermission('institutions', 'list'),   institutionsController.getAllInstitutions);
    app.get('/api/institutions/institutionsbyid/:id',           auth, requirePermission('institutions', 'list'),   institutionsController.getInstitutionById);
    app.get('/api/institutions/listinstitutionsbycondition/:id',auth, requirePermission('institutions', 'list'),   institutionsController.getListInstitutionsById);
    app.post('/api/institutions/create',                        auth, requirePermission('institutions', 'create'), institutionsController.createInstitution);
    app.put('/api/institutions/update/:id',                     auth, requirePermission('institutions', 'update'), institutionsController.updateInstitution);
    app.delete('/api/institutions/delete/:id',                  auth, requirePermission('institutions', 'delete'), institutionsController.deleteInstitution);
};
