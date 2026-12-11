const { transaction } = require('objection');
const PayrollTemplate   = require('../models/PayrollTemplate');
const UserPersonalInfo  = require('../models/UserPersonalInfo');
const PayrollTemplateType = require('../models/PayrollTemplateType');
const Concept           = require('../models/Concepts');
const ContractsEmployee = require('../models/ContractsEmployee');
const { getCurrentProceso, getGeneralValues } = require('../utils/procesoService');
const Institutions      = require('../models/Institutions');
const { calculatePayroll } = require('../utils/calculateEngine');
const { getParametrosLegales, ParametrosLegalesError } = require('../utils/parametrosLegales');

class PayrollTemplateController {

  // Obtener todos los registros
  async index(req, res) {
    try {
      const payrollTemplates = await PayrollTemplate.bindKnex(req.db).query()
        .withGraphFetched('[sysConcept, payrollTemplateType]')
        .whereNull('deleted_at');
  
      return res.status(200).json({
        success: true,
        message: 'List of all payroll templates.',
        data: payrollTemplates
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        message: 'Error retrieving payroll templates.',
        error: error.message
      });
    }
  }

  // Obtener un registro por ID
  async show(req, res) {
    try {
      const { id } = req.params;

      const [payrollTemplate, contract] = await Promise.all([
        UserPersonalInfo.bindKnex(req.db).query()
          .findById(id)
          .withGraphFetched('[payrollTemplates.[payrollTemplateType, sysConcept.remunerationBook.typeLRE], healthPension]')
          .modifyGraph('payrollTemplates', builder => builder.whereNull('deleted_at')),
        ContractsEmployee.bindKnex(req.db).query()
          .where('user_personal_info_id', id)
          .whereNull('deleted_at')
          .withGraphFetched('[cargo_employees, centroCosto]')
          .orderBy('created_at', 'desc')
          .first()
      ]);

      if (!payrollTemplate) {
        return res.status(404).json({
          success: false,
          message: 'Payroll template not found.'
        });
      }

      // Cargar GeneralValues, AFP e ISAPRE para calcular montos
      const proceso = await getCurrentProceso(req.db);
      const generalValues = await getGeneralValues(req.db, proceso.year, proceso.month);
      let parametros;
      try {
        parametros = await getParametrosLegales(proceso.year, proceso.month);
      } catch (error) {
        if (error instanceof ParametrosLegalesError) {
          return res.status(422).json({ success: false, message: error.message });
        }
        throw error;
      }

      const [afpInstitution, saludInstitution] = await Promise.all([
        payrollTemplate.healthPension?.afp_box
          ? Institutions.bindKnex(req.db).query().findById(payrollTemplate.healthPension.afp_box)
          : Promise.resolve(null),
        payrollTemplate.healthPension?.isapre_health
          ? Institutions.bindKnex(req.db).query().findById(payrollTemplate.healthPension.isapre_health)
          : Promise.resolve(null),
      ]);

      // Calcular todos los montos con el motor
      // Las líneas automáticas (ej. asignación familiar sin concepto en la plantilla)
      // solo existen en la liquidación, no en la plantilla editable.
      const calculatedTemplates = calculatePayroll(
        payrollTemplate.payrollTemplates || [],
        contract,
        payrollTemplate.healthPension,
        generalValues,
        afpInstitution,
        saludInstitution,
        {},
        parametros
      ).filter(pt => !pt.automatico);

      return res.status(200).json({
        success: true,
        message: 'Payroll template retrieved successfully.',
        data: {
          ...payrollTemplate,
          payrollTemplates: calculatedTemplates,
          contract: contract || null,
          afpInstitution,
          saludInstitution,
        }
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        message: 'Error retrieving payroll template.',
        error: error.message
      });
    }
  }

  // Obtener un registro de concepto por id de concepto y por id del usuario
  async conceptsByUser(req, res) {
    try {
      const { userId, conceptId } = req.params;
      
      const payrollTemplate = await PayrollTemplate.bindKnex(req.db).query()
      .where('user_personal_info_id', (userId))
      .andWhere('sys_concept_id', conceptId)
      .whereNull('deleted_at');
      
      if (!payrollTemplate) {
        return res.status(404).json({
          success: false,
          message: 'Payroll template not found.'
        });
      }
  
      return res.status(200).json({
        success: true,
        message: 'Payroll template retrieved successfully.',
        data: payrollTemplate
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        message: 'Error retrieving payroll template.',
        error: error.message
      });
    }
  }

  // Crear un nuevo registro
  async create(req, res) {
    try {
      const payrollTemplateData = { ...req.body, deleted_at: null };
      const newPayrollTemplate = await PayrollTemplate.bindKnex(req.db).query().insert(payrollTemplateData);
  
      return res.status(201).json({
        success: true,
        message: 'Payroll template created successfully.',
        data: newPayrollTemplate
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        message: 'Error creating payroll template.',
        error: error.message
      });
    }
  }

  // Actualizar un registro existente
  async update(req, res) {
    try {
      const { id } = req.params;
      const { user_personal_info_id, sys_concept_id, payroll_templates_type, amount } = req.body;

      const updatedPayrollTemplate = await PayrollTemplate.bindKnex(req.db).query()
      .patchAndFetchById(id, { user_personal_info_id, sys_concept_id, payroll_templates_type, amount });

      if (!updatedPayrollTemplate) {
        return res.status(404).json({
          success: false,
          message: 'Payroll template not found.'
        });
      }
  
      return res.status(200).json({
        success: true,
        message: 'Payroll template updated successfully.',
        data: updatedPayrollTemplate
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        message: error.message
      });
    }
  }

  // Eliminar un registro (borrado lógico)
  async destroy(req, res) {
    try {
      const { id } = req.params;
      const deletedAt = new Date().toISOString().slice(0, 19).replace('T', ' ');
  
      const updatedRows = await PayrollTemplate.bindKnex(req.db).query().patchAndFetchById(id, { deleted_at: deletedAt });
  
      if (!updatedRows) {
        return res.status(404).json({
          success: false,
          message: 'Payroll template not found.'
        });
      }
  
      return res.status(200).json({
        success: true,
        message: 'Payroll template soft deleted successfully.',
        data: updatedRows
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        message: 'Error soft deleting payroll template.',
        error: error.message
      });
    }
  }

  async payrollTemplatesType(req, res) {
    try {
      const payrollTemplates = await PayrollTemplateType.bindKnex(req.db).query()
        .whereNull('deleted_at');
  
      return res.status(200).json({
        success: true,
        message: 'List of all payroll templates.',
        data: payrollTemplates
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        message: 'Error retrieving payroll templates.',
        error: error.message
      });
    }
  }
}

module.exports = new PayrollTemplateController();