const AsistenciaController = require('../controllers/AsistenciaController');
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/asistencia',                          auth, requirePermission('asistencia', 'list'),   AsistenciaController.index);
    app.get('/api/asistencia/employee/:employeeId',     auth, requirePermission('asistencia', 'list'),   AsistenciaController.byEmployee);
    app.get('/api/asistencia/resumen/:employeeId',      auth, requirePermission('asistencia', 'list'),   AsistenciaController.resumenPeriodo);
    app.post('/api/asistencia',                         auth, requirePermission('asistencia', 'create'), AsistenciaController.create);
    app.put('/api/asistencia/:id',                      auth, requirePermission('asistencia', 'update'), AsistenciaController.update);
    app.delete('/api/asistencia/:id',                   auth, requirePermission('asistencia', 'delete'), AsistenciaController.destroy);
};
