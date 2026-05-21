const BancoController = require('../controllers/BancoController');
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/banco/preview',  auth, requirePermission('banco', 'list'), BancoController.preview);
    app.get('/api/banco/download', auth, requirePermission('banco', 'list'), BancoController.download);
};
