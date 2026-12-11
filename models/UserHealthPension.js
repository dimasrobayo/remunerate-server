const BaseModel = require('./BaseModel');


/**
 * Model UserHealthPension
 */
class UserHealthPension extends BaseModel {

  /**
   * [required]
   * The table name for the UserHealthPension model.
   * 
   * @returns {string} The table name for the UserHealthPension model.
   */
  static get tableName() {
    return 'user_health_pension'; // Cambiar el nombre de la tabla
  }

  /**
   * The JSON schema for the model.
   * 
   * @returns {Object} The JSON schema.
   */
  static get jsonSchema() {
    return {
      type: 'object',
      required: [
        'user_personal_info_id',
        'sys_countries_id',
        'family_allowance_section',
        'retired',
        'fun',
        'quote_pension_health',
        'pension_system',
        'money',
        'uf',
        'pesos'
      ],

      properties: {
        id: { type: 'integer' },
        user_personal_info_id: { type: 'integer' },
        sys_countries_id: { type: 'integer' },
        family_allowance_section: { type: 'string', maxLength: 45 },
        retired: { type: 'string', maxLength: 45 },
        fun: { type: 'string', maxLength: 45 },
        quote_pension_health: { type: 'string', maxLength: 45 },
        pension_system: { type: 'string', maxLength: 45 },
        afp_box: { type: ['integer', 'null'] },
        afp_date: { type: ['string', 'null'] },
        isapre_health: { type: ['integer', 'null'] },
        money: { type: 'string', maxLength: 45 },
        uf: { type: 'number' },
        tipo_trabajador: { type: 'integer', enum: [0, 1, 2, 3, 8, 9] },
        cargas_simples: { type: 'integer', minimum: 0 },
        cargas_maternales: { type: 'integer', minimum: 0 },
        cargas_invalidez: { type: 'integer', minimum: 0 },
        pesos: { type: 'integer' },
        created_at: { type: 'string', format: 'date-time' },
        updated_at: { type: 'string', format: 'date-time' }
      }
    };
  }

  /**
   * Define the relation mappings for the model.
   */
  static get relationMappings() {
    return {
      personalInfo: {
        relation: BaseModel.BelongsToOneRelation,
        modelClass: () => require('./UserPersonalInfo'),
        join: {
          from: 'user_health_pension.user_personal_info_id',
          to: 'user_personal_info.id'
        }
      }
    };
  }

  /**
   * [optional]
   * The primary key column for the UserHealthPension model.
   * 
   * @returns {string} The primary key column for the UserHealthPension model.
   */
  static get idColumn() {
    return 'id';
  }
}

module.exports = UserHealthPension;
