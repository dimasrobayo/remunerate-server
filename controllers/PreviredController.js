/**
 * Archivo Previred: formato estándar de largo variable, 105 campos (manual v101, nov-2026).
 * Un archivo por empresa (RUT empleador), solo liquidaciones aprobadas o pagadas del período.
 *
 * GET /api/lre/previred/revision?year=&month=   → revisión por empresa (errores y advertencias)
 * GET /api/lre/previred?year=&month=&company_id= → descarga TXT (bloqueada si hay errores)
 */
const { lineasTrabajador, armarArchivo, separarRut } = require('../utils/previred/generador');
const { shiftMonth, nombrePeriodo, isValidPeriodo } = require('../utils/procesoService');

const parse = (json, fallback) => {
    if (!json) return fallback;
    try { return typeof json === 'string' ? JSON.parse(json) : json; } catch (_) { return fallback; }
};

const leerPeriodo = (query) => {
    const year = parseInt(query.year, 10);
    const month = parseInt(query.month, 10);
    return isValidPeriodo(year, month) ? { year, month } : null;
};

/**
 * Carga y arma las líneas de todos los trabajadores con liquidación aprobada o pagada del período.
 * @returns {Promise<Array>} un elemento por liquidación con { companyId, trabajador, lineas, errores, advertencias }
 */
const prepararTrabajadores = async (db, { year, month }, companyId = null) => {
    let q = db('monthly_payrolls').where({ year, month }).whereIn('status', ['approved', 'paid']);
    if (companyId) q = q.where('company_id', companyId);
    const liquidaciones = await q.orderBy('id');
    if (liquidaciones.length === 0) return [];

    const ids = liquidaciones.map(l => l.employee_id);
    const anterior = shiftMonth(year, month, -1);
    const inicioPeriodo = `${year}-${String(month).padStart(2, '0')}-01`;

    const [personas, civiles, fichas, finiquitos, previas, empresas] = await Promise.all([
        db('user_personal_info').whereIn('id', ids).select('id', 'gender'),
        db('user_civilian_information as c')
            .leftJoin('sys_countries as p', 'p.id', 'c.nationality')
            .whereIn('c.user_personal_info_id', ids)
            .select('c.user_personal_info_id', 'p.name as pais'),
        db('user_health_pension').whereIn('user_personal_info_id', ids),
        db('user_finiquitos').whereIn('user_personal_info_id', ids).whereNull('deleted_at')
            .where('fecha_termino', '>=', inicioPeriodo),
        db('monthly_payrolls').whereIn('employee_id', ids)
            .where({ year: anterior.year, month: anterior.month })
            .whereIn('status', ['approved', 'paid']),
        db('sys_companies as e')
            .leftJoin('sys_institutions as ccaf', 'ccaf.id', 'e.sys_institutions_id_ccaf')
            .leftJoin('sys_institutions as mut', 'mut.id', 'e.sys_institutions_id_mutual')
            .select('e.id', 'e.business_name', 'e.national_identifier',
                'ccaf.equivalencia_previred as codigo_ccaf', 'mut.equivalencia_previred as codigo_mutual'),
    ]);

    const porId = (rows, key) => Object.fromEntries(rows.map(r => [r[key], r]));
    const persona = porId(personas, 'id');
    const civil = porId(civiles, 'user_personal_info_id');
    const ficha = porId(fichas, 'user_personal_info_id');
    const empresa = porId(empresas, 'id');
    const previa = porId(previas, 'employee_id');

    return liquidaciones.map((liq) => {
        const employee = parse(liq.employee_data, {});
        const details  = parse(liq.calculation_details, {});
        const emp      = empresa[liq.company_id];
        const prev     = previa[liq.employee_id];
        const finiquito = finiquitos
            .filter(f => f.user_personal_info_id === liq.employee_id)
            .sort((a, b) => new Date(a.fecha_termino) - new Date(b.fecha_termino))[0] || null;

        const trabajador = {
            employee_id: liq.employee_id,
            payroll_id:  liq.id,
            rut:         employee.document_number || '',
            nombre:      [employee.name, employee.lastname, employee.mother_lastname].filter(Boolean).join(' '),
        };

        if (!emp) {
            return { companyId: liq.company_id || null, trabajador, lineas: [], advertencias: [],
                errores: ['La liquidación no tiene empresa empleadora: asigne la empresa en el contrato y recalcule.'] };
        }

        const resultado = lineasTrabajador({
            periodo: { year, month },
            liquidacion: {
                id:        liq.id,
                employee,
                templates: parse(liq.payroll_template, []),
                resumen:   details.resumen,
                afp:       details.afpInstitution,
                salud:     details.saludInstitution,
                contrato:  details.contract,
            },
            empleado:      { gender: persona[liq.employee_id]?.gender, nacionalidad: civil[liq.employee_id]?.pais },
            healthPension: ficha[liq.employee_id] || {},
            empresa:       { codigoCcaf: emp.codigo_ccaf || '00', codigoMutual: emp.codigo_mutual || '00' },
            licencias:     parse(liq.licencias_data, []),
            finiquito,
            rimaAnterior:  prev ? (parse(prev.calculation_details, {}).resumen?.rentaImponible ?? prev.total_haberes_imponibles) : null,
        });

        return { companyId: liq.company_id, trabajador, ...resultado };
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
            prepararTrabajadores(req.db, periodo),
            req.db('sys_companies').whereNull('deleted_at').select('id', 'business_name', 'national_identifier'),
            req.db('monthly_payrolls').where(periodo).where('status', 'draft').count('* as n').first(),
        ]);

        const grupos = {};
        for (const t of trabajadores) {
            const key = t.companyId || 'sin_empresa';
            if (!grupos[key]) {
                const e = empresas.find(x => x.id === t.companyId);
                grupos[key] = {
                    company_id:  t.companyId || null,
                    empresa:     e ? e.business_name : 'Sin empresa asignada',
                    rut:         e ? e.national_identifier : null,
                    trabajadores: [],
                };
            }
            grupos[key].trabajadores.push({
                ...t.trabajador,
                lineas:       t.lineas.length,
                errores:      t.errores,
                advertencias: t.advertencias,
            });
        }

        const data = Object.values(grupos).map(g => ({
            ...g,
            total_errores:      g.trabajadores.reduce((s, t) => s + t.errores.length, 0),
            total_advertencias: g.trabajadores.reduce((s, t) => s + t.advertencias.length, 0),
            listo: g.company_id !== null && g.trabajadores.every(t => t.errores.length === 0),
        }));

        return res.status(200).json({
            success: true,
            periodo: { ...periodo, nombre: nombrePeriodo(periodo.year, periodo.month) },
            borradores: parseInt(borradores?.n, 10) || 0,
            data,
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

        res.setHeader('Content-Type', 'text/plain; charset=ISO-8859-1');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        return res.send(Buffer.from(contenido, 'latin1'));
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al generar el archivo Previred.', error: error.message });
    }
};

module.exports = { revision, descargar, prepararTrabajadores };
