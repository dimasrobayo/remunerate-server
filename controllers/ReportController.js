const ExcelJS   = require('exceljs');
const MonthlyPayroll = require('../models/MonthlyPayroll');

const MONTHS = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

const fmt = (n) => parseFloat(n) || 0;

const generateMonthlyExcel = async (req, res) => {
    try {
        const { year, month } = req.query;

        if (!year || !month) {
            return res.status(400).json({ success: false, message: 'year y month son requeridos.' });
        }

        const records = await MonthlyPayroll.query()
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

module.exports = { generateMonthlyExcel };
