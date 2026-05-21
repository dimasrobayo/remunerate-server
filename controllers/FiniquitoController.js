const { calcularFiniquito } = require('../utils/finiquitoEngine');

/**
 * POST /api/user_finiquitos/calculate
 * Calcula el finiquito sin guardar (preview).
 */
const calculate = async (req, res) => {
    try {
        const { fechaInicio, fechaTermino, causal, ultimaRemuneracion, sueldoBase, ufValue, otrosHaberes } = req.body;

        if (!fechaInicio || !fechaTermino || !causal || !ultimaRemuneracion || !ufValue) {
            return res.status(400).json({ success: false, message: 'Faltan parámetros requeridos.' });
        }

        const resultado = calcularFiniquito({
            fechaInicio,
            fechaTermino,
            causal,
            ultimaRemuneracion: Number(ultimaRemuneracion),
            sueldoBase:         Number(sueldoBase || 0),
            ufValue:            Number(ufValue),
            otrosHaberes:       Number(otrosHaberes || 0),
        });

        return res.status(200).json({ success: true, data: resultado });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * POST /api/user_finiquitos
 * Guarda un finiquito calculado.
 */
const create = async (req, res) => {
    try {
        const {
            userPersonalInfoId, contractId,
            fechaInicio, fechaTermino, causal, descripcionCausal,
            ultimaRemuneracion, sueldoBase, ufValue, otrosHaberes,
            notes,
        } = req.body;

        if (!userPersonalInfoId || !contractId || !fechaInicio || !fechaTermino || !causal || !ultimaRemuneracion || !ufValue) {
            return res.status(400).json({ success: false, message: 'Faltan parámetros requeridos.' });
        }

        const calc = calcularFiniquito({
            fechaInicio,
            fechaTermino,
            causal,
            ultimaRemuneracion: Number(ultimaRemuneracion),
            sueldoBase:         Number(sueldoBase || 0),
            ufValue:            Number(ufValue),
            otrosHaberes:       Number(otrosHaberes || 0),
        });

        const [id] = await req.db('user_finiquitos').insert({
            user_personal_info_id:  userPersonalInfoId,
            contract_id:            contractId,
            fecha_termino:          fechaTermino,
            causal,
            descripcion_causal:     descripcionCausal || null,
            sueldo_base:            Number(sueldoBase || 0),
            ultima_remuneracion:    Number(ultimaRemuneracion),
            anios_servicio:         calc.anios,
            meses_servicio:         calc.meses,
            dias_servicio:          calc.dias,
            indem_anios_servicio:   calc.indemAniosServicio,
            indem_aviso_previo:     calc.indemAvisoPrevio,
            feriado_proporcional:   calc.feriadoProporcional,
            otros_haberes:          calc.otrosHaberes,
            total_finiquito:        calc.totalFiniquito,
            uf_value:               Number(ufValue),
            status:                 'draft',
            notes:                  notes || null,
        });

        const finiquito = await req.db('user_finiquitos').where('id', id).first();
        return res.status(201).json({ success: true, data: finiquito });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * GET /api/user_finiquitos
 * Lista todos los user_finiquitos (con datos del empleado).
 */
const index = async (req, res) => {
    try {
        const user_finiquitos = await req.db('user_finiquitos')
            .join('user_personal_info', 'user_finiquitos.user_personal_info_id', 'user_personal_info.id')
            .leftJoin('contracts_employees', 'user_finiquitos.contract_id', 'contracts_employees.id')
            .whereNull('user_finiquitos.deleted_at')
            .select(
                'user_finiquitos.*',
                req.db.raw("CONCAT(user_personal_info.name, ' ', user_personal_info.lastname) as empleado_nombre"),
                'user_personal_info.document_number',
            )
            .orderBy('user_finiquitos.created_at', 'desc');

        return res.status(200).json({ success: true, data: user_finiquitos });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * GET /api/user_finiquitos/:id
 */
const getById = async (req, res) => {
    try {
        const finiquito = await req.db('user_finiquitos')
            .join('user_personal_info', 'user_finiquitos.user_personal_info_id', 'user_personal_info.id')
            .leftJoin('contracts_employees', 'user_finiquitos.contract_id', 'contracts_employees.id')
            .where('user_finiquitos.id', req.params.id)
            .whereNull('user_finiquitos.deleted_at')
            .select(
                'user_finiquitos.*',
                req.db.raw("CONCAT(user_personal_info.name, ' ', user_personal_info.lastname) as empleado_nombre"),
                'user_personal_info.document_number',
            )
            .first();

        if (!finiquito) return res.status(404).json({ success: false, message: 'Finiquito no encontrado.' });
        return res.status(200).json({ success: true, data: finiquito });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * GET /api/user_finiquitos/employee/:employeeId
 * Finiquitos de un empleado específico.
 */
const getByEmployee = async (req, res) => {
    try {
        const user_finiquitos = await req.db('user_finiquitos')
            .where('user_personal_info_id', req.params.employeeId)
            .whereNull('deleted_at')
            .orderBy('created_at', 'desc');

        return res.status(200).json({ success: true, data: user_finiquitos });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * PUT /api/finiquitos/:id
 * Recalcula y actualiza un finiquito en estado draft.
 */
const update = async (req, res) => {
    try {
        const existing = await req.db('user_finiquitos').where('id', req.params.id).whereNull('deleted_at').first();
        if (!existing) return res.status(404).json({ success: false, message: 'Finiquito no encontrado.' });
        if (existing.status === 'signed') return res.status(400).json({ success: false, message: 'No se puede editar un finiquito firmado.' });

        const { fechaInicio, fechaTermino, causal, descripcionCausal, ultimaRemuneracion, sueldoBase, ufValue, otrosHaberes, notes } = req.body;

        const calc = calcularFiniquito({
            fechaInicio,
            fechaTermino,
            causal,
            ultimaRemuneracion: Number(ultimaRemuneracion),
            sueldoBase:         Number(sueldoBase || 0),
            ufValue:            Number(ufValue),
            otrosHaberes:       Number(otrosHaberes || 0),
        });

        await req.db('user_finiquitos').where('id', req.params.id).update({
            fecha_termino:        fechaTermino,
            causal,
            descripcion_causal:   descripcionCausal || null,
            sueldo_base:          Number(sueldoBase || 0),
            ultima_remuneracion:  Number(ultimaRemuneracion),
            anios_servicio:       calc.anios,
            meses_servicio:       calc.meses,
            dias_servicio:        calc.dias,
            indem_anios_servicio: calc.indemAniosServicio,
            indem_aviso_previo:   calc.indemAvisoPrevio,
            feriado_proporcional: calc.feriadoProporcional,
            otros_haberes:        calc.otrosHaberes,
            total_finiquito:      calc.totalFiniquito,
            uf_value:             Number(ufValue),
            notes:                notes || null,
            updated_at:           new Date(),
        });

        const updated = await req.db('user_finiquitos').where('id', req.params.id).first();
        return res.status(200).json({ success: true, data: updated });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * PATCH /api/user_finiquitos/:id/sign
 * Cambia estado a 'signed'.
 */
const sign = async (req, res) => {
    try {
        await req.db('user_finiquitos').where('id', req.params.id).update({ status: 'signed', updated_at: new Date() });
        return res.status(200).json({ success: true, message: 'Finiquito firmado.' });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * DELETE /api/user_finiquitos/:id
 * Soft delete.
 */
const softDelete = async (req, res) => {
    try {
        await req.db('user_finiquitos').where('id', req.params.id).update({ deleted_at: new Date() });
        return res.status(200).json({ success: true, message: 'Finiquito eliminado.' });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * GET /api/user_finiquitos/contracts/:employeeId
 * Contratos activos del empleado (versión ligera para el formulario).
 */
const getContractsByEmployee = async (req, res) => {
    try {
        const contracts = await req.db('contracts_employees')
            .where('user_personal_info_id', req.params.employeeId)
            .whereNull('deleted_at')
            .select('id', 'nombre_contrato', 'tipo_contrato', 'fecha_inicio', 'sueldo_base')
            .orderBy('fecha_inicio', 'desc');

        return res.status(200).json({ success: true, data: contracts });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * GET /api/finiquitos/:id/empresa
 * Retorna datos del empleador para la carta de aviso de despido.
 */
const getEmpresa = async (req, res) => {
    try {
        const finiquito = await req.db('user_finiquitos').where('id', req.params.id).whereNull('deleted_at').first();
        if (!finiquito) return res.status(404).json({ success: false, message: 'Finiquito no encontrado.' });

        const paymentMethod = await req.db('user_payment_method')
            .where('user_personal_info_id', finiquito.user_personal_info_id)
            .first();

        const empresa = paymentMethod?.sys_companies_id
            ? await req.db('sys_companies').where('id', paymentMethod.sys_companies_id).first()
            : null;

        return res.json({
            success: true,
            data: empresa ? {
                name:    empresa.business_name   || empresa.name || 'Sin información',
                rut:     empresa.national_identifier || '',
                address: empresa.address         || '',
            } : { name: 'Sin información', rut: '', address: '' },
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

module.exports = { calculate, create, update, index, getById, getByEmployee, getContractsByEmployee, sign, softDelete, getEmpresa };
