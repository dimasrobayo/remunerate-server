const conceptsController = require("../controllers/ConceptsController");
const passport = require('passport');
const { requirePermission } = require('../middleware/permissionMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    app.get('/api/concepts',                    auth, requirePermission('concepts', 'list'),   conceptsController.getAllConcepts);
    app.get('/api/concepts/list',               auth, requirePermission('concepts', 'list'),   conceptsController.listConcepts);
    app.get('/api/concepts/listbyid/:id',       auth, requirePermission('concepts', 'list'),   conceptsController.getConceptById);
    app.post('/api/concepts/create',            auth, requirePermission('concepts', 'create'), conceptsController.createConcept);
    app.put('/api/concepts/update/:id',         auth, requirePermission('concepts', 'update'), conceptsController.updateConcept);
    app.delete('/api/concepts/delete/:id',      auth, requirePermission('concepts', 'delete'), conceptsController.deleteConcept);

    app.get('/api/attributes',                  auth, requirePermission('concepts', 'list'),   conceptsController.getAllAttributes);
    app.get('/api/attributes/:id',              auth, requirePermission('concepts', 'list'),   conceptsController.getAttributeById);
    app.post('/api/attributes/create',          auth, requirePermission('concepts', 'create'), conceptsController.createAttribute);
    app.put('/api/attributes/:id',              auth, requirePermission('concepts', 'update'), conceptsController.updateAttribute);
    app.delete('/api/attributes/:id',           auth, requirePermission('concepts', 'delete'), conceptsController.deleteAttribute);
};
