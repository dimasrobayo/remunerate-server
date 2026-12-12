/**
 * Proceso del mes: estado de cada paso del período y acciones masivas.
 *
 *   1 Indicadores · 2 Cálculo · 3 Aprobación · 4 Pago (banco) · 5 Previred · 6 LRE · 7 Cierre
 *
 * GET  /api/proceso-mes/estado?year=&month=   (por defecto, el mes de proceso vigente)
 * POST /api/proceso-mes/calcular   { year, month }  calcula o recalcula todos los borradores
 * POST /api/proceso-mes/aprobar    { year, month }  aprueba todos los borradores
 * POST /api/proceso-mes/pagar      { year, month }  marca como pagadas todas las aprobadas
 * POST /api/proceso-mes/cerrar     { year, month }  cierra el período (sin borradores)
 * POST /api/proceso-mes/reabrir    { year, month, motivo }  solo administrador
 */
const { nombrePeriodo, isValidPeriodo, getCurrentProceso, getGeneralValues, shiftMonth } = require('../utils/procesoService');
const { calcularLiquidacion, aprobarRegistro, pagarRegistro, desaprobarRegistro } = require('./LiquidationController');
const { asegurarAbierto, responderSiCerrado, registrarEvento } = require('../utils/periodoCerrado');
const { getParametrosLegales } = require('../utils/parametrosLegales');
const { cargarNovedades, resumirNovedades, diferenciasConLiquidacion, limitesMes } = require('../utils/novedades');
const { TIPOS_LICENCIA } = require('./LicenciasController');

// Validación de archivos por liquidación (incluye borradores): los errores se ven antes de aprobar.
// Se cargan en diferido para evitar dependencias circulares entre controladores.
const validarArchivos = async (db, periodo) => {
    const { prepararTrabajadores } = require('./PreviredController');
    const { prepararFilas } = require('./LREController');
    const [previred, lre] = await Promise.all([
        prepararTrabajadores(db, periodo, null, { incluirBorradores: true }),
        prepararFilas(db, periodo, null, { incluirBorradores: true }),
    ]);
    const porPayroll = {};
    const agregar = (lista, archivo) => {
        for (const it of lista) {
            const id = it.trabajador.payroll_id;
            porPayroll[id] = porPayroll[id] || { errores: [] };
            for (const e of it.errores) {
                const msg = `${archivo}: ${e}`;
                if (!porPayroll[id].errores.includes(msg)) porPayroll[id].errores.push(msg);
            }
        }
    };
    agregar(previred, 'Previred');
    agregar(lre, 'LRE');
    return porPayroll;
};

const fechaSql = (d = new Date()) => d.toISOString().slice(0, 19).replace('T', ' ');

/** Período del body/query, o el mes de proceso vigente. null si es inválido. */
const resolverPeriodo = async (db, fuente = {}) => {
    if (fuente.year || fuente.month) {
        const year = parseInt(fuente.year, 10);
        const month = parseInt(fuente.month, 10);
        return isValidPeriodo(year, month) ? { year, month } : null;
    }
    const p = await getCurrentProceso(db);
    return { year: p.year, month: p.month };
};

/**
 * Trabajadores que deben tener liquidación en el período: contrato activo iniciado
 * antes del fin del mes y sin finiquito anterior al inicio del mes.
 */
const trabajadoresDelPeriodo = async (db, { year, month }) => {
    const inicio = `${year}-${String(month).padStart(2, '0')}-01`;
    const fin = new Date(year, month, 0);
    const finStr = `${year}-${String(month).padStart(2, '0')}-${String(fin.getDate()).padStart(2, '0')}`;

    const [contratos, finiquitos] = await Promise.all([
        db('contracts_employees as c')
            .join('user_personal_info as u', 'u.id', 'c.user_personal_info_id')
            .whereNull('c.deleted_at').whereNull('u.deleted_at')
            .where('c.status', 1)
            .where('c.fecha_inicio', '<=', finStr)
            .select('u.id', 'u.name', 'u.lastname', 'u.document_number', 'c.company_id',
                'c.fecha_inicio as contrato_inicio', 'c.sueldo_base'),
        // Solo un finiquito firmado termina la relación laboral (el borrador es una simulación)
        db('user_finiquitos').whereNull('deleted_at').where('status', 'signed')
            .where('fecha_termino', '<', inicio).select('user_personal_info_id'),
    ]);
    const egresados = new Set(finiquitos.map(f => f.user_personal_info_id));
    return contratos.filter(c => !egresados.has(c.id));
};

