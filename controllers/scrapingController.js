const axios = require('axios');
const cheerio = require('cheerio');
const GeneralValues = require('../models/GeneralValues');

const formatCurrencyToNumber = (currency) => {
  // Eliminar el símbolo de moneda ($) y puntos de miles, luego reemplazar la coma decimal por un punto
  return parseFloat(currency.replace(/[^0-9,]+/g, '').replace('.', '').replace(',', '.'));
};


const getValoresPrevired = async (req, res) => {
  try {
    const { data } = await axios.get('https://www.previred.com/indicadores-previsionales/');
    const $ = cheerio.load(data);

    const indicators = {};

    // Nombres de meses en español para matching dinámico
    const mesesES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
    const now = new Date();
    const mesActual = mesesES[now.getMonth()];
    const anioActual = now.getFullYear();

    $('table tr').each((index, element) => {
      const indicatorName = $(element).find('td:nth-child(1)').text().trim();
      const indicatorValue = $(element).find('td:nth-child(2)').text().trim();

      // UF: busca "Al ## de <MesActual> del <Año>" — toma el último valor del mes si hay varios
      if (indicatorName.match(new RegExp(`de ${mesActual}.*${anioActual}`, 'i'))) {
        const parsed = formatCurrencyToNumber(indicatorValue);
        if (!isNaN(parsed) && parsed > 0) indicators['value_uf'] = parsed;
      }
      // UTM: busca "<MesActual> <Año>"
      if (indicatorName.includes(`${mesActual} ${anioActual}`)) {
        const parsed = formatCurrencyToNumber(indicatorValue);
        if (!isNaN(parsed) && parsed > 0) indicators['value_utm'] = parsed;
      }
      if (indicatorName.includes('Trab. Dependientes e Independientes')) {
        indicators['renta_minima'] = formatCurrencyToNumber(indicatorValue);
      }
      if (indicators['value_uf'] && indicatorName.includes('Para afiliados a una AFP')) {
        indicators['tope_imponible_afp'] = (parseFloat(formatCurrencyToNumber(indicatorValue)/indicators['value_uf']).toFixed(1));
      }
      if (indicators['value_uf'] && indicatorName.includes('Para Seguro de Cesant')) {
        indicators['tope_imponible_seguro_cesantia'] = (parseFloat(formatCurrencyToNumber(indicatorValue)/indicators['value_uf']).toFixed(1));
      }
      if (indicators['value_uf'] && indicatorName.includes('Para afiliados al IPS')) {
        indicators['tope_imponible_sistema_antiguo'] = (parseFloat(formatCurrencyToNumber(indicatorValue)/indicators['value_uf']).toFixed(1));
      }
    });

    // Inserción de los valores en la base de datos
    if (indicators) {
      // Consulta a GeneralValues por si tiene registro
      const valuesData = await GeneralValues.query();

      if(valuesData.length === 0){
        const addValuesRecord = await GeneralValues.query().insert({
          value_uf: indicators['value_uf'],
          value_utm: indicators['value_utm'],
          renta_minima: indicators['renta_minima'],
          tope_imponible_afp: formatCurrencyToNumber(indicators['tope_imponible_afp']),
          tope_imponible_seguro_cesantia: formatCurrencyToNumber(indicators['tope_imponible_seguro_cesantia']),
          seguro_invalidez_sobrevivencia: 0,
          tope_imponible_sistema_antiguo: formatCurrencyToNumber(indicators['tope_imponible_sistema_antiguo']),
          escala_1a: 686767.00,
          deleted_at: null
        })

        return res.status(200).json({
          success: true,
          message: 'Valores obtenidos y almacenado exitosamente.',
          data: addValuesRecord
        });
      }else{
        const updateValuesRecord = await GeneralValues.query().patchAndFetchById(valuesData[0].id, {
          id: valuesData[0].id,
          value_uf: indicators['value_uf'],
          value_utm: indicators['value_utm'],
          renta_minima: indicators['renta_minima'],
          tope_imponible_afp: formatCurrencyToNumber(indicators['tope_imponible_afp']),
          tope_imponible_seguro_cesantia: formatCurrencyToNumber(indicators['tope_imponible_seguro_cesantia']),
          seguro_invalidez_sobrevivencia: 0,
          tope_imponible_sistema_antiguo: formatCurrencyToNumber(indicators['tope_imponible_sistema_antiguo']),
          escala_1a: 686767.00
        })

        return res.status(200).json({
          success: true,
          message: 'Valores obtenidos y Actualizado exitosamente.',
          data: updateValuesRecord
        });
      }
    } else {
      return res.status(404).json({ 
        success: false, 
        message: 'No se encontraron indicadores válidos.' 
      });
    }
  } catch (error) {
    console.error('Error al obtener los valores:', error);
    res.status(500).json({ error: 'Error al obtener los valores' });
  }
};

const updateValoresPrevired = async (req, res) => {
  try {
    const {
      value_uf, value_utm, renta_minima, tope_imponible_afp,
      tope_imponible_seguro_cesantia, seguro_invalidez_sobrevivencia,
      tope_imponible_sistema_antiguo, escala_1a
    } = req.body;

    const valuesData = await GeneralValues.query();

    if (valuesData.length === 0) {
      const record = await GeneralValues.query().insert({
        value_uf, value_utm, renta_minima, tope_imponible_afp,
        tope_imponible_seguro_cesantia, seguro_invalidez_sobrevivencia,
        tope_imponible_sistema_antiguo, escala_1a, deleted_at: null
      });
      return res.status(200).json({ success: true, message: 'Valores creados exitosamente.', data: record });
    }

    const record = await GeneralValues.query().patchAndFetchById(valuesData[0].id, {
      value_uf, value_utm, renta_minima, tope_imponible_afp,
      tope_imponible_seguro_cesantia, seguro_invalidez_sobrevivencia,
      tope_imponible_sistema_antiguo, escala_1a
    });

    return res.status(200).json({ success: true, message: 'Valores actualizados exitosamente.', data: record });
  } catch (error) {
    console.error('Error al actualizar los valores:', error);
    return res.status(500).json({ success: false, message: 'Error al actualizar los valores' });
  }
};

const getValoresFromDB = async (req, res) => {
  try {
    const valuesData = await GeneralValues.query().orderBy('id', 'desc').first();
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
