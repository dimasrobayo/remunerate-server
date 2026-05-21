const FiniquitoController = require('../controllers/FiniquitoController');
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.post('/api/finiquitos/calculate',               auth, requirePermission('finiquitos', 'create'), FiniquitoController.calculate);
    app.get('/api/finiquitos/employee/:employeeId',     auth, requirePermission('finiquitos', 'list'),   FiniquitoController.getByEmployee);
    app.get('/api/finiquitos/contracts/:employeeId',    auth, requirePermission('finiquitos', 'list'),   FiniquitoController.getContractsByEmployee);
    app.get('/api/finiquitos',                          auth, requirePermission('finiquitos', 'list'),   FiniquitoController.index);
    app.post('/api/finiquitos',                         auth, requirePermission('finiquitos', 'create'), FiniquitoController.create);
    app.get('/api/finiquitos/:id/empresa',               auth, requirePermission('finiquitos', 'list'),   FiniquitoController.getEmpresa);
    app.get('/api/finiquitos/:id',                      auth, requirePermission('finiquitos', 'list'),   FiniquitoController.getById);
    app.put('/api/finiquitos/:id',                      auth, requirePermission('finiquitos', 'update'), FiniquitoController.update);
    app.patch('/api/finiquitos/:id/sign',               auth, requirePermission('finiquitos', 'update'), FiniquitoController.sign);
    app.delete('/api/finiquitos/:id',                   auth, requirePermission('finiquitos', 'delete'), FiniquitoController.softDelete);
};
