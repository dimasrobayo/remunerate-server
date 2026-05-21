const MonthlyPayroll    = require('../models/MonthlyPayroll');
const UserPersonalInfo  = require('../models/UserPersonalInfo');
const ContractsEmployee = require('../models/ContractsEmployee');
const GeneralValues     = require('../models/GeneralValues');
const Institutions      = require('../models/Institutions');
const { calculatePayroll } = require('../utils/calculateEngine');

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

        const [employee, contract, generalValues] = await Promise.all([
            UserPersonalInfo.query()
                .findById(userId)
                .withGraphFetched('[payrollTemplates.[sysConcept.remunerationBook], healthPension]')
                .modifyGraph('payrollTemplates', builder => builder.whereNull('deleted_at')),
            ContractsEmployee.query()
                .where('user_personal_info_id', userId)
                .whereNull('deleted_at')
                .orderBy('created_at', 'desc')
                .first(),
            GeneralValues.query().whereNull('deleted_at').orderBy('id', 'desc').first(),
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
                message: 'No hay variables generales (UF, UTM, topes) configuradas. Debe ingresar los valores en Variables Generales antes de calcular.'
            });
        }

        const [afpInstitution, saludInstitution] = await Promise.all([
            employee.healthPension?.afp_box
                ? Institutions.query().findById(employee.healthPension.afp_box)
                : Promise.resolve(null),
            employee.healthPension?.isapre_health
                ? Institutions.query().findById(employee.healthPension.isapre_health)
                : Promise.resolve(null),
        ]);

        const calculatedTemplates = calculatePayroll(
            employee.payrollTemplates || [],
            contract,
            employee.healthPension,
            generalValues,
            afpInstitution,
            saludInstitution
        );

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

        let diasLicencia       = 0;
        let descuentoLicencias = 0;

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
            const diasSinGoce = Math.max(0, diasEnMes - diasConGoce);

            diasLicencia       += diasEnMes;
            descuentoLicencias += Math.round((diasSinGoce / 30) * totalHaberesImponibles);
        }

        const liquidoAPagar = totalHaberes + montoHorasExtra - totalDescuentos - descuentoPrestamos - descuentoLicencias;

        // Snapshot de datos para auditoría
        const employeeData = {
            id: employee.id,
            name: employee.name,
            lastname: employee.lastname,
            mother_lastname: employee.mother_lastname,
            document_number: employee.document_number,
        };

        // Verificar si ya existe un draft para este período
        const existing = await MonthlyPayroll.query()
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
            calculation_details:       JSON.stringify({ afpInstitution, saludInstitution, contract }),
            total_haberes_imponibles:  totalHaberesImponibles,
            total_haberes_exentos:     totalHaberesExentos,
            total_descuentos_legal:    totalDescuentosLegal,
            total_otros_descuentos:    totalOtrosDescuentos,
            total_haberes:             totalHaberes + montoHorasExtra,
            total_descuentos:          totalDescuentos + descuentoPrestamos + descuentoLicencias,
            descuento_prestamos:       descuentoPrestamos,
            monto_horas_extra:         montoHorasExtra,
            descuento_licencias:       descuentoLicencias,
            dias_licencia:             diasLicencia,
            licencias_data:            JSON.stringify(licencias),
            liquido_a_pagar:           liquidoAPagar,
            status:                    'draft',
            calculation_date:          new Date().toISOString().slice(0, 19).replace('T', ' '),
        };

        let record;
        if (existing) {
            record = await MonthlyPayroll.query().patchAndFetchById(existing.id, payrollData);
        } else {
            record = await MonthlyPayroll.query().insert(payrollData);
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
        return res.status(500).json({ success: false, message: 'Error al calcular la liquidación.', error: error.message });
    }
};

/**
 * Lista todas las liquidaciones de un período (year/month), con datos del empleado.
 */
