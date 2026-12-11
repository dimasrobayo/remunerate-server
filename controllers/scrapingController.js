const axios = require('axios');
const cheerio = require('cheerio');
const {
  MESES, nombrePeriodo, isValidPeriodo, getCurrentProceso, getGeneralValues, saveGeneralValues,
  shiftMonth, validarIndicadores,
} = require('../utils/procesoService');
const { saveAsignacionFamiliar, saveTasasAfp } = require('../utils/parametrosLegales');
const { extraerTextoPdf, parsePdfTexto, parseTasasAfpHtml, enlacePdfArchivo } = require('../utils/previred/indicadores');

const PREVIRED_URL = 'https://www.previred.com/indicadores-previsionales/';

const formatCurrencyToNumber = (currency) => {
  // Eliminar el símbolo de moneda ($) y puntos de miles, luego reemplazar la coma decimal por un punto
  return parseFloat(currency.replace(/[^0-9,]+/g, '').replace('.', '').replace(',', '.'));
};


// Campos que se intentan obtener desde Previred y sus labels para el reporte
const SCRAPE_FIELDS = {
  value_uf:                       'Valor UF',
  value_uf_anterior:              'Valor UF mes anterior',
  value_utm:                      'Valor UTM',
  renta_minima:                   'Ingreso Mínimo',
  tope_imponible_afp:             'Tope Imponible AFP (UF)',
  tope_imponible_seguro_cesantia: 'Tope Imponible Cesantía (UF)',
  tope_imponible_sistema_antiguo: 'Tope Imponible Sistema Antiguo (UF)',
  seguro_invalidez_sobrevivencia: 'Seguro de Invalidez y Sobrevivencia (%)',
  expectativa_vida:               'Expectativa de Vida (%)',
  rentabilidad_protegida:         'Rentabilidad Protegida (%)',
  pct_ccaf_salud:                 'Distribución 7% salud: CCAF (%)',
};

/**
 * Período desde la query/body o, si no viene, el mes de proceso vigente.
 * Retorna null si el período enviado es inválido.
 */
const resolvePeriodo = async (db, source = {}) => {
  if (source.year || source.month) {
    const year = parseInt(source.year);
    const month = parseInt(source.month);
    return isValidPeriodo(year, month) ? { year, month } : null;
  }
  const proceso = await getCurrentProceso(db);
  return { year: proceso.year, month: proceso.month };
};

/** Porcentaje con coma o punto decimal: "1,79%" → 1.79 · "0.90%" → 0.9 · "4,2% R.I." → 4.2 */
const porcentaje = (texto) => {
  const m = String(texto).match(/(\d+(?:[.,]\d+)?)\s*%/);
  return m ? parseFloat(m[1].replace(',', '.')) : NaN;
};

const pesos = (texto) => parseInt(String(texto).replace(/[^0-9]/g, ''), 10);

/**
 * Tabla "ASIGNACIÓN FAMILIAR" de Previred. Filas:
 *   "1 (A)" | "$ 22.601" | "Renta < ó = $ 649.039"
 *   "2 (B)" | "$ 13.870" | "Renta > $ 649.039 < = $ 947.990"
 *   "4 (D)" | "–"        | "Renta > $ 1.478.539"
 * @returns {Object|null} { A: { monto, desde, hasta }, ... } o null si no está completa
 */
const parseAsignacionFamiliar = ($) => {
  const tramos = {};
  $('table').each((_, table) => {
    const header = $(table).find('tr').first().text().replace(/\s+/g, ' ').toUpperCase();
    if (!header.includes('TRAMO') || !/ASIGNACI[ÓO]N FAMILIAR/.test(header)) return;

    $(table).find('tr').each((__, row) => {
      const cells = $(row).find('td');
      const tramo = $(cells[0]).text().match(/\(([ABCD])\)/);
      if (!tramo || cells.length < 3) return;

      const montoTexto = $(cells[1]).text();
      const renta      = $(cells[2]).text().replace(/\s+/g, ' ');
      const montos     = (renta.match(/\$\s*[\d.]+/g) || []).map(pesos);
      const desdeMayor = /Renta\s*>/i.test(renta);

      tramos[tramo[1]] = {
        monto: /\d/.test(montoTexto) ? pesos(montoTexto) : 0,
        desde: desdeMayor ? montos[0] : 0,
        hasta: desdeMayor ? (montos[1] ?? null) : montos[0],
      };
    });
  });
  return ['A', 'B', 'C', 'D'].every(t => tramos[t]) ? tramos : null;
};

