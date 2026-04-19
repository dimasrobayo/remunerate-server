const ReportController = require('../controllers/ReportController');
const passport = require('passport');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    // GET /api/reports/monthly?year=2026&month=4
    app.get('/api/reports/monthly', auth, ReportController.generateMonthlyExcel);
};
