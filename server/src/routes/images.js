/**
 * WEEK 3 — 360° images (Objective 2). View: staff · Upload, caption / final: DPWH Personnel only · Delete: Admin. Every photo is public on upload.
 * 030: once the project's completion is verified, upload, caption / final and delete are refused.
 */
import { Router } from 'express';
import * as c from '../controllers/imagesController.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole, requireUnlockedProject, requireWriteAccess, ROLES, STAFF } from '../middleware/role.js';
import { uploadLimiter } from '../middleware/rateLimits.js';
import { uploadPanorama } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler as h } from '../utils/asyncHandler.js';
import { uuidParams } from './params.js';
import * as s from './schemas.js';

const r = Router();
uuidParams(r, 'id', 'imageId');
const editors = requireRole(ROLES.PERSONNEL);
const reporters = requireRole(ROLES.PERSONNEL);

r.get('/projects/:id/images', requireAuth, requireRole(STAFF), h(c.listImages));
r.post('/projects/:id/images', requireAuth, reporters, uploadLimiter, requireWriteAccess, requireUnlockedProject, uploadPanorama, validate(s.imageUpload), h(c.uploadImage));
r.patch('/projects/:id/images/:imageId', requireAuth, editors, requireWriteAccess, requireUnlockedProject, validate(s.imageUpdate), h(c.updateImage));
r.delete('/projects/:id/images/:imageId', requireAuth, requireRole(ROLES.ADMIN), requireWriteAccess, requireUnlockedProject, h(c.deleteImage));
export default r;
