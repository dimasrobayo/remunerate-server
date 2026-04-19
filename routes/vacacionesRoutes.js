const VacacionesController = require('../controllers/VacacionesController');
const passport = require('passport');
const { requireRole } = require('../middleware/roleMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/vacaciones/saldo/:employeeId',       auth, VacacionesController.getSaldo);
    app.get('/api/vacaciones/employee/:employeeId',    auth, VacacionesController.getByEmployee);
    app.get('/api/vacaciones',                         auth, requireRole('admin'), VacacionesController.index);
    app.post('/api/vacaciones',                        auth, VacacionesController.create);
    app.patch('/api/vacaciones/:id/aprobar',           auth, requireRole('admin'), VacacionesController.aprobar);
    app.patch('/api/vacaciones/:id/rechazar',          auth, requireRole('admin'), VacacionesController.rechazar);
    app.delete('/api/vacaciones/:id',                  auth, VacacionesController.softDelete);
};
