const listsController = require("../controllers/listsController");
const passport = require('passport');
const { requireRole } = require('../middleware/roleMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/lists', auth, listsController.getAllLists);
    app.get('/api/onlylists', auth, listsController.getOnlyLists);
    app.get('/api/lists/listsbyid/:id', auth, listsController.getListById);
    app.get('/api/lists/listsvaluesbyid/:id', auth, listsController.getListValuesById);
    app.post('/api/lists/create', auth, requireRole('admin'), listsController.createList);
    app.put('/api/lists/update/:id', auth, requireRole('admin'), listsController.updateList);
    app.delete('/api/lists/delete/:id', auth, requireRole('admin'), listsController.deleteList);
}