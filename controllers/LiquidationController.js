const MonthlyPayroll    = require('../models/MonthlyPayroll');
const UserPersonalInfo  = require('../models/UserPersonalInfo');
const ContractsEmployee = require('../models/ContractsEmployee');
const { getGeneralValues, nombrePeriodo } = require('../utils/procesoService');
const Institutions      = require('../models/Institutions');
const { calcularLiquidacion: calcularMotor, totalCargas, diasContratadosEnPeriodo } = require('../utils/calculateEngine');
const { getParametrosLegales, ParametrosLegalesError } = require('../utils/parametrosLegales');
const { asegurarAbierto, responderSiCerrado, registrarEvento } = require('../utils/periodoCerrado');
const { lotesDeLiquidacion, marcarLotesPagados } = require('../utils/banco/lotes');

/**
 * Calcula la liquidación de un empleado para un período (year/month)
 * y la guarda en monthly_payrolls con status 'draft'.
 * Si ya existe un draft para ese período, lo sobreescribe.
 */
const calculate = async (req, res) => {
    try {
        const { userId, year, month } = req.body;

        if (!userId || !year || !month) {
            return res.status(400).json({ success: false, message: 'userId, year y month son requeridos.' });
        }

        await asegurarAbierto(req.db, year, month);

        // Una liquidación aprobada o pagada no se recalcula (se crearía un segundo registro del mes)
        const cerrada = await req.db('monthly_payrolls')
            .where({ employee_id: userId, year, month })
            .whereIn('status', ['approved', 'paid'])
            .first();
        if (cerrada) {
            return res.status(422).json({
                success: false,
                message: `La liquidación de este colaborador para el período ya está ${cerrada.status === 'paid' ? 'pagada' : 'aprobada'}: no se recalcula.`,
            });
        }

        const [employee, contract, generalValues] = await Promise.all([
            UserPersonalInfo.bindKnex(req.db).query()
                .findById(userId)
                .withGraphFetched('[payrollTemplates.[sysConcept.remunerationBook], healthPension]')
                .modifyGraph('payrollTemplates', builder => builder.whereNull('deleted_at')),
            ContractsEmployee.bindKnex(req.db).query()
                .where('user_personal_info_id', userId)
                .whereNull('deleted_at')
                .orderBy('created_at', 'desc')
                .first(),
            getGeneralValues(req.db, parseInt(year), parseInt(month)),
        ]);

        if (!employee) {
            return res.status(404).json({ success: false, message: 'Empleado no encontrado.' });
        }

        if (!contract) {
            return res.status(422).json({
                success: false,
                message: `El empleado ${employee.name} ${employee.lastname} no tiene contrato registrado. Debe crear un contrato antes de calcular la liquidación.`
            });
        }

        if (contract.status !== 1) {
            return res.status(422).json({
                success: false,
                message: `El contrato de ${employee.name} ${employee.lastname} está inactivo. Solo se pueden calcular liquidaciones para contratos activos.`
            });
        }

        if (!employee.payrollTemplates || employee.payrollTemplates.length === 0) {
            return res.status(422).json({
                success: false,
                message: `El empleado ${employee.name} ${employee.lastname} no tiene plantilla de remuneración configurada. Debe configurar la plantilla antes de calcular.`
            });
        }

        if (!generalValues) {
            return res.status(422).json({
                success: false,
                message: `No hay indicadores (UF, UTM, topes) cargados para ${nombrePeriodo(parseInt(year), parseInt(month))}. Debe ingresarlos en Mes de proceso antes de calcular.`
            });
        }

        let parametros;
        try {
            parametros = await getParametrosLegales(parseInt(year), parseInt(month));
        } catch (error) {
            if (error instanceof ParametrosLegalesError) {
                return res.status(422).json({ success: false, message: error.message });
            }
            throw error;
        }

        if (totalCargas(employee.healthPension) > 0 && !parametros.asignacionFamiliar) {
            return res.status(422).json({
                success: false,
                message: `${employee.name} ${employee.lastname} tiene cargas familiares, pero no hay montos de asignación familiar vigentes para ${nombrePeriodo(parseInt(year), parseInt(month))}. Tráigalos desde Previred en Mes de proceso.`
            });
        }

        const [afpInstitution, saludInstitution] = await Promise.all([
            employee.healthPension?.afp_box
                ? Institutions.bindKnex(req.db).query().findById(employee.healthPension.afp_box)
                : Promise.resolve(null),
            employee.healthPension?.isapre_health
                ? Institutions.bindKnex(req.db).query().findById(employee.healthPension.isapre_health)
                : Promise.resolve(null),
        ]);

        // Descuento automático de préstamos activos
        const prestamosActivos = await req.db('user_prestamos')
            .where('user_personal_info_id', parseInt(userId))
            .where('status', 'activo')
            .whereNull('deleted_at');
        const descuentoPrestamos = prestamosActivos.reduce((sum, p) => sum + parseFloat(p.cuota_mensual), 0);

        // Horas extra aprobadas del período
        const horasExtra = await req.db('user_horas_extra')
            .where('user_personal_info_id', parseInt(userId))
            .where('year',   parseInt(year))
            .where('month',  parseInt(month))
            .where('status', 'aprobado')
            .whereNull('deleted_at');
        const montoHorasExtra = horasExtra.reduce((sum, h) => sum + parseFloat(h.monto || 0), 0);

        // Ausencias injustificadas del período
        const ausencias = await req.db('user_asistencia')
            .where('user_personal_info_id', parseInt(userId))
            .where('year',  parseInt(year))
            .where('month', parseInt(month))
            .where('tipo', 'ausencia')
            .where('con_justificacion', 0)
            .whereNull('deleted_at');
        const diasAusencia = ausencias.reduce((s, a) => s + parseFloat(a.dias || 0), 0);

        // Atrasos injustificados del período
        const atrasos = await req.db('user_asistencia')
            .where('user_personal_info_id', parseInt(userId))
            .where('year',  parseInt(year))
            .where('month', parseInt(month))
            .where('tipo', 'atraso')
            .where('con_justificacion', 0)
            .whereNull('deleted_at');
        const minutosAtraso = atrasos.reduce((s, a) => s + parseInt(a.minutos_atraso || 0), 0);

        // Licencias médicas autorizadas/pagadas que se solapan con el período
        const periodoInicio = new Date(parseInt(year), parseInt(month) - 1, 1);
        const periodoFin    = new Date(parseInt(year), parseInt(month), 0); // último día del mes

        const licencias = await req.db('user_licencias_medicas')
            .where('user_personal_info_id', parseInt(userId))
            .whereIn('status', ['autorizada', 'pagada'])
            .whereNull('deleted_at')
            .where('fecha_inicio', '<=', periodoFin.toISOString().slice(0, 10))
            .where('fecha_fin',    '>=', periodoInicio.toISOString().slice(0, 10));

        // Tipos con goce parcial (3 días cargo empleador): 1, 2, 3, 8, 10, 11
        const TIPOS_CON_GOCE = [1, 2, 3, 8, 10, 11];

        let diasLicencia        = 0;
        let diasLicenciaSinGoce = 0;

        for (const lic of licencias) {
            const licInicio = new Date(lic.fecha_inicio);
            const licFin    = new Date(lic.fecha_fin);

            // Recortar al período del mes
            const efectivoInicio = licInicio < periodoInicio ? periodoInicio : licInicio;
            const efectivoFin    = licFin    > periodoFin    ? periodoFin    : licFin;

            const diasEnMes = Math.round((efectivoFin - efectivoInicio) / (1000 * 60 * 60 * 24)) + 1;
            if (diasEnMes <= 0) continue;

            const diasConGoce = TIPOS_CON_GOCE.includes(parseInt(lic.tipo_licencia))
                ? Math.min(parseInt(lic.dias_con_goce) || 3, diasEnMes)
                : 0;

            diasLicencia        += diasEnMes;
            diasLicenciaSinGoce += Math.max(0, diasEnMes - diasConGoce);
        }

        // Empleador del contrato: CCAF (reparto del 7% de salud) y tasa de accidentes del trabajo
        const empresa = contract.company_id
            ? await req.db('sys_companies').where('id', contract.company_id).first()
            : null;

        // Días de contrato en el período: ingreso o finiquito dentro del mes
        // Solo un finiquito firmado termina la relación laboral (el borrador es una simulación)
        const finiquito = await req.db('user_finiquitos')
            .where('user_personal_info_id', parseInt(userId))
            .where('status', 'signed')
            .whereNull('deleted_at')
            .where('fecha_termino', '>=', periodoInicio.toISOString().slice(0, 10))
            .orderBy('fecha_termino', 'asc')
            .first();
        const diasContratados = diasContratadosEnPeriodo(
            contract.fecha_inicio, finiquito?.fecha_termino, parseInt(year), parseInt(month)
        );

        // RIMA: renta imponible del mes anterior (base del SIS y Expectativa de Vida en los días de licencia)
        let rima = 0;
        if (diasLicenciaSinGoce > 0) {
            const mesAnterior = parseInt(month) === 1 ? { year: parseInt(year) - 1, month: 12 } : { year: parseInt(year), month: parseInt(month) - 1 };
            const previa = await req.db('monthly_payrolls')
                .where({ employee_id: parseInt(userId), ...mesAnterior })
                .orderByRaw("FIELD(status, 'paid', 'approved', 'draft')")
                .first();
            if (previa) {
                let r = null;
                try { r = JSON.parse(previa.calculation_details || '{}').resumen?.rentaImponible; } catch (_) { r = null; }
                rima = parseFloat(r ?? previa.total_haberes_imponibles) || 0;
            }
        }

        // Las novedades entran al motor: horas extra suman y días no trabajados restan
        // a la base imponible, antes de calcular AFP, salud, cesantía e impuesto.
        const { templates: calculatedTemplates, resumen } = calcularMotor(
            employee.payrollTemplates || [],
            contract,
            employee.healthPension,
            generalValues,
            afpInstitution,
            saludInstitution,
            {
                diasContratados, montoHorasExtra, diasAusencia, diasLicencia, diasLicenciaSinGoce, minutosAtraso, rima,
                empresa: empresa && {
                    tieneCcaf:      !!empresa.sys_institutions_id_ccaf,
                    tasaAccidentes: parseFloat(empresa.cotizacion_mutual) || 0,
                },
            },
            parametros
        );

        const descuentoLicencias  = resumen.descuentoLicencias;
        const descuentoAsistencia = resumen.descuentoAusencia + resumen.descuentoAtraso;

        // Totales por categoría — usa payroll_templates_type como fuente de verdad
        // 1=Haberes Afectos, 2=Haberes Exentos, 3=Descuentos Legales, 4=Otros Descuentos
        const totalHaberesImponibles = calculatedTemplates
            .filter(pt => pt.payroll_templates_type === 1)
            .reduce((s, pt) => s + (pt.amount || 0), 0);
        const totalHaberesExentos = calculatedTemplates
            .filter(pt => pt.payroll_templates_type === 2)
            .reduce((s, pt) => s + (pt.amount || 0), 0);
        const totalDescuentosLegal = calculatedTemplates
            .filter(pt => pt.payroll_templates_type === 3)
            .reduce((s, pt) => s + (pt.amount || 0), 0);
        const totalOtrosDescuentos = calculatedTemplates
            .filter(pt => pt.payroll_templates_type === 4)
            .reduce((s, pt) => s + (pt.amount || 0), 0);
        const totalHaberes   = totalHaberesImponibles + totalHaberesExentos;
        const totalDescuentos = totalDescuentosLegal + totalOtrosDescuentos;

        const liquidoAPagar = totalHaberes + montoHorasExtra - totalDescuentos - descuentoPrestamos - descuentoLicencias - descuentoAsistencia;

        // Snapshot de datos para auditoría
        const employeeData = {
            id: employee.id,
            name: employee.name,
            lastname: employee.lastname,
            mother_lastname: employee.mother_lastname,
            document_number: employee.document_number,
        };

        // Verificar si ya existe un draft para este período
        const existing = await MonthlyPayroll.bindKnex(req.db).query()
            .where({ employee_id: userId, year, month, status: 'draft' })
            .first();

        const payrollData = {
            employee_id:               userId,
            year,
            month,
            company_id:                contract?.company_id || null,
            employee_data:             JSON.stringify(employeeData),
            payroll_template:          JSON.stringify(calculatedTemplates),
            economic_variables:        JSON.stringify(generalValues),
            // saludPlan: copia del FUN y del plan del mes (la ficha puede cambiar después: Isapre ↔ Fonasa)
            calculation_details:       JSON.stringify({
                afpInstitution, saludInstitution, contract, resumen,
                saludPlan: {
                    fun:   employee.healthPension?.fun || '',
                    money: employee.healthPension?.money || '',
                    uf:    employee.healthPension?.uf || 0,
                    pesos: employee.healthPension?.pesos || 0,
                },
            }),
            total_haberes_imponibles:  totalHaberesImponibles,
            total_haberes_exentos:     totalHaberesExentos,
            total_descuentos_legal:    totalDescuentosLegal,
            total_otros_descuentos:    totalOtrosDescuentos,
            total_haberes:             totalHaberes + montoHorasExtra,
            total_descuentos:          totalDescuentos + descuentoPrestamos + descuentoLicencias + descuentoAsistencia,
            descuento_prestamos:       descuentoPrestamos,
            monto_horas_extra:         montoHorasExtra,
            descuento_licencias:       descuentoLicencias,
            dias_licencia:             diasLicencia,
            licencias_data:            JSON.stringify(licencias),
            descuento_asistencia:      descuentoAsistencia,
            dias_ausencia:             diasAusencia,
            minutos_atraso:            minutosAtraso,
            liquido_a_pagar:           liquidoAPagar,
            status:                    'draft',
            calculation_date:          new Date().toISOString().slice(0, 19).replace('T', ' '),
        };

        let record;
        if (existing) {
            record = await MonthlyPayroll.bindKnex(req.db).query().patchAndFetchById(existing.id, payrollData);
        } else {
            record = await MonthlyPayroll.bindKnex(req.db).query().insert(payrollData);
        }

        return res.status(200).json({
            success: true,
            message: 'Liquidación calculada exitosamente.',
            data: {
                ...record,
                employee: employeeData,
                contract,
                afpInstitution,
                saludInstitution,
                generalValues,
                payrollTemplates: calculatedTemplates,
            }
        });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: 'Error al calcular la liquidación.', error: error.message });
    }
};

