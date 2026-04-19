const companiesController = require("../controllers/companiesController");
const passport = require('passport');
const { requireRole } = require('../middleware/roleMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/companies', auth, companiesController.index);
    app.get('/api/companies/companybyid/:id', auth, companiesController.getCompanybyid);
    app.post('/api/companies/create', auth, requireRole('admin'), companiesController.create);
    app.put('/api/companies/update/:id', auth, requireRole('admin'), companiesController.update);
    app.delete('/api/companies/delete/:id', auth, requireRole('admin'), companiesController.softDelete);
}