/**
 * Pago de remuneraciones al banco: un archivo por empresa (cuenta de origen de la empresa),
 * con las liquidaciones APROBADAS del período (las pagadas ya se pagaron).
 *
 * Cada descarga crea un lote de pago (pagos_lotes + pagos_lote_detalle). Una liquidación no
 * puede estar en dos lotes vigentes: para volver a generar hay que reemplazar el lote anterior.
 *
 * GET  /api/banco/revision?year=&month=                       revisión por empresa
 * GET  /api/banco/download?year=&month=&company_id=[&reemplazar=1]
 * GET  /api/banco/lotes?year=&month=
 * POST /api/banco/lotes/:id/anular  { motivo }                 (admin)
 */
const crypto = require('crypto');
const { cargarLiquidacionesAprobadas, agruparPorEmpresa } = require('../utils/nominaPeriodo');
const { filasTrabajador, erroresEmpresa, armarArchivo } = require('../utils/banco/generador');
const { formatoParaBanco } = require('../utils/banco/formatos');
const { separarRut } = require('../utils/previred/generador');
const { nombrePeriodo } = require('../utils/procesoService');
const { registrarEvento } = require('../utils/periodoCerrado');
const { leerPeriodo } = require('./PreviredController');

const LISTA_BANCOS = 1;
const LISTA_FORMAS_PAGO = 19;
const VIGENTES = ['generado', 'pagado'];
const pesos = (n) => `$${Math.round(n).toLocaleString('es-CL')}`;

/** Catálogos de bancos y formas de pago (listas configurables del tenant). */
const cargarCatalogos = async (db) => {
    const valores = await db('sys_values_lists')
        .whereIn('sys_lists_id', [LISTA_BANCOS, LISTA_FORMAS_PAGO])
        .whereNull('deleted_at')
        .select('id', 'sys_lists_id', 'item', 'name', 'value_a');
    const bancos = {};
    const formas = {};
    for (const v of valores) {
        if (v.sys_lists_id === LISTA_BANCOS) bancos[v.id] = { nombre: v.name, codigo: parseInt(v.value_a, 10) || 0 };
        else formas[v.id] = { item: v.item, nombre: v.name, nomina: parseInt(v.value_a, 10) === 1 };
    }
    const nombrePorCodigo = {};
    for (const b of Object.values(bancos)) if (b.codigo && !nombrePorCodigo[b.codigo]) nombrePorCodigo[b.codigo] = b.nombre;
    return { bancos, formas, nombrePorCodigo };
};

/** Liquidaciones del período con sus filas de pago y validaciones. */
const prepararPagos = async (db, periodo, companyId = null, opciones = {}) => {
    const items = await cargarLiquidacionesAprobadas(db, periodo, companyId, opciones);
    if (items.length === 0) return [];
    const ids = [...new Set(items.map(it => it.trabajador.employee_id))];
    const [pagos, catalogos, enLotes] = await Promise.all([
        db('user_payment_method').whereIn('user_personal_info_id', ids).orderBy('id'),
        cargarCatalogos(db),
        db('pagos_lote_detalle as d').join('pagos_lotes as l', 'l.id', 'd.lote_id')
            .whereIn('d.payroll_id', items.map(it => it.trabajador.payroll_id))
            .whereIn('l.status', VIGENTES)
            .select('d.payroll_id', 'd.monto', 'l.id as lote_id', 'l.status', 'l.created_at'),
    ]);

    return items.map((it) => {
        const t = it.trabajador;
        const loteDe = enLotes.filter(l => l.payroll_id === t.payroll_id);
        if (it.status === 'paid') {
            return { ...it, filas: [], errores: [], advertencias: [], lotes: loteDe, nota: 'pagada' };
        }
        const r = filasTrabajador({
            trabajador: t,
            liquido:    it.liquidacion.totales.liquido,
            pagos:      pagos.filter(p => p.user_personal_info_id === t.employee_id),
            bancos:     catalogos.bancos,
            formas:     catalogos.formas,
        });
        if (loteDe.length) {
            const enLote = loteDe.reduce((s, l) => s + (parseFloat(l.monto) || 0), 0);
            const total = r.filas.reduce((s, f) => s + f.monto, 0);
            r.advertencias.push(`Ya está en el lote #${loteDe[0].lote_id}${enLote !== total ? ` por ${pesos(enLote)} (hoy ${pesos(total)}): reemplace el lote` : ''}.`);
        }
        return { ...it, ...r, lotes: loteDe };
    });
};

/**
 * GET /api/banco/revision?year=&month=
 */
