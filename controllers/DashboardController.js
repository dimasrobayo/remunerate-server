const MonthlyPayroll   = require('../models/MonthlyPayroll');
const UserPersonalInfo = require('../models/UserPersonalInfo');
const GeneralValues    = require('../models/GeneralValues');

/**
 * Retorna el resumen del período actual para el tablero.
 */
const summary = async (req, res) => {
    try {
        const now   = new Date();
        const year  = parseInt(req.query.year  || now.getFullYear());
        const month = parseInt(req.query.month || (now.getMonth() + 1));

        const [liquidaciones, totalEmpleados, generalValues] = await Promise.all([
            MonthlyPayroll.query().where({ year, month }),
            UserPersonalInfo.query().whereNull('deleted_at').resultSize(),
            GeneralValues.query().whereNull('deleted_at').orderBy('id', 'desc').first(),
        ]);

        const draft    = liquidaciones.filter(r => r.status === 'draft').length;
        const approved = liquidaciones.filter(r => r.status === 'approved').length;
        const paid     = liquidaciones.filter(r => r.status === 'paid').length;

        const totalLiquido    = liquidaciones.reduce((s, r) => s + (parseFloat(r.liquido_a_pagar) || 0), 0);
        const totalHaberes    = liquidaciones.reduce((s, r) => s + (parseFloat(r.total_haberes) || 0), 0);
        const totalDescuentos = liquidaciones.reduce((s, r) => s + (parseFloat(r.total_descuentos) || 0), 0);

        // Historial de los últimos 6 meses
        const historial = [];
        for (let i = 5; i >= 0; i--) {
            const d = new Date(year, month - 1 - i, 1);
            const y = d.getFullYear();
            const m = d.getMonth() + 1;
            const rows = await MonthlyPayroll.query().where({ year: y, month: m });
            historial.push({
                year: y,
                month: m,
                count: rows.length,
                totalLiquido: rows.reduce((s, r) => s + (parseFloat(r.liquido_a_pagar) || 0), 0),
            });
        }

        return res.status(200).json({
            success: true,
            data: {
                periodo: { year, month },
                empleados: { total: totalEmpleados, conLiquidacion: liquidaciones.length, sinLiquidacion: totalEmpleados - liquidaciones.length },
                liquidaciones: { draft, approved, paid, total: liquidaciones.length },
                totales: { totalLiquido, totalHaberes, totalDescuentos },
                generalValues: generalValues || null,
                historial,
            }
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al obtener resumen.', error: error.message });
    }
};

module.exports = { summary };