/**
 * Extrae los indicadores y el período de remuneraciones desde el HTML de Previred.
 * Previred publica los indicadores del período de remuneraciones (mes anterior al de pago):
 * "Para cotizaciones a pagar en diciembre 2026 (remuneraciones noviembre 2026)."
 * Por eso no se filtra por mes actual: se toma la primera fila de cada tabla (la más reciente).
 *
 * @returns {{ indicators: Object, periodo: {year, month}|null }}
 */
const parsePrevired = (html) => {
  const $ = cheerio.load(html);
  const indicators = {};

  const setIfValid = (field, value) => {
    if (indicators[field] === undefined && !isNaN(value) && value > 0) indicators[field] = value;
  };

  // Extrae el tope en UF desde la etiqueta, ej: "Para afiliados a una AFP (90 UF):" → 90
  const topeUF = (label) => {
    const match = label.match(/\(([\d.,]+)\s*UF\)/i);
    return match ? parseFloat(match[1].replace(/\./g, '').replace(',', '.')) : NaN;
  };

  // Período de remuneraciones
  let periodo = null;
  const pageText = $('body').text().replace(/\s+/g, ' ');
  const periodoMatch = pageText.match(/remuneraciones\s+([a-záéíóúñ]+)\s+(\d{4})/i);
  if (periodoMatch) {
    const month = MESES.findIndex(m => m && m.toLowerCase() === periodoMatch[1].toLowerCase());
    const year = parseInt(periodoMatch[2]);
    if (isValidPeriodo(year, month)) periodo = { year, month };
  }

  $('table').each((_, table) => {
    const header = $(table).find('tr').first().text().replace(/\s+/g, ' ').trim().toUpperCase();
    let ufRow = 0;

    $(table).find('tr').each((index, element) => {
      const indicatorName  = $(element).find('td:nth-child(1)').text().replace(/\s+/g, ' ').trim();
      const indicatorValue = $(element).find('td:nth-child(2)').text().trim();
      if (!indicatorName || !indicatorValue) return;

      // Tabla "VALOR UF": "Al 30 de Noviembre del 2026:" (vigente) y "Al 31 de Octubre del 2026:" (mes anterior)
      if (header.includes('VALOR UF') && /^Al \d+ de /i.test(indicatorName)) {
        ufRow += 1;
        if (ufRow === 1) setIfValid('value_uf', formatCurrencyToNumber(indicatorValue));
        if (ufRow === 2) setIfValid('value_uf_anterior', formatCurrencyToNumber(indicatorValue));
      }
      // Tabla "VALOR UTM UTA": filas "Noviembre 2026"
      if (header.includes('UTM') && /^[A-Za-zñÑáéíóú]+ \d{4}$/.test(indicatorName)) {
        setIfValid('value_utm', formatCurrencyToNumber(indicatorValue));
      }
      if (indicatorName.includes('Trab. Dependientes e Independientes')) {
        setIfValid('renta_minima', formatCurrencyToNumber(indicatorValue));
      }
      if (indicatorName.includes('Para afiliados a una AFP')) {
        setIfValid('tope_imponible_afp', topeUF(indicatorName));
      }
      if (indicatorName.includes('Para Seguro de Cesant')) {
        setIfValid('tope_imponible_seguro_cesantia', topeUF(indicatorName));
      }
      if (indicatorName.includes('Para afiliados al IPS')) {
        setIfValid('tope_imponible_sistema_antiguo', topeUF(indicatorName));
      }
      // "Seguro de Invalidez y Sobrevivencia (SIS) (*)" → "1,79%"
      if (indicatorName.includes('Seguro de Invalidez y Sobrevivencia')) {
        setIfValid('seguro_invalidez_sobrevivencia', porcentaje(indicatorValue));
      }
      // Tabla "SEGURO SOCIAL" (aportes del empleador, Ley 21.735): "Expectativa de Vida" → "0.71%"
      if (/^Expectativa de Vida/i.test(indicatorName)) {
        setIfValid('expectativa_vida', porcentaje(indicatorValue));
      }
      if (/^Rentabilidad Protegida/i.test(indicatorName)) {
        setIfValid('rentabilidad_protegida', porcentaje(indicatorValue));
      }
      // Tabla "DISTRIBUCIÓN DEL 7% SALUD, PARA EMPLEADORES AFILIADO A CCAF": "CCAF" → "4,2% R.I."
      if (header.includes('DISTRIBUCI') && /^CCAF$/i.test(indicatorName)) {
        setIfValid('pct_ccaf_salud', porcentaje(indicatorValue));
      }
    });
  });

  return { indicators, periodo, asignacionFamiliar: parseAsignacionFamiliar($), tasasAfp: parseTasasAfpHtml($) };
};

