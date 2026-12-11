/**
 * Módulo: Horas Extra / Sobresueldo
 * Art. 30 Código del Trabajo Chile.
 * Valor hora = sueldo_base / (horas_semanales * 4.33)
 * Tasa mínima legal: 1.5x (50% recargo)
 */

const { asegurarAbierto, responderSiCerrado } = require('../utils/periodoCerrado');
const n = v => parseFloat(v) || 0;

/**
 * Calcula el valor hora y monto de horas extra.
 * horas_semanales viene del contrato (campo horas_semanales).
 */
const calcularMonto = (sueldoBase, horasSemanales, horas, tasa) => {
    const hs    = n(horasSemanales) || 45; // default 45 hrs semanales
    const vh    = Math.round(n(sueldoBase) / (hs * 4.33));
    const monto = Math.round(vh * n(horas) * n(tasa));
    return { valorHora: vh, monto };
};

// ─── CRUD ────────────────────────────────────────────────────────────────────

/**
 * GET /api/horas-extra?year=&month=&employeeId=&status=
 */
const index = async (req, res) => {
    try {
        const { year, month, employeeId, status } = req.query;

        let query = req.db('user_horas_extra').whereNull('deleted_at').orderBy('created_at', 'desc');

        if (year && month) query = query.where({ year, month });
        if (employeeId)    query = query.where('user_personal_info_id', employeeId);
        if (status)        query = query.where('status', status);

        const rows = await query;

        const enriched = await Promise.all(rows.map(async r => {
            const emp = await req.db('user_personal_info').where('id', r.user_personal_info_id).first();
            return {
                ...r,
                empleado: emp
                    ? { id: emp.id, name: emp.name, lastname: emp.lastname, document_number: emp.document_number }
                    : null,
            };
        }));

        return res.status(200).json({ success: true, data: enriched });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: 'Error al listar horas extra.', error: error.message });
    }
};

/**
 * GET /api/horas-extra/:id
 */
const show = async (req, res) => {
    try {
        const row = await req.db('user_horas_extra').where('id', req.params.id).whereNull('deleted_at').first();
        if (!row) return res.status(404).json({ success: false, message: 'Registro no encontrado.' });

        const emp = await req.db('user_personal_info').where('id', row.user_personal_info_id).first();
        return res.status(200).json({
            success: true,
            data: {
                ...row,
                empleado: emp ? { id: emp.id, name: emp.name, lastname: emp.lastname } : null,
            }
        });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: 'Error.', error: error.message });
    }
};

/**
 * POST /api/horas-extra
 */
const create = async (req, res) => {
    try {
        const { user_personal_info_id, contract_id, year, month, horas, tasa = 1.5, concepto } = req.body;

        if (!user_personal_info_id || !year || !month || !horas) {
            return res.status(400).json({ success: false, message: 'empleado, year, month y horas son requeridos.' });
        }

        await asegurarAbierto(req.db, year, month);

        if (n(horas) <= 0) {
            return res.status(400).json({ success: false, message: 'Las horas deben ser mayor a 0.' });
        }

        if (n(tasa) < 1.5) {
            return res.status(400).json({ success: false, message: 'La tasa mínima legal es 1.5 (50% de recargo).' });
        }

        // Obtener sueldo base y horas semanales del contrato activo
        const contract = contract_id
            ? await req.db('contracts_employees').where('id', contract_id).first()
            : await req.db('contracts_employees')
                .where({ user_personal_info_id, status: 1 })
                .whereNull('deleted_at')
                .orderBy('created_at', 'desc')
                .first();

        const sueldoBase     = n(contract?.sueldo_base);
        const horasSemanales = n(contract?.horas_semanales) || 45;
        const { valorHora, monto } = calcularMonto(sueldoBase, horasSemanales, horas, tasa);

        const [id] = await req.db('user_horas_extra').insert({
            user_personal_info_id,
            contract_id: contract?.id || null,
            year:        parseInt(year),
            month:       parseInt(month),
            horas:       n(horas),
            valor_hora:  valorHora,
            tasa:        n(tasa),
            monto,
            concepto:    concepto || null,
            status:      'pendiente',
            created_by:  req.user?.id || null,
        });

        const created = await req.db('user_horas_extra').where('id', id).first();
        return res.status(201).json({ success: true, message: 'Horas extra registradas.', data: created });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: 'Error al registrar.', error: error.message });
    }
};

/**
 * PUT /api/horas-extra/:id (solo pendientes)
 */
