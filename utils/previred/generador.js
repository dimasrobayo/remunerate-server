/**
 * Generador del archivo Previred, formato estándar de largo variable (105 campos separados por ";").
 * Manual: docs/referencias/previred/formato-105-campos.md (v101, nov-2026).
 *
 * Funciones puras: reciben los datos ya cargados (liquidación aprobada con su resumen del motor,
 * ficha previsional, empresa, licencias y finiquito del período) y devuelven las líneas del archivo
 * más los errores (bloquean la descarga) y advertencias de cada trabajador.
 */
const C = require('./codigos');

const num = (v) => {
    const n = parseFloat(String(v ?? '').replace(',', '.'));
    return isNaN(n) ? 0 : n;
};

// ─── Formatos ─────────────────────────────────────────────────────────────────

/** Entero sin decimales ni signo (los montos negativos se informan como error aparte). */
const entero = (v) => String(Math.max(0, Math.round(num(v))));

/** Tasa con dos enteros y dos decimales: 13.18 → "13,18", 0 → "00,00". */
const tasa = (v) => {
    const [ent, dec] = num(v).toFixed(2).split('.');
    return `${ent.padStart(2, '0')},${dec}`;
};

/** Período mmaaaa. */
const periodo = (year, month) => `${String(month).padStart(2, '0')}${year}`;

const aFecha = (v) => {
    if (!v) return null;
    const s = v instanceof Date ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}` : String(v).slice(0, 10);
    const d = new Date(`${s}T00:00:00`);
    return isNaN(d) ? null : d;
};

/** Fecha dd-mm-aaaa. */
const fecha = (v) => {
    const d = aFecha(v);
    if (!d) return '';
    return `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;
};

/**
 * Texto alfabético para apellidos y nombres: solo letras (con tildes y ñ), espacios, apóstrofo y guion,
 * máximo 30 caracteres. Devuelve { valor, truncado }.
 */
const alfabetico = (texto, max = 30) => {
    const limpio = String(texto || '')
        .replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ' -]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toUpperCase();
    return { valor: limpio.slice(0, max).trim(), truncado: limpio.length > max };
};

/** Separa y valida un RUT chileno ("12.345.678-9"). */
const separarRut = (rut) => {
    const limpio = String(rut || '').replace(/[^0-9kK]/g, '').toUpperCase();
    const cuerpo = limpio.slice(0, -1);
    const dv     = limpio.slice(-1);
    let suma = 0;
    let factor = 2;
    for (let i = cuerpo.length - 1; i >= 0; i--) {
        suma += parseInt(cuerpo[i], 10) * factor;
        factor = factor === 7 ? 2 : factor + 1;
    }
    const resto = 11 - (suma % 11);
    const esperado = resto === 11 ? '0' : resto === 10 ? 'K' : String(resto);
    return { numero: String(parseInt(cuerpo, 10) || ''), dv, valido: cuerpo.length > 0 && dv === esperado };
};

/** Código de 2 dígitos ("8" → "08"). */
const codigo2 = (v) => (v === null || v === undefined || v === '' ? '' : String(v).padStart(2, '0'));

// ─── Movimientos de personal ──────────────────────────────────────────────────

/**
 * Movimientos del período, ordenados por fecha: ingreso (1 o 7), retiro (2) y licencias (3 o 6).
 * La fecha desde se recorta al inicio del período (el manual exige que esté dentro de él).
 */
const movimientosDelPeriodo = ({ periodo: p, contrato, finiquito, licencias = [], codigoSalud, codigoMutual }) => {
    const inicio = new Date(p.year, p.month - 1, 1);
    const fin    = new Date(p.year, p.month, 0);
    const dentro = (d) => d && d >= inicio && d <= fin;
    const movs   = [];

    const ingreso = aFecha(contrato?.fecha_inicio);
    if (dentro(ingreso)) {
        const plazo = /plazo|obra|faena/i.test(contrato?.tipo_contrato || '');
        movs.push({ codigo: plazo ? C.MOVIMIENTO.CONTRATACION_PLAZO : C.MOVIMIENTO.CONTRATACION_INDEF, desde: ingreso, hasta: null });
    }

    for (const l of licencias) {
        const desde = aFecha(l.fecha_inicio);
        const hasta = aFecha(l.fecha_fin);
        if (!desde || !hasta || hasta < inicio || desde > fin) continue;
        const laboral = C.TIPOS_LICENCIA_LABORAL.includes(parseInt(l.tipo_licencia, 10));
        movs.push({
            codigo:  laboral ? C.MOVIMIENTO.ACCIDENTE_TRABAJO : C.MOVIMIENTO.SUBSIDIO,
            desde:   desde < inicio ? inicio : desde,
            hasta,
            pagador: laboral ? C.PAGADOR_SUBSIDIO_MUTUAL[codigoMutual || '00'] : C.PAGADOR_SUBSIDIO_SALUD[codigoSalud],
        });
    }

    const retiro = aFecha(finiquito?.fecha_termino);
    if (dentro(retiro)) movs.push({ codigo: C.MOVIMIENTO.RETIRO, desde: null, hasta: retiro });

    return movs.sort((a, b) => (a.desde || a.hasta) - (b.desde || b.hasta));
};

