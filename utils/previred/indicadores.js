/**
 * Lectura de los indicadores previsionales que publica Previred:
 * - del PDF mensual de su archivo histórico ("Años anteriores"), para meses anteriores al publicado hoy;
 * - la tabla de tasas de cotización AFP (cargo del trabajador y del empleador).
 *
 * El texto del PDF se reconstruye por filas visuales (coordenadas X/Y de cada texto) y las celdas
 * se separan con " | ", así el orden es el mismo que se ve en el documento.
 */
const pdf = require('pdf-parse/lib/pdf-parse.js');
const { MESES, isValidPeriodo } = require('../procesoService');

const normalizar = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]/g, '');

// AFP por nombre en Previred → código Previred (Tabla 10 del formato 105 campos)
const AFP_CODIGO = { capital: '33', cuprum: '03', habitat: '05', planvital: '29', provida: '08', modelo: '34', uno: '35' };

/** Porcentaje con coma o punto: "11,44%" → 11.44 · "0.90%" → 0.9 · "4,2% R.I." → 4.2 */
const porcentaje = (texto) => {
    const m = String(texto).match(/(\d+(?:[.,]\d+)?)\s*%/);
    return m ? parseFloat(m[1].replace(',', '.')) : NaN;
};
/** Monto en pesos: "$ 41.247,63" → 41247.63 */
const monto = (texto) => {
    const m = String(texto).match(/\$\s*([\d.]+(?:,\d+)?)/);
    return m ? parseFloat(m[1].replace(/\./g, '').replace(',', '.')) : NaN;
};
const entero = (texto) => parseInt(String(texto).replace(/[^0-9]/g, ''), 10);
/** Tope en UF desde la etiqueta: "Para afiliados a una AFP (90 UF):" → 90 */
const topeUF = (label) => {
    const m = String(label).match(/\(([\d.,]+)\s*UF\)/i);
    return m ? parseFloat(m[1].replace(/\./g, '').replace(',', '.')) : NaN;
};

/** Período "remuneraciones octubre 2026" → { year, month } */
const leerPeriodo = (texto) => {
    const m = String(texto).replace(/\s+/g, ' ').match(/remuneraciones\s+([a-záéíóúñ]+)\s+(\d{4})/i);
    if (!m) return null;
    const month = MESES.findIndex(x => x && x.toLowerCase() === m[1].toLowerCase());
    const year = parseInt(m[2], 10);
    return isValidPeriodo(year, month) ? { year, month } : null;
};

/** Requisito de renta de asignación familiar → { desde, hasta } */
const rangoRenta = (texto) => {
    const t = String(texto).replace(/\s+/g, ' ');
    const montos = (t.match(/\$\s*[\d.]+/g) || []).map(entero);
    return /Renta\s*>/i.test(t)
        ? { desde: montos[0], hasta: montos[1] ?? null }
        : { desde: 0, hasta: montos[0] };
};

// ─── PDF ───────────────────────────────────────────────────────────────────────

/** Texto del PDF por filas visuales; las celdas separadas por más de 6 pt se unen con " | ". */
const extraerTextoPdf = async (buffer) => {
    const pagerender = (page) => page.getTextContent({ normalizeWhitespace: true }).then((tc) => {
        const filas = [];
        for (const it of tc.items) {
            const x = it.transform[4];
            const y = it.transform[5];
            let fila = filas.find(f => Math.abs(f.y - y) < 2.5);
            if (!fila) { fila = { y, items: [] }; filas.push(fila); }
            fila.items.push({ x, w: it.width, s: it.str, fs: Math.abs(it.transform[3]) || Math.abs(it.transform[0]) || 8 });
        }
        return filas
            .sort((a, b) => b.y - a.y)
            .map((f) => {
                f.items.sort((a, b) => a.x - b.x);
                let out = '';
                let fin = null;
                let ultimo = '';
                // Separación según la distancia real al fragmento anterior, en proporción a la letra:
                // pegado → misma palabra (PDF exportados desde Illustrator parten las palabras en
                // fragmentos); como un espacio → espacio; lejos (> 6 pt) → otra celda.
                for (const i of f.items) {
                    if (!i.s.trim()) continue;
                    const espacioAntes = /^\s/.test(i.s);
                    const texto = i.s.trim();
                    if (fin === null) {
                        out += (out ? ' ' : '') + texto;
                    } else {
                        const gap = i.x - fin;
                        if (gap > 6) out += ' | ' + texto;
                        else if (gap > i.fs * 0.15 || espacioAntes || /\s$/.test(ultimo)) out += ' ' + texto;
                        else out += texto;
                    }
                    ultimo = i.s;
                    fin = i.x + i.w;
                }
                return out;
            })
            .filter(Boolean)
            .join('\n');
    });
    const data = await pdf(buffer, { pagerender });
    return data.text;
};

/**
 * Indicadores desde el texto del PDF mensual de Previred (formato 2025-2026).
 * @returns {{ periodo, indicators, asignacionFamiliar, tasasAfp }}
 */
