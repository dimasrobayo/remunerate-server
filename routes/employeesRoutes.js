const EmployeesController = require("../controllers/EmployeesController");
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/employees',            auth, requirePermission('employees', 'list'),   EmployeesController.index);
    app.get('/api/employees/list',       auth, requirePermission('employees', 'list'),   EmployeesController.list);
    app.get('/api/employees/:id/access', auth, requirePermission('employees', 'list'),   EmployeesController.getAccess);
    app.post('/api/employees/:id/access',auth, requirePermission('employees', 'update'), EmployeesController.saveAccess);
    app.get('/api/employees/:id',        auth, requirePermission('employees', 'list'),   EmployeesController.getUserById);
    app.post('/api/employees/create',    auth, requirePermission('employees', 'create'), EmployeesController.create);
    app.put('/api/employees/update/:id', auth, requirePermission('employees', 'update'), EmployeesController.update);
    app.delete('/api/employees/delete/:id', auth, requirePermission('employees', 'delete'), EmployeesController.softDelete);
};