const usersController = require("../controllers/usersController");
const passport = require('passport');
const { requireRole } = require('../middleware/roleMiddleware');

const auth = passport.authenticate('jwt', { session: false });

module.exports = (app, upload) => {
    app.post('/api/users/login', usersController.login);
    app.post('/api/users/register', usersController.register);
    app.post('/api/users/registerWithImage', upload.array('image', 1), usersController.registerWithImage);

    app.get('/api/users/findById/:id', auth, usersController.findUsersById);
    app.get('/api/users/findByUsers', auth, usersController.findByUsers);
    app.put('/api/users/updateWithImage', auth, upload.array('image', 1), usersController.updateWithImage);
    app.put('/api/users/updateWithOutImage', auth, usersController.updateWithoutImage);

    // Role management — admin only
    app.get('/api/roles', auth, requireRole('admin'), usersController.getRoles);
    app.get('/api/users/withRoles', auth, requireRole('admin'), usersController.getUsersWithRoles);
    app.put('/api/users/:id/role', auth, requireRole('admin'), usersController.assignRole);
}