const institutionsController = require("../controllers/institutionsController");
const passport = require('passport');
const { requireRole } = require('../middleware/roleMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/institutions', auth, institutionsController.getAllInstitutions);
    app.get('/api/institutions/institutionsbyid/:id', auth, institutionsController.getInstitutionById);
    app.get('/api/institutions/listinstitutionsbycondition/:id', auth, institutionsController.getListInstitutionsById);
    app.post('/api/institutions/create', auth, requireRole('admin'), institutionsController.createInstitution);
    app.put('/api/institutions/update/:id', auth, requireRole('admin'), institutionsController.updateInstitution);
    app.delete('/api/institutions/delete/:id', auth, requireRole('admin'), institutionsController.deleteInstitution);
}