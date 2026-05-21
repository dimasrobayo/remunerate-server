
/**
 * Genera el Libro de Remuneraciones Electrónico (LRE) en formato SII.
 * Formato: archivo de texto delimitado por punto y coma.
 * Referencia: Resolución Ex. SII N°61 de 2016.
 */
const generateLRE = async (req, res) => {
    try {
        const { year, month } = req.query;

        if (!year || !month) {
            return res.status(400).json({ success: false, message: 'year y month son requeridos.' });
        }

        const liquidaciones = await req.db('monthly_payrolls').where({ year, month });

        if (liquidaciones.length === 0) {
            return res.status(404).json({ success: false, message: 'No hay liquidaciones para el período indicado.' });
        }

        // Encabezado LRE según SII
        const HEADER = [
            'RUT_TRABAJADOR',
            'DV_TRABAJADOR',
            'APELLIDO_PATERNO',
            'APELLIDO_MATERNO',
            'NOMBRES',
            'NACIONALIDAD',
            'SEXO',
            'FECHA_NACIMIENTO',
            'FECHA_INGRESO',
            'TIPO_CONTRATO',
            'JORNADA',
            'AFP',
            'ISAPRE_FONASA',
            // Haberes afectos (21xx)
            '2101_SUELDO_BASE',
            '2102_SOBRESUELDO',
            '2103_COMISION',
            '2106_GRATIFICACION',
            // Haberes exentos (23xx)
            '2301_COLACION',
            '2302_MOVILIZACION',
            // Descuentos legales (31xx)
            '3141_AFP',
            '3143_SALUD',
            '3151_CESANTIA',
            '3161_IMP_UNICO',
            // Otros descuentos (32xx/33xx)
            '3185_OTROS_DESCUENTOS',
            // Aportes empleador (41xx)
            '4151_AFP_EMPLEADOR',
            '4152_CESANTIA_EMPLEADOR',
            // Totales (51xx)
            '5201_TOTAL_HABERES',
            '5301_TOTAL_DESCUENTOS',
            '5501_LIQUIDO',
        ].join(';');

        const rows = [HEADER];

        for (const liq of liquidaciones) {
            const employee  = liq.employee_data       ? JSON.parse(liq.employee_data)       : {};
            const templates = liq.payroll_template    ? JSON.parse(liq.payroll_template)    : [];
            const details   = liq.calculation_details ? JSON.parse(liq.calculation_details) : {};
            const contract  = details.contract || {};
            const afp       = details.afpInstitution  || {};
            const salud     = details.saludInstitution || {};

            // Función para obtener monto por código LRE
            const getAmount = (code) => {
                const pt = templates.find(t => t.sysConcept?.remunerationBook?.code === code);
                return pt?.amount || 0;
            };

            // RUT separado en número y DV
            const rut = (employee.document_number || '').replace(/\./g, '').replace('-', '.');
            const [rutNum, rutDV] = rut.includes('.') ? rut.split('.') : [rut.slice(0, -1), rut.slice(-1)];

            // Aportes empleador calculados (no almacenados como plantilla)
            const sueldoBase        = contract.sueldo_base || 0;
            const pctAfp            = afp.value || 0;
            const afpEmpleador      = Math.round(sueldoBase * 0.0157); // SIS + parte empleador
            const cesantiaEmpleador = Math.round(sueldoBase * 0.024); // 2.4% empleador

            // Columnas calculadas por el motor de liquidación (eventos del mes)
            const n = v => parseFloat(v) || 0;
            const montoHorasExtra     = n(liq.monto_horas_extra);
            const descuentoPrestamos  = n(liq.descuento_prestamos);
            const descuentoLicencias  = n(liq.descuento_licencias);
            const descuentoAsistencia = n(liq.descuento_asistencia);

            const row = [
                rutNum || '',
                rutDV  || '',
                employee.lastname         || '',
                employee.mother_lastname  || '',
                employee.name             || '',
                '056',                          // Chile
                '',                             // Sexo (no disponible en este modelo)
                '',                             // Fecha nacimiento
                contract.fecha_inicio     ? contract.fecha_inicio.toString().slice(0, 10) : '',
                contract.tipo_contrato    || '',
                contract.horas_semanales  || '',
                afp.equivalencia_previred || '',
                salud.equivalencia_previred || '',
                // Haberes afectos
                getAmount('2101') || sueldoBase,
                getAmount('2102') + montoHorasExtra,
                getAmount('2103'),
                getAmount('2106'),
                // Haberes exentos
                getAmount('2301'),
                getAmount('2302'),
                // Descuentos legales
                getAmount('3141'),
                getAmount('3143'),
                getAmount('3151'),
                getAmount('3161'),
                // Otros descuentos (incluye préstamos, licencias y asistencia del mes)
                getAmount('3185') + descuentoPrestamos + descuentoLicencias + descuentoAsistencia,
                // Aportes empleador
                afpEmpleador,
                cesantiaEmpleador,
                // Totales
                liq.total_haberes    || 0,
                liq.total_descuentos || 0,
                liq.liquido_a_pagar  || 0,
            ].join(';');

            rows.push(row);
        }

        const content = rows.join('\n');

        // Retornar como descarga de archivo
        const filename = `LRE_${year}_${String(month).padStart(2, '0')}.csv`;
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        return res.send('\uFEFF' + content); // BOM para Excel

    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al generar el LRE.', error: error.message });
    }
};

/**
 * Genera el archivo de pago Previred (AFC/AFP/Salud).
 * Formato texto delimitado por punto y coma compatible con carga masiva Previred.
 */
