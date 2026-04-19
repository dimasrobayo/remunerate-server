const remunerationBookController = require("../controllers/remunerationBookController");
const passport = require('passport');
const { requireRole } = require('../middleware/roleMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/remunerationbook', auth, remunerationBookController.getAllRemunerationBook);
    app.get('/api/remunerationbook/listtypelre', auth, remunerationBookController.getAllTypeLRE);
    app.get('/api/remunerationbook/listbynottype/:type', auth, remunerationBookController.listbynottype);
    app.get('/api/remunerationbook/remunerationbookbyid/:id', auth, remunerationBookController.getRemunerationBookById);
    app.post('/api/remunerationbook/create', auth, requireRole('admin'), remunerationBookController.createRemunerationBook);
    app.put('/api/remunerationbook/update/:id', auth, requireRole('admin'), remunerationBookController.updateRemunerationBook);
    app.delete('/api/remunerationbook/delete/:id', auth, requireRole('admin'), remunerationBookController.deleteRemunerationBook);
}