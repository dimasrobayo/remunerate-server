/**
 * Códigos del Libro de Remuneraciones Electrónico (Dirección del Trabajo).
 * Fuente: Manual LRE de carga v8.0 (marzo 2023), Anexo 1 "Conceptos" y Anexo 2 "Tablas de validación".
 * Referencia: docs/referencias/dt-lre/
 *
 * catalogos.json se generó desde el manual oficial: los 147 conceptos en el orden del Anexo 1,
 * las comunas (Tabla 3, código CUT) por nombre normalizado y la equivalencia de ex cajas IPS
 * entre Previred (Tabla 14, 4 dígitos) y el LRE (Tabla 10).
 */
const catalogos = require('./catalogos.json');

const CONCEPTOS = catalogos.conceptos;                    // [{ codigo, nombre, tipo, largo, obligatorio }]
const CODIGOS = new Set(CONCEPTOS.map(c => c.codigo));

const normalizar = (s) => String(s || '')
    .toLowerCase()
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z]/g, '');

/** Código de comuna (Tabla 3) por nombre: "Ñuñoa" → 13120. */
const codigoComuna = (nombre) => catalogos.comunasPorNombre[normalizar(nombre)] || null;

/** Región (Tabla 2): los primeros dígitos del código CUT de la comuna (13120 → 13, 1101 → 1). */
const regionDeComuna = (codigo) => (codigo ? Math.floor(codigo / 1000) : null);

/** Ex caja IPS: código Previred de 4 dígitos (Tabla 14) → código LRE (Tabla 10). */
const ipsDesdePrevired = (codigo) => catalogos.ipsPreviredADt[String(codigo || '').padStart(4, '0')] || null;

// Tabla 9 (cód 1141): AFP, por código Previred (Tabla 10 de Previred)
const AFP_DESDE_PREVIRED = {
    '00': 100, // No está en AFP
    '03': 13,  // Cuprum
    '05': 14,  // Habitat
    '08': 6,   // Provida
    '29': 11,  // PlanVital
    '33': 31,  // Capital
    '34': 103, // Modelo
    '35': 19,  // Uno
};
const SIN_AFP = 100;

// Tabla 11 (cód 1143): Fonasa / Isapre, por código Previred (Tabla 16 de Previred)
const SALUD_DESDE_PREVIRED = {
    '00': 99,  // Sin Isapre
    '01': 3,   // Banmédica
    '02': 9,   // Consalud
    '03': 12,  // Vida Tres
    '04': 4,   // Colmena
    '05': 1,   // Cruz Blanca
    '07': 102, // Fonasa
    '10': 43,  // Nueva Masvida
    '11': 5,   // Isalud (Isapre de Codelco)
    '12': 40,  // Fundación (Banco Estado)
    '25': 38,  // Cruz del Norte
    '28': 44,  // Esencial
};

// Tabla 1 (cód 1104): causal de término, por causal del módulo Finiquitos
const CAUSAL_DESDE_FINIQUITO = {
    '159_1': 3,  // Mutuo acuerdo
    '159_2': 4,  // Renuncia
    '159_3': 5,  // Muerte del trabajador
    '159_4': 6,  // Vencimiento del plazo
    '159_5': 7,  // Conclusión del trabajo
    '159_6': 8,  // Caso fortuito
    '161_1': 18, // Necesidades de la empresa
    '161_2': 19, // Desahucio
    // '160' (despido por causal grave) no basta: el LRE exige el numeral y letra exactos (24-29, 11-16)
};

// Tabla 6 (cód 1107): tipo de jornada
const JORNADA = { ORDINARIA: 101, PARCIAL: 201 };

/**
 * Encabezado de cada columna. El manual exige encabezados, pero no publica su texto exacto:
 * se usa "Nombre del concepto(código)". Confirmar con la plantilla CSV que descarga Mi DT.
 */
const encabezado = (c) => `${c.nombre}(${c.codigo})`;

// Agrupaciones para los totales (cód 5xxx)
const esHaber = (cod) => cod >= 2000 && cod < 3000;
const IMPUESTOS_REMUNERACIONES = [3161, 3163, 3164, 3165];
const IMPUESTOS_INDEMNIZACIONES = [3162];
const COTIZACIONES_TRABAJADOR = [3141, 3143, 3144, 3146, 3147, 3151, 3154, 3155, 3156, 3157, 3158];
const INDEMNIZACIONES_TRIBUTABLES = [2417, 2418];
const INDEMNIZACIONES_NO_TRIBUTABLES = [2313, 2314, 2315, 2316, 2331];

module.exports = {
    CONCEPTOS, CODIGOS,
    codigoComuna, regionDeComuna, ipsDesdePrevired,
    AFP_DESDE_PREVIRED, SIN_AFP, SALUD_DESDE_PREVIRED, CAUSAL_DESDE_FINIQUITO, JORNADA,
    encabezado, esHaber,
    IMPUESTOS_REMUNERACIONES, IMPUESTOS_INDEMNIZACIONES, COTIZACIONES_TRABAJADOR,
    INDEMNIZACIONES_TRIBUTABLES, INDEMNIZACIONES_NO_TRIBUTABLES,
};
