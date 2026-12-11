/**
 * Archivo Previred: formato estándar de largo variable, 105 campos (manual v101, nov-2026).
 * Un archivo por empresa (RUT empleador), solo liquidaciones aprobadas o pagadas del período.
 *
 * GET /api/lre/previred/revision?year=&month=   → revisión por empresa (errores y advertencias)
 * GET /api/lre/previred?year=&month=&company_id= → descarga TXT (bloqueada si hay errores)
 */
const { lineasTrabajador, armarArchivo, separarRut } = require('../utils/previred/generador');
const { nombrePeriodo, isValidPeriodo } = require('../utils/procesoService');
const { cargarLiquidacionesAprobadas, agruparPorEmpresa } = require('../utils/nominaPeriodo');
const { registrarEvento } = require('../utils/periodoCerrado');

const leerPeriodo = (query) => {
    const year = parseInt(query.year, 10);
    const month = parseInt(query.month, 10);
    return isValidPeriodo(year, month) ? { year, month } : null;
};

/**
 * Arma las líneas Previred de cada liquidación aprobada o pagada del período.
 * @returns {Promise<Array>} { companyId, trabajador, lineas, errores, advertencias } por liquidación
 */
const prepararTrabajadores = async (db, periodo, companyId = null, opciones = {}) => {
    const items = await cargarLiquidacionesAprobadas(db, periodo, companyId, opciones);
    return items.map((it) => {
        if (!it.empresa) {
            return { companyId: it.companyId, status: it.status, trabajador: it.trabajador, lineas: [], advertencias: [],
                errores: ['La liquidación no tiene empresa empleadora: asigne la empresa en el contrato y recalcule.'] };
        }
        const resultado = lineasTrabajador({
            periodo,
            liquidacion:   it.liquidacion,
            empleado:      it.empleado,
            healthPension: it.healthPension,
            empresa:       { codigoCcaf: it.empresa.codigoCcaf, codigoMutual: it.empresa.codigoMutual },
            licencias:     it.licencias,
            finiquito:     it.finiquito,
            rimaAnterior:  it.anterior,
        });
        return { companyId: it.companyId, status: it.status, trabajador: it.trabajador, ...resultado };
    });
};

/**
 * GET /api/lre/previred/revision?year=&month=
 */
const revision = async (req, res) => {
    try {
        const periodo = leerPeriodo(req.query);
        if (!periodo) return res.status(400).json({ success: false, message: 'Período inválido.' });

        const [trabajadores, empresas, borradores] = await Promise.all([
            // La revisión incluye borradores: sus errores se ven antes de aprobar (no entran al archivo)
            prepararTrabajadores(req.db, periodo, null, { incluirBorradores: true }),
            req.db('sys_companies').whereNull('deleted_at').select('id', 'business_name', 'national_identifier'),
            req.db('monthly_payrolls').where(periodo).where('status', 'draft').count('* as n').first(),
        ]);

        return res.status(200).json({
            success: true,
            periodo: { ...periodo, nombre: nombrePeriodo(periodo.year, periodo.month) },
            borradores: parseInt(borradores?.n, 10) || 0,
            data: agruparPorEmpresa(trabajadores, empresas),
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al revisar el archivo Previred.', error: error.message });
    }
};

/**
 * GET /api/lre/previred?year=&month=&company_id=
 * TXT en ISO-8859-1, campos separados por ";", fin de línea CRLF.
 */
const descargar = async (req, res) => {
    try {
        const periodo = leerPeriodo(req.query);
        const companyId = parseInt(req.query.company_id, 10);
        if (!periodo || !companyId) {
            return res.status(400).json({ success: false, message: 'year, month y company_id son requeridos.' });
        }

        const empresa = await req.db('sys_companies').where('id', companyId).first();
        if (!empresa) return res.status(404).json({ success: false, message: 'Empresa no encontrada.' });

        const trabajadores = await prepararTrabajadores(req.db, periodo, companyId);
        if (trabajadores.length === 0) {
            return res.status(404).json({ success: false, message: `No hay liquidaciones aprobadas de ${empresa.business_name} en ${nombrePeriodo(periodo.year, periodo.month)}.` });
        }

        const conErrores = trabajadores.filter(t => t.errores.length > 0);
        if (conErrores.length > 0) {
            return res.status(422).json({
                success: false,
                message: `${conErrores.length} trabajador(es) con errores: corríjalos antes de descargar (Previred rechazaría el archivo).`,
                errores: conErrores.map(t => ({ ...t.trabajador, errores: t.errores })),
            });
        }

        const contenido = armarArchivo(trabajadores.flatMap(t => t.lineas));
        const rut = separarRut(empresa.national_identifier).numero || companyId;
        const filename = `Previred_${rut}_${String(periodo.month).padStart(2, '0')}${periodo.year}.txt`;

        await registrarEvento(req.db, { ...periodo, tipo: 'archivo_previred', companyId, userId: req.user?.id || null, detalle: `${filename} · ${trabajadores.length} trabajadores` });
        res.setHeader('Content-Type', 'text/plain; charset=ISO-8859-1');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        return res.send(Buffer.from(contenido, 'latin1'));
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al generar el archivo Previred.', error: error.message });
    }
};

module.exports = { revision, descargar, prepararTrabajadores, leerPeriodo };