const fecha = (d) => (d instanceof Date
    ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    : String(d || '').slice(0, 10));
const fechaCorta = (d) => fecha(d).split('-').reverse().join('/');
const pesosCl = (v) => `$${Math.round(parseFloat(v) || 0).toLocaleString('es-CL')}`;
// Art. 58 del Código del Trabajo: descuentos acordados por escrito (como cuotas de préstamos)
// no pueden exceder el 15 % de la remuneración total
const TOPE_DESCUENTO_PRESTAMOS = 0.15;

/**
 * Novedades del período por trabajador, con lo que queda pendiente antes de calcular y las
 * liquidaciones calculadas con novedades distintas a las de hoy.
 */
const construirNovedades = async (db, periodo) => {
    const { inicio, fin } = limitesMes(periodo.year, periodo.month);
    const trabajadores = await trabajadoresDelPeriodo(db, periodo);
    const ids = trabajadores.map(t => t.id);
    const [registros, liquidaciones, empresas, finiquitos] = await Promise.all([
        cargarNovedades(db, periodo, ids),
        db('monthly_payrolls').where(periodo).whereIn('employee_id', ids.length ? ids : [0]),
        db('sys_companies').whereNull('deleted_at').select('id', 'business_name', 'licencia_paga_carencia'),
        db('user_finiquitos').whereIn('user_personal_info_id', ids.length ? ids : [0]).whereNull('deleted_at')
            .whereBetween('fecha_termino', [inicio, fin]).select('user_personal_info_id', 'status', 'fecha_termino'),
    ]);
    const empresaPorId = Object.fromEntries(empresas.map(e => [e.id, e]));
    const liqPorEmpleado = Object.fromEntries(liquidaciones.map(l => [l.employee_id, l]));

    const filas = trabajadores.map((t) => {
        const n = registros[t.id];
        const empresa = empresaPorId[t.company_id];
        const r = resumirNovedades(n, periodo, { empresaPagaCarencia: !!empresa?.licencia_paga_carencia });
        const liq = liqPorEmpleado[t.id] || null;
        const pendientes = [];
        const advertencias = [];

        const licenciasPendientes = n.licencias.filter(l => l.status === 'pendiente');
        for (const l of licenciasPendientes) {
            pendientes.push(`Licencia ${fechaCorta(l.fecha_inicio)} al ${fechaCorta(l.fecha_fin)} pendiente: no se descuenta hasta autorizarla.`);
        }
        const horasPendientes = n.horasExtra.filter(h => h.status === 'pendiente');
        for (const h of horasPendientes) {
            pendientes.push(`${parseFloat(h.horas) || 0} horas extra (${pesosCl(h.monto)}) sin aprobar: no se pagan hasta aprobarlas.`);
        }
        if (r.diasAusencia > 0 && r.diasLicencia > 0) {
            advertencias.push('Tiene inasistencias y licencia en el mes: verifique que no sean los mismos días (se descontarían dos veces).');
        }
        const remuneracion = liq ? parseFloat(liq.total_haberes) || 0 : parseFloat(t.sueldo_base) || 0;
        if (r.descuentoPrestamos > 0 && remuneracion > 0 && r.descuentoPrestamos > remuneracion * TOPE_DESCUENTO_PRESTAMOS) {
            advertencias.push(`Cuotas de préstamos (${pesosCl(r.descuentoPrestamos)}) superan el 15 % de la remuneración (art. 58 del Código del Trabajo).`);
        }

        const movimientos = [];
        const inicioContrato = fecha(t.contrato_inicio);
        if (inicioContrato >= inicio && inicioContrato <= fin) movimientos.push(`Ingresa el ${fechaCorta(inicioContrato)}`);
        for (const f of finiquitos.filter(x => x.user_personal_info_id === t.id)) {
            if (f.status === 'signed') movimientos.push(`Finiquito firmado: termina el ${fechaCorta(f.fecha_termino)}`);
            else advertencias.push(`Finiquito en borrador con término el ${fechaCorta(f.fecha_termino)}: si se firma, recalcule la liquidación.`);
        }

        return {
            employee_id: t.id,
            nombre:      `${t.name || ''} ${t.lastname || ''}`.trim(),
            rut:         t.document_number,
            empresa:     empresa?.business_name || null,
            payroll_id:  liq?.id || null,
            status:      liq?.status || null,
            novedades: {
                dias_ausencia:       r.diasAusencia,
                minutos_atraso:      r.minutosAtraso,
                monto_horas_extra:   r.montoHorasExtra,
                dias_licencia:       r.diasLicencia,
                dias_licencia_descuento: r.diasLicenciaSinGoce,
                descuento_prestamos: r.descuentoPrestamos,
            },
            licencias: n.licencias.map(l => ({
                id: l.id, status: l.status, folio: l.folio, tipo: TIPOS_LICENCIA[l.tipo_licencia] || `Tipo ${l.tipo_licencia}`,
                fecha_inicio: fecha(l.fecha_inicio), fecha_fin: fecha(l.fecha_fin),
            })),
            horas_extra_pendientes: horasPendientes.map(h => ({ id: h.id, horas: parseFloat(h.horas) || 0, monto: parseFloat(h.monto) || 0 })),
            prestamos: n.prestamos.map(p => ({ id: p.id, descripcion: p.descripcion, cuota: parseFloat(p.cuota_mensual) || 0,
                cuota_numero: (p.cuotas_pagadas || 0) + 1, cuotas_total: p.cuotas_total })),
            movimientos,
            pendientes,
            advertencias,
            desactualizada: liq ? diferenciasConLiquidacion(liq, r) : [],
        };
    });

    const conNovedades = (f) => Object.values(f.novedades).some(v => v > 0) || f.pendientes.length || f.movimientos.length;
    return {
        trabajadores: filas.sort((a, b) => a.nombre.localeCompare(b.nombre)),
        resumen: {
            trabajadores:   filas.length,
            con_novedades:  filas.filter(conNovedades).length,
            pendientes:     filas.reduce((s, f) => s + f.pendientes.length, 0),
            advertencias:   filas.reduce((s, f) => s + f.advertencias.length, 0),
            desactualizadas: filas.filter(f => f.desactualizada.length && f.status === 'draft').length,
            aprobadas_desactualizadas: filas.filter(f => f.desactualizada.length && f.status && f.status !== 'draft').length,
        },
    };
};

