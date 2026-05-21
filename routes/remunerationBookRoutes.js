const remunerationBookController = require("../controllers/remunerationBookController");
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/remunerationbook',                            auth, requirePermission('remunerationbook', 'list'),   remunerationBookController.getAllRemunerationBook);
    app.get('/api/remunerationbook/listtypelre',                auth, requirePermission('remunerationbook', 'list'),   remunerationBookController.getAllTypeLRE);
    app.get('/api/remunerationbook/listbynottype/:type',        auth, requirePermission('remunerationbook', 'list'),   remunerationBookController.listbynottype);
    app.get('/api/remunerationbook/remunerationbookbyid/:id',   auth, requirePermission('remunerationbook', 'list'),   remunerationBookController.getRemunerationBookById);
    app.post('/api/remunerationbook/create',                    auth, requirePermission('remunerationbook', 'create'), remunerationBookController.createRemunerationBook);
    app.put('/api/remunerationbook/update/:id',                 auth, requirePermission('remunerationbook', 'update'), remunerationBookController.updateRemunerationBook);
    app.delete('/api/remunerationbook/delete/:id',              auth, requirePermission('remunerationbook', 'delete'), remunerationBookController.deleteRemunerationBook);
};
