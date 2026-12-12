/**
 * Novedades del mes: lo que cambia el sueldo de un trabajador solo en ese período
 * (inasistencias, atrasos, horas extra, licencias médicas y cuotas de préstamos).
 *
 * La usan el cálculo de la liquidación y el paso "Novedades" del Proceso del mes:
 * lo que muestra la pantalla es exactamente lo que entra al cálculo.
 */
const { diasLicenciaEnPeriodo } = require('./licencias');

const num = (v) => parseFloat(v) || 0;
const limitesMes = (year, month) => {
    const mm = String(month).padStart(2, '0');
    const ultimo = new Date(year, month, 0).getDate();
    return { inicio: `${year}-${mm}-01`, fin: `${year}-${mm}-${String(ultimo).padStart(2, '0')}` };
};

/**
 * Registros del período por trabajador.
 * @returns {Promise<object>} employeeId → { prestamos, horasExtra, ausencias, atrasos, licencias }
 */
const cargarNovedades = async (db, { year, month }, employeeIds) => {
    const ids = [...new Set(employeeIds.map(Number))];
    const vacio = () => ({ prestamos: [], horasExtra: [], ausencias: [], atrasos: [], licencias: [] });
    const porEmpleado = Object.fromEntries(ids.map(id => [id, vacio()]));
    if (ids.length === 0) return porEmpleado;
    const { inicio, fin } = limitesMes(year, month);

    const [prestamos, horasExtra, asistencia, licencias] = await Promise.all([
        // Préstamos activos que ya empezaron a descontarse (fecha de inicio hasta el fin del mes)
        db('user_prestamos').whereIn('user_personal_info_id', ids).where('status', 'activo').whereNull('deleted_at')
            .where(q => q.whereNull('fecha_inicio').orWhere('fecha_inicio', '<=', fin)),
        db('user_horas_extra').whereIn('user_personal_info_id', ids).where({ year, month })
            .whereIn('status', ['aprobado', 'pendiente']).whereNull('deleted_at'),
        db('user_asistencia').whereIn('user_personal_info_id', ids).where({ year, month })
            .where('con_justificacion', 0).whereNull('deleted_at'),
        db('user_licencias_medicas').whereIn('user_personal_info_id', ids).whereNull('deleted_at')
            .whereIn('status', ['pendiente', 'autorizada', 'pagada'])
            .where('fecha_inicio', '<=', fin).where('fecha_fin', '>=', inicio),
    ]);

    for (const p of prestamos) porEmpleado[p.user_personal_info_id].prestamos.push(p);
    for (const h of horasExtra) porEmpleado[h.user_personal_info_id].horasExtra.push(h);
    for (const a of asistencia) {
        const lista = a.tipo === 'ausencia' ? 'ausencias' : a.tipo === 'atraso' ? 'atrasos' : null;
        if (lista) porEmpleado[a.user_personal_info_id][lista].push(a);
    }
    for (const l of licencias) porEmpleado[l.user_personal_info_id].licencias.push(l);
    return porEmpleado;
};

/**
 * Lo que entra al cálculo: solo horas extra aprobadas y licencias autorizadas o pagadas.
 */
const resumirNovedades = (n, { year, month }, { empresaPagaCarencia = false } = {}) => {
    const licenciasVigentes = n.licencias.filter(l => l.status === 'autorizada' || l.status === 'pagada');
    const { diasLicencia, diasLicenciaSinGoce } = diasLicenciaEnPeriodo(licenciasVigentes, year, month, { empresaPagaCarencia });
    return {
        descuentoPrestamos:  n.prestamos.reduce((s, p) => s + num(p.cuota_mensual), 0),
        montoHorasExtra:     n.horasExtra.filter(h => h.status === 'aprobado').reduce((s, h) => s + num(h.monto), 0),
        diasAusencia:        n.ausencias.reduce((s, a) => s + num(a.dias), 0),
        minutosAtraso:       n.atrasos.reduce((s, a) => s + (parseInt(a.minutos_atraso, 10) || 0), 0),
        diasLicencia,
        diasLicenciaSinGoce,
        licenciasVigentes,
    };
};

/**
 * Diferencias entre las novedades con que se calculó una liquidación y las de hoy.
 * Los préstamos solo se comparan en borradores (al aprobar se registra la cuota y el
 * préstamo puede terminar, lo que no significa que la liquidación esté desactualizada).
 */
const diferenciasConLiquidacion = (liq, r) => {
    const dif = [];
    const comparar = (etiqueta, antes, ahora, formato = (v) => v) => {
        if (Math.round(num(antes)) !== Math.round(num(ahora))) dif.push(`${etiqueta}: calculada con ${formato(antes)}, hoy ${formato(ahora)}`);
    };
    const pesos = (v) => `$${Math.round(num(v)).toLocaleString('es-CL')}`;
    comparar('Horas extra', liq.monto_horas_extra, r.montoHorasExtra, pesos);
    comparar('Días de licencia', liq.dias_licencia, r.diasLicencia);
    comparar('Días de inasistencia', liq.dias_ausencia, r.diasAusencia);
    comparar('Minutos de atraso', liq.minutos_atraso, r.minutosAtraso);
    if (liq.status === 'draft') comparar('Cuotas de préstamos', liq.descuento_prestamos, r.descuentoPrestamos, pesos);
    return dif;
};

module.exports = { cargarNovedades, resumirNovedades, diferenciasConLiquidacion, limitesMes };