/**
 * GET /api/proceso-mes/novedades?year=&month=
 */
const novedades = async (req, res) => {
    try {
        const periodo = await resolverPeriodo(req.db, req.query);
        if (!periodo) return res.status(400).json({ success: false, message: 'Período inválido.' });
        const data = await construirNovedades(req.db, periodo);
        return res.status(200).json({ success: true, periodo: { ...periodo, nombre: nombrePeriodo(periodo.year, periodo.month) }, ...data });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al obtener las novedades del mes.', error: error.message });
    }
};

/**
 * Indicadores del período que faltan para calcular bien (y que "Traer desde Previred" completa).
 */
const indicadoresFaltantes = async (gv, { year, month }) => {
    const faltan = [];
    if (gv.origen === 'copia') faltan.push('valores copiados del mes anterior');
    if (gv.expectativa_vida === null) faltan.push('Expectativa de Vida');
    if (gv.rentabilidad_protegida === null) faltan.push('Rentabilidad Protegida');
    if (gv.pct_ccaf_salud === null) faltan.push('CCAF del 7% salud');
    if (!gv.seguro_invalidez_sobrevivencia) faltan.push('SIS');
    try {
        const p = await getParametrosLegales(year, month);
        if (!p.tasasAfp) faltan.push('tasas de AFP');
    } catch (_) {
        faltan.push('parámetros legales');
    }
    return faltan;
};

/**
 * GET /api/proceso-mes/estado
 */