const parsePdfTexto = (texto) => {
    const indicators = {};
    const set = (campo, v) => { if (indicators[campo] === undefined && !isNaN(v) && v > 0) indicators[campo] = v; };
    const tramos = {};
    const tasasAfp = {};
    let filaUf = 0;

    for (const linea of String(texto).split('\n')) {
        // Espacios normalizados: los PDF exportados desde Illustrator dejan espacios irregulares
        const celdas = linea.split(' | ').map(c => c.replace(/\s+/g, ' ').trim());
        const tras = (re) => {
            const i = celdas.findIndex(c => re.test(c));
            return i >= 0 ? celdas[i + 1] : undefined;
        };

        // UF: "Al 31 de Octubre del 2026: | $ 41.247,63 | Octubre 2026 | $ 72.151 | $ 865.812"
        if (/^Al \d+ de /i.test(celdas[0])) {
            filaUf += 1;
            set(filaUf === 1 ? 'value_uf' : 'value_uf_anterior', monto(celdas[1]));
            const iMes = celdas.findIndex(c => /^[A-Za-zÁÉÍÓÚáéíóúñ]+ \d{4}$/.test(c));
            if (iMes >= 0) set('value_utm', monto(celdas[iMes + 1]));
        }
        for (const c of celdas) {
            if (/^Para afiliados a una AFP/i.test(c)) set('tope_imponible_afp', topeUF(c));
            if (/^Para afiliados al (INP|IPS)/i.test(c)) set('tope_imponible_sistema_antiguo', topeUF(c));
            if (/^Para Seguro de Cesant/i.test(c)) set('tope_imponible_seguro_cesantia', topeUF(c));
        }
        const rentaMinima = tras(/^Trab\. Dependientes e Independientes/i);
        if (rentaMinima) set('renta_minima', monto(rentaMinima));

        const rp = tras(/^Rentabilidad Protegida$/i);
        if (rp) set('rentabilidad_protegida', porcentaje(rp));
        const ev = tras(/^Expectativa de Vida$/i);
        if (ev) set('expectativa_vida', porcentaje(ev));
        // SIS: "Seguro de Invalidez y Sobrevivencia (SIS) (*) | 1,78%" (2026-10+) o "Tasa SIS | 1,62%" (antes)
        const sis = tras(/^Seguro de Invalidez y Sobrevivencia/i) || tras(/^Tasa SIS$/i);
        if (sis && /%/.test(sis)) set('seguro_invalidez_sobrevivencia', porcentaje(sis));
        const ccaf = tras(/^CCAF$/i);
        if (ccaf && /R\.?I/i.test(ccaf)) set('pct_ccaf_salud', porcentaje(ccaf));

        // AFP: "Capital | 11,44% | 0,1% | 11,54% | ..."
        const codigo = AFP_CODIGO[normalizar(celdas[0])];
        if (codigo && celdas.length >= 3) {
            const trabajador = porcentaje(celdas[1]);
            const empleador = porcentaje(celdas[2]);
            if (!isNaN(trabajador)) tasasAfp[codigo] = { nombre: celdas[0], trabajador, empleador: isNaN(empleador) ? 0 : empleador };
        }

        // Asignación familiar: "... | 1 (A) | $ 22.601 | Renta < ó = $ 649.039"
        const iTramo = celdas.findIndex(c => /^\d\(([ABCD])\)$/.test(c.replace(/\s+/g, '')));
        if (iTramo >= 0) {
            const letra = celdas[iTramo].replace(/\s+/g, '').match(/\(([ABCD])\)/)[1];
            const valor = celdas[iTramo + 1] || '';
            tramos[letra] = { monto: /\d/.test(valor) ? entero(valor) : 0, ...rangoRenta(celdas[iTramo + 2]) };
        }
    }

    // La Rentabilidad Protegida empezó después que la Expectativa de Vida: si el documento informa
    // el Seguro Social sin ella, en ese período no existía (0 %).
    if (indicators.expectativa_vida !== undefined && indicators.rentabilidad_protegida === undefined
        && !/Rentabilidad Protegida/i.test(texto)) {
        indicators.rentabilidad_protegida = 0;
    }

    return {
        periodo: leerPeriodo(texto),
        indicators,
        asignacionFamiliar: ['A', 'B', 'C', 'D'].every(t => tramos[t]) ? tramos : null,
        tasasAfp: Object.keys(tasasAfp).length ? tasasAfp : null,
    };
};

// ─── HTML de la página de indicadores ─────────────────────────────────────────

/** Tabla "TASA COTIZACIÓN AFP" de la página: AFP | trabajador | empleador | total. */
const parseTasasAfpHtml = ($) => {
    const tasas = {};
    $('table').each((_, table) => {
        if (!/TASA COTIZACI[ÓO]N AFP/i.test($(table).text())) return;
        $(table).find('tr').each((__, row) => {
            const celdas = $(row).find('td').map((i, td) => $(td).text().replace(/\s+/g, ' ').trim()).get();
            const codigo = AFP_CODIGO[normalizar(celdas[0])];
            if (!codigo) return;
            const trabajador = porcentaje(celdas[1]);
            const empleador = porcentaje(celdas[2]);
            if (!isNaN(trabajador)) tasas[codigo] = { nombre: celdas[0], trabajador, empleador: isNaN(empleador) ? 0 : empleador };
        });
    });
    return Object.keys(tasas).length ? tasas : null;
};

/** Enlace al PDF de un mes en "Años anteriores": <a href="...pdf">Octubre 2026</a> */
const enlacePdfArchivo = ($, { year, month }) => {
    const etiqueta = `${MESES[month]} ${year}`.toLowerCase();
    let href = null;
    $('a').each((_, a) => {
        if (href) return;
        const texto = $(a).text().replace(/\s+/g, ' ').trim().toLowerCase();
        const url = $(a).attr('href') || '';
        if (texto === etiqueta && /\.pdf($|\?)/i.test(url)) href = url;
    });
    return href;
};

module.exports = { extraerTextoPdf, parsePdfTexto, parseTasasAfpHtml, enlacePdfArchivo, AFP_CODIGO, porcentaje };