const update = async (req, res) => {
    try {
        const row = await req.db('user_horas_extra').where('id', req.params.id).whereNull('deleted_at').first();
        if (!row) return res.status(404).json({ success: false, message: 'Registro no encontrado.' });
        await asegurarAbierto(req.db, row.year, row.month);
        if (row.status !== 'pendiente') {
            return res.status(400).json({ success: false, message: 'Solo se pueden editar registros pendientes.' });
        }

        const { horas, tasa, concepto } = req.body;
        const h = n(horas) || n(row.horas);
        const t = n(tasa)  || n(row.tasa);

        if (t < 1.5) {
            return res.status(400).json({ success: false, message: 'La tasa mínima legal es 1.5.' });
        }

        const contract = row.contract_id
            ? await req.db('contracts_employees').where('id', row.contract_id).first()
            : null;

        const sueldoBase     = n(contract?.sueldo_base);
        const horasSemanales = n(contract?.horas_semanales) || 45;
        const { valorHora, monto } = calcularMonto(sueldoBase, horasSemanales, h, t);

        await req.db('user_horas_extra').where('id', req.params.id).update({
            horas: h, tasa: t, valor_hora: valorHora, monto,
            concepto: concepto ?? row.concepto,
            updated_at: new Date(),
        });

        const updated = await req.db('user_horas_extra').where('id', req.params.id).first();
        return res.status(200).json({ success: true, message: 'Actualizado.', data: updated });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: 'Error.', error: error.message });
    }
};

/**
 * PATCH /api/horas-extra/:id/status  { status: 'aprobado'|'rechazado' }
 */
const changeStatus = async (req, res) => {
    try {
        const { status } = req.body;
        if (!['aprobado', 'rechazado'].includes(status)) {
            return res.status(400).json({ success: false, message: 'Estado inválido.' });
        }

        const row = await req.db('user_horas_extra').where('id', req.params.id).whereNull('deleted_at').first();
        if (!row) return res.status(404).json({ success: false, message: 'Registro no encontrado.' });
        await asegurarAbierto(req.db, row.year, row.month);

        await req.db('user_horas_extra').where('id', req.params.id).update({ status, updated_at: new Date() });
        return res.status(200).json({ success: true, message: `Horas extra ${status}.` });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: 'Error.', error: error.message });
    }
};

/**
 * DELETE /api/horas-extra/:id (soft delete, solo pendientes)
 */
const destroy = async (req, res) => {
    try {
        const row = await req.db('user_horas_extra').where('id', req.params.id).whereNull('deleted_at').first();
        if (!row) return res.status(404).json({ success: false, message: 'Registro no encontrado.' });
        await asegurarAbierto(req.db, row.year, row.month);
        if (row.status !== 'pendiente') {
            return res.status(400).json({ success: false, message: 'Solo se pueden eliminar registros pendientes.' });
        }

        await req.db('user_horas_extra').where('id', req.params.id).update({ deleted_at: new Date() });
        return res.status(200).json({ success: true, message: 'Eliminado.' });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: 'Error.', error: error.message });
    }
};

/**
 * GET /api/horas-extra/employee/:employeeId
 */
const byEmployee = async (req, res) => {
    try {
        const rows = await req.db('user_horas_extra')
            .where('user_personal_info_id', req.params.employeeId)
            .whereNull('deleted_at')
            .orderBy([{ column: 'year', order: 'desc' }, { column: 'month', order: 'desc' }]);

        return res.status(200).json({ success: true, data: rows });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: 'Error.', error: error.message });
    }
};

/**
 * GET /api/horas-extra/total/:employeeId?year=&month=
 * Total aprobado para un empleado en un período (usado por LiquidationController).
 */
const totalAprobado = async (req, res) => {
    try {
        const { year, month } = req.query;
        if (!year || !month) {
            return res.status(400).json({ success: false, message: 'year y month requeridos.' });
        }

        const rows = await req.db('user_horas_extra')
            .where({ user_personal_info_id: req.params.employeeId, year, month, status: 'aprobado' })
            .whereNull('deleted_at');

        const totalHoras = rows.reduce((s, r) => s + n(r.horas), 0);
        const totalMonto = rows.reduce((s, r) => s + n(r.monto), 0);

        return res.status(200).json({ success: true, data: { totalHoras, totalMonto, registros: rows } });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: 'Error.', error: error.message });
    }
};

/**
 * GET /api/horas-extra/preview?userId=&horas=&tasa=
 * Calcula el monto estimado sin guardar.
 */
const preview = async (req, res) => {
    try {
        const { userId, horas, tasa = 1.5 } = req.query;
        if (!userId || !horas) {
            return res.status(400).json({ success: false, message: 'userId y horas requeridos.' });
        }

        const contract = await req.db('contracts_employees')
            .where({ user_personal_info_id: userId, status: 1 })
            .whereNull('deleted_at')
            .orderBy('created_at', 'desc')
            .first();

        if (!contract) {
            return res.status(200).json({ success: true, data: { valorHora: 0, monto: 0, sueldoBase: 0 } });
        }

        const { valorHora, monto } = calcularMonto(contract.sueldo_base, contract.horas_semanales, horas, tasa);
        return res.status(200).json({
            success: true,
            data: { valorHora, monto, sueldoBase: contract.sueldo_base, horasSemanales: contract.horas_semanales }
        });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: 'Error.', error: error.message });
    }
};

module.exports = { index, show, create, update, changeStatus, destroy, byEmployee, totalAprobado, preview };
