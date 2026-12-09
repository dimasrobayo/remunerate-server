const {
    shiftMonth, isValidPeriodo, normalizeValues, pickValues, nombrePeriodo,
} = require('../utils/procesoService');

describe('shiftMonth', () => {
    test('avanza y retrocede cruzando el año', () => {
        expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
        expect(shiftMonth(2027, 1, -1)).toEqual({ year: 2026, month: 12 });
        expect(shiftMonth(2026, 11, 0)).toEqual({ year: 2026, month: 11 });
        expect(shiftMonth(2026, 3, -14)).toEqual({ year: 2025, month: 1 });
    });
});

describe('isValidPeriodo', () => {
    test('valida año y mes', () => {
        expect(isValidPeriodo(2026, 11)).toBe(true);
        expect(isValidPeriodo(2026, 0)).toBe(false);
        expect(isValidPeriodo(2026, 13)).toBe(false);
        expect(isValidPeriodo(NaN, 5)).toBe(false);
    });
});

describe('nombrePeriodo', () => {
    test('formatea el período en español', () => {
        expect(nombrePeriodo(2026, 11)).toBe('Noviembre 2026');
    });
});

describe('normalizeValues', () => {
    test('convierte los DECIMAL (string) a número', () => {
        const row = normalizeValues({ id: 1, value_uf: '41439.89', value_utm: '72440.00', value_uf_anterior: null, escala_1a: '264500.00' });
        expect(row.value_uf).toBe(41439.89);
        expect(row.value_utm).toBe(72440);
        expect(row.value_uf_anterior).toBeNull();
        expect(row.escala_1a).toBe(264500);
        expect(row.renta_minima).toBe(0);
    });

    test('retorna null si no hay registro', () => {
        expect(normalizeValues(undefined)).toBeNull();
    });
});

describe('pickValues', () => {
    test('ignora vacíos y campos desconocidos; solo value_uf_anterior acepta null', () => {
        expect(pickValues({
            value_uf: '41500.5', value_utm: '', escala_1a: null, value_uf_anterior: null, year: 2026, foo: 1,
        })).toEqual({ value_uf: 41500.5, value_uf_anterior: null });
    });
});
