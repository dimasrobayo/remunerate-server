const ContractsController = require("../controllers/ContractsController");
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/contracts/:id',        auth, requirePermission('contracts', 'list'),   ContractsController.index);
    app.post('/api/contracts/create',    auth, requirePermission('contracts', 'create'), ContractsController.create);
    app.put('/api/contracts/update/:id', auth, requirePermission('contracts', 'update'), ContractsController.update);
    app.delete('/api/contracts/delete/:id', auth, requirePermission('contracts', 'delete'), ContractsController.softDelete);
};
