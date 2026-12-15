import express from 'express';
import { requireAuthentication, requireRole } from './auth.js';
import {
  academicPeriodsService,
  academicYearsService,
  assignClearance,
  bulkAssignClearance,
  clearanceTemplatesService,
  createUser,
  deactivateUser,
  departmentsService,
  exportClearanceRequestsCsv,
  listAuditEvents,
  listClearanceRequests,
  listRoles,
  listUsers,
  officesService,
  instructorAssignmentsService,
  officeStaffAssignmentsService,
  programsService,
  requirementDefinitionsService,
  studentClassificationsService,
  studentProfilesService,
  templateRequirementsService,
  termsService,
  importStudentsCsv,
  updateUser
} from './admin-service.js';

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function mountCrud(router, path, service, listKey, itemKey) {
  router.get(path, asyncRoute(async (req, res) => {
    const items = await service.list(req.app.locals.pool);
    res.json({ [listKey]: items });
  }));

  router.post(path, asyncRoute(async (req, res) => {
    const item = await service.create(req.app.locals.pool, req.user.id, req.body);
    res.status(201).json({ [itemKey]: item });
  }));

  router.patch(`${path}/:id`, asyncRoute(async (req, res) => {
    const item = await service.update(req.app.locals.pool, req.user.id, req.params.id, req.body);
    res.json({ [itemKey]: item });
  }));

  router.post(`${path}/:id/deactivate`, asyncRoute(async (req, res) => {
    const item = await service.deactivate(req.app.locals.pool, req.user.id, req.params.id);
    res.json({ [itemKey]: item });
  }));
}

export function createAdminRouter(pool) {
  const router = express.Router();

  router.use(requireAuthentication, requireRole(pool, 'System Administrator'));
  router.use((req, _res, next) => {
    req.app.locals.pool = pool;
    next();
  });

  // Roles & Users
  router.get('/roles', asyncRoute(async (_req, res) => {
    const roles = await listRoles(pool);
    res.json({ roles });
  }));

  router.get('/users', asyncRoute(async (_req, res) => {
    const users = await listUsers(pool);
    res.json({ users });
  }));

  router.post('/users', asyncRoute(async (req, res) => {
    const user = await createUser(pool, req.user.id, req.body);
    res.status(201).json({ user });
  }));

  router.patch('/users/:id', asyncRoute(async (req, res) => {
    const user = await updateUser(pool, req.user.id, req.params.id, req.body);
    res.json({ user });
  }));

  router.post('/users/:id/deactivate', asyncRoute(async (req, res) => {
    const user = await deactivateUser(pool, req.user.id, req.params.id);
    res.json({ user });
  }));

  // Academic & Organizational Catalogs
  mountCrud(router, '/departments', departmentsService, 'departments', 'department');
  mountCrud(router, '/academic-years', academicYearsService, 'academicYears', 'academicYear');
  mountCrud(router, '/terms', termsService, 'terms', 'term');
  mountCrud(router, '/academic-periods', academicPeriodsService, 'academicPeriods', 'academicPeriod');
  mountCrud(router, '/student-classifications', studentClassificationsService, 'studentClassifications', 'studentClassification');
  mountCrud(router, '/programs', programsService, 'programs', 'program');
  mountCrud(router, '/offices', officesService, 'offices', 'office');
  mountCrud(router, '/office-staff-assignments', officeStaffAssignmentsService, 'assignments', 'assignment');
  mountCrud(router, '/instructor-assignments', instructorAssignmentsService, 'instructorAssignments', 'instructorAssignment');
  mountCrud(router, '/student-profiles', studentProfilesService, 'studentProfiles', 'studentProfile');
  mountCrud(router, '/requirement-definitions', requirementDefinitionsService, 'requirementDefinitions', 'requirementDefinition');
  mountCrud(router, '/clearance-templates', clearanceTemplatesService, 'clearanceTemplates', 'clearanceTemplate');

  // Template Requirements (supports optional ?templateId= filter)
  router.get('/template-requirements', asyncRoute(async (req, res) => {
    const templateRequirements = await templateRequirementsService.list(pool, req.query.templateId ?? null);
    res.json({ templateRequirements });
  }));

  router.post('/template-requirements', asyncRoute(async (req, res) => {
    const templateRequirement = await templateRequirementsService.create(pool, req.user.id, req.body);
    res.status(201).json({ templateRequirement });
  }));

  router.patch('/template-requirements/:id', asyncRoute(async (req, res) => {
    const templateRequirement = await templateRequirementsService.update(pool, req.user.id, req.params.id, req.body);
    res.json({ templateRequirement });
  }));

  router.post('/template-requirements/:id/deactivate', asyncRoute(async (req, res) => {
    const templateRequirement = await templateRequirementsService.deactivate(pool, req.user.id, req.params.id);
    res.json({ templateRequirement });
  }));

  // Clearance Assignment & Requests
  router.get('/clearance-requests', asyncRoute(async (req, res) => {
    const clearanceRequests = await listClearanceRequests(pool, {
      academicPeriodId: req.query.academicPeriodId,
      programCode: req.query.programCode,
      status: req.query.status,
      search: req.query.search
    });
    res.json({ clearanceRequests });
  }));

  router.get('/clearance-requests/export.csv', asyncRoute(async (req, res) => {
    const csv = await exportClearanceRequestsCsv(pool, {
      academicPeriodId: req.query.academicPeriodId,
      programCode: req.query.programCode,
      status: req.query.status,
      search: req.query.search
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="cdcms-clearance-report.csv"');
    res.status(200).send(csv);
  }));

  router.post('/students/import-csv', asyncRoute(async (req, res) => {
    const result = await importStudentsCsv(pool, req.user.id, req.body);
    res.status(result.dryRun ? 200 : 201).json(result);
  }));

  router.post('/clearance-assignments', asyncRoute(async (req, res) => {
    const result = await assignClearance(pool, req.user.id, req.body);
    res.status(result.created ? 201 : 200).json(result);
  }));

  router.post('/clearance-assignments/bulk', asyncRoute(async (req, res) => {
    const result = await bulkAssignClearance(pool, req.user.id, req.body);
    res.status(result.createdCount > 0 ? 201 : 200).json(result);
  }));

  // Admin Configuration Audit Events
  router.get('/audit-events', asyncRoute(async (req, res) => {
    const auditEvents = await listAuditEvents(pool, {
      limit: req.query.limit,
      entityType: req.query.entityType,
      action: req.query.action
    });
    res.json({ auditEvents });
  }));

  return router;
}
