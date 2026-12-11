const { actualizarCodigos, agruparPorEmpresa } = require('../utils/nominaPeriodo');

describe('actualizarCodigos — código LRE actual del concepto', () => {
    const copia = [
        { sys_concept_id: 17, amount: 368000, sysConcept: { id: 17, name: 'Anticipo', remunerationBook: { code: '3210' } } },
        { sys_concept_id: 1, amount: 1000000, sysConcept: { id: 1, name: 'Sueldo', remunerationBook: { code: '2101' } } },
    ];

    test('reemplaza el código corregido en Conceptos y conserva el monto', () => {
        const [anticipo, sueldo] = actualizarCodigos(copia, { 17: '3188', 1: '2101' });
        expect(anticipo.sysConcept.remunerationBook.code).toBe('3188');
        expect(anticipo.codigoAnterior).toBe('3210');
        expect(anticipo.amount).toBe(368000);
        expect(sueldo).toBe(copia[1]);           // sin cambio: mismo objeto
    });

    test('no toca la copia original', () => {
        actualizarCodigos(copia, { 17: '3188' });
        expect(copia[0].sysConcept.remunerationBook.code).toBe('3210');
    });

    test('líneas automáticas sin concepto (asignación familiar) se mantienen', () => {
        const auto = [{ sys_concept_id: null, automatico: true, sysConcept: { remunerationBook: { code: '2311' } } }];
        expect(actualizarCodigos(auto, { 17: '3188' })[0]).toBe(auto[0]);
    });
});

describe('agruparPorEmpresa — borradores en la revisión', () => {
    const empresas = [{ id: 1, business_name: 'Empresa', national_identifier: '76.000.000-0' }];
    const item = (status, errores = []) => ({ companyId: 1, status, trabajador: { payroll_id: Math.random(), nombre: 'X' }, errores, advertencias: [] });

    test('errores en borradores se muestran pero no bloquean la descarga de las aprobadas', () => {
        const [g] = agruparPorEmpresa([item('approved'), item('draft', ['falta algo'])], empresas);
        expect(g.total_errores).toBe(1);
        expect(g.borradores).toBe(1);
        expect(g.listo).toBe(true);
    });

    test('errores en una aprobada bloquean', () => {
        expect(agruparPorEmpresa([item('approved', ['x'])], empresas)[0].listo).toBe(false);
    });

    test('solo borradores: no hay archivo que descargar', () => {
        expect(agruparPorEmpresa([item('draft')], empresas)[0].listo).toBe(false);
    });
});
