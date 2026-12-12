/**
 * Módulo: Licencias Médicas
 * Tipos 1-11 según normativa COMPIN Chile.
 * El subsidio se calcula como promedio de los últimos 3 meses de remuneración imponible.
 */

const { diasCarencia } = require('../utils/licencias');

const TIPOS_LICENCIA = {
    1:  'Enfermedad o accidente común',
    2:  'Prórroga licencia tipo 1',
    3:  'Medicina preventiva',
    4:  'Licencia maternal (pre/post natal)',
    5:  'Enfermedad grave hijo menor de 1 año',
    6:  'Accidente del trabajo o del trayecto',
    7:  'Enfermedad profesional',
    8:  'Patología del embarazo',
    10: 'Enfermedad o accidente común (independiente)',
    11: 'Prórroga licencia tipo 10',
};

const n = v => parseFloat(v) || 0;

/**
 * Calcula el subsidio diario usando el promedio de los últimos 3 meses de
 * remuneración imponible del empleado (monthly_payrolls).
 * Retorna 0 si no hay historial suficiente.
 */
const calcularSubsidio = async (db, userId, fechaInicio) => {
    const d = new Date(fechaInicio);

    // Últimos 3 períodos anteriores a la fecha de inicio
    const periodos = [];
    for (let i = 1; i <= 3; i++) {
        const p = new Date(d.getFullYear(), d.getMonth() - i, 1);
        periodos.push({ year: p.getFullYear(), month: p.getMonth() + 1 });
    }

    let totalImponible = 0;
    let mesesConDatos  = 0;

    for (const { year, month } of periodos) {
        const row = await db('monthly_payrolls')
            .where({ employee_id: userId, year, month })
            .whereIn('status', ['approved', 'paid'])
            .first();

        if (row) {
            totalImponible += n(row.total_haberes_imponibles) || n(row.total_haberes);
            mesesConDatos++;
        }
    }

    if (mesesConDatos === 0) return { remuneracionPromedio: 0, subsidioDiario: 0 };

    const remuneracionPromedio = Math.round(totalImponible / mesesConDatos);
    const subsidioDiario       = Math.round(remuneracionPromedio / 30);

    return { remuneracionPromedio, subsidioDiario };
};

/**
 * Cuenta días corridos entre dos fechas (inclusivo).
 */
const calcularDias = (fechaInicio, fechaFin) => {
    const inicio = new Date(fechaInicio);
    const fin    = new Date(fechaFin);
    const diff   = fin - inicio;
    if (diff < 0) return 0;
    return Math.round(diff / (1000 * 60 * 60 * 24)) + 1;
};

// ─── CRUD ───────────────────────────────────────────────────────────────────

/**
 * GET /api/licencias?year=&month=&employeeId=
 * Lista licencias. Admite filtros opcionales.
 */
const index = async (req, res) => {
    try {
        const { year, month, employeeId, status } = req.query;

        let query = req.db('user_licencias_medicas').whereNull('deleted_at').orderBy('fecha_inicio', 'desc');

        if (year && month) {
            query = query.whereRaw('YEAR(fecha_inicio) = ? AND MONTH(fecha_inicio) = ?', [year, month]);
        }
        if (employeeId) query = query.where('user_personal_info_id', employeeId);
        if (status)     query = query.where('status', status);

        const licencias = await query;

        // Enriquecer con datos del empleado
        const enriched = await Promise.all(licencias.map(async l => {
            const emp = await req.db('user_personal_info').where('id', l.user_personal_info_id).first();
            return {
                ...l,
                tipo_licencia_label: TIPOS_LICENCIA[l.tipo_licencia] || `Tipo ${l.tipo_licencia}`,
                empleado: emp ? { id: emp.id, name: emp.name, lastname: emp.lastname, document_number: emp.document_number } : null,
            };
        }));

        return res.status(200).json({ success: true, data: enriched });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al listar licencias.', error: error.message });
    }
};

/**
 * GET /api/licencias/:id
 */
