const { registrarEvento } = require('../utils/periodoCerrado');
/**
 * Genera archivos de pago masivo para bancos chilenos.
 *
 * El formato del archivo depende del banco de la empresa (cuenta origen),
 * configurado en sys_companies.banco_codigo.
 *
 * Formatos soportados:
 *  - ESTANDAR  : Banco de Chile, BCI, BICE, Security, Falabella, Ripley, Consorcio, HSBC
 *  - SANTANDER : TXT posicional (ancho fijo)
 *  - ESTADO    : CSV con cabecera especial
 *  - SCOTIABANK: CSV separado por coma
 *  - ITAU      : TXT posicional con layout propio
 */

const BANK_CODES = {
    1:   'Banco de Chile',
    2:   'Banco Internacional',
    9:   'Banco BCI',
    12:  'Banco del Estado de Chile',
    14:  'Scotiabank Chile',
    16:  'Banco de Crédito e Inversiones',
    28:  'Banco BICE',
    31:  'HSBC Bank Chile',
    37:  'Banco Santander Chile',
    39:  'Itaú Chile',
    49:  'Banco Security',
    51:  'Banco Falabella',
    53:  'Banco Ripley',
    55:  'Banco Consorcio',
    504: 'BBVA',
};

const TIPO_CUENTA_CODES = {
    cuenta_corriente: '1',
    cuenta_vista:     '2',
};

/**
 * Determina el grupo de formato según el banco de la empresa.
 */
const getFormato = (bancoCodigo) => {
    const code = parseInt(bancoCodigo);
    if (code === 37)  return 'SANTANDER';
    if (code === 12)  return 'ESTADO';
    if (code === 14)  return 'SCOTIABANK';
    if (code === 39)  return 'ITAU';
    return 'ESTANDAR'; // Chile, BCI, BICE, Security, Falabella, Ripley, Consorcio, HSBC, BBVA
};

/**
 * Formatea RUT chileno: "12345678-9" → "12345678" y "9"
 */
const parseRut = (rut = '') => {
    const clean = rut.replace(/\./g, '').replace('-', '');
    return { num: clean.slice(0, -1), dv: clean.slice(-1) };
};

/**
 * Rellena con espacios a la derecha hasta largo fijo (para formatos posicionales).
 */
const pad = (val, len, right = true) => {
    const s = String(val ?? '').slice(0, len);
    return right ? s.padEnd(len) : s.padStart(len);
};

// ─── Generadores por formato ──────────────────────────────────────────────────

const buildEstandar = (company, rows) => {
    const HEADER = 'RUT_EMPRESA;NOMBRE_EMPRESA;RUT_TRABAJADOR;DV;NOMBRE_TRABAJADOR;BANCO_DESTINO;TIPO_CUENTA;NUMERO_CUENTA;MONTO;REFERENCIA';
    const lines  = [HEADER];
    for (const r of rows) {
        const { num, dv } = parseRut(r.rut);
        lines.push([
            company.national_identifier || '',
            company.business_name       || '',
            num,
            dv,
            r.nombre,
            r.banco_codigo,
            TIPO_CUENTA_CODES[r.tipo_cuenta] || r.tipo_cuenta || '',
            r.numero_cuenta,
            r.monto,
            r.referencia,
        ].join(';'));
    }
    return lines.join('\n');
};