const generatePrevired = async (req, res) => {
    try {
        const { year, month } = req.query;

        if (!year || !month) {
            return res.status(400).json({ success: false, message: 'year y month son requeridos.' });
        }

        const liquidaciones = await req.db('monthly_payrolls').where({ year, month });

        if (liquidaciones.length === 0) {
            return res.status(404).json({ success: false, message: 'No hay liquidaciones para el período indicado.' });
        }

        // Formato Previred: columnas requeridas por la plataforma
        const HEADER = [
            'RUT_TRABAJADOR',
            'DV',
            'APELLIDO_PATERNO',
            'APELLIDO_MATERNO',
            'NOMBRES',
            'REM_IMPONIBLE_AFP',
            'COTIZACION_AFP',
            'AFP_CODIGO',
            'REM_IMPONIBLE_SALUD',
            'COTIZACION_SALUD',
            'ISAPRE_FONASA_CODIGO',
            'REM_IMPONIBLE_CESANTIA',
            'COTIZACION_CESANTIA_TRABAJADOR',
            'COTIZACION_CESANTIA_EMPLEADOR',
            'IMPUESTO_UNICO',
            'TOTAL_HABERES',
            'TOTAL_DESCUENTOS',
            'LIQUIDO',
        ].join(';');

        const rows = [HEADER];

        for (const liq of liquidaciones) {
            const employee  = liq.employee_data       ? JSON.parse(liq.employee_data)       : {};
            const templates = liq.payroll_template    ? JSON.parse(liq.payroll_template)    : [];
            const details   = liq.calculation_details ? JSON.parse(liq.calculation_details) : {};
            const contract  = details.contract || {};
            const afp       = details.afpInstitution  || {};
            const salud     = details.saludInstitution || {};

            const getAmount = (code) => {
                const pt = templates.find(t => t.sysConcept?.remunerationBook?.code === code);
                return pt?.amount || 0;
            };

            const rut = (employee.document_number || '').replace(/\./g, '').replace('-', '.');
            const [rutNum, rutDV] = rut.includes('.') ? rut.split('.') : [rut.slice(0, -1), rut.slice(-1)];

            const sueldoBase        = contract.sueldo_base || 0;
            const cesantiaEmpleador = Math.round(sueldoBase * 0.024);

            const row = [
                rutNum || '',
                rutDV  || '',
                employee.lastname        || '',
                employee.mother_lastname || '',
                employee.name            || '',
                sueldoBase,
                getAmount('3141'),
                afp.equivalencia_previred  || '',
                sueldoBase,
                getAmount('3143'),
                salud.equivalencia_previred || '',
                sueldoBase,
                getAmount('3151'),
                cesantiaEmpleador,
                getAmount('3161'),
                liq.total_haberes    || 0,
                liq.total_descuentos || 0,
                liq.liquido_a_pagar  || 0,
            ].join(';');

            rows.push(row);
        }

        const content = rows.join('\n');
        const filename = `Previred_${year}_${String(month).padStart(2, '0')}.csv`;
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        return res.send('\uFEFF' + content);

    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error al generar Previred.', error: error.message });
    }
};

/**
 * Vista previa JSON del LRE para mostrar en el frontend.
 */
const previewLRE = async (req, res) => {
    try {
        const { year, month } = req.query;

        if (!year || !month) {
            return res.status(400).json({ success: false, message: 'year y month son requeridos.' });
        }

        const liquidaciones = await req.db('monthly_payrolls').where({ year, month });

        const n = v => parseFloat(v) || 0;

        const preview = liquidaciones.map(liq => {
            const employee  = liq.employee_data       ? JSON.parse(liq.employee_data)       : {};
            const templates = liq.payroll_template    ? JSON.parse(liq.payroll_template)    : [];
            const details   = liq.calculation_details ? JSON.parse(liq.calculation_details) : {};
            const afp       = details.afpInstitution  || {};
            const salud     = details.saludInstitution || {};

            const getAmount = (code) => {
                const pt = templates.find(t => t.sysConcept?.remunerationBook?.code === code);
                return n(pt?.amount);
            };

            return {
                rut:             employee.document_number,
                nombre:          `${employee.name || ''} ${employee.lastname || ''}`.trim(),
                afp:             afp.name || null,
                salud:           salud.name || null,
                totalHaberes:    n(liq.total_haberes),
                totalDescuentos: n(liq.total_descuentos),
                liquido:         n(liq.liquido_a_pagar),
                status:          liq.status,
                conceptos: {
                    sueldoBase:       getAmount('2101') || n(details.contract?.sueldo_base),
                    sobresueldo:      getAmount('2102') + n(liq.monto_horas_extra),
                    gratificacion:    getAmount('2106'),
                    colacion:         getAmount('2301'),
                    movilizacion:     getAmount('2302'),
                    afpDesc:          getAmount('3141'),
                    salud:            getAmount('3143'),
                    cesantia:         getAmount('3151'),
                    impuesto:         getAmount('3161'),
                    otrosDesc:        getAmount('3185') + n(liq.descuento_prestamos) + n(liq.descuento_licencias) + n(liq.descuento_asistencia),
                    horasExtra:       n(liq.monto_horas_extra),
                    descPrestamos:    n(liq.descuento_prestamos),
                    descLicencias:    n(liq.descuento_licencias),
                    descAsistencia:   n(liq.descuento_asistencia),
                }
            };
        });

        return res.status(200).json({ success: true, data: { year, month, registros: preview } });
    } catch (error) {
        return res.status(500).json({ success: false, message: 'Error.', error: error.message });
    }
};

module.exports = { generateLRE, generatePrevired, previewLRE };
