const EmployeesController = require("../controllers/EmployeesController");
const passport = require('passport');
const { requireRole } = require('../middleware/roleMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/employees', auth, EmployeesController.index);
    app.get('/api/employees/list', auth, EmployeesController.list);
    app.get('/api/employees/:id/access', auth, requireRole('admin'), EmployeesController.getAccess);
    app.post('/api/employees/:id/access', auth, requireRole('admin'), EmployeesController.saveAccess);
    app.get('/api/employees/:id', auth, EmployeesController.getUserById);
    app.post('/api/employees/create', auth, EmployeesController.create);
    app.put('/api/employees/update/:id', auth, EmployeesController.update);
    app.delete('/api/employees/delete/:id', auth, requireRole('admin'), EmployeesController.softDelete);
};