const PrestamosController = require('../controllers/PrestamosController');
const passport = require('passport');
const { requireRole } = require('../middleware/roleMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/prestamos/descuento/:employeeId',  auth, PrestamosController.getDescuentoMes);
    app.get('/api/prestamos/employee/:employeeId',   auth, PrestamosController.getByEmployee);
    app.get('/api/prestamos/:id/cuotas',             auth, PrestamosController.getCuotas);
    app.get('/api/prestamos',                        auth, requireRole('admin'), PrestamosController.index);
    app.post('/api/prestamos',                       auth, requireRole('admin'), PrestamosController.create);
    app.post('/api/prestamos/aplicar-descuentos',    auth, PrestamosController.aplicarDescuentos);
    app.put('/api/prestamos/:id',                     auth, requireRole('admin'), PrestamosController.update);
    app.delete('/api/prestamos/:id',                  auth, requireRole('admin'), PrestamosController.softDelete);
    app.patch('/api/prestamos/:id/anular',            auth, requireRole('admin'), PrestamosController.anular);
};
