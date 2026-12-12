const BancoController = require('../controllers/BancoController');
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

const auth = passport.authenticate('jwt', { session: false });

// Pago de remuneraciones al banco (paso 3 del Proceso del mes)
module.exports = (app) => {
    app.get('/api/banco/revision',          auth, requirePermission('banco', 'list'), BancoController.revision);
    app.get('/api/banco/download',          auth, requirePermission('banco', 'list'), BancoController.download);
    app.get('/api/banco/lotes',             auth, requirePermission('banco', 'list'), BancoController.lotes);
    app.post('/api/banco/lotes/:id/anular', auth, requireRole('admin'),               BancoController.anularLote);
};
