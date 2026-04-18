const scrapingController = require('../controllers/scrapingController');
const passport = require('passport');

module.exports = (app, upload) => {
    // GET -> OBTENER DATOS
    // POST -> ALMACENAR DATOS
    // PUT -> ACTUALIZAR DATOS
    // DELETE -> ELIMINAR DATOS

    // 401 UNAUTHORIZED
    // Lee los valores actuales de la DB (para el formulario)
    app.get('/api/indicadoresprevired', passport.authenticate('jwt', {session: false}), scrapingController.getValoresFromDB);
    // Dispara el scraping de Previred y actualiza la DB
    app.post('/api/indicadoresprevired/scrape', passport.authenticate('jwt', {session: false}), scrapingController.getValoresPrevired);
    // Actualización manual
    app.put('/api/indicadoresprevired', passport.authenticate('jwt', {session: false}), scrapingController.updateValoresPrevired);
}