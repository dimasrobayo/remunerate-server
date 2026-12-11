const LiquidationController = require('../controllers/LiquidationController');
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');
const { requireRole } = require('../middleware/roleMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/liquidations',                                     auth, requirePermission('liquidations', 'list'),   LiquidationController.index);
    app.get('/api/liquidations/employee/:employeeId',               auth, requirePermission('liquidations', 'list'),   LiquidationController.history);
    app.get('/api/liquidations/certificado/:employeeId',            auth, requirePermission('liquidations', 'list'),   LiquidationController.certificado);
    app.get('/api/liquidations/:id',                                auth, requirePermission('liquidations', 'list'),   LiquidationController.show);
    app.post('/api/liquidations/calculate',             auth, requirePermission('liquidations', 'create'), LiquidationController.calculate);
    app.put('/api/liquidations/:id/approve',            auth, requirePermission('liquidations', 'approve'), LiquidationController.approve);
    app.put('/api/liquidations/:id/unapprove',          auth, requireRole('admin'),                        LiquidationController.unapprove);
    app.put('/api/liquidations/:id/paid',               auth, requirePermission('liquidations', 'approve'), LiquidationController.markPaid);
    app.delete('/api/liquidations/:id',                 auth, requirePermission('liquidations', 'delete'), LiquidationController.destroy);
};
