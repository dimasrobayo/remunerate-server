const typesConceptsController = require("../controllers/typesConceptsController");
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app, upload) => {
    app.get('/api/typesconcepts',                           auth, requirePermission('typesconcepts', 'list'),   typesConceptsController.getAllTypesConcepts);
    app.get('/api/typesconcepts/typesconceptsbyid/:id',     auth, requirePermission('typesconcepts', 'list'),   typesConceptsController.getTypeConceptById);
    app.post('/api/typesconcepts/create',                   auth, requirePermission('typesconcepts', 'create'), typesConceptsController.createTypeConcept);
    app.put('/api/typesconcepts/update/:id',                auth, requirePermission('typesconcepts', 'update'), typesConceptsController.updateTypeConcept);
    app.delete('/api/typesconcepts/delete/:id',             auth, requirePermission('typesconcepts', 'delete'), typesConceptsController.deleteTypeConcept);
};
