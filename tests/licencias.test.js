const { diasLicenciaEnPeriodo, diasCarencia } = require('../utils/licencias');

const lic = (fecha_inicio, fecha_fin, tipo_licencia = 1) => ({ fecha_inicio, fecha_fin, tipo_licencia });

describe('diasCarencia', () => {
    test('10 días o menos por enfermedad común: 3 días', () => expect(diasCarencia(lic('2026-11-09', '2026-11-13'))).toBe(3));
    test('licencia de 2 días: 2', () => expect(diasCarencia(lic('2026-11-09', '2026-11-10'))).toBe(2));
    test('11 días o más: sin carencia', () => expect(diasCarencia(lic('2026-11-09', '2026-11-20'))).toBe(0));
    test('prórroga: sin carencia', () => expect(diasCarencia(lic('2026-11-09', '2026-11-11', 2))).toBe(0));
    test('accidente del trabajo: sin carencia', () => expect(diasCarencia(lic('2026-11-09', '2026-11-11', 6))).toBe(0));
});

describe('diasLicenciaEnPeriodo', () => {
    test('por defecto (ley): se descuentan todos los días, también los de carencia', () => {
        expect(diasLicenciaEnPeriodo([lic('2026-11-09', '2026-11-13')], 2026, 11))
            .toEqual({ diasLicencia: 5, diasLicenciaSinGoce: 5, diasPagadosEmpresa: 0 });
    });

    test('empresa paga la carencia: no descuenta los 3 primeros días', () => {
        expect(diasLicenciaEnPeriodo([lic('2026-11-09', '2026-11-13')], 2026, 11, { empresaPagaCarencia: true }))
            .toEqual({ diasLicencia: 5, diasLicenciaSinGoce: 2, diasPagadosEmpresa: 3 });
    });

    test('licencia de 12 días: descuenta los 12 aunque la empresa pague la carencia', () => {
        expect(diasLicenciaEnPeriodo([lic('2026-11-09', '2026-11-20')], 2026, 11, { empresaPagaCarencia: true }))
            .toEqual({ diasLicencia: 12, diasLicenciaSinGoce: 12, diasPagadosEmpresa: 0 });
    });

    test('carencia que cae en el mes anterior no se cuenta en este', () => {
        const r = diasLicenciaEnPeriodo([lic('2026-10-30', '2026-11-03')], 2026, 11, { empresaPagaCarencia: true });
        expect(r).toEqual({ diasLicencia: 3, diasLicenciaSinGoce: 2, diasPagadosEmpresa: 1 });
    });

    test('mes completo de 31 días = 30 días', () => {
        expect(diasLicenciaEnPeriodo([lic('2026-09-20', '2026-11-15', 2)], 2026, 10).diasLicencia).toBe(30);
    });

    test('febrero completo = 30 días', () => {
        expect(diasLicenciaEnPeriodo([lic('2027-02-01', '2027-02-28', 2)], 2027, 2).diasLicenciaSinGoce).toBe(30);
    });

    test('licencias que se superponen no cuentan dos veces', () => {
        expect(diasLicenciaEnPeriodo([lic('2026-11-01', '2026-11-12'), lic('2026-11-10', '2026-11-25', 2)], 2026, 11).diasLicencia).toBe(25);
    });

    test('acepta Date de mysql2', () => {
        expect(diasLicenciaEnPeriodo([lic(new Date(2026, 10, 9), new Date(2026, 10, 20))], 2026, 11).diasLicencia).toBe(12);
    });
});
