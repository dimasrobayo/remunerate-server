const DashboardController = require('../controllers/DashboardController');
const passport = require('passport');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/dashboard/summary', auth, DashboardController.summary);
};
