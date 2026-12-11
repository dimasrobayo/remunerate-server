const UserPersonalInfo = require('../models/UserPersonalInfo');
const UserSocialInfo = require('../models/UserSocialInfo');
const UserAddress = require('../models/UserAddress');
const UserAddressPersonalInfo = require('../models/UserAddressPersonalInfo');
const UserCivilianInfo = require('../models/UserCivilianInfo');
const UserHealthInfo = require('../models/UserHealthInfo');
const UserHealthPension = require('../models/UserHealthPension');
const UserPaymentMethod = require('../models/UserPaymentMethod');

/**
 * El FUN y el plan (moneda, UF, pesos) son del contrato con una Isapre. Si la institución de salud
 * es Fonasa (o no hay), se limpian: al volver a una Isapre se firma un contrato nuevo con otro FUN.
 */
const normalizarPlanSalud = async (db, healthPension) => {
    if (!healthPension) return healthPension;
    const institucion = healthPension.isapre_health
        ? await db('sys_institutions').where('id', healthPension.isapre_health).first()
        : null;
    const esFonasa = !institucion || institucion.equivalencia_previred === '07' || /fonasa/i.test(institucion.name || '');
    if (esFonasa) {
        healthPension.fun = '';
        healthPension.money = '7';
        healthPension.uf = 0;
        healthPension.pesos = 0;
    }
    return healthPension;
};

/**
 * Controller function to handle getting all user personal info records.
 * 
 * @param {Object} request The request object from Express.
 * @param {Object} response The response object from Express.
 * @returns {Promise<void>} Promise indicating the completion of the function.
 */
const index = async (request, response) => {
    try {
        const users = await UserPersonalInfo.bindKnex(request.db).query()
            .withGraphFetched('[socialInformation, addressInformation.community.province.region, civilianInformation, healthInformation, healthPension, paymentMethod.company]')
            .whereNull('user_personal_info.deleted_at')
            .select(
                'user_personal_info.*',
                request.db.raw(
                    '(SELECT COUNT(*) FROM payroll_templates WHERE payroll_templates.user_personal_info_id = user_personal_info.id AND payroll_templates.deleted_at IS NULL) as has_template'
                ),
                request.db.raw(
                    '(SELECT COUNT(*) FROM contracts_employees WHERE contracts_employees.user_personal_info_id = user_personal_info.id AND contracts_employees.deleted_at IS NULL) as has_contract'
                )
            );
        return response.status(200).json({
            success: true,
            message: 'List of users!',
            data: users
        });
    } catch (error) {
        return response.status(500).json({
            success: false,
            message: error.message
        });
    }
};

/**
 * Controller function to handle getting employees list personal info records.
 * 
 * @param {Object} request The request object from Express.
 * @param {Object} response The response object from Express.
 * @returns {Promise<void>} Promise indicating the completion of the function.
 */
const list = async (request, response) => {
    try {
        const users = await UserPersonalInfo.bindKnex(request.db).query()
            .select(
                'id', 'name', 'lastname', 'document_number',
                request.db.raw(
                    '(SELECT COUNT(*) FROM payroll_templates WHERE payroll_templates.user_personal_info_id = user_personal_info.id AND payroll_templates.deleted_at IS NULL) as has_template'
                )
            )
            .whereNull('deleted_at')
            .whereExists(
                request.db('contracts_employees')
                    .whereRaw('contracts_employees.user_personal_info_id = user_personal_info.id')
                    .whereNull('contracts_employees.deleted_at')
            );
        return response.status(200).json({
            success: true,
            message: 'List of users!',
            data: users
        });
    } catch (error) {
        return response.status(500).json({
            success: false,
            message: error.message
        });
    }
};

/**
 * Controller function to handle getting a user personal info record by ID.
 * 
 * @param {Object} request The request object from Express.
 * @param {Object} response The response object from Express.
 * @returns {Promise<void>} Promise indicating the completion of the function.
 */
const getUserById = async (request, response) => {
    const { id } = request.params;
    try {
        const user = await UserPersonalInfo.bindKnex(request.db).query().findById(id).whereNull('deleted_at')
            .withGraphFetched('[socialInformation, addressInformation.community.province.region, civilianInformation, healthInformation, healthPension, paymentMethod, paymentMethod.company]');

        if (!user) {
            return response.status(404).json({
                success: false,
                message: 'User not found!'
            });
        }

        return response.status(200).json({
            success: true,
            message: 'User details!',
            data: user
        });
    } catch (error) {
        console.error(error)
        return response.status(500).json({
            success: false,
            message: error.message
        });
    }
};

