const HorasExtraController = require('../controllers/HorasExtraController');
const passport = require('passport');
const { requireRole } = require('../middleware/roleMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/horas-extra/preview',                  auth, HorasExtraController.preview);
    app.get('/api/horas-extra/employee/:employeeId',     auth, HorasExtraController.byEmployee);
    app.get('/api/horas-extra/total/:employeeId',        auth, HorasExtraController.totalAprobado);
    app.get('/api/horas-extra',                          auth, HorasExtraController.index);
    app.get('/api/horas-extra/:id',                      auth, HorasExtraController.show);
    app.post('/api/horas-extra',                         auth, requireRole('admin'), HorasExtraController.create);
    app.put('/api/horas-extra/:id',                      auth, requireRole('admin'), HorasExtraController.update);
    app.patch('/api/horas-extra/:id/status',             auth, requireRole('admin'), HorasExtraController.changeStatus);
    app.delete('/api/horas-extra/:id',                   auth, requireRole('admin'), HorasExtraController.destroy);
};
