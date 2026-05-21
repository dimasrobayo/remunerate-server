const HorasExtraController = require('../controllers/HorasExtraController');
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/horas-extra/preview',                  auth, requirePermission('horas_extra', 'list'),    HorasExtraController.preview);
    app.get('/api/horas-extra/employee/:employeeId',     auth, requirePermission('horas_extra', 'list'),    HorasExtraController.byEmployee);
    app.get('/api/horas-extra/total/:employeeId',        auth, requirePermission('horas_extra', 'list'),    HorasExtraController.totalAprobado);
    app.get('/api/horas-extra',                          auth, requirePermission('horas_extra', 'list'),    HorasExtraController.index);
    app.get('/api/horas-extra/:id',                      auth, requirePermission('horas_extra', 'list'),    HorasExtraController.show);
    app.post('/api/horas-extra',                         auth, requirePermission('horas_extra', 'create'),  HorasExtraController.create);
    app.put('/api/horas-extra/:id',                      auth, requirePermission('horas_extra', 'update'),  HorasExtraController.update);
    app.patch('/api/horas-extra/:id/status',             auth, requirePermission('horas_extra', 'approve'), HorasExtraController.changeStatus);
    app.delete('/api/horas-extra/:id',                   auth, requirePermission('horas_extra', 'delete'),  HorasExtraController.destroy);
};
