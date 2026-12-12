/**
 * Nómina de pago de remuneraciones al banco: validación por trabajador y armado del archivo
 * según una definición de formato (utils/banco/formatos.js).
 *
 * El archivo va en ASCII (sin tildes ni ñ) con fin de línea CRLF, que es lo que aceptan
 * los portales de empresas de los bancos chilenos.
 */
const { separarRut } = require('../previred/generador');

// Forma de pago (sys_lists_id = 19) → tipo de cuenta
const TIPO_CUENTA_POR_FORMA = { actacorr: 'corriente', actavista: 'vista', actarut: 'vista', actaahorro: 'ahorro' };
const BANCO_ESTADO = 12;

/** Texto en ASCII imprimible: sin tildes, ñ → n, sin el separador del archivo. */
const ascii = (valor, separador = '') => String(valor ?? '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[ñÑ]/g, (c) => (c === 'ñ' ? 'n' : 'N'))
    .replace(/[^\x20-\x7E]/g, '')
    .split(separador || '\u0000').join(' ')
    .replace(/\s+/g, ' ')
    .trim();

const cuentaLimpia = (v) => String(v || '').replace(/[^0-9A-Za-z]/g, '');

/**
 * Filas de pago de un trabajador. Un trabajador puede repartir su líquido en varias cuentas
 * (payment_percentage); los porcentajes deben sumar 100.
 *
 * @param {object} p
 * @param {object} p.trabajador  { rut, nombre }
 * @param {number} p.liquido     líquido a pagar de la liquidación
 * @param {Array}  p.pagos       filas de user_payment_method del trabajador
 * @param {object} p.bancos      id de la lista → { nombre, codigo }
 * @param {object} p.formas      id de la lista → { item, nombre, nomina }
 * @returns {{ filas, errores, advertencias }}
 */
const filasTrabajador = ({ trabajador, liquido, pagos, bancos, formas }) => {
    const errores = [];
    const advertencias = [];
    const filas = [];
    const monto = Math.round(parseFloat(liquido) || 0);

    const rut = separarRut(trabajador.rut);
    if (!rut.valido) errores.push(`RUT del trabajador inválido (${trabajador.rut || 'vacío'}).`);

    if (monto <= 0) {
        advertencias.push('Líquido $0: no hay nada que pagar, no va en el archivo.');
        return { filas, errores, advertencias };
    }

    const conForma = (pagos || []).filter(p => p.payment_method);
    if (conForma.length === 0) {
        errores.push('Sin forma de pago: registre la cuenta en la ficha del colaborador (Forma de pago).');
        return { filas, errores, advertencias };
    }

    const suma = conForma.reduce((s, p) => s + (parseFloat(p.payment_percentage) || 0), 0);
    if (Math.abs(suma - 100) > 0.001) {
        errores.push(`Los porcentajes de las formas de pago suman ${suma}% (deben sumar 100%).`);
        return { filas, errores, advertencias };
    }

    let asignado = 0;
    conForma.forEach((p, i) => {
        const pct = parseFloat(p.payment_percentage) || 0;
        const parte = i === conForma.length - 1 ? monto - asignado : Math.round(monto * pct / 100);
        asignado += parte;
        const forma = formas[p.payment_method];
        if (!forma) { errores.push('Forma de pago no reconocida: revísela en la ficha del colaborador.'); return; }
        if (!forma.nomina) {
            advertencias.push(`${forma.nombre}${conForma.length > 1 ? ` (${pct}%)` : ''}: se paga fuera del archivo del banco.`);
            return;
        }
        const banco = bancos[p.bank];
        if (!banco) { errores.push('Sin banco de destino: indíquelo en la ficha del colaborador (Forma de pago).'); return; }
        if (!banco.codigo) {
            errores.push(`${banco.nombre}: falta el código oficial del banco en Listas → Bancos.`);
            return;
        }
        const numero = cuentaLimpia(p.current_account_number);
        if (!numero) { errores.push(`Sin número de cuenta en ${banco.nombre}.`); return; }
        if (forma.item === 'actarut' && banco.codigo !== BANCO_ESTADO) {
            advertencias.push(`CuentaRUT es de BancoEstado, pero la cuenta está en ${banco.nombre}.`);
        }
        filas.push({
            rut:           rut.numero,
            dv:            rut.dv,
            nombre:        trabajador.nombre,
            banco:         banco.codigo,
            banco_nombre:  banco.nombre,
            tipo:          TIPO_CUENTA_POR_FORMA[forma.item] || 'corriente',
            numero_cuenta: numero,
            monto:         parte,
        });
    });

    return { filas, errores, advertencias };
};

/** Problemas de la cuenta de origen de la empresa (bloquean la descarga). */
const erroresEmpresa = (empresa, bancosValidos) => {
    const errores = [];
    if (!empresa) return ['Empresa no encontrada.'];
    const rut = separarRut(empresa.national_identifier);
    if (!rut.valido) errores.push(`RUT de la empresa inválido (${empresa.national_identifier || 'vacío'}): corríjalo en Empresas.`);
    if (!empresa.banco_codigo) errores.push('La empresa no tiene banco de origen: configúrelo en Empresas → Configuración.');
    else if (!bancosValidos.has(parseInt(empresa.banco_codigo, 10))) errores.push(`El banco de origen de la empresa (código ${empresa.banco_codigo}) no es un código oficial: selecciónelo de nuevo en Empresas → Configuración.`);
    if (!cuentaLimpia(empresa.numero_cuenta)) errores.push('La empresa no tiene número de cuenta de origen: configúrelo en Empresas → Configuración.');
    return errores;
};

const celda = (col, valores, formato) => {
    let v = ascii(valores[col.campo], formato.tipo === 'separado' ? formato.separador : '');
    if (col.largo) {
        const relleno = col.relleno ?? (col.alinear === 'der' ? '0' : ' ');
        v = col.alinear === 'der' ? v.slice(-col.largo).padStart(col.largo, relleno) : v.slice(0, col.largo).padEnd(col.largo, relleno);
    }
    return v;
};

const linea = (columnas, valores, formato) => {
    const celdas = columnas.map(c => celda(c, valores, formato));
    return formato.tipo === 'separado' ? celdas.join(formato.separador) : celdas.join('');
};

/**
 * Archivo completo.
 * @param {object} formato   definición (formatos.js)
 * @param {object} empresa   fila de sys_companies
 * @param {Array}  filas     filas de filasTrabajador
 * @param {object} periodo   { year, month }
 * @param {Date}   fechaPago
 */
const armarArchivo = (formato, empresa, filas, periodo, fechaPago = new Date()) => {
    const rutEmp = separarRut(empresa.national_identifier);
    const mm = String(periodo.month).padStart(2, '0');
    const comunes = {
        rut_empresa:    rutEmp.numero,
        dv_empresa:     rutEmp.dv,
        nombre_empresa: String(empresa.business_name || '').toUpperCase(),
        banco_origen:   empresa.banco_codigo,
        cuenta_origen:  cuentaLimpia(empresa.numero_cuenta),
        periodo:        `${mm}${periodo.year}`,
        fecha_pago:     fechaPago.toISOString().slice(0, 10).replace(/-/g, ''),
        cantidad:       filas.length,
        total:          filas.reduce((s, f) => s + f.monto, 0),
    };
    const lineas = [];
    if (formato.cabecera) lineas.push(linea(formato.cabecera, comunes, formato));
    if (formato.tipo === 'separado' && formato.encabezado) {
        lineas.push(formato.detalle.map(c => c.titulo).join(formato.separador));
    }
    for (const f of filas) {
        lineas.push(linea(formato.detalle, {
            ...comunes,
            ...f,
            nombre:      String(f.nombre || '').toUpperCase(),
            tipo_cuenta: formato.tiposCuenta[f.tipo] ?? f.tipo,
            referencia:  `REMUNERACION ${mm}/${periodo.year}`,
        }, formato));
    }
    if (formato.pie) lineas.push(linea(formato.pie, comunes, formato));
    return lineas.join('\r\n') + '\r\n';
};

module.exports = { filasTrabajador, erroresEmpresa, armarArchivo, ascii, TIPO_CUENTA_POR_FORMA };
