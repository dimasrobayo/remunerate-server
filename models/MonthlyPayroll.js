const BaseModel = require('./BaseModel');

class MonthlyPayroll extends BaseModel {
    static get tableName() {
        return 'monthly_payrolls';
    }

    static get idColumn() {
        return 'id';
    }

    static get jsonSchema() {
        return {
            type: 'object',
            required: ['year', 'month', 'employee_id'],
            properties: {
                id:                        { type: 'integer' },
                year:                      { type: 'integer' },
                month:                     { type: 'integer' },
                employee_id:               { type: 'integer' },
                company_id:                { type: ['integer', 'null'] },
                employee_data:             { type: ['string', 'null'] },
                payroll_template:          { type: ['string', 'null'] },
                economic_variables:        { type: ['string', 'null'] },
                calculation_details:       { type: ['string', 'null'] },
                total_haberes_imponibles:  { type: ['number', 'null'] },
                total_haberes_exentos:     { type: ['number', 'null'] },
                total_descuentos_legal:    { type: ['number', 'null'] },
                total_otros_descuentos:    { type: ['number', 'null'] },
                total_haberes:             { type: ['number', 'null'] },
                total_descuentos:          { type: ['number', 'null'] },
                descuento_prestamos:       { type: ['number', 'null'] },
                monto_horas_extra:         { type: ['number', 'null'] },
                descuento_licencias:       { type: ['number', 'null'] },
                dias_licencia:             { type: ['integer', 'null'] },
                licencias_data:            { type: ['string', 'null'] },
                descuento_asistencia:      { type: ['number', 'null'] },
                dias_ausencia:             { type: ['number', 'null'] },
                minutos_atraso:            { type: ['integer', 'null'] },
                liquido_a_pagar:           { type: ['number', 'null'] },
                status:                    { type: ['string', 'null'], enum: ['draft', 'approved', 'paid', null] },
                calculation_date:          { type: ['string', 'null'] },
                approved_by:               { type: ['integer', 'null'] },
                approved_date:             { type: ['string', 'null'] },
                paid_date:                 { type: ['string', 'null'] },
                notes:                     { type: ['string', 'null'] },
            }
        };
    }
}

module.exports = MonthlyPayroll;