/**
 * Ejecuta `calculate` sin pasar por HTTP y devuelve { status, payload }.
 * Usado para recalcular en lote (ej: actualizar datos del proceso).
 */
const calcularLiquidacion = (req, { userId, year, month }) => new Promise((resolve) => {
    const res = { status: (status) => ({ json: (payload) => resolve({ status, payload }) }) };
    calculate({ db: req.db, user: req.user, body: { userId, year, month } }, res);
});

/**
 * Lista todas las liquidaciones de un período (year/month), con datos del empleado.
 */
const index = async (req, res) => {
    try {
        const { year, month } = req.query;

        if (!year || !month) {
            return res.status(400).json({ success: false, message: 'year y month son requeridos.' });
        }

        const records = await MonthlyPayroll.bindKnex(req.db).query()
            .where({ year, month })
            .orderBy('id', 'asc');

        // Enriquecer con datos del empleado
        const enriched = records.map(r => ({
            ...r,
            employee: r.employee_data ? JSON.parse(r.employee_data) : null,
        }));

        return res.status(200).json({ success: true, data: enriched });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al listar liquidaciones.', error: error.message });
    }
};

/**
 * Retorna el detalle completo de una liquidación por ID.
 */
const show = async (req, res) => {
    try {
        const { id } = req.params;
        const record = await MonthlyPayroll.bindKnex(req.db).query().findById(id);

        if (!record) {
            return res.status(404).json({ success: false, message: 'Liquidación no encontrada.' });
        }

        return res.status(200).json({
            success: true,
            data: {
                ...record,
                employee:            record.employee_data       ? JSON.parse(record.employee_data)       : null,
                payrollTemplates:    record.payroll_template    ? JSON.parse(record.payroll_template)    : [],
                economicVariables:   record.economic_variables  ? JSON.parse(record.economic_variables)  : null,
                calculationDetails:  record.calculation_details ? JSON.parse(record.calculation_details) : null,
            }
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al obtener la liquidación.', error: error.message });
    }
};

/**
 * Aprueba una liquidación en borrador y registra la cuota del mes de los préstamos activos.
 * Reutilizable (aprobación individual y masiva desde Proceso del mes).
 */
const aprobarRegistro = async (db, record, userId = null) => {
    const updated = await MonthlyPayroll.bindKnex(db).query().patchAndFetchById(record.id, {
        status:        'approved',
        approved_by:   userId,
        approved_date: new Date().toISOString().slice(0, 19).replace('T', ' '),
    });

    const prestamos = await db('user_prestamos')
        .where({ user_personal_info_id: record.employee_id, status: 'activo' })
        .whereNull('deleted_at');

    for (const p of prestamos) {
        const yaRegistrado = await db('user_prestamos_cuotas')
            .where({ prestamo_id: p.id, year: record.year, month: record.month })
            .first();
        if (yaRegistrado) continue;

        const nuevaCuota = p.cuotas_pagadas + 1;
        const nuevoSaldo = Math.max(0, parseFloat(p.saldo_pendiente) - parseFloat(p.cuota_mensual));
        const nuevoStatus = nuevaCuota >= p.cuotas_total ? 'pagado' : 'activo';

        await db('user_prestamos_cuotas').insert({
            prestamo_id: p.id, payroll_id: record.id,
            numero_cuota: nuevaCuota, monto: p.cuota_mensual,
            year: record.year, month: record.month,
        });
        await db('user_prestamos').where('id', p.id).update({
            cuotas_pagadas: nuevaCuota, saldo_pendiente: nuevoSaldo,
            status: nuevoStatus, updated_at: new Date(),
        });
    }
    return updated;
};

/**
 * Devuelve una liquidación aprobada a borrador: revierte las cuotas de préstamos que registró
 * su aprobación (vinculadas por payroll_id) y limpia los datos de aprobación.
 * Las pagadas no se desaprueban (el dinero ya se transfirió).
 */
const desaprobarRegistro = async (db, record) => {
    // Si ya está en un archivo del banco, el banco pagaría el monto anterior: anular el lote primero
    const lotes = await lotesDeLiquidacion(db, record.id);
    if (lotes.length) {
        throw new Error(`Está en el lote de pago #${lotes.map(l => l.id).join(', #')}: anúlelo en el paso Pago antes de desaprobar.`);
    }
    const cuotas = await db('user_prestamos_cuotas').where('payroll_id', record.id);
    for (const c of cuotas) {
        const p = await db('user_prestamos').where('id', c.prestamo_id).first();
        if (p) {
            await db('user_prestamos').where('id', p.id).update({
                cuotas_pagadas:  Math.max(0, p.cuotas_pagadas - 1),
                saldo_pendiente: parseFloat(p.saldo_pendiente) + parseFloat(c.monto),
                status:          'activo',
                updated_at:      new Date(),
            });
        }
        await db('user_prestamos_cuotas').where('id', c.id).delete();
    }
    return MonthlyPayroll.bindKnex(db).query().patchAndFetchById(record.id, {
        status: 'draft', approved_by: null, approved_date: null,
    });
};

/** Marca como pagada una liquidación aprobada. */
const pagarRegistro = async (db, record) => {
    const updated = await MonthlyPayroll.bindKnex(db).query().patchAndFetchById(record.id, {
        status:    'paid',
        paid_date: new Date().toISOString().slice(0, 19).replace('T', ' '),
    });
    await marcarLotesPagados(db, record.id);
    return updated;
};

/**
 * PUT /api/liquidations/:id/unapprove — vuelve una liquidación aprobada a borrador (solo administrador).
 */
const unapprove = async (req, res) => {
    try {
        const record = await MonthlyPayroll.bindKnex(req.db).query().findById(req.params.id);
        if (!record) return res.status(404).json({ success: false, message: 'Liquidación no encontrada.' });
        await asegurarAbierto(req.db, record.year, record.month);
        if (record.status !== 'approved') {
            return res.status(400).json({ success: false, message: record.status === 'paid'
                ? 'Una liquidación pagada no se puede desaprobar.'
                : `No se puede desaprobar una liquidación en estado '${record.status}'.` });
        }
        const lotes = await lotesDeLiquidacion(req.db, record.id);
        if (lotes.length) {
            return res.status(409).json({ success: false, message: `Está en el lote de pago #${lotes.map(l => l.id).join(', #')}: anúlelo en el paso Pago antes de desaprobar.` });
        }
        const updated = await desaprobarRegistro(req.db, record);
        await registrarEvento(req.db, { year: record.year, month: record.month, tipo: 'desaprobacion', userId: req.user?.id || null, detalle: `Liquidación ${record.id}` });
        return res.status(200).json({ success: true, message: 'Liquidación devuelta a borrador. Las cuotas de préstamos del mes se revirtieron.', data: updated });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: 'Error al desaprobar la liquidación.', error: error.message });
    }
};

