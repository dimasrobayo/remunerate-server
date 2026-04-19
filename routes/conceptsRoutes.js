const conceptsController = require("../controllers/ConceptsController");
const passport = require('passport');
const { requireRole } = require('../middleware/roleMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app) => {
    // Rutas para concepts
    app.get('/api/concepts', auth, conceptsController.getAllConcepts);
    app.get('/api/concepts/list', auth, conceptsController.listConcepts);
    app.get('/api/concepts/listbyid/:id', auth, conceptsController.getConceptById);
    app.post('/api/concepts/create', auth, requireRole('admin'), conceptsController.createConcept);
    app.put('/api/concepts/update/:id', auth, requireRole('admin'), conceptsController.updateConcept);
    app.delete('/api/concepts/delete/:id', auth, requireRole('admin'), conceptsController.deleteConcept);

    // Rutas para attributes
    app.get('/api/attributes', auth, conceptsController.getAllAttributes);
    app.get('/api/attributes/:id', auth, conceptsController.getAttributeById);
    app.post('/api/attributes/create', auth, requireRole('admin'), conceptsController.createAttribute);
    app.put('/api/attributes/:id', auth, requireRole('admin'), conceptsController.updateAttribute);
    app.delete('/api/attributes/:id', auth, requireRole('admin'), conceptsController.deleteAttribute);
};