const show = async (req, res) => {
    try {
        const licencia = await req.db('user_licencias_medicas')
            .where('id', req.params.id)
            .whereNull('deleted_at')
            .first();

        if (!licencia) return res.status(404).json({ success: false, message: 'Licencia no encontrada.' });

        const emp = await req.db('user_personal_info').where('id', licencia.user_personal_info_id).first();

        return res.status(200).json({
            success: true,
            data: {
                ...licencia,
                tipo_licencia_label: TIPOS_LICENCIA[licencia.tipo_licencia] || `Tipo ${licencia.tipo_licencia}`,
                empleado: emp ? { id: emp.id, name: emp.name, lastname: emp.lastname, document_number: emp.document_number } : null,
            }
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al obtener licencia.', error: error.message });
    }
};

/**
 * POST /api/licencias
 * Crea una licencia y calcula el subsidio automáticamente.
 */
const create = async (req, res) => {
    try {
        const {
            user_personal_info_id, contract_id, tipo_licencia,
            folio, fecha_inicio, fecha_fin, diagnostico, medico,
            entidad_pagadora, observaciones,
        } = req.body;

        if (!user_personal_info_id || !tipo_licencia || !fecha_inicio || !fecha_fin) {
            return res.status(400).json({ success: false, message: 'empleado, tipo_licencia, fecha_inicio y fecha_fin son requeridos.' });
        }

        const diasTotales = calcularDias(fecha_inicio, fecha_fin);
        if (diasTotales <= 0) {
            return res.status(400).json({ success: false, message: 'La fecha de fin debe ser igual o posterior a la de inicio.' });
        }

        const { remuneracionPromedio, subsidioDiario } = await calcularSubsidio(req.db, user_personal_info_id, fecha_inicio);

        // Días de carencia (no cubiertos por el subsidio): 3 primeros de licencias de 10 días o menos
        const diasConGoce = diasCarencia({ tipo_licencia, fecha_inicio, fecha_fin });
        const montoSubsidioTotal = subsidioDiario * Math.max(0, diasTotales - diasConGoce);

        const [id] = await req.db('user_licencias_medicas').insert({
            user_personal_info_id,
            contract_id:           contract_id || null,
            tipo_licencia:         parseInt(tipo_licencia),
            folio:                 folio || null,
            fecha_inicio,
            fecha_fin,
            dias_totales:          diasTotales,
            diagnostico:           diagnostico || null,
            medico:                medico || null,
            entidad_pagadora:      entidad_pagadora || 'isapre',
            remuneracion_promedio: remuneracionPromedio || null,
            monto_subsidio_diario: subsidioDiario || null,
            monto_subsidio_total:  montoSubsidioTotal || null,
            dias_con_goce:         diasConGoce,
            status:                'pendiente',
            observaciones:         observaciones || null,
            created_by:            req.user?.id || null,
        });

        const created = await req.db('user_licencias_medicas').where('id', id).first();
        return res.status(201).json({ success: true, message: 'Licencia registrada exitosamente.', data: created });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al registrar licencia.', error: error.message });
    }
};

/**
 * PUT /api/licencias/:id
 * Actualiza datos de una licencia (solo si está pendiente).
 */
const update = async (req, res) => {
    try {
        const licencia = await req.db('user_licencias_medicas')
            .where('id', req.params.id).whereNull('deleted_at').first();

        if (!licencia) return res.status(404).json({ success: false, message: 'Licencia no encontrada.' });
        if (licencia.status !== 'pendiente') {
            return res.status(400).json({ success: false, message: 'Solo se pueden editar licencias en estado pendiente.' });
        }

        const { tipo_licencia, folio, fecha_inicio, fecha_fin, diagnostico, medico, entidad_pagadora, observaciones } = req.body;

        const fi = fecha_inicio || licencia.fecha_inicio;
        const ff = fecha_fin    || licencia.fecha_fin;
        const diasTotales = calcularDias(fi, ff);

        const { remuneracionPromedio, subsidioDiario } = await calcularSubsidio(req.db, licencia.user_personal_info_id, fi);
        const diasConGoce = diasCarencia({ tipo_licencia: tipo_licencia || licencia.tipo_licencia, fecha_inicio: fi, fecha_fin: ff });
        const montoSubsidioTotal = subsidioDiario * Math.max(0, diasTotales - diasConGoce);

        await req.db('user_licencias_medicas').where('id', req.params.id).update({
            tipo_licencia:         parseInt(tipo_licencia || licencia.tipo_licencia),
            folio:                 folio ?? licencia.folio,
            fecha_inicio:          fi,
            fecha_fin:             ff,
            dias_totales:          diasTotales,
            diagnostico:           diagnostico ?? licencia.diagnostico,
            medico:                medico ?? licencia.medico,
            entidad_pagadora:      entidad_pagadora || licencia.entidad_pagadora,
            remuneracion_promedio: remuneracionPromedio || null,
            monto_subsidio_diario: subsidioDiario || null,
            monto_subsidio_total:  montoSubsidioTotal || null,
            dias_con_goce:         diasConGoce,
            observaciones:         observaciones ?? licencia.observaciones,
            updated_at:            new Date(),
        });

        const updated = await req.db('user_licencias_medicas').where('id', req.params.id).first();
        return res.status(200).json({ success: true, message: 'Licencia actualizada.', data: updated });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al actualizar licencia.', error: error.message });
    }
};

/**
 * PATCH /api/licencias/:id/status
 * Cambia el estado: pendiente → autorizada → pagada | rechazada
 */
const changeStatus = async (req, res) => {
    try {
        const { status } = req.body;
        const validStatuses = ['pendiente', 'autorizada', 'rechazada', 'pagada'];

        if (!validStatuses.includes(status)) {
            return res.status(400).json({ success: false, message: `Estado inválido. Debe ser uno de: ${validStatuses.join(', ')}` });
        }

        const licencia = await req.db('user_licencias_medicas')
            .where('id', req.params.id).whereNull('deleted_at').first();

        if (!licencia) return res.status(404).json({ success: false, message: 'Licencia no encontrada.' });

        await req.db('user_licencias_medicas').where('id', req.params.id).update({ status, updated_at: new Date() });

        return res.status(200).json({ success: true, message: `Licencia marcada como ${status}.` });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al cambiar estado.', error: error.message });
    }
};

/**
 * DELETE /api/licencias/:id (soft delete, solo pendientes)
 */
const destroy = async (req, res) => {
    try {
        const licencia = await req.db('user_licencias_medicas')
            .where('id', req.params.id).whereNull('deleted_at').first();

        if (!licencia) return res.status(404).json({ success: false, message: 'Licencia no encontrada.' });
        if (licencia.status !== 'pendiente') {
            return res.status(400).json({ success: false, message: 'Solo se pueden eliminar licencias en estado pendiente.' });
        }

        await req.db('user_licencias_medicas').where('id', req.params.id).update({ deleted_at: new Date() });
        return res.status(200).json({ success: true, message: 'Licencia eliminada.' });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al eliminar licencia.', error: error.message });
    }
};

/**
 * GET /api/licencias/employee/:employeeId
 * Historial de licencias de un empleado.
 */
const byEmployee = async (req, res) => {
    try {
        const licencias = await req.db('user_licencias_medicas')
            .where('user_personal_info_id', req.params.employeeId)
            .whereNull('deleted_at')
            .orderBy('fecha_inicio', 'desc');

        const enriched = licencias.map(l => ({
            ...l,
            tipo_licencia_label: TIPOS_LICENCIA[l.tipo_licencia] || `Tipo ${l.tipo_licencia}`,
        }));

        return res.status(200).json({ success: true, data: enriched });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al obtener licencias del empleado.', error: error.message });
    }
};

/**
 * GET /api/licencias/tipos
 * Retorna el catálogo de tipos de licencia.
 */
const tipos = async (req, res) => {
    const data = Object.entries(TIPOS_LICENCIA).map(([value, label]) => ({ value: parseInt(value), label }));
    return res.status(200).json({ success: true, data });
};

/**
 * GET /api/licencias/preview-subsidio?userId=&fechaInicio=&dias=
 * Calcula el subsidio estimado sin guardar. Usado por el formulario de creación.
 */
const previewSubsidio = async (req, res) => {
    try {
        const { userId, fechaInicio, dias } = req.query;
        if (!userId || !fechaInicio) {
            return res.status(400).json({ success: false, message: 'userId y fechaInicio son requeridos.' });
        }
        const { remuneracionPromedio, subsidioDiario } = await calcularSubsidio(req.db, userId, fechaInicio);
        const d = parseInt(dias) || 0;
        return res.status(200).json({
            success: true,
            data: {
                remuneracionPromedio,
                subsidioDiario,
                montoSubsidioTotal: subsidioDiario * d,
                dias: d,
            }
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al calcular subsidio.', error: error.message });
    }
};

module.exports = { index, show, create, update, changeStatus, destroy, byEmployee, tipos, previewSubsidio, TIPOS_LICENCIA };