/**
 * Aprueba una liquidación (draft → approved).
 */
const approve = async (req, res) => {
    try {
        const { id } = req.params;
        const record = await MonthlyPayroll.bindKnex(req.db).query().findById(id);

        if (!record) {
            return res.status(404).json({ success: false, message: 'Liquidación no encontrada.' });
        }
        await asegurarAbierto(req.db, record.year, record.month);
        if (record.status !== 'draft') {
            return res.status(400).json({ success: false, message: `No se puede aprobar una liquidación en estado '${record.status}'.` });
        }

        const updated = await aprobarRegistro(req.db, record, req.user?.id || null);
        return res.status(200).json({ success: true, message: 'Liquidación aprobada.', data: updated });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: 'Error al aprobar la liquidación.', error: error.message });
    }
};

/**
 * Marca una liquidación como pagada (approved → paid).
 */
const markPaid = async (req, res) => {
    try {
        const { id } = req.params;
        const record = await MonthlyPayroll.bindKnex(req.db).query().findById(id);

        if (!record) {
            return res.status(404).json({ success: false, message: 'Liquidación no encontrada.' });
        }
        await asegurarAbierto(req.db, record.year, record.month);
        if (record.status !== 'approved') {
            return res.status(400).json({ success: false, message: `No se puede marcar como pagada una liquidación en estado '${record.status}'.` });
        }

        const updated = await pagarRegistro(req.db, record);

        return res.status(200).json({ success: true, message: 'Liquidación marcada como pagada.', data: updated });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: 'Error al marcar como pagada.', error: error.message });
    }
};

