const ExcelJS   = require('exceljs');
const MonthlyPayroll = require('../models/MonthlyPayroll');
const { tasasCesantia } = require('../utils/calculateEngine');
const { getParametrosLegales } = require('../utils/parametrosLegales');

const MONTHS = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

const fmt = (n) => parseFloat(n) || 0;

/**
 * GET /api/reports/anual?year=2026
 * Retorna los 12 meses del año con totales agregados.
 */
const anualSummary = async (req, res) => {
    try {
        const year = parseInt(req.query.year || new Date().getFullYear());
        const resultado = [];

        for (let m = 1; m <= 12; m++) {
            const rows = await req.db('monthly_payrolls')
                .where({ year, month: m })
                .whereIn('status', ['approved', 'paid']);

            resultado.push({
                month: m,
                label: MONTHS[m - 1],
                count: rows.length,
                totalHaberesAfectos:  rows.reduce((s, r) => s + fmt(r.total_haberes_imponibles), 0),
                totalHaberesExentos:  rows.reduce((s, r) => s + fmt(r.total_haberes_exentos), 0),
                totalHaberes:         rows.reduce((s, r) => s + fmt(r.total_haberes), 0),
                totalDescuentos:      rows.reduce((s, r) => s + fmt(r.total_descuentos), 0),
                totalLiquido:         rows.reduce((s, r) => s + fmt(r.liquido_a_pagar), 0),
                totalHorasExtra:      rows.reduce((s, r) => s + fmt(r.monto_horas_extra), 0),
                totalPrestamos:       rows.reduce((s, r) => s + fmt(r.descuento_prestamos), 0),
            });
        }

        return res.json({ success: true, data: { year, meses: resultado } });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * GET /api/reports/empleados?year=2026
 * Retorna resumen anual por empleado (suma de sus liquidaciones aprobadas/pagadas).
 */
const empleadosAnual = async (req, res) => {
    try {
        const year = parseInt(req.query.year || new Date().getFullYear());

        const rows = await req.db('monthly_payrolls')
            .where({ year })
            .whereIn('status', ['approved', 'paid'])
            .orderBy('employee_id');

        // Agrupar por empleado
        const mapa = {};
        for (const r of rows) {
            const emp = r.employee_data ? JSON.parse(r.employee_data) : {};
            if (!mapa[r.employee_id]) {
                mapa[r.employee_id] = {
                    employee_id:    r.employee_id,
                    name:           `${emp.name || ''} ${emp.lastname || ''}`.trim(),
                    document_number: emp.document_number || '',
                    meses:          0,
                    totalHaberesAfectos: 0,
                    totalHaberesExentos: 0,
                    totalDescuentos:     0,
                    totalHorasExtra:     0,
                    totalPrestamos:      0,
                    totalLiquido:        0,
                };
            }
            const e = mapa[r.employee_id];
            e.meses++;
            e.totalHaberesAfectos += fmt(r.total_haberes_imponibles);
            e.totalHaberesExentos += fmt(r.total_haberes_exentos);
            e.totalDescuentos     += fmt(r.total_descuentos);
            e.totalHorasExtra     += fmt(r.monto_horas_extra);
            e.totalPrestamos      += fmt(r.descuento_prestamos);
            e.totalLiquido        += fmt(r.liquido_a_pagar);
        }

        return res.json({ success: true, data: Object.values(mapa) });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * GET /api/reports/empleados/excel?year=2026
 * Excel con resumen anual por empleado.
 */
const empleadosAnualExcel = async (req, res) => {
    try {
        const year = parseInt(req.query.year || new Date().getFullYear());

        const rows = await req.db('monthly_payrolls')
            .where({ year })
            .whereIn('status', ['approved', 'paid'])
            .orderBy('employee_id');

        const mapa = {};
        for (const r of rows) {
            const emp = r.employee_data ? JSON.parse(r.employee_data) : {};
            if (!mapa[r.employee_id]) {
                mapa[r.employee_id] = {
                    name: `${emp.name || ''} ${emp.lastname || ''}`.trim(),
                    document_number: emp.document_number || '',
                    meses: 0,
                    totalHaberesAfectos: 0,
                    totalHaberesExentos: 0,
                    totalDescuentos: 0,
                    totalHorasExtra: 0,
                    totalPrestamos: 0,
                    totalLiquido: 0,
                };
            }
            const e = mapa[r.employee_id];
            e.meses++;
            e.totalHaberesAfectos += fmt(r.total_haberes_imponibles);
            e.totalHaberesExentos += fmt(r.total_haberes_exentos);
            e.totalDescuentos     += fmt(r.total_descuentos);
            e.totalHorasExtra     += fmt(r.monto_horas_extra);
            e.totalPrestamos      += fmt(r.descuento_prestamos);
            e.totalLiquido        += fmt(r.liquido_a_pagar);
        }

        const empleados = Object.values(mapa);
        const workbook  = new ExcelJS.Workbook();
        const sheet     = workbook.addWorksheet(`Empleados ${year}`, { pageSetup: { paperSize: 9, orientation: 'landscape' } });

        sheet.mergeCells('A1:I1');
        const title = sheet.getCell('A1');
        title.value = `RESUMEN ANUAL POR EMPLEADO — ${year}`;
        title.font  = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
        title.fill  = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2C3E50' } };
        title.alignment = { horizontal: 'center', vertical: 'middle' };
        sheet.getRow(1).height = 28;
        sheet.addRow([]);

        const headers = ['N°', 'RUT', 'NOMBRE', 'MESES', 'HAB. AFECTOS', 'HAB. EXENTOS', 'DESC. TOTALES', 'HS. EXTRA', 'LÍQUIDO TOTAL'];
        const hr = sheet.addRow(headers);
        hr.eachCell(cell => {
            cell.font      = { bold: true, color: { argb: 'FFFFFFFF' } };
            cell.fill      = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2980B9' } };
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
            cell.border    = { top:{style:'thin'}, bottom:{style:'thin'}, left:{style:'thin'}, right:{style:'thin'} };
        });
        hr.height = 22;

        empleados.forEach((e, i) => {
            const row = sheet.addRow([i+1, e.document_number, e.name, e.meses, e.totalHaberesAfectos, e.totalHaberesExentos, e.totalDescuentos, e.totalHorasExtra, e.totalLiquido]);
            const bg = i % 2 === 0 ? 'FFECF0F1' : 'FFFFFFFF';
            row.eachCell(cell => {
                cell.fill   = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
                cell.border = { top:{style:'thin',color:{argb:'FFD5D8DC'}}, bottom:{style:'thin',color:{argb:'FFD5D8DC'}}, left:{style:'thin',color:{argb:'FFD5D8DC'}}, right:{style:'thin',color:{argb:'FFD5D8DC'}} };
            });
            ['E','F','G','H','I'].forEach(col => {
                const cell = sheet.getCell(`${col}${row.number}`);
                cell.numFmt    = '#,##0';
                cell.alignment = { horizontal: 'right' };
            });
            sheet.getCell(`D${row.number}`).alignment = { horizontal: 'center' };
        });

        sheet.addRow([]);
        const totRow = sheet.addRow(['', '', 'TOTALES', '',
            empleados.reduce((s,e) => s+e.totalHaberesAfectos, 0),
            empleados.reduce((s,e) => s+e.totalHaberesExentos, 0),
            empleados.reduce((s,e) => s+e.totalDescuentos, 0),
            empleados.reduce((s,e) => s+e.totalHorasExtra, 0),
            empleados.reduce((s,e) => s+e.totalLiquido, 0),
        ]);
        totRow.eachCell((cell, col) => {
            cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2C3E50' } };
            if (col >= 5) { cell.numFmt = '#,##0'; cell.alignment = { horizontal: 'right' }; }
        });
        totRow.height = 22;

        sheet.columns = [
            {width:5},{width:14},{width:32},{width:8},
            {width:18},{width:18},{width:18},{width:14},{width:18},
        ];

        const filename = `Empleados_Anual_${year}.xlsx`;
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        await workbook.xlsx.write(res);
        res.end();
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

/**
 * GET /api/reports/anual/excel?year=2026
 * Excel con comparativo de los 12 meses.
 */
const anualExcel = async (req, res) => {
    try {
        const year = parseInt(req.query.year || new Date().getFullYear());
        const meses = [];

        for (let m = 1; m <= 12; m++) {
            const rows = await req.db('monthly_payrolls')
                .where({ year, month: m })
                .whereIn('status', ['approved', 'paid']);
            meses.push({
                label: MONTHS[m - 1],
                count: rows.length,
                totalHaberesAfectos: rows.reduce((s,r) => s+fmt(r.total_haberes_imponibles), 0),
                totalHaberesExentos: rows.reduce((s,r) => s+fmt(r.total_haberes_exentos), 0),
                totalDescuentos:     rows.reduce((s,r) => s+fmt(r.total_descuentos), 0),
                totalHorasExtra:     rows.reduce((s,r) => s+fmt(r.monto_horas_extra), 0),
                totalLiquido:        rows.reduce((s,r) => s+fmt(r.liquido_a_pagar), 0),
            });
        }

        const workbook = new ExcelJS.Workbook();
        const sheet    = workbook.addWorksheet(`Comparativo ${year}`, { pageSetup: { paperSize: 9, orientation: 'landscape' } });

        sheet.mergeCells('A1:H1');
        const title = sheet.getCell('A1');
        title.value = `COMPARATIVO ANUAL DE REMUNERACIONES — ${year}`;
        title.font  = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
        title.fill  = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2C3E50' } };
        title.alignment = { horizontal: 'center', vertical: 'middle' };
        sheet.getRow(1).height = 28;
        sheet.addRow([]);

        const headers = ['MES', 'EMPLEADOS', 'HAB. AFECTOS', 'HAB. EXENTOS', 'DESC. TOTALES', 'HS. EXTRA', 'LÍQUIDO', 'VARIACIÓN'];
        const hr = sheet.addRow(headers);
        hr.eachCell(cell => {
            cell.font      = { bold: true, color: { argb: 'FFFFFFFF' } };
            cell.fill      = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2980B9' } };
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
            cell.border    = { top:{style:'thin'}, bottom:{style:'thin'}, left:{style:'thin'}, right:{style:'thin'} };
        });
        hr.height = 22;

        meses.forEach((m, i) => {
            const prev = i > 0 ? meses[i-1].totalLiquido : null;
            const varPct = prev && prev > 0 ? ((m.totalLiquido - prev) / prev * 100).toFixed(1) + '%' : '-';
            const row = sheet.addRow([m.label, m.count, m.totalHaberesAfectos, m.totalHaberesExentos, m.totalDescuentos, m.totalHorasExtra, m.totalLiquido, varPct]);
            const bg = i % 2 === 0 ? 'FFECF0F1' : 'FFFFFFFF';
            row.eachCell(cell => {
                cell.fill   = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
                cell.border = { top:{style:'thin',color:{argb:'FFD5D8DC'}}, bottom:{style:'thin',color:{argb:'FFD5D8DC'}}, left:{style:'thin',color:{argb:'FFD5D8DC'}}, right:{style:'thin',color:{argb:'FFD5D8DC'}} };
            });
            ['C','D','E','F','G'].forEach(col => {
                const cell = sheet.getCell(`${col}${row.number}`);
                cell.numFmt    = '#,##0';
                cell.alignment = { horizontal: 'right' };
            });
        });

        sheet.addRow([]);
        const totRow = sheet.addRow(['TOTAL AÑO', meses.reduce((s,m)=>s+m.count,0)/12|0,
            meses.reduce((s,m)=>s+m.totalHaberesAfectos,0),
            meses.reduce((s,m)=>s+m.totalHaberesExentos,0),
            meses.reduce((s,m)=>s+m.totalDescuentos,0),
            meses.reduce((s,m)=>s+m.totalHorasExtra,0),
            meses.reduce((s,m)=>s+m.totalLiquido,0),
            '',
        ]);
        totRow.eachCell((cell, col) => {
            cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2C3E50' } };
            if (col >= 3 && col <= 7) { cell.numFmt = '#,##0'; cell.alignment = { horizontal: 'right' }; }
        });
        totRow.height = 22;

        sheet.columns = [{width:14},{width:12},{width:18},{width:18},{width:18},{width:14},{width:18},{width:12}];

        const filename = `Comparativo_Anual_${year}.xlsx`;
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        await workbook.xlsx.write(res);
        res.end();
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

const generateMonthlyExcel = async (req, res) => {
    try {
        const { year, month } = req.query;

        if (!year || !month) {
            return res.status(400).json({ success: false, message: 'year y month son requeridos.' });
        }

        const records = await MonthlyPayroll.bindKnex(req.db).query()
            .where({ year, month })
            .orderBy('id', 'asc');

        const workbook  = new ExcelJS.Workbook();
        workbook.creator = 'Remunerate';
        workbook.created = new Date();

        const sheet = workbook.addWorksheet(`${MONTHS[month - 1]} ${year}`, {
            pageSetup: { paperSize: 9, orientation: 'landscape' }
        });

        // ── Título ────────────────────────────────────────────────────────────
        sheet.mergeCells('A1:K1');
        const titleCell = sheet.getCell('A1');
        titleCell.value = `RESUMEN DE REMUNERACIONES — ${MONTHS[month - 1].toUpperCase()} ${year}`;
        titleCell.font  = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
        titleCell.fill  = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2C3E50' } };
        titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
        sheet.getRow(1).height = 28;

        sheet.addRow([]); // fila vacía

        // ── Encabezados ───────────────────────────────────────────────────────
        const headers = [
            'N°', 'RUT', 'NOMBRE',
            'HAB. AFECTOS', 'HAB. EXENTOS', 'TOTAL HABERES',
            'DESC. LEGALES', 'OTROS DESC.', 'TOTAL DESC.',
            'LÍQUIDO', 'ESTADO'
        ];

        const headerRow = sheet.addRow(headers);
        headerRow.eachCell(cell => {
            cell.font      = { bold: true, color: { argb: 'FFFFFFFF' } };
            cell.fill      = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2980B9' } };
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
            cell.border    = {
                top: { style: 'thin' }, bottom: { style: 'thin' },
                left: { style: 'thin' }, right: { style: 'thin' }
            };
        });
        headerRow.height = 22;

        // ── Datos ─────────────────────────────────────────────────────────────
        const STATUS_LABEL = { approved: 'APROBADO', paid: 'PAGADO' };
        let totHaberesAfectos = 0, totHaberesExentos = 0, totHaberes = 0;
        let totDescLegal = 0, totOtrosDesc = 0, totDesc = 0, totLiquido = 0;

        records.forEach((r, i) => {
            const emp          = r.employee_data ? JSON.parse(r.employee_data) : {};
            const haberesAfect = fmt(r.total_haberes_imponibles);
            const haberesExent = fmt(r.total_haberes_exentos);
            const totalHab     = haberesAfect + haberesExent;
            const descLegal    = fmt(r.total_descuentos_legal);
            const otrosDesc    = fmt(r.total_otros_descuentos);
            const totalDesc    = fmt(r.total_descuentos);
            const liquido      = fmt(r.liquido_a_pagar);

            totHaberesAfectos += haberesAfect;
            totHaberesExentos += haberesExent;
            totHaberes        += totalHab;
            totDescLegal      += descLegal;
            totOtrosDesc      += otrosDesc;
            totDesc           += totalDesc;
            totLiquido        += liquido;

            const dataRow = sheet.addRow([
                i + 1,
                emp.document_number || '',
                `${emp.name || ''} ${emp.lastname || ''}`.trim(),
                haberesAfect, haberesExent, totalHab,
                descLegal, otrosDesc, totalDesc,
                liquido,
                STATUS_LABEL[r.status] || r.status
            ]);

            // Alternar color de fila
            const bg = i % 2 === 0 ? 'FFECF0F1' : 'FFFFFFFF';
            dataRow.eachCell(cell => {
                cell.fill   = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
                cell.border = {
                    top: { style: 'thin', color: { argb: 'FFD5D8DC' } },
                    bottom: { style: 'thin', color: { argb: 'FFD5D8DC' } },
                    left: { style: 'thin', color: { argb: 'FFD5D8DC' } },
                    right: { style: 'thin', color: { argb: 'FFD5D8DC' } },
                };
            });

            // Formato moneda en columnas numéricas (D a J)
            ['D','E','F','G','H','I','J'].forEach(col => {
                const cell = sheet.getCell(`${col}${dataRow.number}`);
                cell.numFmt    = '#,##0';
                cell.alignment = { horizontal: 'right' };
            });

            // Estado centrado
            sheet.getCell(`K${dataRow.number}`).alignment = { horizontal: 'center' };
        });

        // ── Fila de totales ───────────────────────────────────────────────────
        sheet.addRow([]);
        const totalRow = sheet.addRow([
            '', '', 'TOTALES',
            totHaberesAfectos, totHaberesExentos, totHaberes,
            totDescLegal, totOtrosDesc, totDesc,
            totLiquido, ''
        ]);
        totalRow.eachCell((cell, col) => {
            cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2C3E50' } };
            cell.border = {
                top: { style: 'medium' }, bottom: { style: 'medium' },
                left: { style: 'thin' }, right: { style: 'thin' }
            };
            if (col >= 4 && col <= 10) {
                cell.numFmt    = '#,##0';
                cell.alignment = { horizontal: 'right' };
            }
        });
        sheet.getCell(`J${totalRow.number}`).font = { bold: true, size: 12, color: { argb: 'FF2ECC71' } };
        totalRow.height = 22;

        // ── Anchos de columna ─────────────────────────────────────────────────
        sheet.columns = [
            { key: 'n',   width: 5  },
            { key: 'rut', width: 14 },
            { key: 'nom', width: 30 },
            { key: 'ha',  width: 16 },
            { key: 'he',  width: 16 },
            { key: 'th',  width: 16 },
            { key: 'dl',  width: 16 },
            { key: 'od',  width: 14 },
            { key: 'td',  width: 16 },
            { key: 'liq', width: 16 },
            { key: 'est', width: 12 },
        ];

        // ── Respuesta ─────────────────────────────────────────────────────────
        const filename = `Remuneraciones_${year}_${String(month).padStart(2, '0')}.xlsx`;
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

        await workbook.xlsx.write(res);
        res.end();

    } catch (error) {
        console.error('Error generando reporte Excel:', error.message);
        return res.status(500).json({ success: false, message: 'Error al generar el reporte.', error: error.message });
    }
};

/**
 * GET /api/reports/costo-empleador?year=2026
 * Costo total del empleador por mes: líquido + cotizaciones patronales estimadas.
 * Seguro cesantía empleador según parámetros legales vigentes del mes
 * (indefinido, plazo fijo, o indefinido con 11 años o más).
 * Mutual: cotizacion_mutual % de la empresa (desde sys_companies)
 */
const costoEmpleador = async (req, res) => {
    try {
        const year = parseInt(req.query.year || new Date().getFullYear());

        // Tasa mutual de la primera empresa del tenant
        const empresa = await req.db('sys_companies').first();
        const tasaMutual = parseFloat(empresa?.cotizacion_mutual) || 0.93; // 0.93% base legal

        const resultado = [];

        for (let m = 1; m <= 12; m++) {
            const rows = await req.db('monthly_payrolls as mp')
                .leftJoin('contracts_employees as c', function () {
                    this.on(req.db.raw('c.user_personal_info_id = mp.employee_id'))
                        .andOn(req.db.raw('c.status = 1'))
                        .andOnNull('c.deleted_at');
                })
                .where({ 'mp.year': year, 'mp.month': m })
                .whereIn('mp.status', ['approved', 'paid'])
                .select(
                    'mp.total_haberes_imponibles',
                    'mp.total_haberes',
                    'mp.monto_horas_extra',
                    'mp.liquido_a_pagar',
                    'mp.total_descuentos',
                    'mp.calculation_details',
                    'c.tipo_contrato',
                    'c.fecha_inicio',
                );

            // Tasas de cesantía vigentes en ese mes (parámetros legales)
            const parametros = rows.length ? await getParametrosLegales(year, m) : null;

            let totalLiquido      = 0;
            let totalBruto        = 0;
            let totalCesantiaEmp  = 0;
            let totalMutual       = 0;
            let totalSeguroSocial = 0;
            let count             = rows.length;

            for (const r of rows) {
                let ap = null;
                try { ap = JSON.parse(r.calculation_details || '{}').resumen?.aportesEmpleador || null; } catch (_) { ap = null; }
                totalLiquido += fmt(r.liquido_a_pagar);
                totalBruto   += fmt(r.total_haberes);
                if (ap) {
                    // Liquidaciones del motor actual: aportes calculados con la empresa y las tasas del mes
                    totalCesantiaEmp  += fmt(ap.cesantia);
                    totalMutual       += fmt(ap.accidentesTrabajo);
                    totalSeguroSocial += fmt(ap.sis) + fmt(ap.expectativaVida) + fmt(ap.rentabilidadProtegida) + fmt(ap.afpEmpleador);
                } else {
                    // Liquidaciones antiguas: estimación sobre haberes imponibles
                    const imponible = fmt(r.total_haberes_imponibles) + fmt(r.monto_horas_extra);
                    totalCesantiaEmp += Math.round(imponible * (tasasCesantia(r, parametros).empleador / 100));
                    totalMutual      += Math.round(imponible * (tasaMutual / 100));
                }
            }

            // Costo del empleador = remuneración bruta (incluye lo que se descuenta al trabajador) + aportes
            const totalCostoEmpleador = totalBruto + totalCesantiaEmp + totalMutual + totalSeguroSocial;

            resultado.push({
                month: m,
                label: MONTHS[m - 1],
                count,
                totalLiquido,
                totalBruto,
                totalCesantiaEmp,
                totalMutual,
                totalSeguroSocial,
                totalCostoEmpleador,
            });
        }

        return res.json({ success: true, data: { year, meses: resultado, tasaMutual } });
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message });
    }
};

module.exports = { generateMonthlyExcel, anualSummary, empleadosAnual, empleadosAnualExcel, anualExcel, costoEmpleador };
