const BancoController = require('../controllers/BancoController');
const passport = require('passport');
const { requireRole } = require('../middleware/roleMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/banco/preview',  auth, requireRole('admin'), BancoController.preview);
    app.get('/api/banco/download', auth, requireRole('admin'), BancoController.download);
};