/**
 * POST /api/indicadoresprevired/scrape
 * Lee Previred y guarda los indicadores en el período que indica la página
 * (o en el mes de proceso vigente si la página no lo indica).
 */
const getValoresPrevired = async (req, res) => {
  try {
    const { data } = await axios.get(PREVIRED_URL, {
      timeout: 10000,
      headers: { 'User-Agent': 'Mozilla/5.0' }
    });

    // Período destino: el enviado o el mes de proceso. La página muestra solo el último período
    // publicado; para otro mes se lee el PDF del archivo histórico de Previred ("Años anteriores").
    const proceso = await getCurrentProceso(req.db);
    const periodo = await resolvePeriodo(req.db, req.body || {});
    if (!periodo) return res.status(400).json({ success: false, message: 'Período inválido.' });
    const destino = nombrePeriodo(periodo.year, periodo.month);

    const pagina = parsePrevired(data);
    let { indicators, asignacionFamiliar, tasasAfp } = pagina;
    let fuente = 'la página de indicadores de Previred';

    const esPaginaActual = pagina.periodo && pagina.periodo.year === periodo.year && pagina.periodo.month === periodo.month;
    if (!esPaginaActual) {
      const href = enlacePdfArchivo(cheerio.load(data), periodo);
      if (!href) {
        const posterior = pagina.periodo && (periodo.year * 12 + periodo.month) > (pagina.periodo.year * 12 + pagina.periodo.month);
        return res.status(404).json({
          success: false,
          message: posterior
            ? `Previred aún no publica los indicadores de ${destino} (el último publicado es ${nombrePeriodo(pagina.periodo.year, pagina.periodo.month)}; se publican alrededor del día 9 del mes siguiente). Ingréselos a mano o vuelva a intentar más adelante.`
            : `No se encontró el documento de ${destino} en el archivo histórico de Previred. Ingrese los valores a mano.`,
        });
      }
      const pdf = await axios.get(new URL(href, PREVIRED_URL).toString(), {
        timeout: 20000, responseType: 'arraybuffer', headers: { 'User-Agent': 'Mozilla/5.0' },
      });
      const leido = parsePdfTexto(await extraerTextoPdf(Buffer.from(pdf.data)));
      if (!leido.periodo || leido.periodo.year !== periodo.year || leido.periodo.month !== periodo.month) {
        return res.status(422).json({ success: false, message: `El documento de Previred no corresponde a ${destino}. Ingrese los valores a mano.` });
      }
      ({ indicators, asignacionFamiliar, tasasAfp } = leido);
      fuente = `el PDF oficial de Previred de ${destino}`;
    }

    // Un valor fuera de rango indica que el documento cambió de formato: se descarta (queda como faltante)
    for (const campo of Object.keys(indicators)) {
      if (validarIndicadores({ [campo]: indicators[campo] }).errores.length) delete indicators[campo];
    }

    // Identificar campos obtenidos y faltantes
    const obtained = Object.keys(SCRAPE_FIELDS).filter(f => indicators[f] !== undefined);
    const missing  = Object.keys(SCRAPE_FIELDS).filter(f => indicators[f] === undefined);

    // Si no se obtuvo ningún campo crítico (UF y UTM), abortar
    if (!indicators['value_uf'] && !indicators['value_utm']) {
      return res.status(422).json({
        success: false,
        message: 'No se pudo obtener ningún valor desde Previred. El sitio puede haber cambiado su estructura. Ingrese los valores manualmente.',
        obtained: [],
        missing: Object.values(SCRAPE_FIELDS),
      });
    }

    const esMesProceso = periodo.year === proceso.year && periodo.month === proceso.month;

    // Guardar solo los campos obtenidos (los demás se conservan o se copian del período más cercano)
    const updatePayload = {};
    obtained.forEach(f => { updatePayload[f] = indicators[f]; });
    const record = await saveGeneralValues(req.db, periodo.year, periodo.month, updatePayload, 'previred');

    const hasMissing = missing.length > 0;
    const missingLabels = missing.map(f => SCRAPE_FIELDS[f]);

    let message = hasMissing
      ? `Valores de ${destino} actualizados parcialmente desde ${fuente}. No se encontraron: ${missingLabels.join(', ')}. Verifique e ingrese manualmente.`
      : `Indicadores de ${destino} obtenidos desde ${fuente}.`;

    // Tasas de cotización AFP del período (BD central): nueva vigencia solo si cambian
    if (tasasAfp) {
      try {
        const r = await saveTasasAfp(periodo.year, periodo.month, tasasAfp);
        if (r.actualizado) message += ` Tasas de AFP actualizadas para ${destino}.`;
      } catch (error) {
        console.error('Error al guardar tasas AFP:', error.message);
        message += ' No se pudieron actualizar las tasas de AFP.';
      }
    } else {
      message += ' No se encontró la tabla de tasas AFP; se mantienen las vigentes.';
    }

    // Asignación familiar: parámetro legal nacional (BD central). Solo se crea una
    // nueva vigencia si los montos publicados cambiaron.
    let asignacion = null;
    if (asignacionFamiliar) {
      try {
        asignacion = await saveAsignacionFamiliar(periodo.year, periodo.month, asignacionFamiliar);
        if (asignacion.actualizado) message += ` Asignación familiar actualizada con los montos de ${destino}.`;
      } catch (error) {
        console.error('Error al guardar asignación familiar:', error.message);
        message += ' No se pudo actualizar la asignación familiar.';
      }
    } else {
      message += ' No se encontró la tabla de asignación familiar en Previred; se mantienen los montos vigentes.';
    }

    if (!esMesProceso) {
      message += ` Atención: ${destino} no es el mes de proceso (${nombrePeriodo(proceso.year, proceso.month)}).`;
    }

    return res.status(200).json({
      success: true,
      partial: hasMissing,
      message,
      periodo,
      esMesProceso,
      obtained: obtained.map(f => SCRAPE_FIELDS[f]),
      missing: missingLabels,
      asignacionFamiliar: asignacion,
      data: record,
    });

  } catch (error) {
    console.error('Error al obtener los valores de Previred:', error.message);

    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
      return res.status(503).json({
        success: false,
        message: 'Previred no respondió a tiempo. Intente nuevamente o ingrese los valores manualmente.',
      });
    }

    return res.status(503).json({
      success: false,
      message: 'No se pudo conectar con Previred. Verifique su conexión o ingrese los valores manualmente.',
      error: error.message,
    });
  }
};

