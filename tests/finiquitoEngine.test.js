const { calcularFiniquito } = require('../utils/finiquitoEngine');

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const BASE = {
    fechaInicio:        '2020-01-01',
    fechaTermino:       '2024-01-01',   // 4 años exactos
    ultimaRemuneracion: 1_000_000,
    sueldoBase:         900_000,
    ufValue:            39_000,
    otrosHaberes:       0,
};

// ─── diasEntre / aniosCompletos / mesesCompletos (indirectamente) ─────────────

describe('calcularFiniquito — períodos', () => {
    test('calcula días, meses y años correctamente para 4 años exactos', () => {
        const r = calcularFiniquito({ ...BASE, causal: '159_2' });
        expect(r.anios).toBe(4);
        expect(r.meses).toBe(48);
        expect(r.dias).toBeGreaterThan(0);
    });

    test('anios = 0 para contrato menor a 1 año', () => {
        const r = calcularFiniquito({ ...BASE, fechaInicio: '2024-01-01', fechaTermino: '2024-06-01', causal: '159_2' });
        expect(r.anios).toBe(0);
    });

    test('dias = 0 si fechaTermino = fechaInicio', () => {
        const r = calcularFiniquito({ ...BASE, fechaInicio: '2024-01-01', fechaTermino: '2024-01-01', causal: '159_2' });
        expect(r.dias).toBe(0);
    });
});

// ─── Causales sin indemnización (159 y 160) ───────────────────────────────────

describe('calcularFiniquito — causales sin indemnización', () => {
    const causalesSinIndem = ['159_1', '159_2', '159_3', '159_4', '159_5', '159_6', '160'];

    test.each(causalesSinIndem)('causal %s → indemAniosServicio = 0 e indemAvisoPrevio = 0', (causal) => {
        const r = calcularFiniquito({ ...BASE, causal });
        expect(r.indemAniosServicio).toBe(0);
        expect(r.indemAvisoPrevio).toBe(0);
    });

    test('totalFiniquito con causal 159_2 = solo feriado proporcional + otros haberes', () => {
        const r = calcularFiniquito({ ...BASE, causal: '159_2' });
        expect(r.totalFiniquito).toBe(r.feriadoProporcional + r.otrosHaberes);
    });
});

// ─── Causales con indemnización (161) ────────────────────────────────────────

describe('calcularFiniquito — causales con indemnización', () => {
    test('161_1 → indemAniosServicio > 0 con 4 años', () => {
        const r = calcularFiniquito({ ...BASE, causal: '161_1' });
        expect(r.indemAniosServicio).toBeGreaterThan(0);
    });

    test('161_1 → indemAvisoPrevio = baseIndem (siempre 1 mes)', () => {
        const r = calcularFiniquito({ ...BASE, causal: '161_1' });
        expect(r.indemAvisoPrevio).toBe(r.baseIndem);
    });

    test('161_1 → indemAniosServicio = baseIndem * anios (4 años, sin tope)', () => {
        const r = calcularFiniquito({ ...BASE, causal: '161_1' });
        expect(r.indemAniosServicio).toBe(r.baseIndem * 4);
    });

    test('161_2 → misma lógica que 161_1', () => {
        const r1 = calcularFiniquito({ ...BASE, causal: '161_1' });
        const r2 = calcularFiniquito({ ...BASE, causal: '161_2' });
        expect(r1.indemAniosServicio).toBe(r2.indemAniosServicio);
        expect(r1.indemAvisoPrevio).toBe(r2.indemAvisoPrevio);
    });

    test('161_1 → indemAniosServicio = 0 cuando anios < 1', () => {
        const r = calcularFiniquito({ ...BASE, fechaInicio: '2024-01-01', fechaTermino: '2024-06-01', causal: '161_1' });
        expect(r.indemAniosServicio).toBe(0);
    });

    test('tope 11 años: 15 años de servicio usa solo 11 meses', () => {
        const r = calcularFiniquito({
            ...BASE,
            fechaInicio:  '2009-01-01',
            fechaTermino: '2024-01-01',  // 15 años
            causal:       '161_1',
        });
        expect(r.anios).toBe(15);
        expect(r.indemAniosServicio).toBe(r.baseIndem * 11); // tope = 11
    });
});

