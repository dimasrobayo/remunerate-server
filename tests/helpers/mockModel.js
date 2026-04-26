/**
 * Helper para mockear Model.bindKnex(req.db) de Objection.js.
 *
 * Uso:
 *   const { mockModel } = require('./helpers/mockModel');
 *   const Companies = require('../models/Companies');
 *
 *   // En cada test, configura qué retorna la query:
 *   mockModel(Companies, { rows: [{ id: 1, name: 'Acme' }] });
 *
 * bindKnex devuelve un model "bound" con su propio .query().
 * Aquí lo reemplazamos para que .query() encadene los métodos más comunes
 * y al final resuelva con los datos que le pasamos.
 */

/**
 * Construye un builder encadenable que al final resuelve con `rows` o `row`.
 * Soporta: whereNull, whereExists, select, withGraphFetched, modifyGraph,
 *          findById, where, orderBy, insert, patch, patchAndFetchById, limit.
 *
 * @param {Object} opts
 * @param {Array}  opts.rows   - resultado para queries de lista
 * @param {*}      opts.row    - resultado para findById / first (undefined = not found)
 * @param {*}      opts.insertResult - resultado para insert
 */
const buildQueryBuilder = ({ rows = [], row = undefined, insertResult = undefined } = {}) => {
    const builder = {
        whereNull:          jest.fn().mockReturnThis(),
        whereExists:        jest.fn().mockReturnThis(),
        where:              jest.fn().mockReturnThis(),
        select:             jest.fn().mockReturnThis(),
        withGraphFetched:   jest.fn().mockReturnThis(),
        modifyGraph:        jest.fn().mockReturnThis(),
        joinRelated:        jest.fn().mockReturnThis(),
        orderBy:            jest.fn().mockReturnThis(),
        limit:              jest.fn().mockReturnThis(),

        findById: jest.fn().mockImplementation(() => ({
            whereNull:        jest.fn().mockReturnThis(),
            withGraphFetched: jest.fn().mockReturnThis(),
            modifyGraph:      jest.fn().mockReturnThis(),
            patch:            jest.fn().mockResolvedValue(row !== undefined ? 1 : 0),
            then:             undefined,
            // Hace que await builder.findById(id) resuelva directamente
            [Symbol.toPrimitive]: undefined,
        })),

        insert: jest.fn().mockResolvedValue(insertResult !== undefined ? insertResult : rows[0]),

        patch: jest.fn().mockResolvedValue(row !== undefined ? 1 : 0),

        patchAndFetchById: jest.fn().mockResolvedValue(row),

        // Hace que `await Model.query()` resuelva como array
        then: (resolve) => Promise.resolve(rows).then(resolve),
        catch: (reject) => Promise.resolve(rows).catch(reject),
    };

    // findById encadenable que también es awaitable
    builder.findById = jest.fn().mockImplementation(() => {
        const fb = {
            whereNull:        jest.fn().mockReturnThis(),
            withGraphFetched: jest.fn().mockReturnThis(),
            modifyGraph:      jest.fn().mockReturnThis(),
            patch:            jest.fn().mockResolvedValue(row !== undefined ? 1 : 0),
            then: (resolve) => Promise.resolve(row).then(resolve),
            catch: (reject) => Promise.resolve(row).catch(reject),
        };
        return fb;
    });

    return builder;
};

/**
 * Mockea Model.bindKnex para que devuelva un model con .query() configurable.
 *
 * @param {Function} Model        - el model de Objection a mockear
 * @param {Object}   queryOpts    - opciones para buildQueryBuilder
 * @returns {jest.SpyInstance}    - el spy, para poder restaurarlo con .mockRestore()
 */
const mockModel = (Model, queryOpts = {}) => {
    const boundModel = {
        query: jest.fn().mockReturnValue(buildQueryBuilder(queryOpts)),
    };
    return jest.spyOn(Model, 'bindKnex').mockReturnValue(boundModel);
};

module.exports = { mockModel, buildQueryBuilder };
