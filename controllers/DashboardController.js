const { getCurrentProceso, getGeneralValues } = require('../utils/procesoService');

const MONTHS = ['','Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

/**
 * Retorna el resumen del período actual para el tablero.
 */
const summary = async (req, res) => {
    try {
        // Período: el solicitado o el mes de proceso vigente
        const proceso = await getCurrentProceso(req.db);
        const year  = parseInt(req.query.year  || proceso.year);
        const month = parseInt(req.query.month || proceso.month);

        const [
            liquidaciones,
            totalEmpleados,
            generalValues,
            prestamosActivos,
            vacacionesPendientes,
        ] = await Promise.all([
            req.db('monthly_payrolls').where({ year, month }),
            req.db('user_personal_info').whereNull('deleted_at').count('id as total').first(),
            getGeneralValues(req.db, year, month),
            req.db('user_prestamos').where({ status: 'activo' }).whereNull('deleted_at').count('id as total').first(),
            req.db('user_vacaciones_solicitudes').where({ status: 'pendiente' }).whereNull('deleted_at').count('id as total').first(),
        ]);

        const n = v => parseFloat(v) || 0;

        const draft    = liquidaciones.filter(r => r.status === 'draft').length;
        const approved = liquidaciones.filter(r => r.status === 'approved').length;
        const paid     = liquidaciones.filter(r => r.status === 'paid').length;

        const totalLiquido    = liquidaciones.reduce((s, r) => s + n(r.liquido_a_pagar), 0);
        const totalHaberes    = liquidaciones.reduce((s, r) => s + n(r.total_haberes), 0);
        const totalDescuentos = liquidaciones.reduce((s, r) => s + n(r.total_descuentos), 0);

        const empTotal = parseInt(totalEmpleados?.total) || 0;

        // Mes anterior para variación
        const prevDate  = new Date(year, month - 2, 1);
        const prevYear  = prevDate.getFullYear();
        const prevMonth = prevDate.getMonth() + 1;
        const liquidacionesPrevMes = await req.db('monthly_payrolls').where({ year: prevYear, month: prevMonth });
        const totalLiquidoPrevMes  = liquidacionesPrevMes.reduce((s, r) => s + n(r.liquido_a_pagar), 0);
        const variacionMonto       = totalLiquido - totalLiquidoPrevMes;
        const variacionPct         = totalLiquidoPrevMes > 0
            ? Math.round((variacionMonto / totalLiquidoPrevMes) * 100 * 10) / 10
            : null;

        // Historial de los últimos 6 meses
        const historial = [];
        for (let i = 5; i >= 0; i--) {
            const d = new Date(year, month - 1 - i, 1);
            const y = d.getFullYear();
            const m = d.getMonth() + 1;
            const rows = await req.db('monthly_payrolls').where({ year: y, month: m });
            historial.push({
                year: y,
                month: m,
                label: `${MONTHS[m].substring(0, 3)} ${y}`,
                count: rows.length,
                totalLiquido: rows.reduce((s, r) => s + n(r.liquido_a_pagar), 0),
            });
        }

        const promedioLiquido = liquidaciones.length > 0 ? Math.round(totalLiquido / liquidaciones.length) : 0;
        const pctCerradas     = liquidaciones.length > 0 ? Math.round((paid / liquidaciones.length) * 100) : 0;

        return res.status(200).json({
            success: true,
            data: {
                periodo: { year, month },
                empleados: {
                    total: empTotal,
                    conLiquidacion: liquidaciones.length,
                    sinLiquidacion: Math.max(0, empTotal - liquidaciones.length),
                },
                liquidaciones: { draft, approved, paid, total: liquidaciones.length },
                totales: { totalLiquido, totalHaberes, totalDescuentos },
                prestamosActivos:     parseInt(prestamosActivos?.total)     || 0,
                vacacionesPendientes: parseInt(vacacionesPendientes?.total) || 0,
                generalValues: generalValues || null,
                historial,
                indicadores: {
                    promedioLiquido,
                    variacionPct,
                    variacionMonto,
                    pctCerradas,
                    sinLiquidar: Math.max(0, empTotal - liquidaciones.length),
                },
            }
        });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al obtener resumen.', error: error.message });
    }
};

module.exports = { summary };
