const { asegurarAbierto, responderSiCerrado } = require('../utils/periodoCerrado');
/**
 * Control de Asistencia — Opción A
 * Registra ausencias y atrasos por empleado/mes.
 * Los descuentos se aplican en la liquidación.
 */

const index = async (req, res) => {
    try {
        const { year, month } = req.query;
        if (!year || !month) {
            return res.status(400).json({ success: false, message: 'year y month son requeridos.' });
        }

        const rows = await req.db('user_asistencia as ua')
            .join('user_personal_info as upi', 'upi.id', 'ua.user_personal_info_id')
            .where('ua.year', parseInt(year))
            .where('ua.month', parseInt(month))
            .whereNull('ua.deleted_at')
            .select(
                'ua.*',
                'upi.name', 'upi.lastname', 'upi.document_number'
            )
            .orderBy('upi.lastname', 'asc');

        const data = rows.map(r => ({
            ...r,
            empleado: { name: r.name, lastname: r.lastname, document_number: r.document_number },
        }));

        return res.status(200).json({ success: true, data });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: 'Error al listar asistencia.', error: error.message });
    }
};

const byEmployee = async (req, res) => {
    try {
        const { employeeId } = req.params;
        const rows = await req.db('user_asistencia')
            .where('user_personal_info_id', parseInt(employeeId))
            .whereNull('deleted_at')
            .orderBy([{ column: 'year', order: 'desc' }, { column: 'month', order: 'desc' }]);
        return res.status(200).json({ success: true, data: rows });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: 'Error.', error: error.message });
    }
};

const create = async (req, res) => {
    try {
        const { user_personal_info_id, year, month, tipo, dias, minutos_atraso, motivo, con_justificacion } = req.body;

        if (!user_personal_info_id || !year || !month || !tipo) {
            return res.status(400).json({ success: false, message: 'Empleado, año, mes y tipo son requeridos.' });
        }

        await asegurarAbierto(req.db, year, month);
        if (tipo === 'ausencia' && (!dias || parseFloat(dias) <= 0)) {
            return res.status(400).json({ success: false, message: 'Debe indicar los días de ausencia.' });
        }
        if (tipo === 'atraso' && (!minutos_atraso || parseInt(minutos_atraso) <= 0)) {
            return res.status(400).json({ success: false, message: 'Debe indicar los minutos de atraso.' });
        }

        const [id] = await req.db('user_asistencia').insert({
            user_personal_info_id: parseInt(user_personal_info_id),
            year:               parseInt(year),
            month:              parseInt(month),
            tipo,
            dias:               tipo === 'ausencia' ? parseFloat(dias) : 0,
            minutos_atraso:     tipo === 'atraso'   ? parseInt(minutos_atraso) : 0,
            motivo:             motivo || null,
            con_justificacion:  con_justificacion ? 1 : 0,
            created_by:         req.user?.id || null,
        });

        const record = await req.db('user_asistencia').where('id', id).first();
        return res.status(201).json({ success: true, message: 'Registro creado.', data: record });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: 'Error al crear registro.', error: error.message });
    }
};

const update = async (req, res) => {
    try {
        const { id } = req.params;
        const { tipo, dias, minutos_atraso, motivo, con_justificacion } = req.body;

        const existing = await req.db('user_asistencia').where('id', id).whereNull('deleted_at').first();
        if (!existing) return res.status(404).json({ success: false, message: 'Registro no encontrado.' });
        await asegurarAbierto(req.db, existing.year, existing.month);

        await req.db('user_asistencia').where('id', id).update({
            tipo,
            dias:             tipo === 'ausencia' ? parseFloat(dias || 0) : 0,
            minutos_atraso:   tipo === 'atraso'   ? parseInt(minutos_atraso || 0) : 0,
            motivo:           motivo || null,
            con_justificacion: con_justificacion ? 1 : 0,
            updated_at:       new Date(),
        });

        const record = await req.db('user_asistencia').where('id', id).first();
        return res.status(200).json({ success: true, message: 'Actualizado.', data: record });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: 'Error al actualizar.', error: error.message });
    }
};

const destroy = async (req, res) => {
    try {
        const { id } = req.params;
        const existing = await req.db('user_asistencia').where('id', id).whereNull('deleted_at').first();
        if (!existing) return res.status(404).json({ success: false, message: 'Registro no encontrado.' });
        await asegurarAbierto(req.db, existing.year, existing.month);

        await req.db('user_asistencia').where('id', id).update({ deleted_at: new Date() });
        return res.status(200).json({ success: true, message: 'Eliminado.' });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: 'Error al eliminar.', error: error.message });
    }
};

// Resumen para liquidación: días de ausencia sin justificación del período
const resumenPeriodo = async (req, res) => {
    try {
        const { employeeId } = req.params;
        const { year, month } = req.query;

        const rows = await req.db('user_asistencia')
            .where('user_personal_info_id', parseInt(employeeId))
            .where('year',  parseInt(year))
            .where('month', parseInt(month))
            .where('con_justificacion', 0)
            .whereNull('deleted_at');

        const diasAusencia   = rows.filter(r => r.tipo === 'ausencia').reduce((s, r) => s + parseFloat(r.dias || 0), 0);
        const minutosAtraso  = rows.filter(r => r.tipo === 'atraso').reduce((s, r) => s + parseInt(r.minutos_atraso || 0), 0);

        return res.status(200).json({ success: true, data: { diasAusencia, minutosAtraso } });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: 'Error.', error: error.message });
    }
};

module.exports = { index, byEmployee, create, update, destroy, resumenPeriodo };