const revision = async (req, res) => {
    try {
        const periodo = leerPeriodo(req.query);
        if (!periodo) return res.status(400).json({ success: false, message: 'Período inválido.' });

        const [items, empresas, catalogos, lotes] = await Promise.all([
            prepararPagos(req.db, periodo, null, { incluirBorradores: true }),
            req.db('sys_companies').whereNull('deleted_at'),
            cargarCatalogos(req.db),
            req.db('pagos_lotes').where(periodo).orderBy('id', 'desc'),
        ]);
        const codigosValidos = new Set(Object.keys(catalogos.nombrePorCodigo).map(Number));

        const grupos = agruparPorEmpresa(items.map(it => ({
            companyId:    it.companyId,
            status:       it.status,
            trabajador:   it.trabajador,
            lineas:       it.filas,
            errores:      it.errores,
            advertencias: it.nota === 'pagada' ? ['Ya pagada: no va en el archivo.'] : it.advertencias,
        })), empresas);

        const data = grupos.map((g) => {
            const empresa = empresas.find(e => e.id === g.company_id);
            const formato = empresa ? formatoParaBanco(empresa.banco_codigo) : null;
            const errEmpresa = empresa ? erroresEmpresa(empresa, codigosValidos) : [];
            const porPagar = items.filter(it => it.companyId === g.company_id && it.status === 'approved');
            const filas = porPagar.flatMap(it => it.filas);
            const detalle = [];
            if (empresa?.banco_codigo) {
                detalle.push(`Cuenta de origen: ${catalogos.nombrePorCodigo[empresa.banco_codigo] || `banco ${empresa.banco_codigo}`} ${empresa.numero_cuenta || ''}`.trim());
            }
            if (formato) detalle.push(`Formato: ${formato.nombre}${formato.validado ? '' : ' — sin validar con el banco'}`);
            detalle.push(`${filas.length} pago(s) por ${pesos(filas.reduce((s, f) => s + f.monto, 0))}`);
            return {
                ...g,
                errores_empresa: errEmpresa,
                detalle,
                lotes: lotes.filter(l => l.company_id === g.company_id),
                listo: g.listo && errEmpresa.length === 0 && filas.length > 0,
            };
        });

        return res.status(200).json({
            success: true,
            periodo: { ...periodo, nombre: nombrePeriodo(periodo.year, periodo.month) },
            borradores: items.filter(it => it.status === 'draft').length,
            data,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al revisar el pago al banco.', error: error.message });
    }
};

/**
 * GET /api/banco/download?year=&month=&company_id=[&reemplazar=1]
 */
const download = async (req, res) => {
    try {
        const periodo = leerPeriodo(req.query);
        const companyId = parseInt(req.query.company_id, 10);
        if (!periodo || !companyId) {
            return res.status(400).json({ success: false, message: 'year, month y company_id son requeridos.' });
        }
        const nombre = nombrePeriodo(periodo.year, periodo.month);

        const [empresa, catalogos] = await Promise.all([
            req.db('sys_companies').where('id', companyId).first(),
            cargarCatalogos(req.db),
        ]);
        const errEmpresa = erroresEmpresa(empresa, new Set(Object.keys(catalogos.nombrePorCodigo).map(Number)));
        if (errEmpresa.length) return res.status(422).json({ success: false, message: errEmpresa.join(' '), errores: errEmpresa });

        const items = (await prepararPagos(req.db, periodo, companyId)).filter(it => it.status === 'approved');
        if (items.length === 0) {
            return res.status(404).json({ success: false, message: `No hay liquidaciones aprobadas por pagar de ${empresa.business_name} en ${nombre}.` });
        }
        const conErrores = items.filter(it => it.errores.length);
        if (conErrores.length) {
            return res.status(422).json({
                success: false,
                message: `${conErrores.length} trabajador(es) con errores: corríjalos antes de descargar.`,
                errores: conErrores.map(it => ({ ...it.trabajador, errores: it.errores })),
            });
        }

        const conFilas = items.filter(it => it.filas.length);
        const filas = conFilas.flatMap(it => it.filas.map(f => ({ ...f, payroll_id: it.trabajador.payroll_id, employee_id: it.trabajador.employee_id })));
        if (filas.length === 0) {
            return res.status(404).json({ success: false, message: 'Ningún trabajador se paga por transferencia en este período.' });
        }

        // Control de duplicados: una liquidación en un lote vigente no se vuelve a pagar
        const lotesPrevios = [...new Set(conFilas.flatMap(it => it.lotes.map(l => l.lote_id)))];
        if (lotesPrevios.length) {
            const previos = await req.db('pagos_lotes').whereIn('id', lotesPrevios);
            if (previos.some(l => l.status === 'pagado')) {
                return res.status(409).json({ success: false, message: `Hay liquidaciones en un lote ya pagado (#${previos.filter(l => l.status === 'pagado').map(l => l.id).join(', #')}). No se puede generar de nuevo.` });
            }
            if (req.query.reemplazar !== '1') {
                return res.status(409).json({
                    success: false,
                    puede_reemplazar: true,
                    lotes: lotesPrevios,
                    message: `Ya se generó el lote #${lotesPrevios.join(', #')} con estas liquidaciones. Si lo reemplaza, el archivo anterior queda anulado: no lo cargue en el banco.`,
                });
            }
        }

        const formato = formatoParaBanco(empresa.banco_codigo);
        const contenido = armarArchivo(formato, empresa, filas, periodo);
        const mm = String(periodo.month).padStart(2, '0');
        const rut = separarRut(empresa.national_identifier).numero || companyId;
        const total = filas.reduce((s, f) => s + f.monto, 0);
        const userId = req.user?.id || null;

        const loteId = await req.db.transaction(async (trx) => {
            if (lotesPrevios.length) {
                await trx('pagos_lotes').whereIn('id', lotesPrevios).where('status', 'generado')
                    .update({ status: 'anulado', motivo_anulacion: 'Reemplazado por un nuevo archivo' });
            }
            const [id] = await trx('pagos_lotes').insert({
                ...periodo,
                company_id:     companyId,
                formato:        formato.id,
                banco_origen:   parseInt(empresa.banco_codigo, 10),
                cuenta_origen:  String(empresa.numero_cuenta || '').trim(),
                cantidad:       filas.length,
                total,
                archivo_hash:   crypto.createHash('sha256').update(contenido).digest('hex'),
                created_by:     userId,
            });
            const archivo = `PagoRemuneraciones_${rut}_${periodo.year}${mm}_lote${id}.${formato.tipo === 'separado' ? 'csv' : 'txt'}`;
            await trx('pagos_lotes').where('id', id).update({ archivo_nombre: archivo });
            await trx('pagos_lote_detalle').insert(filas.map(f => ({
                lote_id:       id,
                payroll_id:    f.payroll_id,
                employee_id:   f.employee_id,
                rut:           `${f.rut}-${f.dv}`,
                nombre:        String(f.nombre).slice(0, 150),
                banco_codigo:  f.banco,
                tipo_cuenta:   f.tipo,
                numero_cuenta: f.numero_cuenta,
                monto:         f.monto,
            })));
            return id;
        });
        const lote = await req.db('pagos_lotes').where('id', loteId).first();

        await registrarEvento(req.db, { ...periodo, tipo: 'archivo_banco', companyId, userId,
            detalle: `${lote.archivo_nombre} · ${filas.length} pagos · ${pesos(total)}${lotesPrevios.length ? ` · reemplaza lote #${lotesPrevios.join(', #')}` : ''}${formato.validado ? '' : ' · formato sin validar'}` });
        res.setHeader('Content-Type', 'text/plain; charset=us-ascii');
        res.setHeader('Content-Disposition', `attachment; filename="${lote.archivo_nombre}"`);
        res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
        return res.send(Buffer.from(contenido, 'ascii'));
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al generar el archivo del banco.', error: error.message });
    }
};

/**
 * GET /api/banco/lotes?year=&month=
 */
const lotes = async (req, res) => {
    try {
        const periodo = leerPeriodo(req.query);
        if (!periodo) return res.status(400).json({ success: false, message: 'Período inválido.' });
        const data = await req.db('pagos_lotes as l')
            .leftJoin('sys_companies as e', 'e.id', 'l.company_id')
            .leftJoin('users as u', 'u.id', 'l.created_by')
            .leftJoin('user_personal_info as p', 'p.id', 'u.user_personal_info_id')
            .where({ 'l.year': periodo.year, 'l.month': periodo.month })
            .orderBy('l.id', 'desc')
            .select('l.*', 'e.business_name as empresa', req.db.raw("TRIM(CONCAT(COALESCE(p.name,''),' ',COALESCE(p.lastname,''))) as usuario"));
        return res.status(200).json({ success: true, data });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al listar los lotes de pago.', error: error.message });
    }
};

/**
 * POST /api/banco/lotes/:id/anular  { motivo }
 * Solo lotes generados (no pagados): libera sus liquidaciones para un nuevo archivo.
 */
const anularLote = async (req, res) => {
    try {
        const motivo = String(req.body?.motivo || '').trim();
        if (!motivo) return res.status(400).json({ success: false, message: 'Indique el motivo de la anulación.' });
        const lote = await req.db('pagos_lotes').where('id', parseInt(req.params.id, 10)).first();
        if (!lote) return res.status(404).json({ success: false, message: 'Lote no encontrado.' });
        if (lote.status !== 'generado') {
            return res.status(400).json({ success: false, message: `El lote #${lote.id} está ${lote.status}: solo se anulan lotes generados.` });
        }
        await req.db('pagos_lotes').where('id', lote.id).update({ status: 'anulado', motivo_anulacion: motivo.slice(0, 255) });
        await registrarEvento(req.db, { year: lote.year, month: lote.month, tipo: 'anulacion_lote', companyId: lote.company_id,
            userId: req.user?.id || null, detalle: `Lote #${lote.id} anulado: ${motivo}` });
        return res.status(200).json({ success: true, message: `Lote #${lote.id} anulado.` });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al anular el lote.', error: error.message });
    }
};

module.exports = { revision, download, lotes, anularLote, prepararPagos, cargarCatalogos };
