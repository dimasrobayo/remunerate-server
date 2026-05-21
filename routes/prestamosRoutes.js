const PrestamosController = require('../controllers/PrestamosController');
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/prestamos/descuento/:employeeId', auth, requirePermission('prestamos', 'list'),   PrestamosController.getDescuentoMes);
    app.get('/api/prestamos/employee/:employeeId',  auth, requirePermission('prestamos', 'list'),   PrestamosController.getByEmployee);
    app.get('/api/prestamos/:id/cuotas',            auth, requirePermission('prestamos', 'list'),   PrestamosController.getCuotas);
    app.get('/api/prestamos',                       auth, requirePermission('prestamos', 'list'),   PrestamosController.index);
    app.post('/api/prestamos',                      auth, requirePermission('prestamos', 'create'), PrestamosController.create);
    app.post('/api/prestamos/aplicar-descuentos',   auth, requirePermission('prestamos', 'update'), PrestamosController.aplicarDescuentos);
    app.put('/api/prestamos/:id',                   auth, requirePermission('prestamos', 'update'), PrestamosController.update);
    app.delete('/api/prestamos/:id',                auth, requirePermission('prestamos', 'delete'), PrestamosController.softDelete);
    app.patch('/api/prestamos/:id/anular',          auth, requirePermission('prestamos', 'delete'), PrestamosController.anular);
};
