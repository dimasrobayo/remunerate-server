const { calcularSaldo, validarSolicitud } = require('../utils/vacacionesEngine');

/**
 * GET /api/vacaciones/saldo/:employeeId
 * Saldo actual del empleado (usa el contrato activo más reciente).
 */
const getSaldo = async (req, res) => {
    try {
        const { employeeId } = req.params;

        const contrato = await req.db('contracts_employees')
            .where('user_personal_info_id', employeeId)
            .whereNull('deleted_at')
            .orderBy('fecha_inicio', 'desc')
            .first();

        if (!contrato) return res.status(404).json({ success: false, message: 'Sin contrato activo.' });

        // Calcular saldo devengado a hoy
        const acumulado = calcularSaldo(contrato.fecha_inicio);

        // Upsert saldo en tabla
        const existing = await req.db('user_vacaciones_saldo')
            .where({ user_personal_info_id: employeeId, contract_id: contrato.id })
            .first();

        if (!existing) {
            await req.db('user_vacaciones_saldo').insert({
                user_personal_info_id: employeeId,
                contract_id:           contrato.id,
                dias_habiles_acumulados: acumulado,
                dias_tomados:          0,
            });
        } else {
            await req.db('user_vacaciones_saldo')
                .where({ user_personal_info_id: employeeId, contract_id: contrato.id })
                .update({ dias_habiles_acumulados: acumulado });
        }

        const saldo = await req.db('user_vacaciones_saldo')
            .where({ user_personal_info_id: employeeId, contract_id: contrato.id })
            .first();

        return res.status(200).json({ success: true, data: { ...saldo, contrato } });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * GET /api/vacaciones
 * Lista todas las solicitudes (admin).
 */
const index = async (req, res) => {
    try {
        const solicitudes = await req.db('user_vacaciones_solicitudes as s')
            .join('user_personal_info as p', 's.user_personal_info_id', 'p.id')
            .whereNull('s.deleted_at')
            .select(
                's.*',
                req.db.raw("CONCAT(p.name, ' ', p.lastname) as empleado_nombre"),
                'p.document_number',
            )
            .orderBy('s.created_at', 'desc');

        return res.status(200).json({ success: true, data: solicitudes });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * GET /api/vacaciones/employee/:employeeId
 * Solicitudes de un empleado específico.
 */
const getByEmployee = async (req, res) => {
    try {
        const solicitudes = await req.db('user_vacaciones_solicitudes')
            .where('user_personal_info_id', req.params.employeeId)
            .whereNull('deleted_at')
            .orderBy('created_at', 'desc');

        return res.status(200).json({ success: true, data: solicitudes });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * POST /api/vacaciones
 * Crear solicitud de vacaciones.
 */
const create = async (req, res) => {
    try {
        const { userPersonalInfoId, contractId, fechaInicio, fechaFin, motivo } = req.body;

        if (!userPersonalInfoId || !contractId || !fechaInicio || !fechaFin) {
            return res.status(400).json({ success: false, message: 'Faltan parámetros requeridos.' });
        }

        // Obtener saldo pendiente
        const saldo = await req.db('user_vacaciones_saldo')
            .where({ user_personal_info_id: userPersonalInfoId, contract_id: contractId })
            .first();

        const pendiente = saldo ? parseFloat(saldo.dias_pendientes) : 0;

        const { errors, diasHabiles: dias } = validarSolicitud(fechaInicio, fechaFin, pendiente);
        if (errors.length > 0) return res.status(400).json({ success: false, message: errors[0] });

        const [id] = await req.db('user_vacaciones_solicitudes').insert({
            user_personal_info_id: userPersonalInfoId,
            contract_id:           contractId,
            fecha_inicio:          fechaInicio,
            fecha_fin:             fechaFin,
            dias_habiles:          dias,
            motivo:                motivo || null,
            status:                'pendiente',
        });

        const solicitud = await req.db('user_vacaciones_solicitudes').where('id', id).first();
        return res.status(201).json({ success: true, data: solicitud });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * PATCH /api/vacaciones/:id/aprobar
 * Aprobar solicitud — descuenta del saldo.
 */
const aprobar = async (req, res) => {
    console.log('aprobar called, id:', req.params.id, 'user:', req.user?.id);
    try {
        const solicitud = await req.db('user_vacaciones_solicitudes')
            .where('id', req.params.id).whereNull('deleted_at').first();

        if (!solicitud) return res.status(404).json({ success: false, message: 'Solicitud no encontrada.' });
        if (solicitud.status !== 'pendiente') return res.status(400).json({ success: false, message: 'Solo se pueden aprobar solicitudes pendientes.' });

        // Verificar saldo al momento de aprobar — inicializar si no existe
        let saldo = await req.db('user_vacaciones_saldo')
            .where({ user_personal_info_id: solicitud.user_personal_info_id, contract_id: solicitud.contract_id })
            .first();

        if (!saldo) {
            const contrato = await req.db('contracts_employees').where('id', solicitud.contract_id).first();
            const acumulado = contrato ? calcularSaldo(contrato.fecha_inicio) : 0;
            await req.db('user_vacaciones_saldo').insert({
                user_personal_info_id: solicitud.user_personal_info_id,
                contract_id:           solicitud.contract_id,
                dias_habiles_acumulados: acumulado,
                dias_tomados:          0,
            });
            saldo = await req.db('user_vacaciones_saldo')
                .where({ user_personal_info_id: solicitud.user_personal_info_id, contract_id: solicitud.contract_id })
                .first();
        }

        const pendiente = saldo ? parseFloat(saldo.dias_pendientes) : 0;
        if (solicitud.dias_habiles > pendiente) {
            return res.status(400).json({ success: false, message: `Saldo insuficiente. Disponible: ${pendiente.toFixed(1)} días, solicitados: ${solicitud.dias_habiles}.` });
        }

        await req.db('user_vacaciones_solicitudes').where('id', req.params.id).update({
            status:       'aprobada',
            aprobado_por: req.user?.id || null,
            updated_at:   new Date(),
        });

        // Descontar del saldo
        await req.db('user_vacaciones_saldo')
            .where({ user_personal_info_id: solicitud.user_personal_info_id, contract_id: solicitud.contract_id })
            .increment('dias_tomados', solicitud.dias_habiles);

        return res.status(200).json({ success: true, message: 'Solicitud aprobada.' });
    } catch (error) {
        console.error('VacacionesController.aprobar error:', error.message);
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * PATCH /api/vacaciones/:id/rechazar
 * Rechazar solicitud.
 */
const rechazar = async (req, res) => {
    try {
        const { notaRechazo } = req.body;

        const solicitud = await req.db('user_vacaciones_solicitudes')
            .where('id', req.params.id).whereNull('deleted_at').first();

        if (!solicitud) return res.status(404).json({ success: false, message: 'Solicitud no encontrada.' });
        if (solicitud.status !== 'pendiente') return res.status(400).json({ success: false, message: 'Solo se pueden rechazar solicitudes pendientes.' });

        await req.db('user_vacaciones_solicitudes').where('id', req.params.id).update({
            status:       'rechazada',
            aprobado_por: req.user?.id || null,
            nota_rechazo: notaRechazo || null,
            updated_at:   new Date(),
        });

        return res.status(200).json({ success: true, message: 'Solicitud rechazada.' });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * DELETE /api/vacaciones/:id
 * Soft delete (solo solicitudes pendientes).
 */
const softDelete = async (req, res) => {
    try {
        const solicitud = await req.db('user_vacaciones_solicitudes')
            .where('id', req.params.id).whereNull('deleted_at').first();

        if (!solicitud) return res.status(404).json({ success: false, message: 'Solicitud no encontrada.' });
        if (solicitud.status === 'aprobada') return res.status(400).json({ success: false, message: 'No se puede eliminar una solicitud aprobada.' });

        await req.db('user_vacaciones_solicitudes').where('id', req.params.id).update({ deleted_at: new Date() });
        return res.status(200).json({ success: true, message: 'Solicitud eliminada.' });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

module.exports = { getSaldo, index, getByEmployee, create, aprobar, rechazar, softDelete };