/**
 * Controller function to handle creating a new user personal info record.
 * 
 * @param {Object} request The request object from Express.
 * @param {Object} response The response object from Express.
 * @returns {Promise<void>} Promise indicating the completion of the function.
 */
const create = async (request, response) => {
    try {
        const body = request.body;

        // Validación de campos mínimos requeridos
        if (!body.name || !body.lastname || !body.document_number) {
            return response.status(400).json({
                success: false,
                message: 'nombre, apellido y número de documento son requeridos.'
            });
        }

        if (!body.socialInformation?.email) {
            return response.status(400).json({
                success: false,
                message: 'El correo electrónico es requerido.'
            });
        }

        await normalizarPlanSalud(request.db, body.healthPension);

        const newUser = await UserPersonalInfo.bindKnex(request.db).query().insertGraph(body, {
            relate: true,
            allowRefs: true
        });

        return response.status(200).json({
            success: true,
            message: 'User created successfully!',
            data: newUser
        });
    } catch (error) {
        console.error('Error creating user:', error);
        return response.status(500).json({
            success: false,
            message: error.message
        });
    }
};

/**
 * Controller function to handle updating an existing user personal info record.
 * 
 * @param {Object} request The request object from Express.
 * @param {Object} response The response object from Express.
 * @returns {Promise<void>} Promise indicating the completion of the function.
 */
const update = async (request, response) => {
    const { id } = request.params;
    const {
        name,
        lastname,
        mother_lastname,
        type_document,
        document_number,
        gender,
        phone,
        image,
        status,
        civilianInformation,
        socialInformation,
        healthInformation,
        addressInformation,
        healthPension,
        paymentMethod
    } = request.body;

    try {
        await normalizarPlanSalud(request.db, healthPension);

        // Convertir afp_date al formato correcto
        if (healthPension && healthPension.afp_date) {
            const afpDate = new Date(healthPension.afp_date);
            healthPension.afp_date = afpDate.toISOString().slice(0, 19).replace('T', ' ');
        }

        // Primero, actualiza el modelo principal
        const updatedUser = await UserPersonalInfo.bindKnex(request.db).query().patchAndFetchById(id, {
            name,
            lastname,
            mother_lastname,
            type_document,
            document_number,
            gender,
            phone,
            image,
            status
        });

        if (!updatedUser) {
            return response.status(404).json({
                success: false,
                message: 'User not found!'
            });
        }

        const userPersonalInfoId = updatedUser.id;

        // Actualiza o inserta los datos anidados si están presentes en la solicitud
        if (civilianInformation) {
            await updatedUser.$relatedQuery('civilianInformation').insert({
                ...civilianInformation,
                user_personal_info_id: userPersonalInfoId
            }).onConflict('user_personal_info_id').merge();
        }

        if (socialInformation) {
            await updatedUser.$relatedQuery('socialInformation').insert({
                ...socialInformation,
                user_personal_info_id: userPersonalInfoId
            }).onConflict('user_personal_info_id').merge();
        }

        if (healthInformation) {
            await updatedUser.$relatedQuery('healthInformation').insert({
                ...healthInformation,
                user_personal_info_id: userPersonalInfoId
            }).onConflict('user_personal_info_id').merge();
        }

        if (addressInformation && addressInformation.length > 0) {
            const processedAddressInformation = addressInformation.map(({ id, address, codigo_postal, department_number, housing_type, block, sys_community_id }) => ({
                ...(id ? { id } : {}),
                address,
                codigo_postal,
                department_number,
                housing_type,
                block,
                sys_community_id
            }));

            for (const addr of processedAddressInformation) {
                if (addr.id) {
                    await updatedUser.$relatedQuery('addressInformation')
                        .patchAndFetchById(addr.id, addr);
                } else {
                    await updatedUser.$relatedQuery('addressInformation').insert(addr);
                }
            }
        }

        if (healthPension) {
            await updatedUser.$relatedQuery('healthPension').insert({
                ...healthPension,
                user_personal_info_id: userPersonalInfoId
            }).onConflict('user_personal_info_id').merge();
        }

        if (paymentMethod) {
            await updatedUser.$relatedQuery('paymentMethod').insert({
                ...paymentMethod,
                user_personal_info_id: userPersonalInfoId
            }).onConflict('user_personal_info_id').merge();
        }

        return response.status(200).json({
            success: true,
            message: 'User updated successfully!',
            data: updatedUser
        });
    } catch (error) {
        return response.status(500).json({
            success: false,
            message: error.message
        });
    }
};

