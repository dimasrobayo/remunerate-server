/**
 * Tablas de equivalencia del manual Previred "Formato Estándar Largo Variable" v101 (nov-2026).
 * Referencia: docs/referencias/previred/formato-105-campos.md
 *
 * Son códigos del formato de archivo (no tasas legales): cambian solo con una nueva versión del manual.
 */

const TOTAL_CAMPOS = 105;

// Tabla 7: movimientos de personal
const MOVIMIENTO = {
    SIN_MOVIMIENTO:       0,
    CONTRATACION_INDEF:   1,
    RETIRO:               2,
    SUBSIDIO:             3,   // licencia médica
    PERMISO_SIN_GOCE:     4,
    INCORPORACION:        5,
    ACCIDENTE_TRABAJO:    6,
    CONTRATACION_PLAZO:   7,
    CAMBIO_A_INDEFINIDO:  8,
    AUSENTISMO:           11,
};

// Movimientos que exigen fecha desde / fecha hasta (campos 16 y 17)
const MOV_CON_FECHA_DESDE = [1, 3, 4, 5, 6, 7, 8, 11];
const MOV_CON_FECHA_HASTA = [2, 3, 4, 6, 11];

// Tabla 10: códigos AFP válidos
const CODIGOS_AFP = ['00', '03', '05', '08', '29', '33', '34', '35'];

// Tabla 16: instituciones de salud
const CODIGOS_SALUD = ['00', '01', '02', '03', '04', '05', '07', '10', '11', '12', '25', '28'];
const FONASA = '07';

// Tabla 18: CCAF
const CODIGOS_CCAF = ['00', '01', '02', '03', '04'];

// Tabla 19: mutualidades ('00' = sin mutual, accidentes del trabajo al ISL)
const CODIGOS_MUTUAL = ['00', '01', '02', '03'];

// Tabla 20: RUT de entidades pagadoras de subsidio, por código de salud (Tabla 16) o de mutual (Tabla 19)
const PAGADOR_SUBSIDIO_SALUD = {
    '01': '96572800-7', // Banmédica
    '02': '96856780-2', // Consalud
    '03': '96502530-8', // Vida Tres
    '04': '76296619-0', // Colmena
    '05': '96501450-0', // Cruz Blanca
    '07': '61603000-0', // Fonasa
    '10': '96504160-5', // Nueva Masvida
    '11': '76334370-7', // Isalud
    '12': '71235700-2', // Fundación
    '25': '79906120-1', // Cruz del Norte
    '28': '96936100-0', // Esencial
};
const PAGADOR_SUBSIDIO_MUTUAL = {
    '00': '61533000-0', // ISL
    '01': '70360100-6', // ACHS
    '02': '70285100-9', // Mutual de Seguridad CChC
    '03': '70015580-3', // IST
};

// Licencias (user_licencias_medicas.tipo_licencia) que corresponden a accidente del trabajo
// o enfermedad profesional → movimiento 6 y subsidio pagado por la mutual / ISL.
const TIPOS_LICENCIA_LABORAL = [6, 7];

module.exports = {
    TOTAL_CAMPOS,
    MOVIMIENTO,
    MOV_CON_FECHA_DESDE,
    MOV_CON_FECHA_HASTA,
    CODIGOS_AFP,
    CODIGOS_SALUD,
    FONASA,
    CODIGOS_CCAF,
    CODIGOS_MUTUAL,
    PAGADOR_SUBSIDIO_SALUD,
    PAGADOR_SUBSIDIO_MUTUAL,
    TIPOS_LICENCIA_LABORAL,
};