/**
 * Elimina una liquidación (solo si está en draft).
 */
const destroy = async (req, res) => {
    try {
        const { id } = req.params;
        const record = await MonthlyPayroll.bindKnex(req.db).query().findById(id);

        if (!record) {
            return res.status(404).json({ success: false, message: 'Liquidación no encontrada.' });
        }
        await asegurarAbierto(req.db, record.year, record.month);
        if (record.status !== 'draft') {
            return res.status(400).json({ success: false, message: 'Solo se pueden eliminar liquidaciones en estado draft.' });
        }

        await MonthlyPayroll.bindKnex(req.db).query().deleteById(id);
        return res.status(200).json({ success: true, message: 'Liquidación eliminada.' });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: 'Error al eliminar la liquidación.', error: error.message });
    }
};

/**
 * Historial de liquidaciones de un empleado (todos los períodos).
 */
const history = async (req, res) => {
    try {
        const { employeeId } = req.params;

        const records = await MonthlyPayroll.bindKnex(req.db).query()
            .where({ employee_id: employeeId })
            .orderBy([{ column: 'year', order: 'desc' }, { column: 'month', order: 'desc' }]);

        if (!records.length) {
            return res.status(200).json({ success: true, data: [] });
        }

        const enriched = records.map(r => ({
            ...r,
            employee: r.employee_data ? JSON.parse(r.employee_data) : null,
        }));

        return res.status(200).json({ success: true, data: enriched });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al obtener el historial.', error: error.message });
    }
};

