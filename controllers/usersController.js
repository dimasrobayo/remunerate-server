const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const keys = require('../config/keys');

const User = require('../models/User');
const UserPersonalInfo = require('../models/UserPersonalInfo');
const UserSocialInfo = require('../models/UserSocialInfo');
const UserRoles = require('../models/UserRoles');
const UserCivilianInfo = require('../models/UserCivilianInfo');
const UserHealthInfo = require('../models/UserHealthInfo');
const { resolveUserPermissions } = require('../middleware/permissionMiddleware');

/**
* Controller function to handle login route.
*
* @param {Object} request The request object from Express.
* @param {Object} response The response object from Express.
* @returns {Promise<void>} Promise indicating the completion of the function.
*/
const login = async (request, response) => {
    const email = request.body.email?.trim().toLowerCase();
    const password = request.body.password;

    if (!email || !password) {
        return response.status(400).json({ success: false, message: 'Email y contraseña son requeridos' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
        return response.status(400).json({ success: false, message: 'Formato de email inválido' });
    }

    await request.db.transaction(async trx => {
        const user = await User.query(trx)
        .findOne({ email })
        .withGraphFetched('[roles, personalInfo.[civilianInformation, socialInformation, healthInformation, addressInformation]]');
        
        if (!user) {
            return response.status(401).json({ // EL CLIENT NO TIENE AUTORIZACION PARA REALIZAR ESTA PETICION
                success: false,
                message: 'El email no fue encontrado!'
            })
        }
        
        const isPasswordValid = await bcrypt.compare(password, user.password)
        if (isPasswordValid) {
            const domain = request.dbInfo.domain;
            const token = jwt.sign({ id: user.id, email: user.email, domain }, keys.secretOrKey, {});

            const pi = user.personalInfo || {};

            // Resolver permisos efectivos (rol + overrides individuales)
            let permissions = {};
            try {
                permissions = await resolveUserPermissions(request.db, user.id);
            } catch (_) {
                // Si las tablas RBAC aún no existen, continuar sin permisos granulares
            }

            const data = {
                id: user.id,
                name: pi.name || user.email,
                lastname: pi.lastname || '',
                mother_lastname: pi.mother_lastname || '',
                type_document: pi.type_document || null,
                document_number: pi.document_number || null,
                gender: pi.gender || null,
                email: user.email,
                phone: pi.phone || null,
                image: pi.image || null,
                myColor: user.my_color,
                session_token: `JWT ${token}`,
                roles: user.roles,
                permissions,
                civilian_information: pi.civilianInformation || null,
                social_information: pi.socialInformation || null,
                health_information: pi.healthInformation || null,
                address_information: pi.addressInformation || null,
            }
            
            return response.status(200).json({
                success: true,
                message: 'El usuario fue autenticado',
                data: data
            })
        }else {
            return response.status(401).json({
                success: false,
                message: 'El password es incorrecto'
            })
        }
    })
};

/**
* Controller function to handle register route.
* 
* @param {Object} request The request object from Express.
* @param {Object} response The response object from Express.
* @returns {Promise<void>} Promise indicating the completion of the function.
*/
const register = async (request, response) => {
    const db = request.db;
    const { name, lastname, mother_lastname, type_document, document_number, email, password, rol } = request.body;

    if (!name || !lastname || !document_number || !email || !password) {
        return response.status(400).json({ success: false, message: 'Nombre, apellido, documento, email y contraseña son requeridos.' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
        return response.status(400).json({ success: false, message: 'Formato de email inválido.' });
    }

    if (password.length < 6) {
        return response.status(400).json({ success: false, message: 'La contraseña debe tener al menos 6 caracteres.' });
    }

    const emailLower = email.toLowerCase();
    const docLower   = document_number.toLowerCase();

    try {
        const existingEmail = await db('users').where({ email: emailLower }).first();
        if (existingEmail) {
            return response.status(400).json({ success: false, message: 'Ya existe un usuario con ese email.' });
        }

        const existingDoc = await db('user_personal_info').where({ document_number: docLower }).first();
        if (existingDoc) {
            return response.status(400).json({ success: false, message: 'Ya existe un perfil con ese número de documento.' });
        }

        const now = new Date();

        // 1. user_personal_info
        const [personalInfoId] = await db('user_personal_info').insert({
            name:            name.toLowerCase(),
            lastname:        lastname.toLowerCase(),
            mother_lastname: (mother_lastname || '').toLowerCase(),
            type_document:   type_document || 'run',
            document_number: docLower,
            gender:          'masculino',
            phone:           '',
            created_at:      now,
            updated_at:      now,
        });

        // 2. user_social_information
        await db('user_social_information').insert({
            user_personal_info_id: personalInfoId,
            email:      emailLower,
            phone:      '',
            created_at: now,
            updated_at: now,
        });

        // 3. users
        const hash = await bcrypt.hash(password, 10);
        const [userId] = await db('users').insert({
            status_user_id:        2,
            user_personal_info_id: personalInfoId,
            email:                 emailLower,
            password:              hash,
            created_at:            now,
            updated_at:            now,
        });

        // 4. user_has_roles
        if (rol) {
            const roleId = parseInt(rol);
            const roleExists = await db('roles').where({ id: roleId }).first();
            if (roleExists) {
                await db('user_has_roles').insert({
                    users_id:   userId,
                    roles_id:   roleId,
                    created_at: now,
                    updated_at: now,
                });
            }
        }

        return response.status(200).json({
            success: true,
            message: 'Usuario registrado con éxito',
            data: { user: { id: userId } },
        });
    } catch (error) {
        console.error('Error en register:', error.message);
        return response.status(500).json({ success: false, message: 'Error al registrar el usuario.', error: error.message });
    }
};

/**
* Controller function to handle register with image route.
* 
* @param {Object} request The request object from Express.
* @param {Object} response The response object from Express.
* @returns {Promise<void>} Promise indicating the completion of the function.
*/
const registerWithImage = async (request, response) => {
    try {
        // get the user
        const user = request.body;

        const { name, lastname, mother_lastname, document_number, email, password, phone } = user;
        if (!name || !lastname || !mother_lastname || !document_number || !email || !password || !phone) {
            return response.status(400).json({ success: false, message: 'Todos los campos son requeridos' });
        }

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
            return response.status(400).json({ success: false, message: 'Formato de email inválido' });
        }

        if (password.length < 8) {
            return response.status(400).json({ success: false, message: 'La contraseña debe tener al menos 8 caracteres' });
        }

        // copy obj to toLowerCase
        let newUser = {
            ...user,
            name: user.name.toLowerCase(),
            lastname: user.lastname.toLowerCase(),
            mother_lastname: user.mother_lastname.toLowerCase(),
            document_number: user.document_number.toLowerCase(),
            email: user.email.toLowerCase(),
        }

        const files = request.files;

        if (files && files.length > 0) {
            // DAMOS NOMBRE UNICO A LA IMAGEN PARA EVITAR COLISIONES
            const fileName = `profile_${Date.now()}_${files[0].originalname}`;
            const fileBuffer = files[0].buffer;

            // RUTA DONDE SE VA A GUARDAR EL ARCHIVO LOCAL
            const uploadPath = path.join(__dirname, '../storage/', fileName);

            try {
                fs.writeFileSync(uploadPath, fileBuffer);
                user.image = '/storage/' + fileName;
            } catch (error) {
                return response.status(501).json({
                    success: false,
                    message: 'Error al guardar el archivo',
                    error: error.message
                });
            }
        }
    
        // add user personal info
        try {
            const personalInfo = await request.db.transaction(async trx => {
                // check if personalInfo by document number
                const personal_info = await UserPersonalInfo.bindKnex(request.db).findOneByCondition(
                    {
                        document_number: newUser.document_number
                    }
                );
                
                if (personal_info === undefined) {
                    // Here you can use the transaction.
                    let personalInfo = {
                        'name': newUser.name,
                        'lastname': newUser.lastname,
                        'mother_lastname': newUser.mother_lastname,
                        'type_document': newUser.type_document,
                        'document_number': newUser.document_number,
                        'gender': newUser.gender,
                        'phone': newUser.phone,
                        'image': user.image || null,
                    }

                    return await UserPersonalInfo.query(trx).insert(personalInfo);
                }
                return personal_info;
            });

            user.personal_info = personalInfo;
        } catch (error) {
            // Here the transaction has been rolled back.
            console.error(error);
            console.error('Error en la transacción: UserPersonalInfo', error.message);
        }

        // add user social info
        try {
            const socialInfo = await request.db.transaction(async trx => {
                const social_info = await UserSocialInfo.bindKnex(request.db).findOneByCondition(
                    {
                        user_personal_info_id: user.personal_info.id
                    }
                );

                if(social_info === undefined) {
                    let socialInfo = {
                        user_personal_info_id: user.personal_info.id,
                        email: user.email,
                        phone: user.phone
                    }

                    return await UserSocialInfo.query(trx).insert(socialInfo);
                }

                return social_info;
            });

            user.social_info = socialInfo;
        } catch (error) {
            // Here the transaction has been rolled back.
            console.error(error);
            console.error('Error en la transacción: UserPersonalInfo', error.message);
        }

        // add user password
        try {
            // Promise resolving to the hashed password.
            const hash = await bcrypt.hash(user.password, 10);

            const addUser = await request.db.transaction(async trx => {
                const add_user = await User.bindKnex(request.db).findOneByCondition(
                    {
                        user_personal_info_id: user.personal_info.id
                    }
                );

                if (add_user === undefined) {
                    let add_user = {
                        'status_user_id': 2,
                        'user_personal_info_id': user.personal_info.id,
                        'email': user.email,
                        'password': hash
                    }

                    return await User.query(trx).insert(add_user);
                }

                return add_user;
            });

            user.user = addUser;
        } catch (error) {
            // Here the transaction has been rolled back.
            console.log(error);
            console.log('Error en la transacción: UserPersonalInfo', error.message);
        }

        // add roles by user
        try {
            const addRoles = await request.db.transaction(async trx => {
                const add_roles = await UserRoles.bindKnex(request.db).findByCondition(
                    {
                        users_id: user.user.id,
                        roles_id: user.rol
                    }
                );

                if (add_roles === undefined) {
                    let add_roles = {
                        'user_id': user.user.id,
                        'role_id': 2
                    }

                    return await UserRoles.query(trx).insert(add_roles);
                }

                return add_roles;
            });

            user.roles = addRoles;
        } catch (error) {
            // Here the transaction has been rolled back.
            console.log(error);
            console.log('Error en la transacción: UserPersonalInfo', error.message);
        }

        return response.status(200).json({
            success: true,
            message: 'Usuario registrado con exito',
            data: user
        })
    } catch (error) {
        // Here the transaction has been rolled back.
        console.log(error);
        console.log('Error en la transacción: UserPersonalInfo', error.message);
    }
};

/**
 * Controller function to handle fetching a user by ID.
 * 
 * @param {Object} request - The request object from Express, containing the parameters and query.
 * @param {Object} response - The response object from Express, used to send the response back to the client.
 * @returns {Promise<void>} Promise indicating the completion of the function.
 */
const findUsersById = async (request, response) => {
    const id = request.params.id;
    
    try {
        // Check if user by id
        const getUser = await User.bindKnex(request.db).query()
            .findById(id)
            .withGraphFetched('[status, personalInfo.[civilianInformation, socialInformation, healthInformation, addressInformation], roles]');
        
        if(getUser) {
            const { status, personalInfo, roles } = getUser;
            let user = {
                id: getUser.id,
                personal_info: getUser.user_personal_info_id,
                name: personalInfo.name,
                lastname: personalInfo.lastname,
                mother_lastname: personalInfo.mother_lastname,
                type_document: personalInfo.type_document,
                document_number: personalInfo.document_number,
                status: status.description,
                email: getUser.email,
                gender: personalInfo.gender,
                phone: personalInfo.phone,
                image: personalInfo.image,
                roles: roles,
                civilian_information: personalInfo.civilianInformation,
                social_information: personalInfo.socialInformation,
                health_information: personalInfo.healthInformation,
                address_information: personalInfo.addressInformation
            }
            
            return response.status(200).json({
                success: true,
                message: 'Registro encontrado',
                data: user
            });
        } else {
            return response.status(404).json({
                success: false,
                message: 'Registro no encontrado'
            });
        }
    } catch (error) {
        console.error('Error en la operación', error.message);
        return response.status(500).json({
            success: false,
            message: 'Error en la operación',
            error: error.message
        });
    }
};

/**
 * Controller function to handle fetching a user by user.
 * 
 * @param {Object} request - The request object from Express, containing the parameters and query.
 * @param {Object} response - The response object from Express, used to send the response back to the client.
 * @returns {Promise<void>} Promise indicating the completion of the function.
 */
const findByUsers = async (request, response) => {
    try {
        // Retrieve all users with related status and personalInfo
        const users = await User.bindKnex(request.db).query()
        .withGraphFetched('[status, personalInfo]');
        
        if(users.length > 0) {
            // Map the retrieved users to a more structured response format
            const formattedUsers = users.map(user => ({
                id: user.id,
                personal_info: user.user_personal_info_id,
                name: user.personalInfo.name,
                lastname: user.personalInfo.lastname,
                mother_lastname: user.personalInfo.mother_lastname,
                type_document: user.personalInfo.type_document,
                document_number: user.personalInfo.document_number,
                status: user.status.description,
                email: user.email,
                gender: user.personalInfo.gender,
                phone: user.personalInfo.phone,
                image: user.personalInfo.image
            }));

            return response.status(200).json({
                success: true,
                message: 'Listado de usuarios',
                data: formattedUsers
            });
        } else {
            return response.status(404).json({
                success: false,
                message: 'No se encontraron usuarios'
            });
        }
    } catch (error) {
        console.error('Error en la operación', error.message);
        return response.status(500).json({
            success: false,
            message: 'Error en la operación',
            error: error.message
        });
    }
};

const updateWithImage = async (req, res) => {
    const user = req.body.user;
    const files = req.files;

    if (files && files.length > 0) {
        // DAMOS NOMBRE UNICO A LA IMAGEN PARA EVITAR COLISIONES
        const fileName = `profile_${Date.now()}_${files[0].originalname}`;
        const fileBuffer = files[0].buffer;

        // RUTA DONDE SE VA A GUARDAR EL ARCHIVO LOCAL
        const uploadPath = path.join(__dirname, '../storage/', fileName);

        try {
            fs.writeFileSync(uploadPath, fileBuffer);
            user.image = '/storage/' + fileName;
        } catch (error) {
            return res.status(501).json({
                success: false,
                message: 'Error al guardar el archivo',
                error: error.message
            });
        }
    }

    try {
        const updatedUser = await User.bindKnex(req.db).updateById(user.id, user);

        return res.status(200).json({
            success: true,
            message: 'Usuario actualizado correctamente',
            data: updatedUser
        });
    } catch (err) {
        return res.status(500).json({
            success: false,
            message: 'Hubo un error con el registro del usuario',
            error: err.message
        });
    }
};

/**
 * Controller function to update a user without an image.
 * 
 * @param {Object} request - The request object from Express.
 * @param {Object} request.body - The request body containing user data.
 * @param {Object} response - The response object from Express.
 * @returns {Promise<void>} Promise indicating the completion of the function.
 */
const updateWithoutImage = async (request, response) => {
    const userId = request.body.id;

    const {
        name,
        lastname,
        mother_lastname,
        type_document,
        document_number,
        gender,
        phone,
        my_color,
        roles,
        civilian_information,
        social_information,
        health_information
    } = request.body;

    try {
        // Search the user by their ID with all related data
        const user = await User.bindKnex(request.db).query()
            .findById(userId)
            .withGraphFetched('[personalInfo, roles, personalInfo.civilianInformation, personalInfo.socialInformation, personalInfo.healthInformation]');
        
        if (!user) {
            return response.status(404).json({
                success: false,
                message: 'Usuario no encontrado'
            });
        }

        // Begin transaction for update user data
        await request.db.transaction(async trx => {
            // Update User Data
            await User.query(trx)
            .patchAndFetchById(userId, {
                my_color: my_color
            })

            // Update UserPersonalInfo Data
            await UserPersonalInfo.query(trx)
                .patchAndFetchById(user.user_personal_info_id, {
                    name,
                    lastname,
                    mother_lastname,
                    type_document,
                    document_number,
                    gender,
                    phone
                });

            // Update UserCivilianInfo Data
            if (user.personalInfo.civilianInformation) {
                await UserCivilianInfo.query(trx)
                    .patchAndFetchById(user.personalInfo.civilianInformation.id, civilian_information);
            }

            // Update UserSocialInfo Data
            if (user.personalInfo.socialInformation) {
                await UserSocialInfo.query(trx)
                    .patchAndFetchById(user.personalInfo.socialInformation.id, social_information);
            }

            // Update UserHealthInfo Data
            if (user.personalInfo.healthInformation) {
                await UserHealthInfo.query(trx)
                    .patchAndFetchById(user.personalInfo.healthInformation.id, health_information);
            }

            // Update Roles Data
            await user.$relatedQuery('roles', trx).unrelate();
            await user.$relatedQuery('roles', trx).relate(roles.id);
        });

        // Fetch the updated user data
        const updatedUser = await User.bindKnex(request.db).query()
            .findById(userId)
            .withGraphFetched('[roles, personalInfo.[civilianInformation, socialInformation, healthInformation, addressInformation]]');

        // Structure the response data
        const data = {
            id: updatedUser.id,
            personal_info: updatedUser.user_personal_info_id,
            name: updatedUser.personalInfo.name,
            lastname: updatedUser.personalInfo.lastname,
            mother_lastname: updatedUser.personalInfo.mother_lastname,
            type_document: updatedUser.personalInfo.type_document,
            document_number: updatedUser.personalInfo.document_number,
            status: updatedUser.status ? updatedUser.status.description : null,
            email: updatedUser.email,
            gender: updatedUser.personalInfo.gender,
            phone: updatedUser.personalInfo.phone,
            myColor: updatedUser.my_color,
            image: updatedUser.personalInfo.image,
            roles: updatedUser.roles,
            civilian_information: updatedUser.personalInfo.civilianInformation,
            social_information: updatedUser.personalInfo.socialInformation,
            health_information: updatedUser.personalInfo.healthInformation,
            address_information: updatedUser.personalInfo.addressInformation
        };

        return response.status(200).json({
            success: true,
            message: 'Usuario actualizado exitosamente',
            data: data
        });
    } catch (error) {
        console.error('Error en la operación', error.message);
        return response.status(500).json({
            success: false,
            message: 'Error en la operación',
            error: error.message
        });
    }
};

/**
 * List all users with their roles (admin management endpoint).
 */
const getUsersWithRoles = async (req, res) => {
    try {
        const users = await req.db('users')
            .leftJoin('user_personal_info', 'users.user_personal_info_id', 'user_personal_info.id')
            .leftJoin('user_has_roles', 'users.id', 'user_has_roles.users_id')
            .leftJoin('roles', 'user_has_roles.roles_id', 'roles.id')
            .whereNull('users.deleted_at')
            .select(
                'users.id',
                req.db.raw("COALESCE(user_personal_info.name, '—') as name"),
                req.db.raw("COALESCE(user_personal_info.lastname, '') as lastname"),
                req.db.raw("COALESCE(user_personal_info.document_number, '—') as document_number"),
                'users.email',
                'roles.id as role_id',
                'roles.name as role_name',
            )
            .orderBy('users.id');

        return res.status(200).json({ success: true, data: users });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al obtener usuarios.', error: error.message });
    }
};

/**
 * List all available roles.
 */
const getRoles = async (req, res) => {
    try {
        const roles = await req.db('roles').select('id', 'name').orderBy('id');
        return res.status(200).json({ success: true, data: roles });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al obtener roles.', error: error.message });
    }
};

/**
 * Assign a role to a user (replaces existing role).
 * Body: { roleId }
 */
const assignRole = async (req, res) => {
    const { id } = req.params;
    const { roleId } = req.body;

    if (!roleId) {
        return res.status(400).json({ success: false, message: 'roleId es requerido.' });
    }

    try {
        const role = await req.db('roles').where({ id: roleId }).first();
        if (!role) {
            return res.status(404).json({ success: false, message: 'Rol no encontrado.' });
        }

        await req.db('user_has_roles').where({ users_id: id }).delete();
        await req.db('user_has_roles').insert({
            users_id: id,
            roles_id: roleId,
            created_at: new Date(),
            updated_at: new Date(),
        });

        return res.status(200).json({ success: true, message: 'Rol asignado exitosamente.' });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al asignar rol.', error: error.message });
    }
};

/**
 * GET /api/permissions/resolved/:userId
 * Retorna los permisos efectivos resueltos del usuario (rol + overrides).
 * Usado por el frontend para refrescar permisos sin re-login.
 */
const getResolvedPermissions = async (req, res) => {
    try {
        const { userId } = req.params;
        const permissions = await resolveUserPermissions(req.db, parseInt(userId));
        return res.status(200).json({ success: true, data: permissions });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * GET /api/permissions/modules
 * Retorna todos los módulos con sus permisos disponibles.
 */
const getModulesWithPermissions = async (req, res) => {
    try {
        const modules = await req.db('sys_modules as sm')
            .leftJoin('sys_permissions as sp', 'sp.module_id', 'sm.id')
            .orderBy(['sm.sort_order', 'sp.id'])
            .select('sm.id as module_id', 'sm.slug', 'sm.name as module_name', 'sm.icon',
                    'sp.id as permission_id', 'sp.action');

        // Agrupar por módulo
        const grouped = {};
        for (const row of modules) {
            if (!grouped[row.module_id]) {
                grouped[row.module_id] = {
                    id: row.module_id, slug: row.slug,
                    name: row.module_name, icon: row.icon,
                    permissions: []
                };
            }
            if (row.permission_id) {
                grouped[row.module_id].permissions.push({ id: row.permission_id, action: row.action });
            }
        }
        return res.status(200).json({ success: true, data: Object.values(grouped) });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * GET /api/permissions/role/:roleId
 * Retorna los permission_ids asignados a un rol.
 */
const getRolePermissions = async (req, res) => {
    try {
        const { roleId } = req.params;
        const rows = await req.db('role_permissions').where({ role_id: roleId }).select('permission_id');
        return res.status(200).json({ success: true, data: rows.map(r => r.permission_id) });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * PUT /api/permissions/role/:roleId
 * Reemplaza los permisos de un rol completo.
 * Body: { permissionIds: [1,2,3,...] }
 */
const updateRolePermissions = async (req, res) => {
    const { roleId } = req.params;
    const { permissionIds = [] } = req.body;
    try {
        await req.db('role_permissions').where({ role_id: roleId }).delete();
        if (permissionIds.length > 0) {
            await req.db('role_permissions').insert(
                permissionIds.map(pid => ({ role_id: roleId, permission_id: pid }))
            );
        }
        return res.status(200).json({ success: true, message: 'Permisos del rol actualizados.' });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * GET /api/permissions/user/:userId
 * Retorna los overrides individuales del usuario.
 */
const getUserOverrides = async (req, res) => {
    try {
        const { userId } = req.params;
        const rows = await req.db('user_permissions').where({ user_id: userId }).select('permission_id', 'granted');
        return res.status(200).json({ success: true, data: rows });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * PUT /api/permissions/user/:userId
 * Reemplaza los overrides individuales del usuario.
 * Body: { overrides: [{ permissionId, granted }] }
 */
const updateUserOverrides = async (req, res) => {
    const { userId } = req.params;
    const { overrides = [] } = req.body;
    try {
        await req.db('user_permissions').where({ user_id: userId }).delete();
        if (overrides.length > 0) {
            await req.db('user_permissions').insert(
                overrides.map(o => ({ user_id: userId, permission_id: o.permissionId, granted: o.granted }))
            );
        }
        return res.status(200).json({ success: true, message: 'Overrides del usuario actualizados.' });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

module.exports = {
    login,
    register,
    registerWithImage,
    findByUsers,
    findUsersById,
    updateWithImage,
    updateWithoutImage,
    getRoles,
    getUsersWithRoles,
    assignRole,
    getModulesWithPermissions,
    getRolePermissions,
    updateRolePermissions,
    getUserOverrides,
    updateUserOverrides,
    getResolvedPermissions,
}