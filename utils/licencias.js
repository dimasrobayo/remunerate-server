/**
 * Días de licencia médica de un período y cuáles descuenta el empleador.
 *
 * Regla legal (DFL 44, art. 14): en las licencias de 10 días o menos por enfermedad o accidente
 * común, el subsidio se paga desde el 4.º día; los 3 primeros ("carencia") no los paga nadie,
 * salvo que la empresa los pague por contrato o convenio (sys_companies.licencia_paga_carencia).
 * En las de 11 días o más el subsidio cubre desde el primer día. Las prórrogas no tienen carencia.
 * Los días que paga el subsidio se descuentan del sueldo.
 */

// Tipos con carencia: enfermedad o accidente común (1 y 10), medicina preventiva (3),
// patología del embarazo (8). Prórrogas (2, 11), maternales y laborales no.
const TIPOS_CON_CARENCIA = [1, 3, 8, 10];
const DIAS_CARENCIA = 3;
const MAX_DIAS_CON_CARENCIA = 10;
const MS_DIA = 24 * 60 * 60 * 1000;

/** Fecha (Date de mysql2 o 'AAAA-MM-DD') → número de día, sin efecto de zona horaria. */
const dia = (f) => {
    if (f instanceof Date) return Date.UTC(f.getFullYear(), f.getMonth(), f.getDate()) / MS_DIA;
    const [y, m, d] = String(f).slice(0, 10).split('-').map(Number);
    return Date.UTC(y, m - 1, d) / MS_DIA;
};

/** Días de carencia de una licencia (los 3 primeros, si corresponde). */
const diasCarencia = (lic) => {
    const total = dia(lic.fecha_fin) - dia(lic.fecha_inicio) + 1;
    return TIPOS_CON_CARENCIA.includes(parseInt(lic.tipo_licencia, 10)) && total <= MAX_DIAS_CON_CARENCIA
        ? Math.min(DIAS_CARENCIA, total) : 0;
};

/**
 * @param {Array}  licencias  autorizadas o pagadas que se cruzan con el período
 * @param {number} year
 * @param {number} month
 * @param {object} opciones   { empresaPagaCarencia }
 * @returns {{ diasLicencia, diasLicenciaSinGoce, diasPagadosEmpresa }}
 *   diasLicenciaSinGoce: días que se descuentan del sueldo (base mes de 30 días)
 */
const diasLicenciaEnPeriodo = (licencias, year, month, { empresaPagaCarencia = false } = {}) => {
    const inicioMes = Date.UTC(year, month - 1, 1) / MS_DIA;
    const finMes = Date.UTC(year, month, 0) / MS_DIA;
    const diasDelMes = finMes - inicioMes + 1;
    const cubiertos = new Set();
    const pagadosEmpresa = new Set();

    for (const lic of licencias || []) {
        const ini = dia(lic.fecha_inicio);
        const fin = dia(lic.fecha_fin);
        const carencia = empresaPagaCarencia ? diasCarencia(lic) : 0;
        for (let d = Math.max(ini, inicioMes); d <= Math.min(fin, finMes); d++) {
            cubiertos.add(d);
            if (d < ini + carencia) pagadosEmpresa.add(d);
        }
    }

    // Mes completo con licencia = 30 días (mes comercial), también en meses de 28 o 31 días
    const diasLicencia = cubiertos.size >= diasDelMes ? 30 : Math.min(30, cubiertos.size);
    const diasPagadosEmpresa = Math.min(pagadosEmpresa.size, diasLicencia);
    return { diasLicencia, diasLicenciaSinGoce: diasLicencia - diasPagadosEmpresa, diasPagadosEmpresa };
};

module.exports = { diasLicenciaEnPeriodo, diasCarencia, TIPOS_CON_CARENCIA };