/**
 * Controller function to handle soft deleting a user personal info record.
 * 
 * @param {Object} request The request object from Express.
 * @param {Object} response The response object from Express.
 * @returns {Promise<void>} Promise indicating the completion of the function.
 */
const softDelete = async (request, response) => {
    const { id } = request.params;
    try {
        const deletedAt = new Date().toISOString().slice(0, 19).replace('T', ' ');
        const deletedUser = await UserPersonalInfo.bindKnex(request.db).query().patchAndFetchById(id, { deleted_at: deletedAt });

        if (!deletedUser) {
            return response.status(404).json({
                success: false,
                message: 'User not found!'
            });
        }

        return response.status(200).json({
            success: true,
            message: 'User deleted successfully!'
        });
    } catch (error) {
        return response.status(500).json({
            success: false,
            message: error.message
        });
    }
};

/**
 * GET /api/employees/:id/access
 * Returns the system user linked to this employee (user_personal_info_id), if any.
 */
const getAccess = async (req, res) => {
    const { id } = req.params;
    try {
        const user = await req.db('users')
            .leftJoin('user_has_roles', 'users.id', 'user_has_roles.users_id')
            .leftJoin('roles', 'user_has_roles.roles_id', 'roles.id')
            .where('users.user_personal_info_id', id)
            .select('users.id', 'users.email', 'roles.id as role_id', 'roles.name as role_name')
            .first();

        const roles = await req.db('roles').select('id', 'name').orderBy('id');

        return res.status(200).json({ success: true, data: { user: user || null, roles } });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * POST /api/employees/:id/access
 * Creates or updates the system user linked to this employee.
 * Body: { email, password, roleId }
 */
const saveAccess = async (req, res) => {
    const { id } = req.params;
    const { email, password, roleId } = req.body;
    const bcrypt = require('bcryptjs');

    if (!email) return res.status(400).json({ success: false, message: 'Email es requerido.' });

    const emailLower = email.toLowerCase();
    const now = new Date();

    try {
        // Check if already has a linked user
        const existing = await req.db('users').where({ user_personal_info_id: id }).first();

        if (existing) {
            // Update email and optionally password
            const patch = { email: emailLower, updated_at: now };
            if (password && password.length >= 6) {
                patch.password = await bcrypt.hash(password, 10);
            }
            await req.db('users').where({ id: existing.id }).update(patch);

            // Update role if provided
            if (roleId) {
                await req.db('user_has_roles').where({ users_id: existing.id }).delete();
                await req.db('user_has_roles').insert({ users_id: existing.id, roles_id: roleId, created_at: now, updated_at: now });
            }

            return res.status(200).json({ success: true, message: 'Acceso actualizado.' });
        }

        // Check email not taken by another user
        const emailTaken = await req.db('users').where({ email: emailLower }).first();
        if (emailTaken) return res.status(400).json({ success: false, message: 'El email ya está en uso.' });

        if (!password || password.length < 6) {
            return res.status(400).json({ success: false, message: 'La contraseña debe tener al menos 6 caracteres.' });
        }

        const hash = await bcrypt.hash(password, 10);
        const [userId] = await req.db('users').insert({
            status_user_id: 2,
            user_personal_info_id: id,
            email: emailLower,
            password: hash,
            created_at: now,
            updated_at: now,
        });

        if (roleId) {
            await req.db('user_has_roles').insert({ users_id: userId, roles_id: roleId, created_at: now, updated_at: now });
        }

        return res.status(200).json({ success: true, message: 'Acceso creado exitosamente.' });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

module.exports = {
    index,
    list,
    getUserById,
    create,
    update,
    softDelete,
    getAccess,
    saveAccess,
};