// ─── Línea de un trabajador ───────────────────────────────────────────────────

const montoCodigo = (templates, code) => (templates || [])
    .filter(t => t?.sysConcept?.remunerationBook?.code === code)
    .reduce((s, t) => s + num(t.amount), 0);

/**
 * Construye las líneas Previred de un trabajador.
 *
 * @param {Object} ctx
 *   periodo        { year, month }
 *   liquidacion    { id, employee, templates, resumen, afp, salud, contrato }
 *   empleado       { gender, nacionalidad }  (nacionalidad: nombre del país)
 *   healthPension  ficha previsional actual (FUN, tramo, cargas)
 *   empresa        { codigoCcaf, codigoMutual }  (códigos Previred, '00' si no tiene)
 *   licencias      licencias autorizadas que tocan el período
 *   finiquito      { fecha_termino } o null
 *   rimaAnterior   renta imponible del mes anterior (para licencias)
 * @returns {{ lineas: string[][], errores: string[], advertencias: string[] }}
 */
const lineasTrabajador = (ctx) => {
    const { periodo: p, liquidacion: liq, empleado = {}, healthPension = {}, empresa = {} } = ctx;
    const errores = [];
    const advertencias = [];
    const r = liq.resumen || {};

    if (!r.aportesEmpleador || r.diasTrabajados === undefined) {
        errores.push('La liquidación se calculó con una versión anterior del motor: recalcúlela antes de generar Previred.');
        return { lineas: [], errores, advertencias };
    }

    // Códigos LRE corregidos en Conceptos después de calcular (ver utils/nominaPeriodo.js)
    for (const t of liq.templates || []) {
        if (t.codigoAnterior) advertencias.push(`"${t.sysConcept?.name}" se informa con su código actual ${t.sysConcept?.remunerationBook?.code} (la liquidación se calculó con ${t.codigoAnterior}).`);
    }

    // Plantilla: un descuento clasificado como haber (o al revés) deja la liquidación mal calculada
    for (const t of liq.templates || []) {
        const cod = parseInt(t?.sysConcept?.remunerationBook?.code, 10);
        if (!cod || !num(t.amount)) continue;
        const esDescuento = [3, 4].includes(t.payroll_templates_type);
        if ((cod >= 2000 && cod < 3000 && esDescuento) || (cod >= 3000 && cod < 4000 && !esDescuento)) {
            errores.push(`El concepto "${t.sysConcept?.name}" (código ${cod}) está clasificado como ${esDescuento ? 'descuento' : 'haber'} en la plantilla: corrija la plantilla y recalcule (la liquidación está mal calculada).`);
        }
    }

    // ── Trabajador ──
    const rut = separarRut(liq.employee?.document_number);
    if (!rut.valido) errores.push(`RUT inválido (${liq.employee?.document_number || 'vacío'}).`);

    const paterno = alfabetico(liq.employee?.lastname);
    const materno = alfabetico(liq.employee?.mother_lastname);
    const nombres = alfabetico(liq.employee?.name);
    if (paterno.valor.length < 2) errores.push('Apellido paterno con menos de 2 caracteres.');
    if (nombres.valor.length < 2) errores.push('Nombres con menos de 2 caracteres.');
    [paterno, materno, nombres].forEach(t => t.truncado && advertencias.push(`"${t.valor}…" se recortó a 30 caracteres.`));

    const gender = String(empleado.gender || '').toLowerCase();
    const sexo = gender.startsWith('f') ? 'F' : gender.startsWith('m') ? 'M' : '';
    if (!sexo) errores.push('Sexo no informado en la ficha.');
    const nacionalidad = /chile/i.test(empleado.nacionalidad || 'Chile') ? '0' : '1';

    const regimen = r.regimen || 'AFP';
    const tipoTrabajador = r.tipoTrabajador ?? 0;
    const diasTrabajados = Math.max(0, Math.min(30, Math.round(num(r.diasTrabajados))));

    // ── Instituciones ──
    const codigoAfp   = regimen === 'AFP' ? codigo2(liq.afp?.equivalencia_previred) : '00';
    const codigoSalud = codigo2(liq.salud?.equivalencia_previred) || C.FONASA;
    const esFonasa    = codigoSalud === C.FONASA;
    const codigoCcaf  = codigo2(empresa.codigoCcaf) || '00';
    const codigoMutual = codigo2(empresa.codigoMutual) || '00';

    if (regimen === 'AFP' && !C.CODIGOS_AFP.includes(codigoAfp)) errores.push(`Código AFP inválido o sin informar (${codigoAfp || 'vacío'}): revise la AFP en Instituciones.`);
    if (regimen === 'AFP' && codigoAfp === '00' && tipoTrabajador !== 2) errores.push('Trabajador en régimen AFP sin AFP asignada.');
    if (!C.CODIGOS_SALUD.includes(codigoSalud)) errores.push(`Código de institución de salud inválido (${codigoSalud}).`);
    if (!C.CODIGOS_CCAF.includes(codigoCcaf)) errores.push(`Código CCAF de la empresa no existe en la Tabla 18 de Previred (${codigoCcaf}).`);
    if (!C.CODIGOS_MUTUAL.includes(codigoMutual)) errores.push(`Código de mutualidad de la empresa no existe en la Tabla 19 de Previred (${codigoMutual}).`);

    // Régimen IPS: la "AFP/Caja" de la ficha debe ser una ex caja (código de 4 dígitos, Tabla 14),
    // no una AFP (2 dígitos, Tabla 10).
    const equivExCaja  = String(liq.afp?.equivalencia_previred || '').trim();
    const codigoExCaja = regimen === 'INP' ? equivExCaja : '0000';
    if (regimen === 'INP' && (!/^\d{4}$/.test(equivExCaja) || equivExCaja === '0000')) {
        errores.push(liq.afp?.name
            ? `Sistema de pensión "antiguo" (IPS) pero tiene asignada "${liq.afp.name}", que no es una ex caja: corrija la AFP/Caja o el sistema de pensión en la ficha.`
            : 'Trabajador en IPS sin ex caja asignada (Tabla 14).');
    }

    // ── Montos ──
    const t = liq.templates || [];
    const ap = r.aportesEmpleador;
    const salud = r.salud || {};
    const baseAfp = Math.round(num(r.baseImponibleAfp));
    const asignacion = Math.round(montoCodigo(t, '2311'));
    const cotizacionPension = Math.round(montoCodigo(t, '3141'));
    const cesantiaTrabajador = Math.round(montoCodigo(t, '3151'));
    const tramo = String(r.asignacionFamiliar?.tramo || healthPension.family_allowance_section || 'D').replace(/^tramo_/i, '').toUpperCase() || 'D';
    const cargas = r.asignacionFamiliar?.cargas || {};
    const cotizaAfc = (r.cesantia?.tipo || '') !== 'no_cotiza';
    const sinMutual = codigoMutual === '00';
    const conCcaf = codigoCcaf !== '00';

    if (!['A', 'B', 'C', 'D'].includes(tramo)) errores.push(`Tramo de asignación familiar inválido (${tramo}).`);
    if (tramo === 'D' && asignacion > 0) errores.push('Tramo D con asignación familiar mayor a 0.');

    // ── Movimientos de personal ──
    const movs = movimientosDelPeriodo({
        periodo: p, contrato: liq.contrato, finiquito: ctx.finiquito, licencias: ctx.licencias,
        codigoSalud, codigoMutual,
    });
    const principal = movs[0] || { codigo: C.MOVIMIENTO.SIN_MOVIMIENTO };
    if (diasTrabajados === 0 && principal.codigo === C.MOVIMIENTO.SIN_MOVIMIENTO) {
        errores.push('Días trabajados = 0 sin movimiento de personal.');
    }
    if (diasTrabajados < 30 && movs.length === 0 && num(r.descuentoAusencia) > 0) {
        advertencias.push('Tiene inasistencias: se informan como días no trabajados, sin movimiento 11 (las inasistencias no registran fechas).');
    }
    const conLicencia = movs.some(m => [C.MOVIMIENTO.SUBSIDIO, C.MOVIMIENTO.ACCIDENTE_TRABAJO].includes(m.codigo));
    let rima = 0;
    if (conLicencia) {
        rima = Math.round(num(ctx.rimaAnterior));
        if (!rima) {
            rima = Math.round(num(r.rentaImponible));
            advertencias.push('Licencia sin liquidación del mes anterior: la renta imponible del mes anterior (RIMA) se informa con la del mes actual.');
        }
    }
    if (regimen === 'INP' && cotizacionPension === 0 && diasTrabajados > 0 && tipoTrabajador !== 2) {
        errores.push('Trabajador en IPS sin cotización obligatoria.');
    }
    if (regimen === 'AFP' && ![2, 8].includes(tipoTrabajador) && diasTrabajados > 0 && (baseAfp === 0 || cotizacionPension === 0)) {
        errores.push('Trabajador en AFP con renta imponible o cotización en 0.');
    }

    // FUN del mes: copia guardada en la liquidación; si es anterior a esa copia, el de la ficha actual
    const fun = String((liq.saludPlan ? liq.saludPlan.fun : healthPension.fun) || '').trim().slice(0, 16);
    if (!esFonasa && !fun) advertencias.push('Isapre sin número de FUN.');

    const cotizaIsapre = !esFonasa;
    // Fonasa/ISL: renta imponible del campo 64 (régimen AFP informa el tope AFP)
    const rentaIpsIslFonasa = regimen === 'INP' || esFonasa || sinMutual ? baseAfp : 0;

    // ── Los 105 campos de la línea principal ──
    const L = new Array(C.TOTAL_CAMPOS + 1).fill('');
    const set = (n, v) => { L[n] = v; };

    // 1. Trabajador
    set(1, rut.numero); set(2, rut.dv); set(3, paterno.valor); set(4, materno.valor); set(5, nombres.valor);
    set(6, sexo); set(7, nacionalidad); set(8, '01');
    set(9, periodo(p.year, p.month)); set(10, periodo(p.year, p.month));
    set(11, regimen); set(12, String(tipoTrabajador)); set(13, String(diasTrabajados)); set(14, '00');
    set(15, String(principal.codigo));
    set(16, C.MOV_CON_FECHA_DESDE.includes(principal.codigo) ? fecha(principal.desde) : '');
    set(17, C.MOV_CON_FECHA_HASTA.includes(principal.codigo) ? fecha(principal.hasta) : '');
    set(18, tramo);
    set(19, entero(cargas.simples)); set(20, entero(cargas.maternales)); set(21, entero(cargas.invalidez));
    set(22, entero(asignacion)); set(23, '0'); set(24, '0'); set(25, 'N');
    // 2. AFP
    const cotizaAfp = regimen === 'AFP' && ![2, 8].includes(tipoTrabajador);
    set(26, codigoAfp || '00');
    set(27, entero(cotizaAfp || ap.sis > 0 || ap.expectativaVida > 0 ? baseAfp : 0));
    // Total a pagar a la AFP: cotización del trabajador + aporte del empleador a la cuenta individual
    // (Ley 21.735, columna "Total a Pagar" de los indicadores de Previred)
    set(28, entero(regimen === 'AFP' ? cotizacionPension + (ap.afpEmpleador || 0) : 0));
    set(29, entero(ap.sis));
    set(30, '0'); set(31, '0'); set(32, '00,00'); set(33, '0'); set(34, '0');
    set(35, ''); set(36, ''); set(37, ''); set(38, '00,00'); set(39, '0');
    // 3-4. APVI / APVC
    set(40, '000'); set(41, ''); set(42, '0'); set(43, '0'); set(44, '0');
    set(45, '000'); set(46, ''); set(47, '0'); set(48, '0'); set(49, '0');
    // 5. Afiliado voluntario
    set(50, '0'); set(51, ''); set(52, ''); set(53, ''); set(54, ''); set(55, '0');
    set(56, ''); set(57, ''); set(58, '0'); set(59, '0'); set(60, '0'); set(61, '0');
    // 6. IPS – ISL – Fonasa
    set(62, codigoExCaja);
    set(63, regimen === 'INP' ? tasa(liq.afp?.value) : '00,00');
    set(64, entero(rentaIpsIslFonasa));
    set(65, entero(regimen === 'INP' ? cotizacionPension : 0));
    set(66, '0'); set(67, '0000'); set(68, '00,00'); set(69, '0');
    set(70, entero(esFonasa ? salud.fonasa ?? salud.total : 0));
    set(71, entero(sinMutual ? ap.accidentesTrabajo : 0));
    set(72, '0');
    set(73, entero(conCcaf ? 0 : asignacion));
    set(74, '0');
    // 7. Salud
    set(75, codigoSalud);
    set(76, cotizaIsapre ? fun : '');
    set(77, entero(cotizaIsapre ? baseAfp : 0));
    set(78, '1'); // plan informado en pesos
    set(79, entero(cotizaIsapre ? salud.total : 0));
    set(80, entero(cotizaIsapre ? salud.obligatoria : 0));
    set(81, entero(cotizaIsapre ? salud.adicional : 0));
    set(82, '0');
    // 8. CCAF
    set(83, codigoCcaf);
    set(84, entero(conCcaf ? baseAfp : 0));
    set(85, '0'); set(86, '0'); set(87, '0'); set(88, '0'); set(89, '0');
    set(90, entero(conCcaf && esFonasa ? salud.ccaf : 0));
    set(91, entero(conCcaf ? asignacion : 0));
    set(92, entero(rima));
    set(93, String(liq.contrato?.jornada_parcial) === 'true' ? '2' : '1');
    set(94, entero(ap.expectativaVida));
    set(95, entero(ap.rentabilidadProtegida));
    // 9. Mutualidad
    set(96, codigoMutual);
    set(97, entero(sinMutual ? 0 : baseAfp));
    set(98, entero(sinMutual ? 0 : ap.accidentesTrabajo));
    set(99, '0');
    // 10. Seguro de cesantía
    set(100, entero(cotizaAfc ? r.baseImponibleCesantia : 0));
    set(101, entero(cotizaAfc ? cesantiaTrabajador : 0));
    set(102, entero(cotizaAfc ? ap.cesantia : 0));
    // 11. Pagador de subsidios (licencia del movimiento principal)
    const pagador = principal.pagador ? separarRut(principal.pagador) : null;
    set(103, pagador ? pagador.numero : '0');
    set(104, pagador ? pagador.dv : '');
    // 12. Centro de costo
    set(105, '');

    const lineas = [L.slice(1)];

    // ── Líneas adicionales (tipo 01) por cada movimiento de personal extra ──
    for (const m of movs.slice(1)) {
        const A = lineaAdicional(L, m);
        lineas.push(A.slice(1));
    }

    return { lineas, errores, advertencias };
};

