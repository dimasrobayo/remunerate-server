/**
 * Generador del Libro de Remuneraciones Electrónico (Dirección del Trabajo).
 * Una fila por trabajador con los 147 conceptos del Anexo 1 del manual (v8.0, marzo 2023),
 * separados por ";", con fila de encabezados. Fechas dd/mm/aaaa, montos enteros positivos,
 * conceptos opcionales sin valor quedan vacíos.
 *
 * Funciones puras: reciben los datos ya cargados (utils/nominaPeriodo.js).
 */
const C = require('./codigos');
const { separarRut } = require('../previred/generador');

const num = (v) => {
    const n = parseFloat(String(v ?? '').replace(',', '.'));
    return isNaN(n) ? 0 : n;
};

const aFecha = (v) => {
    if (!v) return null;
    const s = v instanceof Date
        ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`
        : String(v).slice(0, 10);
    const d = new Date(`${s}T00:00:00`);
    return isNaN(d) ? null : d;
};

/** Fecha dd/mm/aaaa. */
const fecha = (v) => {
    const d = aFecha(v);
    return d ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}` : '';
};

/** Número con coma decimal para los campos que lo permiten (1115, 1116, 1132). */
const decimal = (v) => {
    const n = Math.round(num(v) * 100) / 100;
    return Number.isInteger(n) ? String(n) : String(n).replace('.', ',');
};

const codigoDe = (t) => parseInt(t?.sysConcept?.remunerationBook?.code, 10);

/**
 * Construye la fila LRE de un trabajador.
 *
 * @param {Object} ctx  { periodo, liquidacion, healthPension, empresa, finiquito }
 *   liquidacion: { employee, templates, resumen, afp, salud, contrato, totales }
 *   empresa:     { comuna, codigoCcaf, codigoMutual }
 * @returns {{ valores: Object, errores: string[], advertencias: string[] }}  valores: código → texto
 */
