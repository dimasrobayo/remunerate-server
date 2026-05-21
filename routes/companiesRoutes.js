const companiesController = require("../controllers/companiesController");
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/companies',                   auth, requirePermission('companies', 'list'),   companiesController.index);
    app.get('/api/companies/companybyid/:id',   auth, requirePermission('companies', 'list'),   companiesController.getCompanybyid);
    app.post('/api/companies/create',           auth, requirePermission('companies', 'create'), companiesController.create);
    app.put('/api/companies/update/:id',        auth, requirePermission('companies', 'update'), companiesController.update);
    app.delete('/api/companies/delete/:id',     auth, requirePermission('companies', 'delete'), companiesController.softDelete);
};