const buildSantander = (company, rows, year, month) => {
    // Formato posicional Santander: cada campo ocupa ancho fijo, sin separador
    const mes = String(month).padStart(2, '0');
    const lines = [];
    // Registro de cabecera
    lines.push(
        'H' +
        pad(company.national_identifier || '', 12) +
        pad(company.business_name || '', 40) +
        pad(`${mes}${year}`, 6) +
        pad(rows.length, 6, false)
    );
    for (const r of rows) {
        const { num, dv } = parseRut(r.rut);
        lines.push(
            'D' +
            pad(num, 10)  +
            pad(dv, 1)    +
            pad(r.nombre, 40) +
            pad(r.banco_codigo, 3, false) +
            pad(TIPO_CUENTA_CODES[r.tipo_cuenta] || '1', 1) +
            pad(r.numero_cuenta, 20) +
            pad(r.monto, 12, false) +
            pad(r.referencia, 20)
        );
    }
    // Registro de totales
    const totalMonto = rows.reduce((s, r) => s + r.monto, 0);
    lines.push('T' + pad(rows.length, 6, false) + pad(totalMonto, 15, false));
    return lines.join('\n');
};

const buildEstado = (company, rows, year, month) => {
    // Banco Estado: cabecera con datos empresa + detalle CSV
    const mes = String(month).padStart(2, '0');
    const lines = [];
    lines.push(`EMPRESA;${company.national_identifier || ''};${company.business_name || ''};${mes}/${year}`);
    lines.push('RUT;DV;NOMBRE;BANCO;TIPO_CTA;NRO_CTA;MONTO');
    for (const r of rows) {
        const { num, dv } = parseRut(r.rut);
        lines.push([num, dv, r.nombre, r.banco_codigo, r.tipo_cuenta, r.numero_cuenta, r.monto].join(';'));
    }
    return lines.join('\n');
};

const buildScotiabank = (company, rows) => {
    // Scotiabank: separador coma, sin cabecera de empresa
    const HEADER = 'RUT,DV,NOMBRE,BANCO,TIPO_CUENTA,NUMERO_CUENTA,MONTO,REFERENCIA';
    const lines  = [HEADER];
    for (const r of rows) {
        const { num, dv } = parseRut(r.rut);
        lines.push([num, dv, r.nombre, r.banco_codigo, r.tipo_cuenta, r.numero_cuenta, r.monto, r.referencia].join(','));
    }
    return lines.join('\n');
};

const buildItau = (company, rows, year, month) => {
    // Itaú: posicional, layout propio
    const mes = String(month).padStart(2, '0');
    const lines = [];
    lines.push('01' + pad(company.national_identifier || '', 12) + pad(`${mes}${year}`, 6));
    for (const r of rows) {
        const { num, dv } = parseRut(r.rut);
        lines.push(
            '02' +
            pad(num, 12) +
            pad(dv, 1)   +
            pad(r.nombre, 35) +
            pad(r.banco_codigo, 3, false) +
            pad(TIPO_CUENTA_CODES[r.tipo_cuenta] || '1', 1) +
            pad(r.numero_cuenta, 20) +
            pad(r.monto, 12, false)
        );
    }
    const totalMonto = rows.reduce((s, r) => s + r.monto, 0);
    lines.push('09' + pad(rows.length, 6, false) + pad(totalMonto, 14, false));
    return lines.join('\n');
};

// ─── Helpers comunes ──────────────────────────────────────────────────────────

const buildRows = async (liquidaciones, req, year, month) => {
    const mes = String(month).padStart(2, '0');
    const rows = [];
    for (const liq of liquidaciones) {
        const employee = liq.employee_data ? JSON.parse(liq.employee_data) : {};
        const payment  = await req.db('user_payment_method')
            .where('user_personal_info_id', liq.employee_id)
            .first();

        if (!payment?.current_account_number) continue;

        rows.push({
            rut:          employee.document_number || '',
            nombre:       `${employee.name || ''} ${employee.lastname || ''}`.trim(),
            banco_codigo: payment.bank || '',
            tipo_cuenta:  payment.type_payment_method || '',
            numero_cuenta: payment.current_account_number,
            monto:        Math.round(parseFloat(liq.liquido_a_pagar) || 0),
            referencia:   `SUELDO ${mes}/${year}`,
            status:       liq.status,
        });
    }
    return rows;
};

// ─── Controllers ─────────────────────────────────────────────────────────────

