const LicenciasController = require('../controllers/LicenciasController');
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/licencias/tipos',                auth, requirePermission('licencias', 'list'),   LicenciasController.tipos);
    app.get('/api/licencias/preview-subsidio',     auth, requirePermission('licencias', 'list'),   LicenciasController.previewSubsidio);
    app.get('/api/licencias/employee/:employeeId', auth, requirePermission('licencias', 'list'),   LicenciasController.byEmployee);
    app.get('/api/licencias',                      auth, requirePermission('licencias', 'list'),   LicenciasController.index);
    app.get('/api/licencias/:id',                  auth, requirePermission('licencias', 'list'),   LicenciasController.show);
    app.post('/api/licencias',                     auth, requirePermission('licencias', 'create'), LicenciasController.create);
    app.put('/api/licencias/:id',                  auth, requirePermission('licencias', 'update'), LicenciasController.update);
    app.patch('/api/licencias/:id/status',         auth, requirePermission('licencias', 'approve'), LicenciasController.changeStatus);
    app.delete('/api/licencias/:id',               auth, requirePermission('licencias', 'delete'), LicenciasController.destroy);
};
