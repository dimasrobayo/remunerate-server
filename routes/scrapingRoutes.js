const scrapingController = require('../controllers/scrapingController');
const passport = require('passport');
const { requireRole } = require('../middleware/roleMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/indicadoresprevired', auth, scrapingController.getValoresFromDB);
    app.post('/api/indicadoresprevired/scrape', auth, requireRole('admin'), scrapingController.getValoresPrevired);
    app.put('/api/indicadoresprevired', auth, requireRole('admin'), scrapingController.updateValoresPrevired);
}