const LicenciasController = require('../controllers/LicenciasController');
const passport = require('passport');
const { requireRole } = require('../middleware/roleMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    // Catálogo de tipos
    app.get('/api/licencias/tipos',                   auth, LicenciasController.tipos);

    // Preview subsidio (sin guardar)
    app.get('/api/licencias/preview-subsidio',        auth, LicenciasController.previewSubsidio);

    // Historial de un empleado
    app.get('/api/licencias/employee/:employeeId',    auth, LicenciasController.byEmployee);

    // CRUD general
    app.get('/api/licencias',                         auth, LicenciasController.index);
    app.get('/api/licencias/:id',                     auth, LicenciasController.show);
    app.post('/api/licencias',                        auth, requireRole('admin'), LicenciasController.create);
    app.put('/api/licencias/:id',                     auth, requireRole('admin'), LicenciasController.update);
    app.patch('/api/licencias/:id/status',            auth, requireRole('admin'), LicenciasController.changeStatus);
    app.delete('/api/licencias/:id',                  auth, requireRole('admin'), LicenciasController.destroy);
};
