const ProcesosController = require('../controllers/ProcesosController');
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    // El mes de proceso vigente lo necesita todo usuario autenticado (indicador del header)
    app.get('/api/procesos/actual',      auth,                                              ProcesosController.actual);
    app.get('/api/procesos',             auth, requirePermission('variables', 'list'),      ProcesosController.index);
    app.post('/api/procesos/siguiente',  auth, requirePermission('variables', 'update'),    ProcesosController.siguiente);
    app.post('/api/procesos/anterior',   auth, requirePermission('variables', 'update'),    ProcesosController.anterior);
    app.post('/api/procesos/ir',         auth, requirePermission('variables', 'update'),    ProcesosController.ir);
    app.get('/api/procesos/parametros-legales', auth, requirePermission('variables', 'list'), ProcesosController.parametrosLegales);
    app.post('/api/procesos/actualizar', auth, requirePermission('liquidations', 'create'), ProcesosController.actualizar);
};