const estado = async (req, res) => {
    try {
        const periodo = await resolverPeriodo(req.db, req.query);
        if (!periodo) return res.status(400).json({ success: false, message: 'Período inválido.' });
        const { year, month } = periodo;
        const anterior = shiftMonth(year, month, -1);

        const [trabajadores, liquidaciones, previas, proceso, generalValues, eventos, empresas, plantillas, sinContrato, validacion, novedadesMes] = await Promise.all([
            trabajadoresDelPeriodo(req.db, periodo),
            req.db('monthly_payrolls').where(periodo)
                .select('id', 'employee_id', 'status', 'liquido_a_pagar', 'company_id', 'employee_data'),
            req.db('monthly_payrolls').where(anterior).whereIn('status', ['approved', 'paid'])
                .select('employee_id', 'liquido_a_pagar'),
            req.db('sys_procesos as p')
                .leftJoin('users as us', 'us.id', 'p.closed_by')
                .leftJoin('user_personal_info as u', 'u.id', 'us.user_personal_info_id')
                .where({ 'p.year': year, 'p.month': month })
                .select('p.*', req.db.raw("CONCAT_WS(' ', u.name, u.lastname) as cerrado_por"))
                .first(),
            getGeneralValues(req.db, year, month),
            req.db('sys_procesos_eventos as e')
                .leftJoin('users as us', 'us.id', 'e.user_id')
                .leftJoin('user_personal_info as u', 'u.id', 'us.user_personal_info_id')
                .where({ 'e.year': year, 'e.month': month })
                .orderBy('e.id', 'desc').limit(30)
                .select('e.*', req.db.raw("CONCAT_WS(' ', u.name, u.lastname) as usuario")),
            req.db('sys_companies').whereNull('deleted_at').select('id', 'business_name'),
            req.db('payroll_templates').whereNull('deleted_at').distinct('user_personal_info_id'),
            // Colaboradores activos sin contrato vigente: no se les puede calcular liquidación
            req.db('user_personal_info as u').whereNull('u.deleted_at')
                .whereNotExists(function () {
                    this.select(1).from('contracts_employees as c')
                        .whereRaw('c.user_personal_info_id = u.id').whereNull('c.deleted_at').where('c.status', 1);
                })
                .select('u.id', 'u.name', 'u.lastname'),
            validarArchivos(req.db, periodo).catch(() => ({})),
            construirNovedades(req.db, periodo).catch(() => null),
        ]);
        const desactualizadaPor = Object.fromEntries((novedadesMes?.trabajadores || []).map(n => [n.employee_id, n.desactualizada]));
        const conPlantilla = new Set(plantillas.map(p => p.user_personal_info_id));

        const liqPorEmpleado = Object.fromEntries(liquidaciones.map(l => [l.employee_id, l]));
        const previaPorEmpleado = Object.fromEntries(previas.map(l => [l.employee_id, parseFloat(l.liquido_a_pagar) || 0]));
        const empresaNombre = Object.fromEntries(empresas.map(e => [e.id, e.business_name]));

        const filas = trabajadores.map((t) => {
            const liq = liqPorEmpleado[t.id];
            const liquido = liq ? parseFloat(liq.liquido_a_pagar) || 0 : null;
            const ant = previaPorEmpleado[t.id] ?? null;
            return {
                employee_id: t.id,
                nombre:      `${t.name || ''} ${t.lastname || ''}`.trim(),
                rut:         t.document_number,
                empresa:     empresaNombre[t.company_id] || null,
                payroll_id:  liq?.id || null,
                status:      liq?.status || null,
                sin_plantilla: !conPlantilla.has(t.id),
                errores_archivos: liq ? (validacion[liq.id]?.errores || []) : [],
                novedades_cambiadas: liq ? (desactualizadaPor[t.id] || []) : [],
                liquido,
                liquido_anterior: ant,
                variacion: liquido !== null && ant ? Math.round(((liquido - ant) / ant) * 1000) / 10 : null,
            };
        });
        // Liquidaciones del período de personas sin contrato activo (ej. finiquitadas en el mes)
        const enLista = new Set(filas.map(f => f.employee_id));
        for (const l of liquidaciones.filter(x => !enLista.has(x.employee_id))) {
            let emp = {};
            try { emp = JSON.parse(l.employee_data || '{}'); } catch (_) { /* sin datos */ }
            const liquido = parseFloat(l.liquido_a_pagar) || 0;
            const ant = previaPorEmpleado[l.employee_id] ?? null;
            filas.push({
                employee_id: l.employee_id, nombre: `${emp.name || ''} ${emp.lastname || ''}`.trim(), rut: emp.document_number,
                empresa: empresaNombre[l.company_id] || null, payroll_id: l.id, status: l.status, liquido,
                liquido_anterior: ant, variacion: ant ? Math.round(((liquido - ant) / ant) * 1000) / 10 : null,
                errores_archivos: validacion[l.id]?.errores || [],
            });
        }

        const contar = (st) => filas.filter(f => f.status === st).length;
        const ultimoEvento = (tipo) => eventos.find(e => e.tipo === tipo) || null;

        return res.status(200).json({
            success: true,
            periodo: { year, month, nombre: nombrePeriodo(year, month) },
            cierre: {
                cerrado:     proceso?.status === 'cerrado',
                cerrado_en:  proceso?.closed_at || null,
                cerrado_por: proceso?.cerrado_por || null,
            },
            indicadores: generalValues ? {
                origen: generalValues.origen,
                faltantes: await indicadoresFaltantes(generalValues, periodo),
            } : null,
            resumen: {
                trabajadores:   filas.length,
                sin_liquidacion: filas.filter(f => !f.status).length,
                draft:    contar('draft'),
                approved: contar('approved'),
                paid:     contar('paid'),
                liquido_total: filas.reduce((s, f) => s + (f.liquido || 0), 0),
                sin_plantilla: filas.filter(f => f.sin_plantilla && !f.status).length,
                con_errores_archivos: filas.filter(f => f.errores_archivos?.length).length,
                borradores_con_errores: filas.filter(f => f.status === 'draft' && f.errores_archivos?.length).length,
            },
            novedades: novedadesMes ? novedadesMes.resumen : null,
            sin_contrato: sinContrato.map(u => ({ employee_id: u.id, nombre: `${u.name || ''} ${u.lastname || ''}`.trim() })),
            archivos: {
                banco:    ultimoEvento('archivo_banco'),
                previred: ultimoEvento('archivo_previred'),
                lre:      ultimoEvento('archivo_lre'),
            },
            trabajadores: filas.sort((a, b) => a.nombre.localeCompare(b.nombre)),
            eventos,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al obtener el estado del proceso.', error: error.message });
    }
};

/**
 * POST /api/proceso-mes/calcular — calcula a quienes no tienen liquidación y recalcula los borradores.
 * Las aprobadas y pagadas no se tocan.
 */
const calcularTodas = async (req, res) => {
    try {
        const periodo = await resolverPeriodo(req.db, req.body);
        if (!periodo) return res.status(400).json({ success: false, message: 'Período inválido.' });
        await asegurarAbierto(req.db, periodo.year, periodo.month);

        const [trabajadores, cerradas] = await Promise.all([
            trabajadoresDelPeriodo(req.db, periodo),
            req.db('monthly_payrolls').where(periodo).whereIn('status', ['approved', 'paid']).select('employee_id'),
        ]);
        const yaAprobadas = new Set(cerradas.map(c => c.employee_id));
        const pendientes = trabajadores.filter(t => !yaAprobadas.has(t.id));

        const errores = [];
        let calculadas = 0;
        for (const t of pendientes) {
            const r = await calcularLiquidacion(req, { userId: t.id, ...periodo });
            if (r.status === 200) calculadas += 1;
            else errores.push({ employee_id: t.id, nombre: `${t.name} ${t.lastname}`.trim(), message: r.payload?.message || 'Error desconocido.' });
        }

        return res.status(200).json({
            success: errores.length === 0,
            message: `${calculadas} de ${pendientes.length} liquidaciones calculadas en ${nombrePeriodo(periodo.year, periodo.month)}.`,
            data: { total: pendientes.length, calculadas, errores },
        });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: 'Error al calcular las liquidaciones.', error: error.message });
    }
};

