/**
 * Helpers reutilizables para tests de controllers.
 * Simulan req/res de Express y el bindKnex de Objection sin tocar BD real.
 */

/**
 * Crea un objeto req falso.
 * @param {Object} overrides - params, body, query, etc.
 */
const mockReq = (overrides = {}) => ({
    db: {},
    params: {},
    body: {},
    query: {},
    ...overrides
});

/**
 * Crea un objeto res falso que encadena status().json().
 * Expone res.status y res.json como jest.fn() para poder hacer assertions.
 */
const mockRes = () => {
    const res = {};
    res.status = jest.fn().mockReturnValue(res);
    res.json   = jest.fn().mockReturnValue(res);
    return res;
};

module.exports = { mockReq, mockRes };
