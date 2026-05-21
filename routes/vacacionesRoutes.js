const VacacionesController = require('../controllers/VacacionesController');
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/vacaciones/saldo/:employeeId',    auth, requirePermission('vacaciones', 'list'),   VacacionesController.getSaldo);
    app.get('/api/vacaciones/employee/:employeeId', auth, requirePermission('vacaciones', 'list'),   VacacionesController.getByEmployee);
    app.get('/api/vacaciones',                      auth, requirePermission('vacaciones', 'list'),   VacacionesController.index);
    app.post('/api/vacaciones',                     auth, requirePermission('vacaciones', 'create'), VacacionesController.create);
    app.patch('/api/vacaciones/:id/aprobar',        auth, requirePermission('vacaciones', 'approve'), VacacionesController.aprobar);
    app.patch('/api/vacaciones/:id/rechazar',       auth, requirePermission('vacaciones', 'approve'), VacacionesController.rechazar);
    app.delete('/api/vacaciones/:id',               auth, requirePermission('vacaciones', 'delete'), VacacionesController.softDelete);
};
