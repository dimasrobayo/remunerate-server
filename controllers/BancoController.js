/**
 * Genera archivos de pago masivo para bancos chilenos.
 *
 * Soporta dos formatos:
 *  - SANTANDER / BCI / CHILE / ESTADO / SCOTIABANK / BancoFalabella:
 *    Layout estándar de transferencias masivas (texto delimitado por punto y coma).
 *  - BICE / ITAU / BBVA:
 *    Mismo layout base; se puede parametrizar el separador si el banco lo requiere.
 *
 * Columnas del archivo:
 *  RUT_EMPRESA ; NOMBRE_EMPRESA ; RUT_TRABAJADOR ; NOMBRE_TRABAJADOR ;
 *  BANCO_CODIGO ; TIPO_CUENTA ; NUMERO_CUENTA ; MONTO ; EMAIL ; REFERENCIA
 */

const BANK_CODES = {
    1:  'Banco de Chile',
    2:  'Banco Internacional',
    9:  'Banco BCI',
    12: 'Banco del Estado de Chile',
    14: 'Scotiabank Chile',
    16: 'Banco de Crédito e Inversiones',
    28: 'Banco BICE',
    31: 'HSBC Bank Chile',
    37: 'Banco Santander Chile',
    39: 'Itaú Chile',
    49: 'Banco Security',
    51: 'Banco Falabella',
    53: 'Banco Ripley',
    55: 'Banco Consorcio',
    504: 'BBVA',
};

/**
 * GET /api/banco/preview?year=2026&month=4
 * Vista previa JSON con los datos que irán en el archivo.
 */
const preview = async (req, res) => {
    try {
        const { year, month } = req.query;
        if (!year || !month) {
            return res.status(400).json({ success: false, message: 'year y month son requeridos.' });
        }

        const liquidaciones = await req.db('monthly_payrolls')
            .where({ year, month })
            .whereIn('status', ['approved', 'paid']);

        if (liquidaciones.length === 0) {
            return res.status(200).json({ success: true, data: [] });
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

        return res.status(200).json({ success: true, data: result });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * GET /api/banco/download?year=2026&month=4&formato=csv
 * Descarga el archivo de transferencias masivas.
 * formato: csv (default) | txt
 */
const download = async (req, res) => {
    try {
        const { year, month, formato = 'csv' } = req.query;
        if (!year || !month) {
            return res.status(400).json({ success: false, message: 'year y month son requeridos.' });
        }

        // Datos de la empresa (primer contrato disponible)
        const company = await req.db('sys_companies').first();

        const liquidaciones = await req.db('monthly_payrolls')
            .where({ year, month })
            .whereIn('status', ['approved', 'paid']);

        if (liquidaciones.length === 0) {
            return res.status(404).json({ success: false, message: 'No hay liquidaciones aprobadas para el período.' });
        }

        const HEADER = [
            'RUT_EMPRESA',
            'NOMBRE_EMPRESA',
            'RUT_TRABAJADOR',
            'NOMBRE_TRABAJADOR',
            'BANCO_CODIGO',
            'TIPO_CUENTA',
            'NUMERO_CUENTA',
            'MONTO',
            'EMAIL',
            'REFERENCIA',
        ].join(';');

        const rows = [HEADER];

        for (const liq of liquidaciones) {
            const employee = liq.employee_data ? JSON.parse(liq.employee_data) : {};
            const payment  = await req.db('user_payment_method')
                .where('user_personal_info_id', liq.employee_id)
                .first();

            if (!payment?.current_account_number) continue; // omitir sin cuenta

            const monto = Math.round(parseFloat(liq.liquido_a_pagar) || 0);
            const mes   = String(month).padStart(2, '0');

            const row = [
                company?.rut             || '',
                company?.name            || '',
                employee.document_number || '',
                `${employee.name || ''} ${employee.lastname || ''}`.trim(),
                payment.bank             || '',
                payment.type_payment_method || '',
                payment.current_account_number,
                monto,
                '',   // email (no almacenado en este modelo)
                `SUELDO ${mes}/${year}`,
            ].join(';');

            rows.push(row);
        }

        const content  = rows.join('\n');
        const ext      = formato === 'txt' ? 'txt' : 'csv';
        const filename = `PagoBanco_${year}_${String(month).padStart(2, '0')}.${ext}`;

        res.setHeader('Content-Type', `text/${ext}; charset=utf-8`);
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        return res.send('\uFEFF' + content);

    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

module.exports = { preview, download };
