const LiquidationController = require('../controllers/LiquidationController');
const passport = require('passport');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    // Listar liquidaciones de un período: GET /api/liquidations?year=2025&month=4
    app.get('/api/liquidations', auth, LiquidationController.index);

    // Detalle de una liquidación: GET /api/liquidations/:id
    app.get('/api/liquidations/:id', auth, LiquidationController.show);

    // Calcular/recalcular liquidación: POST /api/liquidations/calculate
    app.post('/api/liquidations/calculate', auth, LiquidationController.calculate);

    // Aprobar: PUT /api/liquidations/:id/approve
    app.put('/api/liquidations/:id/approve', auth, LiquidationController.approve);

    // Marcar pagada: PUT /api/liquidations/:id/paid
    app.put('/api/liquidations/:id/paid', auth, LiquidationController.markPaid);

    // Eliminar (solo draft): DELETE /api/liquidations/:id
    app.delete('/api/liquidations/:id', auth, LiquidationController.destroy);

    // Historial de un empleado: GET /api/liquidations/employee/:employeeId
    app.get('/api/liquidations/employee/:employeeId', auth, LiquidationController.history);
};