const PARTICIPIO = { aprobar: 'aprobadas', pagar: 'marcadas como pagadas', desaprobar: 'devueltas a borrador (cuotas de préstamos revertidas)' };

/** Aplica `accion` a cada liquidación del período en estado `desde`. */
const accionMasiva = (desde, accion, verbo) => async (req, res) => {
    try {
        const periodo = await resolverPeriodo(req.db, req.body);
        if (!periodo) return res.status(400).json({ success: false, message: 'Período inválido.' });
        await asegurarAbierto(req.db, periodo.year, periodo.month);

        const registros = await req.db('monthly_payrolls').where({ ...periodo, status: desde });
        const errores = [];
        let hechas = 0;
        for (const r of registros) {
            try {
                await accion(req.db, r, req.user?.id || null);
                hechas += 1;
            } catch (e) {
                errores.push({ payroll_id: r.id, message: e.message });
            }
        }
        if (verbo === 'desaprobar' && hechas > 0) {
            await registrarEvento(req.db, { ...periodo, tipo: 'desaprobacion', userId: req.user?.id || null, detalle: `${hechas} liquidaciones devueltas a borrador` });
        }
        return res.status(200).json({
            success: errores.length === 0,
            message: registros.length === 0
                ? `No hay liquidaciones para ${verbo} en ${nombrePeriodo(periodo.year, periodo.month)}.`
                : `${hechas} de ${registros.length} liquidaciones ${PARTICIPIO[verbo]}.`,
            data: { total: registros.length, hechas, errores },
        });
    } catch (error) {
        if (responderSiCerrado(res, error)) return;
        return res.status(500).json({ success: false, message: `Error al ${verbo} las liquidaciones.`, error: error.message });
    }
};