/**
 * GET /api/banco/preview?year=2026&month=4
 */
const preview = async (req, res) => {
    try {
        const { year, month } = req.query;
        if (!year || !month) {
            return res.status(400).json({ success: false, message: 'year y month son requeridos.' });
        }

        const company = await req.db('sys_companies').first();

        const liquidaciones = await req.db('monthly_payrolls')
            .where({ year, month })
            .whereIn('status', ['approved', 'paid']);

        if (liquidaciones.length === 0) {
            return res.status(200).json({ success: true, data: [], banco: null });
        }

        const result = await Promise.all(liquidaciones.map(async (liq) => {
            const employee = liq.employee_data ? JSON.parse(liq.employee_data) : {};
            const payment  = await req.db('user_payment_method')
                .where('user_personal_info_id', liq.employee_id)
                .first();

            return {
                payroll_id:    liq.id,
                rut:           employee.document_number || '',
                nombre:        `${employee.name || ''} ${employee.lastname || ''}`.trim(),
                banco_codigo:  payment?.bank || '',
                banco_nombre:  BANK_CODES[payment?.bank] || `Banco ${payment?.bank || '?'}`,
                tipo_cuenta:   payment?.type_payment_method || '',
                numero_cuenta: payment?.current_account_number || '',
                monto:         Math.round(parseFloat(liq.liquido_a_pagar) || 0),
                status:        liq.status,
                tiene_cuenta:  !!payment?.current_account_number,
            };
        }));

        return res.status(200).json({
            success: true,
            data: result,
            banco: company ? {
                codigo:    company.banco_codigo || null,
                nombre:    BANK_CODES[company.banco_codigo] || null,
                formato:   company.banco_codigo ? getFormato(company.banco_codigo) : null,
                cuenta:    company.numero_cuenta || null,
                tipo:      company.tipo_cuenta   || null,
                configurado: !!(company.banco_codigo && company.numero_cuenta),
            } : null,
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * GET /api/banco/download?year=2026&month=4
 */
const download = async (req, res) => {
    try {
        const { year, month } = req.query;
        if (!year || !month) {
            return res.status(400).json({ success: false, message: 'year y month son requeridos.' });
        }

        const company = await req.db('sys_companies').first();

        if (!company?.banco_codigo || !company?.numero_cuenta) {
            return res.status(400).json({
                success: false,
                message: 'La empresa no tiene configurado el banco y número de cuenta. Configure estos datos en Empresas → Configuración.',
            });
        }

        const liquidaciones = await req.db('monthly_payrolls')
            .where({ year, month })
            .whereIn('status', ['approved', 'paid']);

        if (liquidaciones.length === 0) {
            return res.status(404).json({ success: false, message: 'No hay liquidaciones aprobadas para el período.' });
        }

        const rows    = await buildRows(liquidaciones, req, year, month);
        const formato = getFormato(company.banco_codigo);

        let content;
        switch (formato) {
            case 'SANTANDER':  content = buildSantander(company, rows, year, month);  break;
            case 'ESTADO':     content = buildEstado(company, rows, year, month);     break;
            case 'SCOTIABANK': content = buildScotiabank(company, rows);              break;
            case 'ITAU':       content = buildItau(company, rows, year, month);       break;
            default:           content = buildEstandar(company, rows);                break;
        }

        const mes      = String(month).padStart(2, '0');
        const banco    = BANK_CODES[company.banco_codigo]?.replace(/\s+/g, '_') || 'Banco';
        const filename = `PagoBanco_${banco}_${year}_${mes}.txt`;

        await registrarEvento(req.db, { year: parseInt(year, 10), month: parseInt(month, 10), tipo: 'archivo_banco', companyId: company.id, userId: req.user?.id || null, detalle: `${filename} · ${rows.length} trabajadores · formato sin validar` });
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        return res.send('\uFEFF' + content);

    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

module.exports = { preview, download };
