const NotificationsController = require('../controllers/NotificationsController');
const passport = require('passport');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/notifications', auth, NotificationsController.getNotifications);
};
