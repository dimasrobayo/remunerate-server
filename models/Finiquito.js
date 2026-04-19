const BaseModel = require('./BaseModel');

class Finiquito extends BaseModel {
    static get tableName() { return 'user_finiquitos'; }
    static get idColumn()  { return 'id'; }
}

module.exports = Finiquito;
