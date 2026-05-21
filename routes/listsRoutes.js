const listsController = require("../controllers/listsController");
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/lists',                       auth, requirePermission('lists', 'list'),   listsController.getAllLists);
    app.get('/api/onlylists',                   auth, requirePermission('lists', 'list'),   listsController.getOnlyLists);
    app.get('/api/lists/listsbyid/:id',         auth, requirePermission('lists', 'list'),   listsController.getListById);
    app.get('/api/lists/listsvaluesbyid/:id',   auth, requirePermission('lists', 'list'),   listsController.getListValuesById);
    app.post('/api/lists/create',               auth, requirePermission('lists', 'create'), listsController.createList);
    app.put('/api/lists/update/:id',            auth, requirePermission('lists', 'update'), listsController.updateList);
    app.delete('/api/lists/delete/:id',         auth, requirePermission('lists', 'delete'), listsController.deleteList);
};
