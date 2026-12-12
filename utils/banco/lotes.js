/**
 * Estado de los lotes de pago al banco según sus liquidaciones.
 */

/** Lotes vigentes ('generado' o 'pagado') que contienen la liquidación. */
const lotesDeLiquidacion = (db, payrollId) => db('pagos_lotes as l')
    .join('pagos_lote_detalle as d', 'd.lote_id', 'l.id')
    .where('d.payroll_id', payrollId)
    .whereIn('l.status', ['generado', 'pagado'])
    .distinct('l.id', 'l.status');

/** Un lote generado pasa a 'pagado' cuando todas sus liquidaciones están pagadas. */
const marcarLotesPagados = async (db, payrollId) => {
    const lotes = (await lotesDeLiquidacion(db, payrollId)).filter(l => l.status === 'generado');
    for (const l of lotes) {
        const pendiente = await db('pagos_lote_detalle as d')
            .join('monthly_payrolls as m', 'm.id', 'd.payroll_id')
            .where('d.lote_id', l.id)
            .whereNot('m.status', 'paid')
            .first('d.id');
        if (!pendiente) await db('pagos_lotes').where('id', l.id).update({ status: 'pagado' });
    }
};

module.exports = { lotesDeLiquidacion, marcarLotesPagados };
