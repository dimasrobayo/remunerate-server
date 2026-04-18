const LREController = require('../controllers/LREController');
const passport = require('passport');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    // Vista previa JSON: GET /api/lre/preview?year=2026&month=4
    app.get('/api/lre/preview', auth, LREController.previewLRE);

    // Descargar LRE CSV: GET /api/lre/download?year=2026&month=4
    app.get('/api/lre/download', auth, LREController.generateLRE);

    // Descargar Previred CSV: GET /api/lre/previred?year=2026&month=4
    app.get('/api/lre/previred', auth, LREController.generatePrevired);
};
