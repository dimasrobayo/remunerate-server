const typesConceptsController = require("../controllers/typesConceptsController");
const passport = require('passport');
const { requireRole } = require('../middleware/roleMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app, upload) => {
    app.get('/api/typesconcepts', auth, typesConceptsController.getAllTypesConcepts);
    app.get('/api/typesconcepts/typesconceptsbyid/:id', auth, typesConceptsController.getTypeConceptById);
    app.post('/api/typesconcepts/create', auth, requireRole('admin'), typesConceptsController.createTypeConcept);
    app.put('/api/typesconcepts/update/:id', auth, requireRole('admin'), typesConceptsController.updateTypeConcept);
    app.delete('/api/typesconcepts/delete/:id', auth, requireRole('admin'), typesConceptsController.deleteTypeConcept);
}