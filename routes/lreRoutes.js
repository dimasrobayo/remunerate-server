const LREController = require('../controllers/LREController');
const PreviredController = require('../controllers/PreviredController');
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/lre/preview',  auth, requirePermission('lre', 'list'), LREController.previewLRE);
    // LRE (Dirección del Trabajo): 147 conceptos, un archivo por empresa
    app.get('/api/lre/revision', auth, requirePermission('lre', 'list'), LREController.revisionLRE);
    app.get('/api/lre/download', auth, requirePermission('lre', 'list'), LREController.generateLRE);
    // Previred: formato oficial de 105 campos, un archivo por empresa
    app.get('/api/lre/previred/revision', auth, requirePermission('lre', 'list'), PreviredController.revision);
    app.get('/api/lre/previred',          auth, requirePermission('lre', 'list'), PreviredController.descargar);
};
