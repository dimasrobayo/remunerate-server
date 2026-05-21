const PayrollTemplateController = require("../controllers/PayrollTemplateController");
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/payrolltemplate',                                 auth, requirePermission('payrolltemplate', 'list'),   PayrollTemplateController.index);
    app.get('/api/payrolltemplate/show/:id',                        auth, requirePermission('payrolltemplate', 'list'),   PayrollTemplateController.show);
    app.get('/api/payrolltemplate/conceptsbyuser/:userId/:conceptId', auth, requirePermission('payrolltemplate', 'list'),   PayrollTemplateController.conceptsByUser);
    app.post('/api/payrolltemplate/create',                         auth, requirePermission('payrolltemplate', 'create'), PayrollTemplateController.create);
    app.put('/api/payrolltemplate/update/:id',                      auth, requirePermission('payrolltemplate', 'update'), PayrollTemplateController.update);
    app.delete('/api/payrolltemplate/delete/:id',                   auth, requirePermission('payrolltemplate', 'delete'), PayrollTemplateController.destroy);
    app.get('/api/payrolltemplatestype',                            auth, requirePermission('payrolltemplate', 'list'),   PayrollTemplateController.payrollTemplatesType);
};