const index = async (req, res) => {
    try {
        const { year, month } = req.query;

        if (!year || !month) {
            return res.status(400).json({ success: false, message: 'year y month son requeridos.' });
        }

        const records = await MonthlyPayroll.query()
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
        const record = await MonthlyPayroll.query().findById(id);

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
 * Aprueba una liquidación (draft → approved).
 */
const approve = async (req, res) => {
    try {
        const { id } = req.params;
        const record = await MonthlyPayroll.query().findById(id);

        if (!record) {
            return res.status(404).json({ success: false, message: 'Liquidación no encontrada.' });
        }
        if (record.status !== 'draft') {
            return res.status(400).json({ success: false, message: `No se puede aprobar una liquidación en estado '${record.status}'.` });
        }

        const updated = await MonthlyPayroll.query().patchAndFetchById(id, {
            status:        'approved',
            approved_by:   req.user?.id || null,
            approved_date: new Date().toISOString().slice(0, 19).replace('T', ' '),
        });

        // Registrar cuotas de préstamos activos del empleado
        const prestamos = await req.db('user_prestamos')
            .where({ user_personal_info_id: record.employee_id, status: 'activo' })
            .whereNull('deleted_at');

        for (const p of prestamos) {
            const yaRegistrado = await req.db('user_prestamos_cuotas')
                .where({ prestamo_id: p.id, year: record.year, month: record.month })
                .first();
            if (yaRegistrado) continue;

            const nuevaCuota = p.cuotas_pagadas + 1;
            const nuevoSaldo = Math.max(0, parseFloat(p.saldo_pendiente) - parseFloat(p.cuota_mensual));
            const nuevoStatus = nuevaCuota >= p.cuotas_total ? 'pagado' : 'activo';

            await req.db('user_prestamos_cuotas').insert({
                prestamo_id: p.id, payroll_id: id,
                numero_cuota: nuevaCuota, monto: p.cuota_mensual,
                year: record.year, month: record.month,
            });
            await req.db('user_prestamos').where('id', p.id).update({
                cuotas_pagadas: nuevaCuota, saldo_pendiente: nuevoSaldo,
                status: nuevoStatus, updated_at: new Date(),
            });
        }

        return res.status(200).json({ success: true, message: 'Liquidación aprobada.', data: updated });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al aprobar la liquidación.', error: error.message });
    }
};

/**
 * Marca una liquidación como pagada (approved → paid).
 */
const markPaid = async (req, res) => {
    try {
        const { id } = req.params;
        const record = await MonthlyPayroll.query().findById(id);

        if (!record) {
            return res.status(404).json({ success: false, message: 'Liquidación no encontrada.' });
        }
        if (record.status !== 'approved') {
            return res.status(400).json({ success: false, message: `No se puede marcar como pagada una liquidación en estado '${record.status}'.` });
        }

        const updated = await MonthlyPayroll.query().patchAndFetchById(id, {
            status:    'paid',
            paid_date: new Date().toISOString().slice(0, 19).replace('T', ' '),
        });

        return res.status(200).json({ success: true, message: 'Liquidación marcada como pagada.', data: updated });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al marcar como pagada.', error: error.message });
    }
};

/**
 * Elimina una liquidación (solo si está en draft).
 */
const destroy = async (req, res) => {
    try {
        const { id } = req.params;
        const record = await MonthlyPayroll.query().findById(id);

        if (!record) {
            return res.status(404).json({ success: false, message: 'Liquidación no encontrada.' });
        }
        if (record.status !== 'draft') {
            return res.status(400).json({ success: false, message: 'Solo se pueden eliminar liquidaciones en estado draft.' });
        }

        await MonthlyPayroll.query().deleteById(id);
        return res.status(200).json({ success: true, message: 'Liquidación eliminada.' });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al eliminar la liquidación.', error: error.message });
    }
};

/**
 * Historial de liquidaciones de un empleado (todos los períodos).
 */
const history = async (req, res) => {
    try {
        const { employeeId } = req.params;

        const records = await MonthlyPayroll.query()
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

module.exports = { calculate, index, show, approve, markPaid, destroy, history };
