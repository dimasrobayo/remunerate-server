const BaseModel = require('./BaseModel');

/**
 * Mes de proceso (mes de remuneraciones). Un solo registro con is_current = 1 por tenant.
 * Usar siempre con Proceso.bindKnex(req.db).
 */
class Proceso extends BaseModel {
  static get tableName() {
    return 'sys_procesos';
  }

  static get idColumn() {
    return 'id';
  }

  static get jsonSchema() {
    return {
      type: 'object',
      required: ['year', 'month'],
      properties: {
        id: { type: 'integer' },
        year: { type: 'integer' },
        month: { type: 'integer', minimum: 1, maximum: 12 },
        is_current: { type: 'integer', enum: [0, 1] },
        status: { type: 'string', enum: ['abierto', 'cerrado'] },
        created_at: { type: 'string', format: 'date-time' },
        updated_at: { type: 'string', format: 'date-time' }
      }
    };
  }
}

module.exports = Proceso;
