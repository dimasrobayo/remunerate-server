const ProcesoMesController = require('../controllers/ProcesoMesController');
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

const auth = passport.authenticate('jwt', { session: false });

// Proceso del mes: estado de los pasos, acciones masivas, cierre y reapertura
module.exports = (app) => {
    app.get('/api/proceso-mes/estado',    auth, requirePermission('variables', 'list'),       ProcesoMesController.estado);
    app.get('/api/proceso-mes/novedades', auth, requirePermission('variables', 'list'),       ProcesoMesController.novedades);
    app.post('/api/proceso-mes/calcular', auth, requirePermission('liquidations', 'create'),  ProcesoMesController.calcularTodas);
    app.post('/api/proceso-mes/aprobar',  auth, requirePermission('liquidations', 'approve'), ProcesoMesController.aprobarTodas);
    app.post('/api/proceso-mes/desaprobar', auth, requireRole('admin'),                     ProcesoMesController.desaprobarTodas);
    app.post('/api/proceso-mes/pagar',    auth, requirePermission('liquidations', 'approve'), ProcesoMesController.pagarTodas);
    app.post('/api/proceso-mes/cerrar',   auth, requirePermission('variables', 'update'),     ProcesoMesController.cerrar);
    app.post('/api/proceso-mes/reabrir',  auth, requireRole('admin'),                         ProcesoMesController.reabrir);
};
