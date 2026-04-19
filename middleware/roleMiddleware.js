/**
 * Middleware to restrict access based on user roles.
 *
 * Usage:
 *   app.get('/api/admin/route', auth, requireRole('admin'), controller.method);
 *   app.get('/api/route', auth, requireRole('admin', 'user'), controller.method);
 */
const requireRole = (...allowedRoles) => {
    return async (req, res, next) => {
        try {
            const userId = req.user?.id;
            if (!userId) {
                return res.status(401).json({ success: false, message: 'No autenticado.' });
            }

            // Fetch user roles from tenant DB
            const userRoles = await req.db('user_has_roles')
                .join('roles', 'roles.id', 'user_has_roles.roles_id')
                .where('user_has_roles.users_id', userId)
                .select('roles.name');

            const roleNames = userRoles.map(r => r.name);

            const hasRole = allowedRoles.some(role => roleNames.includes(role));
            if (!hasRole) {
                return res.status(403).json({
                    success: false,
                    message: 'No tienes permisos para realizar esta acción.'
                });
            }

            req.userRoles = roleNames;
            next();
        } catch (error) {
            console.error('Error en requireRole middleware:', error.message);
            return res.status(500).json({ success: false, message: 'Error al verificar permisos.' });
        }
    };
};

module.exports = { requireRole };
