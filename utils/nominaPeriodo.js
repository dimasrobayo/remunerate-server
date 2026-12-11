/**
 * Carga, para un período, las liquidaciones aprobadas o pagadas con todo lo que necesitan
 * los archivos de nómina (Previred y LRE): resumen del motor, ficha previsional, empresa,
 * licencias, finiquito y liquidación del mes anterior.
 */
const { shiftMonth } = require('./procesoService');

const parse = (json, fallback) => {
    if (!json) return fallback;
    try { return typeof json === 'string' ? JSON.parse(json) : json; } catch (_) { return fallback; }
};

/**
 * Los códigos LRE de la copia de la plantilla se reemplazan por los ACTUALES de cada concepto
 * (sys_concepts → sys_libro_remuneraciones_electrico). Los montos quedan congelados; solo se corrige
 * la clasificación. Así, corregir un código en Conceptos arregla también meses aprobados o pagados.
 * Cada concepto cuyo código cambió queda marcado con `codigoAnterior`.
 */
const actualizarCodigos = (templates, codigoPorConcepto) => templates.map((t) => {
    const id = t?.sys_concept_id ?? t?.sysConcept?.id;
    const actual = codigoPorConcepto[id];
    const copia = t?.sysConcept?.remunerationBook?.code;
    if (!actual || String(actual) === String(copia)) return t;
    return {
        ...t,
        codigoAnterior: copia,
        sysConcept: { ...t.sysConcept, remunerationBook: { ...(t.sysConcept?.remunerationBook || {}), code: String(actual) } },
    };
});

/**
 * @param {Object} opciones  { incluirBorradores }: la revisión incluye borradores (para ver errores
 *                           antes de aprobar); la descarga del archivo, solo aprobadas y pagadas.
 * @returns {Promise<Array>} un elemento por liquidación:
 *   { liq, status, trabajador, liquidacion, empleado, healthPension, empresa, licencias, finiquito, anterior }
 *   empresa = null si la liquidación no tiene empresa empleadora.
 */
