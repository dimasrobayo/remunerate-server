const { resumirNovedades, diferenciasConLiquidacion, limitesMes } = require('../utils/novedades');

const vacio = { prestamos: [], horasExtra: [], ausencias: [], atrasos: [], licencias: [] };
const periodo = { year: 2026, month: 11 };

describe('resumirNovedades', () => {
    test('solo entran horas extra aprobadas y licencias autorizadas o pagadas', () => {
        const r = resumirNovedades({
            ...vacio,
            horasExtra: [{ status: 'aprobado', monto: '24000.00' }, { status: 'pendiente', monto: '48000.00' }],
            licencias: [
                { status: 'autorizada', tipo_licencia: 1, fecha_inicio: '2026-11-09', fecha_fin: '2026-11-20' },
                { status: 'pendiente',  tipo_licencia: 1, fecha_inicio: '2026-11-24', fecha_fin: '2026-11-26' },
            ],
        }, periodo);
        expect(r.montoHorasExtra).toBe(24000);
        expect(r.diasLicencia).toBe(12);
        expect(r.licenciasVigentes).toHaveLength(1);
    });

    test('suma inasistencias, atrasos y cuotas de préstamos (DECIMAL como string)', () => {
        const r = resumirNovedades({
            ...vacio,
            prestamos: [{ cuota_mensual: '62500.00' }, { cuota_mensual: '10000.00' }],
            ausencias: [{ dias: '1.0' }, { dias: '2' }],
            atrasos: [{ minutos_atraso: 15 }, { minutos_atraso: '30' }],
        }, periodo);
        expect(r).toMatchObject({ descuentoPrestamos: 72500, diasAusencia: 3, minutosAtraso: 45 });
    });

    test('carencia pagada por la empresa reduce los días que se descuentan', () => {
        const n = { ...vacio, licencias: [{ status: 'autorizada', tipo_licencia: 1, fecha_inicio: '2026-11-09', fecha_fin: '2026-11-13' }] };
        expect(resumirNovedades(n, periodo).diasLicenciaSinGoce).toBe(5);
        expect(resumirNovedades(n, periodo, { empresaPagaCarencia: true }).diasLicenciaSinGoce).toBe(2);
    });
});

describe('diferenciasConLiquidacion', () => {
    const r = { montoHorasExtra: 24000, diasLicencia: 12, diasAusencia: 0, minutosAtraso: 0, descuentoPrestamos: 62500 };
    const liq = { status: 'draft', monto_horas_extra: '24000.00', dias_licencia: 12, dias_ausencia: '0.0', minutos_atraso: 0, descuento_prestamos: '62500.00' };

    test('sin cambios', () => expect(diferenciasConLiquidacion(liq, r)).toEqual([]));

    test('detecta lo que cambió después de calcular', () => {
        const d = diferenciasConLiquidacion({ ...liq, monto_horas_extra: 0, dias_licencia: 9 }, r);
        expect(d).toEqual(['Horas extra: calculada con $0, hoy $24.000', 'Días de licencia: calculada con 9, hoy 12']);
    });

    test('los préstamos solo se comparan en borradores', () => {
        expect(diferenciasConLiquidacion({ ...liq, status: 'approved', descuento_prestamos: 0 }, r)).toEqual([]);
        expect(diferenciasConLiquidacion({ ...liq, descuento_prestamos: 0 }, r)).toHaveLength(1);
    });
});

test('limitesMes', () => {
    expect(limitesMes(2027, 2)).toEqual({ inicio: '2027-02-01', fin: '2027-02-28' });
});
