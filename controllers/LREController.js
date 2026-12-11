
/**
 * Libro de Remuneraciones Electrónico (Dirección del Trabajo): 147 conceptos del manual v8.0
 * (marzo 2023), una fila por trabajador, un archivo por empresa. Solo liquidaciones aprobadas o pagadas.
 *
 * GET /api/lre/revision?year=&month=             → revisión por empresa (errores y advertencias)
 * GET /api/lre/download?year=&month=&company_id= → CSV rutempleador_aaaamm.csv (bloqueado si hay errores)
 */
const { filaTrabajador, armarCsv, nombreArchivo } = require('../utils/lre/generador');
const { cargarLiquidacionesAprobadas, agruparPorEmpresa } = require('../utils/nominaPeriodo');
const { nombrePeriodo } = require('../utils/procesoService');
const { leerPeriodo } = require('./PreviredController');
const { registrarEvento } = require('../utils/periodoCerrado');

const prepararFilas = async (db, periodo, companyId = null, opciones = {}) => {
    const items = await cargarLiquidacionesAprobadas(db, periodo, companyId, opciones);
    return items.map((it) => {
        if (!it.empresa) {
            return { companyId: it.companyId, status: it.status, trabajador: it.trabajador, valores: {}, advertencias: [],
                errores: ['La liquidación no tiene empresa empleadora: asigne la empresa en el contrato y recalcule.'] };
        }
        const fila = filaTrabajador({
            periodo,
            liquidacion:   it.liquidacion,
            healthPension: it.healthPension,
            empresa:       it.empresa,
            finiquito:     it.finiquito,
        });
        return { companyId: it.companyId, status: it.status, trabajador: it.trabajador, ...fila };
    });
};

const revisionLRE = async (req, res) => {
    try {
        const periodo = leerPeriodo(req.query);
        if (!periodo) return res.status(400).json({ success: false, message: 'Período inválido.' });

        const [filas, empresas, borradores] = await Promise.all([
            // La revisión incluye borradores: sus errores se ven antes de aprobar (no entran al archivo)
            prepararFilas(req.db, periodo, null, { incluirBorradores: true }),
            req.db('sys_companies').whereNull('deleted_at').select('id', 'business_name', 'national_identifier'),
            req.db('monthly_payrolls').where(periodo).where('status', 'draft').count('* as n').first(),
        ]);

        return res.status(200).json({
            success: true,
            periodo: { ...periodo, nombre: nombrePeriodo(periodo.year, periodo.month) },
            borradores: parseInt(borradores?.n, 10) || 0,
            data: agruparPorEmpresa(filas, empresas),
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al revisar el LRE.', error: error.message });
    }
};

const generateLRE = async (req, res) => {
    try {
        const periodo = leerPeriodo(req.query);
        const companyId = parseInt(req.query.company_id, 10);
        if (!periodo || !companyId) {
            return res.status(400).json({ success: false, message: 'year, month y company_id son requeridos.' });
        }

        const empresa = await req.db('sys_companies').where('id', companyId).first();
        if (!empresa) return res.status(404).json({ success: false, message: 'Empresa no encontrada.' });

        const filas = await prepararFilas(req.db, periodo, companyId);
        if (filas.length === 0) {
            return res.status(404).json({ success: false, message: `No hay liquidaciones aprobadas de ${empresa.business_name} en ${nombrePeriodo(periodo.year, periodo.month)}.` });
        }

        const conErrores = filas.filter(f => f.errores.length > 0);
        if (conErrores.length > 0) {
            return res.status(422).json({
                success: false,
                message: `${conErrores.length} trabajador(es) con errores: corríjalos antes de descargar (la DT rechazaría el archivo).`,
                errores: conErrores.map(f => ({ ...f.trabajador, errores: f.errores })),
            });
        }

        const contenido = armarCsv(filas.map(f => f.valores));
        await registrarEvento(req.db, { ...periodo, tipo: 'archivo_lre', companyId, userId: req.user?.id || null, detalle: `${nombreArchivo(empresa.national_identifier, periodo)} · ${filas.length} trabajadores` });
        res.setHeader('Content-Type', 'text/csv; charset=windows-1252');
        res.setHeader('Content-Disposition', `attachment; filename="${nombreArchivo(empresa.national_identifier, periodo)}"`);
        return res.send(Buffer.from(contenido, 'latin1'));
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al generar el LRE.', error: error.message });
    }
};

/**
 * Vista previa JSON del LRE para mostrar en el frontend.
 */
const previewLRE = async (req, res) => {
    try {
        const { year, month } = req.query;

        if (!year || !month) {
            return res.status(400).json({ success: false, message: 'year y month son requeridos.' });
        }

        const liquidaciones = await req.db('monthly_payrolls').where({ year, month });

        const n = v => parseFloat(v) || 0;

        const preview = liquidaciones.map(liq => {
            const employee  = liq.employee_data       ? JSON.parse(liq.employee_data)       : {};
            const templates = liq.payroll_template    ? JSON.parse(liq.payroll_template)    : [];
            const details   = liq.calculation_details ? JSON.parse(liq.calculation_details) : {};
            const afp       = details.afpInstitution  || {};
            const salud     = details.saludInstitution || {};

            const getAmount = (code) => {
                const pt = templates.find(t => t.sysConcept?.remunerationBook?.code === code);
                return n(pt?.amount);
            };

            return {
                rut:             employee.document_number,
                nombre:          `${employee.name || ''} ${employee.lastname || ''}`.trim(),
                afp:             afp.name || null,
                salud:           salud.name || null,
                totalHaberes:    n(liq.total_haberes),
                totalDescuentos: n(liq.total_descuentos),
                liquido:         n(liq.liquido_a_pagar),
                status:          liq.status,
                conceptos: {
                    sueldoBase:       getAmount('2101') || n(details.contract?.sueldo_base),
                    sobresueldo:      getAmount('2102') + n(liq.monto_horas_extra),
                    gratificacion:    getAmount('2106'),
                    colacion:         getAmount('2301'),
                    movilizacion:     getAmount('2302'),
                    afpDesc:          getAmount('3141'),
                    salud:            getAmount('3143'),
                    cesantia:         getAmount('3151'),
                    impuesto:         getAmount('3161'),
                    otrosDesc:        getAmount('3185') + n(liq.descuento_prestamos) + n(liq.descuento_licencias) + n(liq.descuento_asistencia),
                    horasExtra:       n(liq.monto_horas_extra),
                    descPrestamos:    n(liq.descuento_prestamos),
                    descLicencias:    n(liq.descuento_licencias),
                    descAsistencia:   n(liq.descuento_asistencia),
                }
            };
        });

        return res.status(200).json({ success: true, data: { year, month, registros: preview } });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error.', error: error.message });
    }
};

module.exports = { generateLRE, revisionLRE, previewLRE, prepararFilas };
