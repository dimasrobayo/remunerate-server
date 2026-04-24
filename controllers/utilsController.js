const Region = require('../models/Region');
const Community = require('../models/Community');
const Country = require('../models/Country');

const regions = async (request, response) => {
    try {
        const R = Region.bindKnex(request.db);
        const data = await R.query();
        return response.status(200).json({ success: true, message: 'Listado de regiones.', data });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error con listado de regiones', error: 'Algo salio mal!' });
    }
};

const communityByRegions = async (request, response) => {
    const id = request.params.id;
    try {
        const C = Community.bindKnex(request.db);
        const data = await C.query()
            .joinRelated('province')
            .where('province.region_id', id)
            .select('sys_community.*');
        return response.status(200).json({ success: true, message: 'Listado de comunas.', data });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error con listado de comunas', error: 'Algo salio mal!' });
    }
};

const countries = async (request, response) => {
    try {
        const Ct = Country.bindKnex(request.db);
        const data = await Ct.query();
        return response.status(200).json({ success: true, message: 'Listado de paises.', data });
    } catch (error) {
        return response.status(500).json({ success: false, message: 'Error con listado de paises', error: 'Algo salio mal!' });
    }
};

module.exports = { regions, communityByRegions, countries };