/**
 * Genera los datos del Certificado de Renta Anual Art. 23 LIR
 * para un empleado y año determinado.
 */
const certificado = async (req, res) => {
    try {
        const { employeeId } = req.params;
        const { year } = req.query;

        if (!year) {
            return res.status(400).json({ success: false, message: 'year es requerido.' });
        }

        const employee = await UserPersonalInfo.bindKnex(req.db).query().findById(employeeId);
        if (!employee) {
            return res.status(404).json({ success: false, message: 'Empleado no encontrado.' });
        }

        // Solo liquidaciones aprobadas o pagadas del año
        const records = await MonthlyPayroll.bindKnex(req.db).query()
            .where({ employee_id: employeeId, year: parseInt(year) })
            .whereIn('status', ['approved', 'paid'])
            .orderBy('month', 'asc');

        // Sumar por mes
        const meses = records.map(r => ({
            month:                    r.month,
            total_haberes_imponibles: parseFloat(r.total_haberes_imponibles) || 0,
            total_haberes_exentos:    parseFloat(r.total_haberes_exentos)    || 0,
            total_descuentos_legal:   parseFloat(r.total_descuentos_legal)   || 0,
            total_otros_descuentos:   parseFloat(r.total_otros_descuentos)   || 0,
            descuento_prestamos:      parseFloat(r.descuento_prestamos)      || 0,
            descuento_licencias:      parseFloat(r.descuento_licencias)      || 0,
            monto_horas_extra:        parseFloat(r.monto_horas_extra)        || 0,
            liquido_a_pagar:          parseFloat(r.liquido_a_pagar)          || 0,
            // Impuesto retenido: viene en descuentos legales (código 3161)
            impuesto_retenido: (() => {
                try {
                    const templates = r.payroll_template ? JSON.parse(r.payroll_template) : [];
                    const imp = templates.find(t => t.sysConcept?.remunerationBook?.code === '3161');
                    return parseFloat(imp?.amount) || 0;
                } catch { return 0; }
            })(),
        }));

        const totales = {
            total_haberes_imponibles: meses.reduce((s, m) => s + m.total_haberes_imponibles, 0),
            total_haberes_exentos:    meses.reduce((s, m) => s + m.total_haberes_exentos,    0),
            total_descuentos_legal:   meses.reduce((s, m) => s + m.total_descuentos_legal,   0),
            monto_horas_extra:        meses.reduce((s, m) => s + m.monto_horas_extra,        0),
            descuento_licencias:      meses.reduce((s, m) => s + m.descuento_licencias,      0),
            liquido_a_pagar:          meses.reduce((s, m) => s + m.liquido_a_pagar,          0),
            impuesto_retenido:        meses.reduce((s, m) => s + m.impuesto_retenido,        0),
            meses_trabajados:         meses.length,
        };

        // Datos del empleador desde el primer contrato encontrado
        // Empresa del empleado: user_payment_method → sys_companies
        const paymentMethod = await req.db('user_payment_method')
            .where('user_personal_info_id', employeeId)
            .first();
        const empresa = paymentMethod?.sys_companies_id
            ? await req.db('sys_companies').where('id', paymentMethod.sys_companies_id).first()
            : null;

        return res.status(200).json({
            success: true,
            data: {
                year: parseInt(year),
                employee: {
                    id:              employee.id,
                    name:            employee.name,
                    lastname:        employee.lastname,
                    mother_lastname: employee.mother_lastname,
                    document_number: employee.document_number,
                },
                empresa: empresa ? {
                    name: empresa.business_name,
                    rut:  empresa.national_identifier,
                } : null,
                meses,
                totales,
            }
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al generar certificado.', error: error.message });
    }
};

module.exports = { calculate, calcularLiquidacion, aprobarRegistro, pagarRegistro, desaprobarRegistro, index, show, approve, unapprove, markPaid, destroy, history, certificado };