/**
 * PUT /api/indicadoresprevired
 * Guarda los indicadores de un período (body.year/body.month o el mes de proceso vigente).
 */
const updateValoresPrevired = async (req, res) => {
  try {
    const periodo = await resolvePeriodo(req.db, req.body);
    if (!periodo) {
      return res.status(400).json({ success: false, message: 'Período inválido.' });
    }

    const { value_uf, value_utm } = req.body;
    if (!parseFloat(value_uf) || !parseFloat(value_utm)) {
      return res.status(400).json({ success: false, message: 'UF y UTM son requeridos.' });
    }

    const prev = shiftMonth(periodo.year, periodo.month, -1);
    const anterior = await getGeneralValues(req.db, prev.year, prev.month);
    const { errores, advertencias } = validarIndicadores(req.body, anterior);
    if (errores.length) {
      return res.status(422).json({ success: false, message: errores.join(' '), errores });
    }

    const record = await saveGeneralValues(req.db, periodo.year, periodo.month, req.body, 'manual');

    return res.status(200).json({
      success: true,
      message: `Indicadores de ${nombrePeriodo(periodo.year, periodo.month)} guardados exitosamente.`,
      advertencias,
      data: record,
    });
  } catch (error) {
    console.error('Error al actualizar los valores:', error);
    return res.status(500).json({ success: false, message: 'Error al actualizar los valores' });
  }
};

/**
 * GET /api/indicadoresprevired?year=&month=
 * Indicadores de un período (por defecto, el mes de proceso vigente).
 */
const getValoresFromDB = async (req, res) => {
  try {
    const periodo = await resolvePeriodo(req.db, req.query);
    if (!periodo) {
      return res.status(400).json({ success: false, message: 'Período inválido.' });
    }

    const valuesData = await getGeneralValues(req.db, periodo.year, periodo.month);
    if (!valuesData) {
      return res.status(404).json({
        success: false,
        message: `No hay indicadores registrados para ${nombrePeriodo(periodo.year, periodo.month)}.`,
        periodo,
      });
    }
    return res.status(200).json({ success: true, message: 'Valores obtenidos.', periodo, data: valuesData });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Error al obtener los valores.', error: error.message });
  }
};

module.exports = {
  getValoresPrevired,
  getValoresFromDB,
  updateValoresPrevired,
  parsePrevired,
};
