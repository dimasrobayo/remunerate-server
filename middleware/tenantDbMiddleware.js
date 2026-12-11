// middleware/tenantDbMiddleware.js
require('dotenv').config();
const Knex = require('knex');
const helmet = require('helmet');

// Pool central para la base de datos de tenants
const tenantsDb = require('../config/centralDb');

// Cache de pools por tenant (reutilizados entre requests)
const tenantPools = {};

function getTenantPool(databaseName) {
  if (!tenantPools[databaseName]) {
    tenantPools[databaseName] = Knex({
      client: 'mysql2',
      connection: {
        host: process.env.DB_HOST,
        user: process.env.DB_USERNAME,
        password: process.env.DB_PASSWORD,
        database: databaseName
      },
      pool: { min: 1, max: 10, acquireTimeoutMillis: 15000, idleTimeoutMillis: 30000 }
    });
  }
  return tenantPools[databaseName];
}

// Middleware para la conexión de base de datos del tenant
const getTenantDatabaseConnection = async (req, res, next) => {
  // Origin identifica al tenant. Las peticiones same-origin (ej. GET del frontend
  // servido en el mismo dominio que la API) no lo envían: usar el dominio de la petición.
  const domain = req.header('origin') || (req.get('host') && `${req.protocol}://${req.get('host')}`);
  if (!domain) {
    return res.status(400).send('Falta el header "domain".');
  }

  try {
    const tenant = await tenantsDb('tenants').where({ domain }).first();
    if (!tenant) {
      return res.status(404).send('Dominio no encontrado.');
    }

    // Reutilizar pool existente para este tenant
    req.db = getTenantPool(tenant.database_name);

    // Sin bind global de Objection: con Model.knex(req.db) dos requests concurrentes de
    // tenants distintos podían leer/escribir en la BD del otro. Los modelos se usan con
    // Model.bindKnex(req.db) o Model.query(req.db); un uso sin conexión falla en vez de mezclar datos.

    req.dbInfo = {
      domain: domain,
      dbSchool_name: tenant.database_name,
      rut_tenant: tenant.rut,
      date_start: tenant.date_start,
      date_end: tenant.date_end
    };

    next();
  } catch (error) {
    console.error(error);
    res.status(500).send('Error en el servidor.');
  }
};

module.exports = {
  getTenantDatabaseConnection,
  helmet
};