const cargarLiquidacionesAprobadas = async (db, { year, month }, companyId = null, { incluirBorradores = false } = {}) => {
    const estados = incluirBorradores ? ['draft', 'approved', 'paid'] : ['approved', 'paid'];
    let q = db('monthly_payrolls').where({ year, month }).whereIn('status', estados);
    if (companyId) q = q.where('company_id', companyId);
    const liquidaciones = await q.orderBy('id');
    if (liquidaciones.length === 0) return [];

    const ids = liquidaciones.map(l => l.employee_id);
    const ant = shiftMonth(year, month, -1);
    const inicioPeriodo = `${year}-${String(month).padStart(2, '0')}-01`;

    const [personas, civiles, fichas, finiquitos, previas, empresas, codigos] = await Promise.all([
        db('user_personal_info').whereIn('id', ids).select('id', 'gender'),
        db('user_civilian_information as c')
            .leftJoin('sys_countries as p', 'p.id', 'c.nationality')
            .whereIn('c.user_personal_info_id', ids)
            .select('c.user_personal_info_id', 'p.name as pais'),
        db('user_health_pension').whereIn('user_personal_info_id', ids),
        db('user_finiquitos').whereIn('user_personal_info_id', ids).whereNull('deleted_at').where('status', 'signed')
            .where('fecha_termino', '>=', inicioPeriodo),
        db('monthly_payrolls').whereIn('employee_id', ids)
            .where({ year: ant.year, month: ant.month })
            .whereIn('status', ['approved', 'paid']),
        db('sys_companies as e')
            .leftJoin('sys_institutions as ccaf', 'ccaf.id', 'e.sys_institutions_id_ccaf')
            .leftJoin('sys_institutions as mut', 'mut.id', 'e.sys_institutions_id_mutual')
            .leftJoin('sys_community as com', 'com.id', 'e.sys_community_id')
            .select('e.id', 'e.business_name', 'e.national_identifier', 'com.comuna',
                'ccaf.equivalencia_previred as codigo_ccaf', 'mut.equivalencia_previred as codigo_mutual'),
        db('sys_concepts as c')
            .join('sys_libro_remuneraciones_electrico as rb', 'rb.id', 'c.sys_libro_remuneraciones_electrico_id')
            .select('c.id', 'rb.code'),
    ]);
    const codigoPorConcepto = Object.fromEntries(codigos.map(c => [c.id, c.code]));

    const porId = (rows, key) => Object.fromEntries(rows.map(r => [r[key], r]));
    const persona = porId(personas, 'id');
    const civil = porId(civiles, 'user_personal_info_id');
    const ficha = porId(fichas, 'user_personal_info_id');
    const empresa = porId(empresas, 'id');
    const previa = porId(previas, 'employee_id');

    return liquidaciones.map((liq) => {
        const employee = parse(liq.employee_data, {});
        const details  = parse(liq.calculation_details, {});
        const emp      = empresa[liq.company_id] || null;
        const prev     = previa[liq.employee_id];
        const finiquito = finiquitos
            .filter(f => f.user_personal_info_id === liq.employee_id)
            .sort((a, b) => new Date(a.fecha_termino) - new Date(b.fecha_termino))[0] || null;

        return {
            liq,
            status:    liq.status,
            companyId: liq.company_id || null,
            trabajador: {
                employee_id: liq.employee_id,
                payroll_id:  liq.id,
                rut:         employee.document_number || '',
                nombre:      [employee.name, employee.lastname, employee.mother_lastname].filter(Boolean).join(' '),
            },
            liquidacion: {
                id:        liq.id,
                employee,
                templates: actualizarCodigos(parse(liq.payroll_template, []), codigoPorConcepto),
                resumen:   details.resumen,
                afp:       details.afpInstitution,
                salud:     details.saludInstitution,
                contrato:  details.contract,
                saludPlan: details.saludPlan || null,
                totales: {
                    horasExtra:      parseFloat(liq.monto_horas_extra) || 0,
                    prestamos:       parseFloat(liq.descuento_prestamos) || 0,
                    licencias:       parseFloat(liq.descuento_licencias) || 0,
                    asistencia:      parseFloat(liq.descuento_asistencia) || 0,
                    diasLicencia:    parseFloat(liq.dias_licencia) || 0,
                    liquido:         parseFloat(liq.liquido_a_pagar) || 0,
                },
            },
            empleado:      { gender: persona[liq.employee_id]?.gender, nacionalidad: civil[liq.employee_id]?.pais },
            healthPension: ficha[liq.employee_id] || {},
            empresa: emp && {
                id:           emp.id,
                nombre:       emp.business_name,
                rut:          emp.national_identifier,
                comuna:       emp.comuna,
                codigoCcaf:   emp.codigo_ccaf || '00',
                codigoMutual: emp.codigo_mutual || '00',
            },
            licencias: parse(liq.licencias_data, []),
            finiquito,
            anterior: prev ? (parse(prev.calculation_details, {}).resumen?.rentaImponible ?? prev.total_haberes_imponibles) : null,
        };
    });
};

/**
 * Agrupa por empresa el resultado de un generador ({ errores, advertencias, ... } por trabajador)
 * para la pantalla de revisión.
 */
const agruparPorEmpresa = (items, empresas) => {
    const grupos = {};
    for (const it of items) {
        const key = it.companyId || 'sin_empresa';
        if (!grupos[key]) {
            const e = empresas.find(x => x.id === it.companyId);
            grupos[key] = {
                company_id:   it.companyId || null,
                empresa:      e ? e.business_name : 'Sin empresa asignada',
                rut:          e ? e.national_identifier : null,
                trabajadores: [],
            };
        }
        grupos[key].trabajadores.push({
            ...it.trabajador,
            status:       it.status,
            lineas:       it.lineas ? it.lineas.length : 1,
            errores:      it.errores,
            advertencias: it.advertencias,
        });
    }
    // Listo para descargar: hay liquidaciones aprobadas/pagadas y ninguna de ellas tiene errores
    // (los errores de borradores se muestran, pero no bloquean el archivo, que no los incluye)
    const enArchivo = (t) => t.status !== 'draft';
    return Object.values(grupos).map(g => ({
        ...g,
        total_errores:      g.trabajadores.reduce((s, t) => s + t.errores.length, 0),
        total_advertencias: g.trabajadores.reduce((s, t) => s + t.advertencias.length, 0),
        borradores:         g.trabajadores.filter(t => !enArchivo(t)).length,
        listo: g.company_id !== null
            && g.trabajadores.some(enArchivo)
            && g.trabajadores.filter(enArchivo).every(t => t.errores.length === 0),
    }));
};

module.exports = { cargarLiquidacionesAprobadas, agruparPorEmpresa, actualizarCodigos };
