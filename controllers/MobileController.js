
/**
 * Obtiene el perfil completo del empleado logueado.
 * Requiere que req.user.user_personal_info_id esté disponible desde el JWT.
 */
const getProfile = async (req, res) => {
    try {
        const employeeId = req.user?.user_personal_info_id;
        if (!employeeId) {
            return res.status(403).json({ success: false, message: 'No autorizado.' });
        }

        const employee = await req.db('user_personal_info')
            .where('id', employeeId)
            .whereNull('deleted_at')
            .first();

        if (!employee) {
            return res.status(404).json({ success: false, message: 'Empleado no encontrado.' });
        }

        const healthPension = await req.db('user_health_pension')
            .where('user_personal_info_id', employeeId)
            .first();

        const contract = await req.db('contracts_employees')
            .where('user_personal_info_id', employeeId)
            .whereNull('deleted_at')
            .where('status', 1)
            .orderBy('created_at', 'desc')
            .first();

        if (contract) {
            const [cargo, company] = await Promise.all([
                contract.cargo
                    ? req.db('sys_values_lists').where('id', contract.cargo).first()
                    : Promise.resolve(null),
                contract.sede
                    ? req.db('sys_companies').where('id', contract.sede).first()
                    : Promise.resolve(null),
            ]);
            contract.cargo_label = cargo?.name || null;
            contract.company     = company;
        }

        const [afpInstitution, saludInstitution] = await Promise.all([
            healthPension?.afp_box
                ? req.db('institutions').where('id', healthPension.afp_box).first()
                : Promise.resolve(null),
            healthPension?.isapre_health
                ? req.db('institutions').where('id', healthPension.isapre_health).first()
                : Promise.resolve(null),
        ]);

        return res.status(200).json({
            success: true,
            data: { ...employee, healthPension, contract, afpInstitution, saludInstitution },
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al obtener perfil.', error: error.message });
    }
};

/**
 * Lista las liquidaciones del empleado logueado.
 */
const getLiquidations = async (req, res) => {
    try {
        const employeeId = req.user?.user_personal_info_id;
        if (!employeeId) return res.status(403).json({ success: false, message: 'No autorizado.' });

        const { limit } = req.query;

        let query = req.db('monthly_payrolls')
            .where('employee_id', employeeId)
            .whereIn('status', ['approved', 'paid'])
            .orderBy('year', 'desc')
            .orderBy('month', 'desc');

        if (limit) query = query.limit(parseInt(limit));

        const records = await query;

        const enriched = records.map(r => ({
            ...r,
            employee: r.employee_data ? JSON.parse(r.employee_data) : null,
        }));

        return res.status(200).json({ success: true, data: enriched });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error.', error: error.message });
    }
};

/**
 * Detalle de una liquidación (solo si pertenece al empleado logueado).
 */
const getLiquidationById = async (req, res) => {
    try {
        const employeeId = req.user?.user_personal_info_id;
        const { id }     = req.params;

        const record = await req.db('monthly_payrolls').where('id', id).first();

        if (!record) return res.status(404).json({ success: false, message: 'Liquidación no encontrada.' });
        if (parseInt(record.employee_id) !== parseInt(employeeId)) {
            return res.status(403).json({ success: false, message: 'No autorizado.' });
        }

        return res.status(200).json({
            success: true,
            data: {
                ...record,
                employee:           record.employee_data       ? JSON.parse(record.employee_data)       : null,
                payrollTemplates:   record.payroll_template    ? JSON.parse(record.payroll_template)    : [],
                economicVariables:  record.economic_variables  ? JSON.parse(record.economic_variables)  : null,
                calculationDetails: record.calculation_details ? JSON.parse(record.calculation_details) : null,
            },
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error.', error: error.message });
    }
};

/**
 * Saldo de vacaciones del empleado logueado.
 */
const getVacacionesSaldo = async (req, res) => {
    try {
        const employeeId = req.user?.user_personal_info_id;
        if (!employeeId) return res.status(403).json({ success: false, message: 'No autorizado.' });

        const saldo = await req.db('user_vacaciones_saldo')
            .where('user_personal_info_id', employeeId)
            .whereNull('deleted_at')
            .first();

        return res.status(200).json({ success: true, data: saldo || { dias_disponibles: 0, dias_acumulados: 0, dias_tomados: 0 } });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error.', error: error.message });
    }
};

/**
 * Historial de solicitudes de vacaciones del empleado logueado.
 */
const getVacaciones = async (req, res) => {
    try {
        const employeeId = req.user?.user_personal_info_id;
        if (!employeeId) return res.status(403).json({ success: false, message: 'No autorizado.' });

        const data = await req.db('user_vacaciones_solicitudes')
            .where('user_personal_info_id', employeeId)
            .whereNull('deleted_at')
            .orderBy('created_at', 'desc');

        return res.status(200).json({ success: true, data });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error.', error: error.message });
    }
};

/**
 * Crear solicitud de vacaciones.
 */
const createVacacion = async (req, res) => {
    try {
        const employeeId = req.user?.user_personal_info_id;
        if (!employeeId) return res.status(403).json({ success: false, message: 'No autorizado.' });

        const { fecha_inicio, fecha_fin, observacion } = req.body;
        if (!fecha_inicio || !fecha_fin) {
            return res.status(400).json({ success: false, message: 'fecha_inicio y fecha_fin son requeridos.' });
        }

        // Calcular días hábiles (lunes a viernes)
        let dias_habiles = 0;
        const start = new Date(fecha_inicio);
        const end   = new Date(fecha_fin);
        for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
            if (d.getDay() !== 0 && d.getDay() !== 6) dias_habiles++;
        }

        const [id] = await req.db('user_vacaciones_solicitudes').insert({
            user_personal_info_id: employeeId,
            fecha_inicio, fecha_fin,
            dias_habiles,
            dias_corridos: Math.round((end - start) / (1000 * 60 * 60 * 24)) + 1,
            observacion: observacion || null,
            status: 'pendiente',
            created_at: new Date(),
            updated_at: new Date(),
        });

        return res.status(201).json({ success: true, message: 'Solicitud creada.', data: { id } });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error.', error: error.message });
    }
};

/**
 * Historial de licencias del empleado logueado.
 */
const getLicencias = async (req, res) => {
    try {
        const employeeId = req.user?.user_personal_info_id;
        if (!employeeId) return res.status(403).json({ success: false, message: 'No autorizado.' });

        const data = await req.db('user_licencias_medicas')
            .where('user_personal_info_id', employeeId)
            .whereNull('deleted_at')
            .orderBy('created_at', 'desc');

        return res.status(200).json({ success: true, data });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error.', error: error.message });
    }
};

/**
 * Crear licencia médica.
 */
const createLicencia = async (req, res) => {
    try {
        const employeeId = req.user?.user_personal_info_id;
        if (!employeeId) return res.status(403).json({ success: false, message: 'No autorizado.' });

        const { tipo_licencia, fecha_inicio, fecha_fin, folio, diagnostico, medico } = req.body;
        if (!fecha_inicio || !fecha_fin) {
            return res.status(400).json({ success: false, message: 'fecha_inicio y fecha_fin son requeridos.' });
        }

        const start = new Date(fecha_inicio);
        const end   = new Date(fecha_fin);
        const dias_totales = Math.round((end - start) / (1000 * 60 * 60 * 24)) + 1;

        const [id] = await req.db('user_licencias_medicas').insert({
            user_personal_info_id: employeeId,
            tipo_licencia: tipo_licencia || 1,
            fecha_inicio, fecha_fin,
            dias_totales,
            folio:           folio      || null,
            diagnostico:     diagnostico || null,
            medico:          medico      || null,
            entidad_pagadora: 'isapre',
            status:          'pendiente',
            created_at:      new Date(),
            updated_at:      new Date(),
        });

        return res.status(201).json({ success: true, message: 'Licencia registrada.', data: { id } });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error.', error: error.message });
    }
};

/**
 * Préstamos del empleado logueado.
 */
const getPrestamos = async (req, res) => {
    try {
        const employeeId = req.user?.user_personal_info_id;
        if (!employeeId) return res.status(403).json({ success: false, message: 'No autorizado.' });

        const data = await req.db('user_prestamos')
            .where('user_personal_info_id', employeeId)
            .whereNull('deleted_at')
            .orderBy('created_at', 'desc');

        return res.status(200).json({ success: true, data });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error.', error: error.message });
    }
};

/**
 * Solicitar préstamo.
 */
const createPrestamo = async (req, res) => {
    try {
        const employeeId = req.user?.user_personal_info_id;
        if (!employeeId) return res.status(403).json({ success: false, message: 'No autorizado.' });

        const { monto, cuotas_total, motivo } = req.body;
        if (!monto || !cuotas_total) {
            return res.status(400).json({ success: false, message: 'monto y cuotas_total son requeridos.' });
        }

        const cuota_mensual = Math.round(parseInt(monto) / parseInt(cuotas_total));

        const [id] = await req.db('user_prestamos').insert({
            user_personal_info_id: employeeId,
            monto_total:     parseInt(monto),
            cuotas_total:    parseInt(cuotas_total),
            cuota_mensual,
            cuotas_pagadas:  0,
            saldo_pendiente: parseInt(monto),
            motivo:          motivo || null,
            status:          'pendiente',
            created_at:      new Date(),
            updated_at:      new Date(),
        });

        return res.status(201).json({ success: true, message: 'Solicitud enviada.', data: { id, cuota_mensual } });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error.', error: error.message });
    }
};

module.exports = {
    getProfile, getLiquidations, getLiquidationById,
    getVacacionesSaldo, getVacaciones, createVacacion,
    getLicencias, createLicencia,
    getPrestamos, createPrestamo,
};
