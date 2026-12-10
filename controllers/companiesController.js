const Companies = require('../models/Companies');

const index = async (request, response) => {
    try {
        const C = Companies.bindKnex(request.db);
        const companies = await C.query()
            .whereNull('deleted_at')
            .withGraphFetched('[community.province.region, ccaf, mutual]');
        return response.status(200).json({ success: true, message: 'Listado de empresa!', data: companies });
    } catch (error) {
        return response.status(500).json({ success: false, message: error.message });
    }
};

const getCompanybyid = async (request, response) => {
    const { id } = request.params;
    try {
        const C = Companies.bindKnex(request.db);
        const companies = await C.query()
            .findById(id).whereNull('deleted_at')
            .withGraphFetched('[community.province.region, ccaf, mutual]');
        return response.status(200).json({ success: true, message: 'Listado de empresa!', data: companies });
    } catch (error) {
        return response.status(500).json({ success: false, message: error.message });
    }
};

const create = async (request, response) => {
    try {
        const C = Companies.bindKnex(request.db);
        const newCompany = await C.query().insert(request.body);
        return response.status(200).json({ success: true, message: 'Empresa creada con exito!', data: newCompany });
    } catch (error) {
        return response.status(500).json({ success: false, message: error.message });
    }
};

const update = async (request, response) => {
    try {
        const { id } = request.params;
        // Excluir relaciones anidadas que vienen del GET pero no son columnas
        const { ccaf, mutual, community, ...companyData } = request.body;

        // banco_codigo debe ser entero o null
        if (companyData.banco_codigo === '' || companyData.banco_codigo === null || companyData.banco_codigo === undefined) {
            companyData.banco_codigo = null;
        } else {
            companyData.banco_codigo = parseInt(companyData.banco_codigo) || null;
        }

        // Campos que el schema espera como string pero pueden llegar como número o vacío
        const toStr = (v) => (v === null || v === undefined) ? '' : String(v);
        companyData.vacation_days_remaining  = toStr(companyData.vacation_days_remaining);
        companyData.cutting_day              = toStr(companyData.cutting_day);
        companyData.cotizacion_mutual        = toStr(companyData.cotizacion_mutual);

        const C = Companies.bindKnex(request.db);
        const updatedCompany = await C.query().patchAndFetchById(id, companyData);
        return response.status(200).json({ success: true, message: 'Empresa actualizada con exito!', data: updatedCompany });
    } catch (error) {
        return response.status(500).json({ success: false, message: error.message });
    }
};

const softDelete = async (request, response) => {
    try {
        const { id } = request.params;
        const deletedAt = new Date().toISOString().slice(0, 19).replace('T', ' ');
        const C = Companies.bindKnex(request.db);
        await C.query().patchAndFetchById(id, { deleted_at: deletedAt });
        return response.status(200).json({ success: true, message: 'Empresa Eliminada con exito!' });
    } catch (error) {
        return response.status(500).json({ success: false, message: error.message });
    }
};

module.exports = { index, getCompanybyid, create, update, softDelete };
