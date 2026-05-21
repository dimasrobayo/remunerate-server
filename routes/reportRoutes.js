const ReportController = require('../controllers/ReportController');
const passport = require('passport');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    // GET /api/reports/monthly?year=2026&month=4
    app.get('/api/reports/monthly',          auth, ReportController.generateMonthlyExcel);
    // GET /api/reports/anual?year=2026
    app.get('/api/reports/anual',            auth, ReportController.anualSummary);
    // GET /api/reports/anual/excel?year=2026
    app.get('/api/reports/anual/excel',      auth, ReportController.anualExcel);
    // GET /api/reports/empleados?year=2026
    app.get('/api/reports/empleados',        auth, ReportController.empleadosAnual);
    // GET /api/reports/empleados/excel?year=2026
    app.get('/api/reports/empleados/excel',  auth, ReportController.empleadosAnualExcel);
    // GET /api/reports/costo-empleador?year=2026
    app.get('/api/reports/costo-empleador',  auth, ReportController.costoEmpleador);
};
