/**
 * Formatos de nómina de pago de remuneraciones, definidos como datos (sin programar un generador
 * por banco). Cada banco entrega a la empresa su especificación; para agregarla basta describirla
 * aquí y asociarla al código oficial del banco en FORMATO_POR_BANCO.
 *
 * Definición:
 *   nombre, validado (true solo si se probó con el banco), tipo: 'separado' | 'posicional',
 *   separador (separado), encabezado (fila de títulos, separado),
 *   tiposCuenta: código que usa el banco para corriente / vista / ahorro,
 *   cabecera, detalle, pie: listas de columnas { titulo, campo, largo, alinear: 'izq'|'der', relleno }
 *
 * Campos disponibles:
 *   cabecera y pie: rut_empresa, dv_empresa, nombre_empresa, banco_origen, cuenta_origen,
 *                   periodo (MMAAAA), fecha_pago (AAAAMMDD), cantidad, total
 *   detalle:        los anteriores + rut, dv, nombre, banco, tipo_cuenta, numero_cuenta, monto,
 *                   referencia, email
 */

const FORMATOS = {
    generico: {
        nombre:    'Genérico (CSV)',
        validado:  false,
        tipo:      'separado',
        separador: ';',
        encabezado: true,
        tiposCuenta: { corriente: '1', vista: '2', ahorro: '3' },
        detalle: [
            { titulo: 'RUT_EMPRESA',     campo: 'rut_empresa' },
            { titulo: 'DV_EMPRESA',      campo: 'dv_empresa' },
            { titulo: 'RUT_TRABAJADOR',  campo: 'rut' },
            { titulo: 'DV',              campo: 'dv' },
            { titulo: 'NOMBRE',          campo: 'nombre' },
            { titulo: 'BANCO_DESTINO',   campo: 'banco', largo: 3, alinear: 'der', relleno: '0' },
            { titulo: 'TIPO_CUENTA',     campo: 'tipo_cuenta' },
            { titulo: 'NUMERO_CUENTA',   campo: 'numero_cuenta' },
            { titulo: 'MONTO',           campo: 'monto' },
            { titulo: 'REFERENCIA',      campo: 'referencia' },
        ],
    },
};

/** Banco de la empresa (código oficial) → formato. Sin entrada: formato genérico. */
const FORMATO_POR_BANCO = {};

const formatoParaBanco = (codigo) => {
    const id = FORMATO_POR_BANCO[parseInt(codigo, 10)] || 'generico';
    return { id, ...FORMATOS[id] };
};

module.exports = { FORMATOS, FORMATO_POR_BANCO, formatoParaBanco };