const filaTrabajador = (ctx) => {
    const { periodo: p, liquidacion: liq, healthPension = {}, empresa = {} } = ctx;
    const errores = [];
    const advertencias = [];
    const r = liq.resumen || {};
    const tot = liq.totales || {};
    const v = {};

    if (!r.aportesEmpleador || r.diasTrabajados === undefined) {
        errores.push('La liquidación se calculó con una versión anterior del motor: recalcúlela antes de generar el LRE.');
        return { valores: v, errores, advertencias };
    }

    // Códigos LRE corregidos en Conceptos después de calcular (ver utils/nominaPeriodo.js)
    for (const t of liq.templates || []) {
        if (t.codigoAnterior) advertencias.push(`"${t.sysConcept?.name}" se informa con su código actual ${t.sysConcept?.remunerationBook?.code} (la liquidación se calculó con ${t.codigoAnterior}).`);
    }

    // ── 1. Identificación del trabajador (11xx) ──
    const rut = separarRut(liq.employee?.document_number);
    if (!rut.valido) errores.push(`RUT inválido (${liq.employee?.document_number || 'vacío'}).`);
    v[1101] = `${rut.numero}-${rut.dv}`;

    const inicio = aFecha(liq.contrato?.fecha_inicio);
    if (!inicio) errores.push('Contrato sin fecha de inicio.');
    v[1102] = fecha(inicio);

    const ultimoDia = new Date(p.year, p.month, 0);
    const termino = aFecha(ctx.finiquito?.fecha_termino);
    if (termino && termino <= ultimoDia) {
        v[1103] = fecha(termino);
        const causal = C.CAUSAL_DESDE_FINIQUITO[ctx.finiquito.causal];
        if (!causal) errores.push(`Causal de término "${ctx.finiquito.causal}" sin equivalencia en la Tabla 1 del LRE: para el Art. 160 se debe indicar el numeral y la letra.`);
        v[1104] = causal ? String(causal) : '';
    } else {
        v[1103] = '';
        v[1104] = '';
    }

    const comuna = C.codigoComuna(empresa.comuna);
    if (!comuna) errores.push(`Comuna de prestación de servicios sin código LRE (empresa en "${empresa.comuna || 'sin comuna'}").`);
    v[1105] = comuna ? String(C.regionDeComuna(comuna)) : '';
    v[1106] = comuna ? String(comuna) : '';

    const tipo = r.tipoTrabajador ?? 0;
    const regimen = r.regimen || 'AFP';
    v[1170] = '1';  // Impuesto Único de Segunda Categoría
    v[1146] = '0';  // Técnico extranjero (Ley 18.156)
    v[1107] = String(String(liq.contrato?.jornada_parcial) === 'true' ? C.JORNADA.PARCIAL : C.JORNADA.ORDINARIA);
    v[1108] = tipo === 9 ? '3' : '0';           // pensionado con invalidez parcial
    v[1109] = [1, 2].includes(tipo) ? '1' : '0'; // pensionado

    const codAfp = String(liq.afp?.equivalencia_previred || '').padStart(2, '0');
    if (regimen === 'AFP') {
        const afp = C.AFP_DESDE_PREVIRED[codAfp];
        if (!afp || afp === C.SIN_AFP) errores.push(`AFP sin equivalencia en la Tabla 9 del LRE (${liq.afp?.name || 'sin AFP'}).`);
        v[1141] = String(afp || C.SIN_AFP);
        v[1142] = '0';
    } else if (regimen === 'INP') {
        const ips = C.ipsDesdePrevired(liq.afp?.equivalencia_previred);
        if (!ips) errores.push(`Ex caja IPS sin equivalencia en la Tabla 10 del LRE (${liq.afp?.name || 'sin ex caja'}).`);
        v[1141] = String(C.SIN_AFP);
        v[1142] = ips ? String(ips) : '0';
    } else {
        v[1141] = String(C.SIN_AFP);
        v[1142] = '0';
    }

    const codSalud = String(liq.salud?.equivalencia_previred || '07').padStart(2, '0');
    const salud = C.SALUD_DESDE_PREVIRED[codSalud];
    if (!salud) errores.push(`Institución de salud sin equivalencia en la Tabla 11 del LRE (${liq.salud?.name || codSalud}).`);
    v[1143] = salud ? String(salud) : '';

    v[1151] = r.cesantia?.tipo === 'no_cotiza' ? '0' : '1';
    v[1110] = String(parseInt(empresa.codigoCcaf, 10) || 0);
    v[1152] = String(parseInt(empresa.codigoMutual, 10) || 0);
    if (parseInt(empresa.codigoCcaf, 10) > 4) errores.push(`CCAF de la empresa fuera de la Tabla 13 del LRE (código ${empresa.codigoCcaf}).`);

    const cargas = r.asignacionFamiliar?.cargas || {};
    const tramo = String(r.asignacionFamiliar?.tramo || '').toUpperCase();
    v[1111] = String(cargas.simples || 0);
    v[1112] = String(cargas.maternales || 0);
    v[1113] = String(cargas.invalidez || 0);
    v[1114] = ['A', 'B', 'C', 'D'].includes(tramo) ? tramo : 'S';
    for (let c = 1171; c <= 1180; c++) v[c] = '';
    v[1115] = decimal(r.diasTrabajados);
    v[1116] = tot.diasLicencia ? decimal(tot.diasLicencia) : '';
    v[1117] = '';
    v[1118] = '0';
    v[1154] = '';
    v[1155] = '0';
    v[1157] = '0';
    v[1131] = '0';
    v[1132] = '';

    // ── 2-3. Haberes (2xxx) y descuentos (3xxx) desde la plantilla, por código LRE ──
    const montos = {};
    const sumar = (cod, monto) => { montos[cod] = (montos[cod] || 0) + Math.round(num(monto)); };
    for (const t of liq.templates || []) {
        const cod = codigoDe(t);
        const monto = Math.round(num(t.amount));
        if (!cod || !monto) continue;
        // La categoría de la plantilla (1-2 haber, 3-4 descuento) debe coincidir con el código LRE
        const esDescuentoEnPlantilla = [3, 4].includes(t.payroll_templates_type);
        if (C.esHaber(cod) === esDescuentoEnPlantilla && cod < 4000) {
            errores.push(`El concepto "${t.sysConcept?.name}" (código ${cod}) está clasificado como ${esDescuentoEnPlantilla ? 'descuento' : 'haber'} en la plantilla del colaborador, pero su código LRE es de ${C.esHaber(cod) ? 'haber' : 'descuento'}: corrija la plantilla y recalcule (la liquidación está mal calculada).`);
            continue;
        }
        if (!C.CODIGOS.has(cod) || cod >= 4000) {
            errores.push(`El concepto "${t.sysConcept?.name}" tiene el código ${cod}, que no existe en el LRE: asígnele un código válido en Conceptos.`);
            continue;
        }
        sumar(cod, monto);
    }
    // Horas extra → sobresueldo; préstamos → descuento por anticipos y préstamos
    if (tot.horasExtra) sumar(2102, tot.horasExtra);
    if (tot.prestamos) sumar(3188, tot.prestamos);
    // Inasistencias, atrasos y días de licencia sin goce reducen el sueldo pagado
    const descuentoDias = Math.round(num(tot.asistencia) + num(tot.licencias));
    if (descuentoDias) {
        sumar(2101, -descuentoDias);
        if ((montos[2101] || 0) < 0) errores.push('Los descuentos por inasistencias o licencias superan el sueldo: revise la liquidación.');
    }

    // ── 4. Aportes del empleador (41xx) ──
    const ap = r.aportesEmpleador;
    sumar(4151, ap.cesantia);
    sumar(4152, ap.accidentesTrabajo);
    sumar(4155, ap.sis);
    if (ap.expectativaVida || ap.rentabilidadProtegida || ap.afpEmpleador) {
        advertencias.push('Los aportes del empleador de la Ley 21.735 (Expectativa de Vida, Rentabilidad Protegida y 0,1% a la AFP) no tienen código en el manual LRE vigente: no se incluyen en el archivo.');
    }

    // Conceptos 2xxx-4xxx: obligatorios con 0, opcionales vacíos si no hay monto
    for (const c of C.CONCEPTOS) {
        if (c.codigo < 2000 || c.codigo >= 5000) continue;
        const m = montos[c.codigo];
        v[c.codigo] = m ? String(Math.max(0, m)) : (c.obligatorio ? '0' : '');
    }

    // ── 5. Totales (5xxx) ──
    const suma = (filtro) => Object.entries(montos).filter(([k]) => filtro(+k)).reduce((s, [, m]) => s + m, 0);
    const en = (lista) => (k) => lista.includes(k);
    const t5210 = suma(k => k >= 2100 && k < 2200);
    const t5220 = suma(k => k >= 2200 && k < 2300);
    const t5230 = suma(k => k >= 2300 && k < 2400);
    const t5240 = suma(k => k >= 2400 && k < 2500);
    const t5201 = t5210 + t5220 + t5230 + t5240;
    const t5301 = suma(k => k >= 3000 && k < 4000);
    const t5361 = suma(en(C.IMPUESTOS_REMUNERACIONES));
    const t5362 = suma(en(C.IMPUESTOS_INDEMNIZACIONES));
    const t5341 = suma(en(C.COTIZACIONES_TRABAJADOR));
    const t5302 = t5301 - t5361 - t5362 - t5341;
    const t5410 = suma(k => k >= 4000 && k < 5000);
    const t5501 = t5201 - t5301;
    const t5564 = suma(en(C.INDEMNIZACIONES_TRIBUTABLES));
    const t5565 = suma(en(C.INDEMNIZACIONES_NO_TRIBUTABLES));

    Object.assign(v, {
        5201: t5201, 5210: t5210, 5220: t5220, 5230: t5230, 5240: t5240,
        5301: t5301, 5361: t5361, 5362: t5362 || '', 5341: t5341, 5302: t5302,
        5410: t5410, 5501: t5501,
        5502: (t5564 + t5565) || '', 5564: t5564, 5565: t5565 || '',
    });
    for (const k of [5201, 5210, 5220, 5230, 5240, 5301, 5361, 5341, 5302, 5410, 5501, 5564]) v[k] = String(v[k]);
    for (const k of [5362, 5502, 5565]) v[k] = v[k] === '' ? '' : String(v[k]);

    if (t5501 < 0) errores.push('Total líquido negativo.');
    if (tot.liquido && Math.abs(t5501 - Math.round(tot.liquido)) > 1) {
        errores.push(`El líquido del LRE ($${t5501.toLocaleString('es-CL')}) no cuadra con el de la liquidación ($${Math.round(tot.liquido).toLocaleString('es-CL')}).`);
    }

    // Obligatorios sin valor
    const faltan = C.CONCEPTOS.filter(c => c.obligatorio && (v[c.codigo] === undefined || v[c.codigo] === '')).map(c => c.codigo);
    if (faltan.length) errores.push(`Conceptos obligatorios sin valor: ${faltan.join(', ')}.`);

    return { valores: v, errores, advertencias };
};

/**
 * CSV del LRE: fila de encabezados + una fila por trabajador, ";" y CRLF.
 */
const armarCsv = (filas) => {
    const header = C.CONCEPTOS.map(C.encabezado).join(';');
    const lineas = filas.map(f => C.CONCEPTOS.map(c => {
        const valor = f[c.codigo] ?? '';
        return String(valor).replace(/[;\r\n]/g, ' ').slice(0, 40);
    }).join(';'));
    return [header, ...lineas].join('\r\n') + '\r\n';
};

/** Nombre de archivo exigido por la DT: rutempleador_aaaamm (RUT con DV, sin puntos ni guion). */
const nombreArchivo = (rutEmpresa, { year, month }) => {
    const r = separarRut(rutEmpresa);
    return `${r.numero}${r.dv}_${year}${String(month).padStart(2, '0')}.csv`;
};

module.exports = { filaTrabajador, armarCsv, nombreArchivo, fecha, decimal };
