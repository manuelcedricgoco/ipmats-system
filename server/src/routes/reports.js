/** WEEK 3 — Map, dashboards and the PDF reports (CSV and Excel exports removed). All staff roles. */
import { Router } from 'express';
import * as d from '../controllers/dashboardController.js';
import * as m from '../controllers/mapController.js';
import * as rep from '../controllers/reportsController.js';
import { requireAuth } from '../middleware/auth.js';
import { reportLimiter } from '../middleware/rateLimits.js';
import { requireRole, STAFF } from '../middleware/role.js';
import { asyncHandler as h } from '../utils/asyncHandler.js';
import { uuidParams } from './params.js';

const r = Router();
uuidParams(r, 'id');
const staff = [requireAuth, requireRole(STAFF)];

r.get('/map/projects', ...staff, h(m.mapProjects));
r.get('/map/projects/:id', ...staff, h(m.mapProjectPanel));
r.get('/dashboard/performance', ...staff, h(d.performance));
r.get('/dashboard/financial', ...staff, h(d.financialSummary));
r.get('/reports/flagged.pdf', ...staff, reportLimiter, h(rep.flaggedPdf));
r.get('/reports/financial.pdf', ...staff, reportLimiter, h(rep.financialPdf));
r.get('/reports/projects/:id/audit.pdf', ...staff, reportLimiter, h(rep.projectAuditPdf));
export default r;
