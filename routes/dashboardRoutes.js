const DashboardController = require('../controllers/DashboardController');
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/dashboard/summary', auth, requirePermission('dashboard', 'list'), DashboardController.summary);
};
