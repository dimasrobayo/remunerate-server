const axios = require('axios');
const cheerio = require('cheerio');
const GeneralValues = require('../models/GeneralValues');

const formatCurrencyToNumber = (currency) => {
  // Eliminar el símbolo de moneda ($) y puntos de miles, luego reemplazar la coma decimal por un punto
  return parseFloat(currency.replace(/[^0-9,]+/g, '').replace('.', '').replace(',', '.'));
};


// Campos que se intentan obtener desde Previred y sus labels para el reporte
const SCRAPE_FIELDS = {
  value_uf:                     'Valor UF',
  value_utm:                    'Valor UTM',
  renta_minima:                 'Ingreso Mínimo',
  tope_imponible_afp:           'Tope Imponible AFP (UF)',
  tope_imponible_seguro_cesantia: 'Tope Imponible Cesantía (UF)',
  tope_imponible_sistema_antiguo: 'Tope Imponible Sistema Antiguo (UF)',
};

const getValoresPrevired = async (req, res) => {
  try {
    const { data } = await axios.get('https://www.previred.com/indicadores-previsionales/', {
      timeout: 10000,
      headers: { 'User-Agent': 'Mozilla/5.0' }
    });
    const $ = cheerio.load(data);

    const indicators = {};

    // Previred publica los indicadores del período de remuneraciones (mes anterior),
    // por eso no se filtra por mes actual: se toma la primera fila de cada tabla (la más reciente).
    const setIfValid = (field, value) => {
      if (indicators[field] === undefined && !isNaN(value) && value > 0) indicators[field] = value;
    };

    // Extrae el tope en UF desde la etiqueta, ej: "Para afiliados a una AFP (90 UF):" → 90
    const topeUF = (label) => {
      const match = label.match(/\(([\d.,]+)\s*UF\)/i);
      return match ? parseFloat(match[1].replace(/\./g, '').replace(',', '.')) : NaN;
    };

    $('table').each((_, table) => {
      const header = $(table).find('tr').first().text().replace(/\s+/g, ' ').trim().toUpperCase();

      $(table).find('tr').each((index, element) => {
        const indicatorName  = $(element).find('td:nth-child(1)').text().replace(/\s+/g, ' ').trim();
        const indicatorValue = $(element).find('td:nth-child(2)').text().trim();
        if (!indicatorName || !indicatorValue) return;

        // Tabla "VALOR UF": filas "Al 30 de Noviembre del 2026:" → la primera es la más reciente
        if (header.includes('VALOR UF') && /^Al \d+ de /i.test(indicatorName)) {
          setIfValid('value_uf', formatCurrencyToNumber(indicatorValue));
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
      });
    });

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

    // Guardar solo los campos que se obtuvieron (no sobreescribir con undefined)
    const GV = GeneralValues.bindKnex(req.db);
    const valuesData = await GV.query();
    const updatePayload = {};
    obtained.forEach(f => { updatePayload[f] = indicators[f]; });
    updatePayload.deleted_at = null; // previene ON UPDATE current_timestamp() en deleted_at

    let record;
    if (valuesData.length === 0) {
      record = await GV.query().insert({
        ...updatePayload,
        seguro_invalidez_sobrevivencia: 0,
        escala_1a: 686767.00,
      });
    } else {
      record = await GV.query().patchAndFetchById(valuesData[0].id, updatePayload);
    }

    const hasMissing = missing.length > 0;
    const missingLabels = missing.map(f => SCRAPE_FIELDS[f]);

    return res.status(200).json({
      success: true,
      partial: hasMissing,
      message: hasMissing
        ? `Valores actualizados parcialmente. No se encontraron: ${missingLabels.join(', ')}. Verifique e ingrese manualmente.`
        : 'Todos los valores obtenidos y actualizados exitosamente.',
      obtained: obtained.map(f => SCRAPE_FIELDS[f]),
      missing: missingLabels,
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

const updateValoresPrevired = async (req, res) => {
  try {
    const {
      value_uf, value_utm, renta_minima, tope_imponible_afp,
      tope_imponible_seguro_cesantia, seguro_invalidez_sobrevivencia,
      tope_imponible_sistema_antiguo, escala_1a
    } = req.body;

    const GV = GeneralValues.bindKnex(req.db);
    const valuesData = await GV.query();

    if (valuesData.length === 0) {
      const record = await GV.query().insert({
        value_uf, value_utm, renta_minima, tope_imponible_afp,
        tope_imponible_seguro_cesantia, seguro_invalidez_sobrevivencia,
        tope_imponible_sistema_antiguo, escala_1a, deleted_at: null
      });
      return res.status(200).json({ success: true, message: 'Valores creados exitosamente.', data: record });
    }

    const record = await GV.query().patchAndFetchById(valuesData[0].id, {
      value_uf, value_utm, renta_minima, tope_imponible_afp,
      tope_imponible_seguro_cesantia, seguro_invalidez_sobrevivencia,
      tope_imponible_sistema_antiguo, escala_1a,
      deleted_at: null
    });

    return res.status(200).json({ success: true, message: 'Valores actualizados exitosamente.', data: record });
  } catch (error) {
    console.error('Error al actualizar los valores:', error);
    return res.status(500).json({ success: false, message: 'Error al actualizar los valores' });
  }
};

const getValoresFromDB = async (req, res) => {
  try {
    const GV = GeneralValues.bindKnex(req.db);
    const valuesData = await GV.query().orderBy('id', 'desc').first();
    if (!valuesData) {
      return res.status(404).json({ success: false, message: 'No hay valores registrados.' });
    }
    return res.status(200).json({ success: true, message: 'Valores obtenidos.', data: valuesData });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Error al obtener los valores.', error: error.message });
  }
};

module.exports = {
  getValoresPrevired,
  getValoresFromDB,
  updateValoresPrevired,
};
