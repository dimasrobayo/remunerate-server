const MobileController = require('../controllers/MobileController');
const passport = require('passport');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    // Perfil
    app.get('/api/mobile/profile', auth, MobileController.getProfile);

    // Liquidaciones
    app.get('/api/mobile/liquidations',     auth, MobileController.getLiquidations);
    app.get('/api/mobile/liquidations/:id', auth, MobileController.getLiquidationById);

    // Vacaciones
    app.get('/api/mobile/vacaciones/saldo', auth, MobileController.getVacacionesSaldo);
    app.get('/api/mobile/vacaciones',       auth, MobileController.getVacaciones);
    app.post('/api/mobile/vacaciones',      auth, MobileController.createVacacion);

    // Licencias
    app.get('/api/mobile/licencias',  auth, MobileController.getLicencias);
    app.post('/api/mobile/licencias', auth, MobileController.createLicencia);

    // Préstamos
    app.get('/api/mobile/prestamos',  auth, MobileController.getPrestamos);
    app.post('/api/mobile/prestamos', auth, MobileController.createPrestamo);
};
