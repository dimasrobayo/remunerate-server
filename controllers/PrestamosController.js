/**
 * Módulo de Préstamos — descuento automático en liquidación mensual.
 */

/**
 * GET /api/prestamos
 * Lista todos los préstamos (admin).
 */
const index = async (req, res) => {
    try {
        const prestamos = await req.db('user_prestamos as p')
            .join('user_personal_info as pi', 'p.user_personal_info_id', 'pi.id')
            .whereNull('p.deleted_at')
            .select(
                'p.*',
                req.db.raw("CONCAT(pi.name,' ',pi.lastname) as empleado_nombre"),
                'pi.document_number',
            )
            .orderBy('p.created_at', 'desc');

        return res.status(200).json({ success: true, data: prestamos });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * GET /api/prestamos/employee/:employeeId
 * Préstamos de un empleado.
 */
const getByEmployee = async (req, res) => {
    try {
        const prestamos = await req.db('user_prestamos')
            .where('user_personal_info_id', req.params.employeeId)
            .whereNull('deleted_at')
            .orderBy('created_at', 'desc');

        return res.status(200).json({ success: true, data: prestamos });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * GET /api/prestamos/:id/cuotas
 * Historial de cuotas pagadas de un préstamo.
 */
const getCuotas = async (req, res) => {
    try {
        const cuotas = await req.db('user_prestamos_cuotas')
            .where('prestamo_id', req.params.id)
            .orderBy('numero_cuota', 'asc');

        return res.status(200).json({ success: true, data: cuotas });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * POST /api/prestamos
 * Registrar nuevo préstamo.
 */
const create = async (req, res) => {
    try {
        const { userPersonalInfoId, contractId, montoTotal, cuotasTotal, fechaInicio, descripcion } = req.body;

        if (!userPersonalInfoId || !contractId || !montoTotal || !cuotasTotal || !fechaInicio) {
            return res.status(400).json({ success: false, message: 'Faltan parámetros requeridos.' });
        }

        const monto    = parseFloat(montoTotal);
        const cuotas   = parseInt(cuotasTotal);
        const cuotaMensual = Math.round(monto / cuotas);

        const [id] = await req.db('user_prestamos').insert({
            user_personal_info_id: userPersonalInfoId,
            contract_id:           contractId,
            monto_total:           monto,
            cuotas_total:          cuotas,
            cuota_mensual:         cuotaMensual,
            cuotas_pagadas:        0,
            saldo_pendiente:       monto,
            fecha_inicio:          fechaInicio,
            descripcion:           descripcion || null,
            status:                'activo',
        });

        const prestamo = await req.db('user_prestamos').where('id', id).first();
        return res.status(201).json({ success: true, data: prestamo });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * PATCH /api/prestamos/:id/anular
 * Anular un préstamo activo.
 */
const anular = async (req, res) => {
    try {
        const prestamo = await req.db('user_prestamos').where('id', req.params.id).whereNull('deleted_at').first();
        if (!prestamo) return res.status(404).json({ success: false, message: 'Préstamo no encontrado.' });
        if (prestamo.status !== 'activo') return res.status(400).json({ success: false, message: 'Solo se pueden anular préstamos activos.' });

        await req.db('user_prestamos').where('id', req.params.id).update({ status: 'anulado', updated_at: new Date() });
        return res.status(200).json({ success: true, message: 'Préstamo anulado.' });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * PUT /api/prestamos/:id
 * Editar un préstamo (solo si está activo y sin cuotas pagadas).
 */
const update = async (req, res) => {
    try {
        const prestamo = await req.db('user_prestamos').where('id', req.params.id).whereNull('deleted_at').first();
        if (!prestamo) return res.status(404).json({ success: false, message: 'Préstamo no encontrado.' });
        if (prestamo.status !== 'activo') return res.status(400).json({ success: false, message: 'Solo se pueden editar préstamos activos.' });
        if (prestamo.cuotas_pagadas > 0) return res.status(400).json({ success: false, message: 'No se puede editar un préstamo con cuotas ya pagadas.' });

        const { montoTotal, cuotasTotal, fechaInicio, descripcion } = req.body;
        const monto  = parseFloat(montoTotal);
        const cuotas = parseInt(cuotasTotal);
        const cuotaMensual = Math.round(monto / cuotas);

        await req.db('user_prestamos').where('id', req.params.id).update({
            monto_total:     monto,
            cuotas_total:    cuotas,
            cuota_mensual:   cuotaMensual,
            saldo_pendiente: monto,
            fecha_inicio:    fechaInicio,
            descripcion:     descripcion || null,
            updated_at:      new Date(),
        });

        const updated = await req.db('user_prestamos').where('id', req.params.id).first();
        return res.status(200).json({ success: true, data: updated });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * DELETE /api/prestamos/:id
 * Soft-delete (solo si está activo y sin cuotas pagadas).
 */
const softDelete = async (req, res) => {
    try {
        const prestamo = await req.db('user_prestamos').where('id', req.params.id).whereNull('deleted_at').first();
        if (!prestamo) return res.status(404).json({ success: false, message: 'Préstamo no encontrado.' });
        if (prestamo.cuotas_pagadas > 0) return res.status(400).json({ success: false, message: 'No se puede eliminar un préstamo con cuotas ya pagadas.' });

        await req.db('user_prestamos').where('id', req.params.id).update({ deleted_at: new Date() });
        return res.status(200).json({ success: true, message: 'Préstamo eliminado.' });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * GET /api/prestamos/descuento/:employeeId
 * Retorna el monto total a descontar este mes (suma de cuotas de préstamos activos).
 * Usado por el motor de liquidación.
 */
const getDescuentoMes = async (req, res) => {
    try {
        const prestamos = await req.db('user_prestamos')
            .where({ user_personal_info_id: req.params.employeeId, status: 'activo' })
            .whereNull('deleted_at');

        const totalDescuento = prestamos.reduce((sum, p) => sum + parseFloat(p.cuota_mensual), 0);
        return res.status(200).json({ success: true, data: { prestamos, totalDescuento } });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * POST /api/prestamos/aplicar-descuentos
 * Llamado después de calcular una liquidación — registra cuotas pagadas.
 * Body: { employeeId, payrollId, year, month }
 */
const aplicarDescuentos = async (req, res) => {
    try {
        const { employeeId, payrollId, year, month } = req.body;

        const prestamos = await req.db('user_prestamos')
            .where({ user_personal_info_id: employeeId, status: 'activo' })
            .whereNull('deleted_at');

        for (const p of prestamos) {
            // Verificar que no se haya pagado ya esta cuota este mes
            const yaRegistrado = await req.db('user_prestamos_cuotas')
                .where({ prestamo_id: p.id, year, month })
                .first();

            if (yaRegistrado) continue;

            const nuevaCuota = p.cuotas_pagadas + 1;
            const nuevoSaldo = Math.max(0, parseFloat(p.saldo_pendiente) - parseFloat(p.cuota_mensual));
            const nuevoStatus = nuevaCuota >= p.cuotas_total ? 'pagado' : 'activo';

            // Registrar cuota
            await req.db('user_prestamos_cuotas').insert({
                prestamo_id:   p.id,
                payroll_id:    payrollId || null,
                numero_cuota:  nuevaCuota,
                monto:         p.cuota_mensual,
                year,
                month,
            });

            // Actualizar préstamo
            await req.db('user_prestamos').where('id', p.id).update({
                cuotas_pagadas:  nuevaCuota,
                saldo_pendiente: nuevoSaldo,
                status:          nuevoStatus,
                updated_at:      new Date(),
            });
        }

        return res.status(200).json({ success: true, message: 'Descuentos aplicados.' });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

module.exports = { index, getByEmployee, getCuotas, create, update, softDelete, anular, getDescuentoMes, aplicarDescuentos };