// ─── Tope 90 UF ──────────────────────────────────────────────────────────────

describe('calcularFiniquito — tope 90 UF por mes', () => {
    test('baseIndem = ultimaRemuneracion cuando está bajo el tope', () => {
        // 90 UF * 39.000 = 3.510.000 — sueldo 1.000.000 está bajo
        const r = calcularFiniquito({ ...BASE, causal: '161_1' });
        expect(r.baseIndem).toBe(1_000_000);
        expect(r.topeUFAplicado).toBe(false);
    });

    test('baseIndem = tope cuando ultimaRemuneracion supera 90 UF', () => {
        const r = calcularFiniquito({
            ...BASE,
            ultimaRemuneracion: 5_000_000,  // > 3.510.000
            causal: '161_1',
        });
        expect(r.baseIndem).toBe(90 * 39_000);    // $3.510.000
        expect(r.topeUFAplicado).toBe(true);
    });

    test('indemAniosServicio respeta tope UF', () => {
        const r = calcularFiniquito({
            ...BASE,
            ultimaRemuneracion: 5_000_000,
            causal: '161_1',
        });
        expect(r.indemAniosServicio).toBe(90 * 39_000 * 4);
    });
});

// ─── Feriado proporcional ─────────────────────────────────────────────────────

describe('calcularFiniquito — feriado proporcional', () => {
    test('feriadoProporcional > 0 para cualquier período > 0 días', () => {
        const r = calcularFiniquito({ ...BASE, causal: '159_2' });
        expect(r.feriadoProporcional).toBeGreaterThan(0);
    });

    test('feriadoProporcional = 0 cuando dias = 0', () => {
        const r = calcularFiniquito({
            ...BASE,
            fechaInicio:  '2024-01-01',
            fechaTermino: '2024-01-01',
            causal: '159_2',
        });
        expect(r.feriadoProporcional).toBe(0);
    });

    test('feriado proporcional es consistente con fórmula: (dias%365/365)*15*(rem/30)', () => {
        const r = calcularFiniquito({ ...BASE, causal: '159_2' });
        const esperado = Math.round((r.dias % 365 / 365) * 15 * (BASE.ultimaRemuneracion / 30));
        expect(r.feriadoProporcional).toBe(esperado);
    });
});

// ─── otrosHaberes ─────────────────────────────────────────────────────────────

describe('calcularFiniquito — otros haberes', () => {
    test('se suman directamente al total', () => {
        const sinOtros = calcularFiniquito({ ...BASE, causal: '159_2', otrosHaberes: 0 });
        const conOtros = calcularFiniquito({ ...BASE, causal: '159_2', otrosHaberes: 200_000 });
        expect(conOtros.totalFiniquito - sinOtros.totalFiniquito).toBe(200_000);
    });

    test('otrosHaberes negativo descuenta del total', () => {
        const r = calcularFiniquito({ ...BASE, causal: '159_2', otrosHaberes: -100_000 });
        expect(r.totalFiniquito).toBe(r.feriadoProporcional - 100_000);
    });
});

// ─── totalFiniquito 161_1 completo ────────────────────────────────────────────

describe('calcularFiniquito — total 161_1 coherente', () => {
    test('total = indemAnios + indemAviso + feriado + otros', () => {
        const r = calcularFiniquito({ ...BASE, causal: '161_1', otrosHaberes: 50_000 });
        const esperado = Math.round(r.indemAniosServicio + r.indemAvisoPrevio + r.feriadoProporcional + 50_000);
        expect(r.totalFiniquito).toBe(esperado);
    });
});
