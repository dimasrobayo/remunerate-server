const PayrollTemplate   = require('../models/PayrollTemplate');
const UserPersonalInfo  = require('../models/UserPersonalInfo');
const ContractsEmployee = require('../models/ContractsEmployee');
const { getCurrentProceso, getGeneralValues } = require('../utils/procesoService');
const Institutions      = require('../models/Institutions');
const { calculatePayroll } = require('../utils/calculateEngine');
const { getParametrosLegales, ParametrosLegalesError } = require('../utils/parametrosLegales');

const liquidation = async (request, response) => {
    try {
        const { userId } = request.body;

        if (!userId) {
            return response.status(400).json({ success: false, message: 'userId es requerido.' });
        }

        // Período: el enviado o el mes de proceso vigente
        let { year, month } = request.body;
        if (!year || !month) ({ year, month } = await getCurrentProceso(request.db));

        // Cargar todos los datos necesarios en paralelo
        const [employee, contract, generalValues] = await Promise.all([
            UserPersonalInfo.bindKnex(request.db).query()
                .findById(userId)
                .withGraphFetched('[payrollTemplates.[payrollTemplateType, sysConcept.remunerationBook], healthPension]'),
            ContractsEmployee.bindKnex(request.db).query()
                .where('user_personal_info_id', userId)
                .whereNull('deleted_at')
                .orderBy('created_at', 'desc')
                .first(),
            getGeneralValues(request.db, parseInt(year), parseInt(month)),
        ]);

        if (!employee) {
            return response.status(404).json({ success: false, message: 'Empleado no encontrado.' });
        }

        let parametros;
        try {
            parametros = await getParametrosLegales(parseInt(year), parseInt(month));
        } catch (error) {
            if (error instanceof ParametrosLegalesError) {
                return response.status(422).json({ success: false, message: error.message });
            }
            throw error;
        }

        // Cargar AFP e ISAPRE del empleado
        const [afpInstitution, saludInstitution] = await Promise.all([
            employee.healthPension?.afp_box
                ? Institutions.bindKnex(request.db).query().findById(employee.healthPension.afp_box)
                : Promise.resolve(null),
            employee.healthPension?.isapre_health
                ? Institutions.bindKnex(request.db).query().findById(employee.healthPension.isapre_health)
                : Promise.resolve(null),
        ]);

        // Calcular montos
        const calculatedTemplates = calculatePayroll(
            employee.payrollTemplates || [],
            contract,
            employee.healthPension,
            generalValues,
            afpInstitution,
            saludInstitution,
            {},
            parametros
        );

        return response.status(200).json({
            success: true,
            message: 'Liquidación calculada exitosamente.',
            data: {
                employee: {
                    id: employee.id,
                    name: employee.name,
                    lastname: employee.lastname,
                    mother_lastname: employee.mother_lastname,
                    document_number: employee.document_number,
                },
                contract,
                generalValues,
                afpInstitution,
                saludInstitution,
                payrollTemplates: calculatedTemplates,
            }
        });
    } catch (error) {
        return response.status(500).json({
            success: false,
            message: 'Error al calcular la liquidación.',
            error: error.message
        });
    }
};

module.exports = { liquidation };
