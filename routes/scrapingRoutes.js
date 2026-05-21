const scrapingController = require('../controllers/scrapingController');
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/indicadoresprevired',         auth, requirePermission('variables', 'list'),   scrapingController.getValoresFromDB);
    app.post('/api/indicadoresprevired/scrape', auth, requirePermission('variables', 'update'), scrapingController.getValoresPrevired);
    app.put('/api/indicadoresprevired',         auth, requirePermission('variables', 'update'), scrapingController.updateValoresPrevired);
};
