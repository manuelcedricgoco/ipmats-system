/**
 * WEEK 3 — Map, dashboards and the PDF reports (CSV and Excel exports removed). All staff roles; the map also PACC (read-only).
 * Wet-signed reports (050): DPWH Personnel download a report for signing (ref no.), upload the hand-signed scan;
 * the Auditor accepts or returns it. Every staff role sees the list and the stored originals.
 */
import { Router } from 'express';
import * as d from '../controllers/dashboardController.js';
import * as m from '../controllers/mapController.js';
import * as rep from '../controllers/reportsController.js';
import * as sig from '../controllers/signedReportsController.js';
import { requireAuth } from '../middleware/auth.js';
import { reportLimiter, uploadLimiter } from '../middleware/rateLimits.js';
import { requireRole, requireWriteAccess, ROLES, STAFF } from '../middleware/role.js';
import { uploadSignedCopy } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler as h } from '../utils/asyncHandler.js';
import { uuidParams } from './params.js';
import * as s from './schemas.js';
import { assertCanReviewCopy } from '../services/signedReports.js';

const r = Router();
uuidParams(r, 'id', 'copyId');
const staff = [requireAuth, requireRole(STAFF)];
// The PACC portal has the same map (read-only), coloured by the system flag.
const mapViewers = [requireAuth, requireRole([...STAFF, ROLES.PACC])];

r.get('/map/projects', ...mapViewers, h(m.mapProjects));
r.get('/map/projects/:id', ...mapViewers, h(m.mapProjectPanel));
r.get('/dashboard/performance', ...staff, h(d.performance));
r.get('/dashboard/financial', ...staff, h(d.financialSummary));
r.get('/reports/flagged.pdf', ...staff, reportLimiter, h(rep.flaggedPdf));
r.get('/reports/financial.pdf', ...staff, reportLimiter, h(rep.financialPdf));
r.get('/reports/projects/:id/audit.pdf', ...staff, reportLimiter, h(rep.projectAuditPdf));

/** 403 "Only the Auditor can accept or return signed copies." before the body is checked. */
const copyReviewers = (req, _res, next) => {
  try {
    assertCanReviewCopy(req.user);
    return next();
  } catch (err) {
    return next(err);
  }
};

// Wet-signed reports. Create: any staff role passes here, the controller refuses all but DPWH Personnel with
// its own message; upload / withdraw: the controller checks the owner; accept / return: the Auditor.
r.post('/reports/signings', ...staff, reportLimiter, requireWriteAccess, validate(s.reportSigningCreate), h(sig.createSigning));
r.get('/reports/signings', ...staff, validate(s.reportSigningList, 'query'), h(sig.listSignings));
r.get('/reports/signings/:id/original.pdf', ...staff, h(sig.downloadOriginal));
r.post('/reports/signings/:id/copies', ...staff, uploadLimiter, requireWriteAccess, uploadSignedCopy, h(sig.uploadCopy));
r.delete('/reports/signed-copies/:copyId', ...staff, requireWriteAccess, h(sig.withdrawCopy));
r.post('/reports/signed-copies/:copyId/accept', ...staff, copyReviewers, requireWriteAccess, h(sig.acceptCopy));
r.post('/reports/signed-copies/:copyId/return', ...staff, copyReviewers, requireWriteAccess, validate(s.signedCopyReturn), h(sig.returnCopy));
export default r;
