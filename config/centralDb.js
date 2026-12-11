// Conexión a la BD central (remunerate_tenancy): tabla tenants y parámetros legales nacionales.
const Knex = require('knex');
const knexConfig = require('./knexfile');

module.exports = Knex(knexConfig.development);
