/**
 * WEEK 2 — Phase plan and progress update routes (Objective 3)
 * View: every staff role. Set up phases and report progress: DPWH Personnel only.
 * 030: a progress report is multipart/form-data — the fields as JSON in "payload", 1–5 reference
 * photos in "photos". Once the completion is verified, reports and phase plan changes are refused.
 */
import { Router } from 'express';
import * as c from '../controllers/phasesController.js';
import * as materials from '../controllers/phaseMaterialsController.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole, requireUnlockedProject, requireWriteAccess, ROLES, STAFF } from '../middleware/role.js';
import { uploadLimiter } from '../middleware/rateLimits.js';
import { parseJsonPayload, uploadPhaseMaterialPhotos, uploadProgressPhotos } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler as h } from '../utils/asyncHandler.js';
import { uuidParams } from './params.js';
import * as s from './schemas.js';

const r = Router();
uuidParams(r, 'id', 'materialId');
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
r.post(
  '/projects/:id/progress',
  requireAuth,
  reporters,
  uploadLimiter,
  requireWriteAccess,
 
  requireUnlockedProject,
  uploadProgressPhotos,
  parseJsonPayload,
  validate(s.progressSubmit),
 
  h(c.submitProgress),
);

export default r;
