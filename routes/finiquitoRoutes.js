const FiniquitoController = require('../controllers/FiniquitoController');
const passport = require('passport');
const { requireRole } = require('../middleware/roleMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.post('/api/finiquitos/calculate',                      auth, FiniquitoController.calculate);
    app.get('/api/finiquitos/employee/:employeeId',            auth, FiniquitoController.getByEmployee);
    app.get('/api/finiquitos/contracts/:employeeId',           auth, FiniquitoController.getContractsByEmployee);
    app.get('/api/finiquitos',                         auth, FiniquitoController.index);
    app.post('/api/finiquitos',                        auth, requireRole('admin'), FiniquitoController.create);
    app.get('/api/finiquitos/:id',                     auth, FiniquitoController.getById);
    app.put('/api/finiquitos/:id',                     auth, requireRole('admin'), FiniquitoController.update);
    app.patch('/api/finiquitos/:id/sign',              auth, requireRole('admin'), FiniquitoController.sign);
    app.delete('/api/finiquitos/:id',                  auth, requireRole('admin'), FiniquitoController.softDelete);
};