/**
 * Línea tipo 01 (nuevo movimiento de personal): datos del trabajador y códigos de institución,
 * montos en 0 (los montos van solo en la línea principal).
 */
const lineaAdicional = (principal, mov) => {
    const A = new Array(C.TOTAL_CAMPOS + 1).fill('0');
    const copiar = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 18, 25, 26, 62, 75, 83, 93, 96];
    copiar.forEach(n => { A[n] = principal[n]; });
    // Alfanuméricos y tasas sin valor
    [35, 36, 37, 41, 46, 51, 52, 53, 54, 56, 57, 76, 104, 105].forEach(n => { A[n] = ''; });
    [32, 38, 63, 68].forEach(n => { A[n] = '00,00'; });
    A[40] = '000'; A[45] = '000'; A[67] = '0000';
    A[13] = '0';
    A[14] = '01';
    A[15] = String(mov.codigo);
    A[16] = C.MOV_CON_FECHA_DESDE.includes(mov.codigo) ? fecha(mov.desde) : '';
    A[17] = C.MOV_CON_FECHA_HASTA.includes(mov.codigo) ? fecha(mov.hasta) : '';
    if (mov.pagador) {
        const pg = separarRut(mov.pagador);
        A[103] = pg.numero;
        A[104] = pg.dv;
    }
    return A;
};

/**
 * Archivo completo: una o más líneas por trabajador, campos separados por ";", fin de línea CRLF.
 */
const armarArchivo = (lineas) => lineas.map(l => {
    if (l.length !== C.TOTAL_CAMPOS) throw new Error(`Línea con ${l.length} campos (se esperan ${C.TOTAL_CAMPOS}).`);
    return l.join(';');
}).join('\r\n') + '\r\n';

module.exports = {
    lineasTrabajador,
    armarArchivo,
    movimientosDelPeriodo,
    // formatos (exportados para tests)
    separarRut,
    alfabetico,
    tasa,
    fecha,
    periodo,
    entero,
};
