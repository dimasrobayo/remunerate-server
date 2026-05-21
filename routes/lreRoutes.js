const LREController = require('../controllers/LREController');
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/lre/preview',  auth, requirePermission('lre', 'list'), LREController.previewLRE);
    app.get('/api/lre/download', auth, requirePermission('lre', 'list'), LREController.generateLRE);
    app.get('/api/lre/previred', auth, requirePermission('lre', 'list'), LREController.generatePrevired);
};
