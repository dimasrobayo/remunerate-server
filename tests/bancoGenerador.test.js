const { filasTrabajador, erroresEmpresa, armarArchivo, ascii } = require('../utils/banco/generador');
const { formatoParaBanco, FORMATOS } = require('../utils/banco/formatos');

const bancos = {
    12: { nombre: 'Banco Santander Chile', codigo: 37 },
    150: { nombre: 'BancoEstado', codigo: 12 },
    9: { nombre: 'Tenpo Prepago S.A', codigo: 0 },
};
const formas = {
    55: { item: 'actacorr', nombre: 'Abono en Cuenta Corriente', nomina: true },
    157: { item: 'actarut', nombre: 'Abono en CuentaRUT', nomina: true },
    159: { item: 'valevista', nombre: 'Vale Vista', nomina: false },
};
const trabajador = { rut: '27.129.088-8', nombre: 'José Ñúñez' };
const pago = (extra = {}) => ({ payment_method: 55, bank: 12, current_account_number: '0-000-79954845', payment_percentage: 100, ...extra });

describe('filasTrabajador', () => {
    test('una cuenta corriente: código oficial del banco, tipo y cuenta limpia', () => {
        const r = filasTrabajador({ trabajador, liquido: '850000.40', pagos: [pago()], bancos, formas });
        expect(r.errores).toEqual([]);
        expect(r.filas).toEqual([expect.objectContaining({ rut: '27129088', dv: '8', banco: 37, tipo: 'corriente', numero_cuenta: '000079954845', monto: 850000 })]);
    });

    test('sin forma de pago es error', () => {
        const r = filasTrabajador({ trabajador, liquido: 1000, pagos: [], bancos, formas });
        expect(r.errores[0]).toMatch(/Sin forma de pago/);
    });

    test('banco sin código oficial es error', () => {
        const r = filasTrabajador({ trabajador, liquido: 1000, pagos: [pago({ bank: 9 })], bancos, formas });
        expect(r.errores[0]).toMatch(/código oficial/);
    });

    test('sin número de cuenta es error', () => {
        const r = filasTrabajador({ trabajador, liquido: 1000, pagos: [pago({ current_account_number: ' - ' })], bancos, formas });
        expect(r.errores[0]).toMatch(/Sin número de cuenta/);
    });

    test('RUT inválido es error', () => {
        const r = filasTrabajador({ trabajador: { ...trabajador, rut: '27129088-1' }, liquido: 1000, pagos: [pago()], bancos, formas });
        expect(r.errores[0]).toMatch(/RUT/);
    });

    test('reparto en dos cuentas: el último toma el redondeo y suma el líquido exacto', () => {
        const r = filasTrabajador({ trabajador, liquido: 1000001, bancos, formas,
            pagos: [pago({ payment_percentage: 70 }), pago({ payment_method: 157, bank: 150, current_account_number: '27129088', payment_percentage: 30 })] });
        expect(r.errores).toEqual([]);
        expect(r.filas.map(f => f.monto)).toEqual([700001, 300000]);
        expect(r.filas[1]).toMatchObject({ banco: 12, tipo: 'vista' });
    });

    test('porcentajes que no suman 100 es error', () => {
        const r = filasTrabajador({ trabajador, liquido: 1000, bancos, formas, pagos: [pago({ payment_percentage: 60 })] });
        expect(r.errores[0]).toMatch(/suman 60%/);
    });

    test('vale vista se paga fuera del archivo (advertencia, sin fila)', () => {
        const r = filasTrabajador({ trabajador, liquido: 1000, bancos, formas, pagos: [pago({ payment_method: 159 })] });
        expect(r.errores).toEqual([]);
        expect(r.filas).toEqual([]);
        expect(r.advertencias[0]).toMatch(/fuera del archivo/);
    });

    test('líquido 0 no va en el archivo (advertencia)', () => {
        const r = filasTrabajador({ trabajador, liquido: 0, bancos, formas, pagos: [] });
        expect(r.errores).toEqual([]);
        expect(r.advertencias[0]).toMatch(/Líquido \$0/);
    });

    test('CuentaRUT fuera de BancoEstado advierte', () => {
        const r = filasTrabajador({ trabajador, liquido: 1000, bancos, formas, pagos: [pago({ payment_method: 157 })] });
        expect(r.advertencias[0]).toMatch(/CuentaRUT/);
    });
});

describe('erroresEmpresa', () => {
    const validos = new Set([1, 12, 37]);
    test('empresa completa', () => {
        expect(erroresEmpresa({ national_identifier: '76.086.428-5', banco_codigo: 37, numero_cuenta: '123' }, validos)).toEqual([]);
    });
    test('sin banco, sin cuenta y RUT inválido', () => {
        const e = erroresEmpresa({ national_identifier: '123456789', banco_codigo: null, numero_cuenta: '' }, validos);
        expect(e).toHaveLength(3);
    });
    test('código de banco que no es oficial', () => {
        expect(erroresEmpresa({ national_identifier: '76.086.428-5', banco_codigo: 504, numero_cuenta: '1' }, validos)[0]).toMatch(/no es un código oficial/);
    });
});

describe('armarArchivo', () => {
    const empresa = { national_identifier: '76.086.428-5', business_name: 'Colegio Ñandú', banco_codigo: 37, numero_cuenta: '458-432' };
    const filas = filasTrabajador({ trabajador, liquido: 850000, pagos: [pago()], bancos, formas }).filas;

    test('genérico: CSV con encabezado, ASCII y CRLF', () => {
        const txt = armarArchivo(formatoParaBanco(37), empresa, filas, { year: 2026, month: 9 });
        const lineas = txt.split('\r\n');
        expect(lineas[0]).toBe('RUT_EMPRESA;DV_EMPRESA;RUT_TRABAJADOR;DV;NOMBRE;BANCO_DESTINO;TIPO_CUENTA;NUMERO_CUENTA;MONTO;REFERENCIA');
        expect(lineas[1]).toBe('76086428;5;27129088;8;JOSE NUNEZ;037;1;000079954845;850000;REMUNERACION 09/2026');
        expect(lineas[2]).toBe('');
        expect(/^[\x20-\x7E\r\n]*$/.test(txt)).toBe(true);
    });

    test('posicional con cabecera y pie de totales', () => {
        const formato = {
            id: 'prueba', tipo: 'posicional', tiposCuenta: { corriente: 'CC' },
            cabecera: [{ campo: 'rut_empresa', largo: 10, alinear: 'der' }, { campo: 'periodo', largo: 6 }],
            detalle: [{ campo: 'rut', largo: 10, alinear: 'der' }, { campo: 'tipo_cuenta', largo: 2 }, { campo: 'nombre', largo: 8 }, { campo: 'monto', largo: 12, alinear: 'der' }],
            pie: [{ campo: 'cantidad', largo: 5, alinear: 'der' }, { campo: 'total', largo: 14, alinear: 'der' }],
        };
        const [cab, det, pie] = armarArchivo(formato, empresa, filas, { year: 2026, month: 9 }).split('\r\n');
        expect(cab).toBe('0076086428092026');
        expect(det).toBe('0027129088CCJOSE NUN000000850000');
        expect(pie).toBe('0000100000000850000');
    });

    test('el separador dentro de un valor se reemplaza', () => {
        expect(ascii('Pérez; Soto', ';')).toBe('Perez Soto');
    });

    test('todo banco usa el genérico (sin validar) hasta tener su especificación', () => {
        expect(formatoParaBanco(1)).toMatchObject({ id: 'generico', validado: false });
        expect(FORMATOS.generico.validado).toBe(false);
    });
});
