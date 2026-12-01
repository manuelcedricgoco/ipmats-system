/**
 * WEEK 2 — Phase plan and progress update routes (Objective 3)
 * View: every staff role. Set up phases and report progress: DPWH Personnel only.
 * 048: progress is reported by ticking phase checklist items (multipart: report_date, note, 1–3
 * "photos"). Once the completion is verified, ticks, checklists and phase plan changes are refused.
 */
import { Router } from 'express';
import * as c from '../controllers/phasesController.js';
import * as materials from '../controllers/phaseMaterialsController.js';
import * as checklist from '../controllers/checklistController.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole, requireUnlockedProject, requireWriteAccess, ROLES, STAFF } from '../middleware/role.js';
import { uploadLimiter } from '../middleware/rateLimits.js';
import { uploadChecklistPhotos, uploadPhaseMaterialPhotos } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler as h } from '../utils/asyncHandler.js';
import { uuidParams } from './params.js';
import * as s from './schemas.js';

const r = Router();
uuidParams(r, 'id', 'materialId', 'phaseId', 'itemId');
const viewers = requireRole(STAFF);
const editors = requireRole(ROLES.PERSONNEL);
const reporters = requireRole(ROLES.PERSONNEL);

r.get('/projects/:id/phases', requireAuth, viewers, h(c.getPhases));
r.put('/projects/:id/phases', requireAuth, editors, requireWriteAccess, requireUnlockedProject, validate(s.phasesReplace), h(c.replacePhases));
r.get('/projects/:id/progress', requireAuth, viewers, h(c.listProgress));
r.get('/projects/:id/materials', requireAuth, viewers, h(materials.listPhaseMaterials));
r.post(
  '/projects/:id/materials',
  requireAuth,
  editors,
  requireWriteAccess,
  requireUnlockedProject,
  validate(s.phaseMaterialCreate),
  h(materials.createPhaseMaterial),
);
r.post(
  '/projects/:id/materials/:materialId/entries',
  requireAuth,
  editors,
  requireWriteAccess,
  requireUnlockedProject,
  uploadLimiter,
  uploadPhaseMaterialPhotos,
  validate(s.phaseMaterialEntry),
  h(materials.addPhaseMaterialEntry),
);
r.get('/projects/:id/checklist', requireAuth, viewers, h(checklist.getChecklist));
r.put(
  '/projects/:id/phases/:phaseId/checklist',
  requireAuth,
  editors,
  requireWriteAccess,
  requireUnlockedProject,
  validate(s.checklistSave),
  h(checklist.saveChecklist),
);
r.post(
  '/projects/:id/checklist/:itemId/check',
  requireAuth,
  reporters,
  uploadLimiter,
  requireWriteAccess,
  requireUnlockedProject,
  uploadChecklistPhotos,
  validate(s.checklistCheck),
  h(checklist.checkItem),
);
r.post(
  '/projects/:id/checklist/:itemId/uncheck',
  requireAuth,
  reporters,
  requireWriteAccess,
  requireUnlockedProject,
  validate(s.checklistUncheck),
  h(checklist.uncheckItem),
);
// 054: only the System Administrator removes work from scope (with a reason; logged)
r.post(
  '/projects/:id/checklist/:itemId/remove-from-scope',
  requireAuth,
  requireRole(ROLES.ADMIN),
  requireWriteAccess,
  requireUnlockedProject,
  validate(s.checklistRemove),
  h(checklist.removeFromScope),
);

export default r;
