const getNotifications = async (req, res) => {
    try {
        const hoy     = new Date();
        const en30dias = new Date(hoy);
        en30dias.setDate(hoy.getDate() + 30);

        const hoyStr     = hoy.toISOString().slice(0, 10);
        const en30diasStr = en30dias.toISOString().slice(0, 10);

        const alertas = [];

        // 1. Contratos a plazo fijo que vencen en los próximos 30 días
        const contratos = await req.db('contracts_employees as c')
            .join('user_personal_info as u', 'u.id', 'c.user_personal_info_id')
            .where('c.tipo_contrato', 'plazo_fijo')
            .where('c.status', 1)
            .whereNull('c.deleted_at')
            .whereNull('u.deleted_at')
            .where('c.cambio_indefinido', '<=', en30diasStr)
            .where('c.cambio_indefinido', '>=', hoyStr)
            .select('c.id', 'c.cambio_indefinido', 'u.name', 'u.lastname');

        for (const c of contratos) {
            const msRestantes = new Date(c.cambio_indefinido) - hoy;
            const dias = Math.ceil(msRestantes / (1000 * 60 * 60 * 24));
            alertas.push({
                tipo:        'contrato',
                ref_id:      c.id,
                icono:       'file alternate',
                color:       dias <= 7 ? 'red' : 'orange',
                titulo:      `Contrato vence en ${dias} día${dias !== 1 ? 's' : ''}`,
                descripcion: `${c.name} ${c.lastname}`,
                fecha:       c.cambio_indefinido,
            });
        }

        // 2. Préstamos activos con 2 o menos cuotas restantes
        const prestamos = await req.db('user_prestamos as p')
            .join('user_personal_info as u', 'u.id', 'p.user_personal_info_id')
            .where('p.status', 'activo')
            .whereNull('p.deleted_at')
            .whereNull('u.deleted_at')
            .whereRaw('p.cuotas_total > 0')
            .whereRaw('(p.cuotas_total - p.cuotas_pagadas) <= 2')
            .select('p.id', 'p.cuotas_total', 'p.cuotas_pagadas', 'p.saldo_pendiente', 'u.name', 'u.lastname');

        for (const p of prestamos) {
            const restantes = parseInt(p.cuotas_total) - parseInt(p.cuotas_pagadas);
            alertas.push({
                tipo:        'prestamo',
                ref_id:      p.id,
                icono:       'credit card outline',
                color:       restantes <= 0 ? 'red' : 'yellow',
                titulo:      restantes <= 0
                    ? 'Préstamo sin cuotas restantes'
                    : `Préstamo: ${restantes} cuota${restantes !== 1 ? 's' : ''} restante${restantes !== 1 ? 's' : ''}`,
                descripcion: `${p.name} ${p.lastname}`,
                fecha:       null,
            });
        }

        // Ordenar: contratos primero (por días restantes), luego préstamos
        alertas.sort((a, b) => {
            if (a.tipo !== b.tipo) return a.tipo === 'contrato' ? -1 : 1;
            if (a.fecha && b.fecha) return new Date(a.fecha) - new Date(b.fecha);
            return 0;
        });

        return res.json({ success: true, data: alertas, total: alertas.length });
    } catch (error) {
        console.error('Error en notificaciones:', error.message);
        return res.status(500).json({ success: false, message: error.message });
    }
};

module.exports = { getNotifications };
