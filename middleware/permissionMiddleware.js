/**
 * Middleware de permisos granulares (RBAC + overrides por usuario).
 *
 * Jerarquía de resolución:
 *   1. user_permissions (granted=0) → DENIEGA siempre (máxima prioridad)
 *   2. user_permissions (granted=1) → PERMITE aunque el rol no lo tenga
 *   3. role_permissions             → herencia del rol asignado
 *   4. sin registro                 → DENEGADO por defecto
 *
 * Uso:
 *   const { requirePermission } = require('../middleware/permissionMiddleware');
 *   router.get('/employees', auth, requirePermission('employees', 'list'), controller.index);
 *   router.post('/employees', auth, requirePermission('employees', 'create'), controller.create);
 */
const requirePermission = (moduleSlug, action) => {
    return async (req, res, next) => {
        try {
            const userId = req.user?.id;
            if (!userId) {
                return res.status(401).json({ success: false, message: 'No autenticado.' });
            }

            // 1. Buscar override individual del usuario
            const userOverride = await req.db('user_permissions as up')
                .join('sys_permissions as sp', 'sp.id', 'up.permission_id')
                .join('sys_modules as sm',     'sm.id', 'sp.module_id')
                .where('up.user_id', userId)
                .where('sm.slug',    moduleSlug)
                .where('sp.action',  action)
                .select('up.granted')
                .first();

            if (userOverride !== undefined) {
                if (parseInt(userOverride.granted) === 0) {
                    return res.status(403).json({
                        success: false,
                        message: 'No tienes permiso para realizar esta acción.'
                    });
                }
                // granted=1 → permitido explícitamente
                return next();
            }

            // 2. Verificar permisos del rol asignado
            const rolePermission = await req.db('role_permissions as rp')
                .join('sys_permissions as sp', 'sp.id', 'rp.permission_id')
                .join('sys_modules as sm',     'sm.id', 'sp.module_id')
                .join('user_has_roles as uhr',  'uhr.roles_id', 'rp.role_id')
                .where('uhr.users_id', userId)
                .where('sm.slug',      moduleSlug)
                .where('sp.action',    action)
                .first();

            if (!rolePermission) {
                return res.status(403).json({
                    success: false,
                    message: 'No tienes permiso para realizar esta acción.'
                });
            }

            next();
        } catch (error) {
            console.error('Error en requirePermission:', error.message);
            return res.status(500).json({ success: false, message: 'Error al verificar permisos.' });
        }
    };
};

/**
 * Resuelve todos los permisos efectivos de un usuario.
 * Usado en el login para incluir permisos en my_profile.
 *
 * @param {Object} db    - conexión knex del tenant
 * @param {number} userId
 * @returns {Object} { employees: ['list','create',...], liquidations: [...], ... }
 */
const resolveUserPermissions = async (db, userId) => {
    // Permisos del rol
    const rolePerms = await db('role_permissions as rp')
        .join('sys_permissions as sp', 'sp.id', 'rp.permission_id')
        .join('sys_modules as sm',     'sm.id', 'sp.module_id')
        .join('user_has_roles as uhr',  'uhr.roles_id', 'rp.role_id')
        .where('uhr.users_id', userId)
        .select('sm.slug', 'sp.action');

    // Overrides individuales
    const userPerms = await db('user_permissions as up')
        .join('sys_permissions as sp', 'sp.id', 'up.permission_id')
        .join('sys_modules as sm',     'sm.id', 'sp.module_id')
        .where('up.user_id', userId)
        .select('sm.slug', 'sp.action', 'up.granted');

    // Construir mapa de permisos efectivos
    const permissions = {};

    // Primero aplicar permisos del rol
    for (const p of rolePerms) {
        if (!permissions[p.slug]) permissions[p.slug] = new Set();
        permissions[p.slug].add(p.action);
    }

    // Luego aplicar overrides individuales (pueden agregar o quitar)
    for (const p of userPerms) {
        if (!permissions[p.slug]) permissions[p.slug] = new Set();
        if (parseInt(p.granted) === 1) {
            permissions[p.slug].add(p.action);
        } else {
            permissions[p.slug].delete(p.action);
        }
    }

    // Convertir Sets a arrays
    const result = {};
    for (const [slug, actions] of Object.entries(permissions)) {
        result[slug] = [...actions];
    }
    return result;
};

module.exports = { requirePermission, resolveUserPermissions };