const aprobarTodas = accionMasiva('draft', (db, r, userId) => aprobarRegistro(db, r, userId), 'aprobar');
const pagarTodas   = accionMasiva('approved', (db, r) => pagarRegistro(db, r), 'pagar');
const desaprobarTodas = accionMasiva('approved', (db, r) => desaprobarRegistro(db, r), 'desaprobar');

/**
 * POST /api/proceso-mes/cerrar — solo si no quedan borradores ni trabajadores sin liquidación.
 */
const cerrar = async (req, res) => {
    try {
        const periodo = await resolverPeriodo(req.db, req.body);
        if (!periodo) return res.status(400).json({ success: false, message: 'Período inválido.' });
        const nombre = nombrePeriodo(periodo.year, periodo.month);

        const p = await req.db('sys_procesos').where(periodo).first();
        if (!p) return res.status(404).json({ success: false, message: `${nombre} no está registrado como mes de proceso.` });
        if (p.status === 'cerrado') return res.status(400).json({ success: false, message: `${nombre} ya está cerrado.` });

        const [trabajadores, liquidaciones] = await Promise.all([
            trabajadoresDelPeriodo(req.db, periodo),
            req.db('monthly_payrolls').where(periodo).select('employee_id', 'status'),
        ]);
        const borradores = liquidaciones.filter(l => l.status === 'draft').length;
        const conLiquidacion = new Set(liquidaciones.map(l => l.employee_id));
        const sinLiquidacion = trabajadores.filter(t => !conLiquidacion.has(t.id)).length;
        if (borradores || sinLiquidacion) {
            return res.status(422).json({
                success: false,
                message: `No se puede cerrar ${nombre}: ${[
                    borradores && `${borradores} liquidación(es) en borrador`,
                    sinLiquidacion && `${sinLiquidacion} trabajador(es) sin liquidación`,
                ].filter(Boolean).join(' y ')}.`,
            });
        }

        await req.db('sys_procesos').where(periodo).update({
            status: 'cerrado', closed_at: fechaSql(), closed_by: req.user?.id || null,
        });
        await registrarEvento(req.db, { ...periodo, tipo: 'cierre', userId: req.user?.id || null });
        return res.status(200).json({ success: true, message: `${nombre} cerrado. Sus liquidaciones y novedades quedan bloqueadas.` });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al cerrar el período.', error: error.message });
    }
};

/**
 * POST /api/proceso-mes/reabrir — solo administrador, con motivo (queda registrado).
 */
const reabrir = async (req, res) => {
    try {
        const periodo = await resolverPeriodo(req.db, req.body);
        if (!periodo) return res.status(400).json({ success: false, message: 'Período inválido.' });
        const motivo = String(req.body.motivo || '').trim();
        if (motivo.length < 5) return res.status(400).json({ success: false, message: 'Indique el motivo de la reapertura.' });

        const p = await req.db('sys_procesos').where(periodo).first();
        if (p?.status !== 'cerrado') return res.status(400).json({ success: false, message: 'El período no está cerrado.' });

        await req.db('sys_procesos').where(periodo).update({
            status: 'abierto', reopened_at: fechaSql(), reopened_by: req.user?.id || null,
        });
        await registrarEvento(req.db, { ...periodo, tipo: 'reapertura', userId: req.user?.id || null, detalle: motivo.slice(0, 255) });
        return res.status(200).json({ success: true, message: `${nombrePeriodo(periodo.year, periodo.month)} reabierto.` });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al reabrir el período.', error: error.message });
    }
};

module.exports = { estado, novedades, construirNovedades, calcularTodas, aprobarTodas, desaprobarTodas, pagarTodas, cerrar, reabrir, trabajadoresDelPeriodo };
