import { Router } from 'express';
import * as users from '../controllers/usersController.js';
import { requireAuth } from '../middleware/auth.js';
import { requireApproved, requireRole, requireWriteAccess, ROLES } from '../middleware/role.js';
import { identityScreeningLimiter, uploadLimiter } from '../middleware/rateLimits.js';
import { uploadAvatar, uploadIdentityDocument } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler as h } from '../utils/asyncHandler.js';
import { uuidParams } from './params.js';
import * as s from './schemas.js';

const r = Router();
uuidParams(r, 'userId');
const admin = requireRole(ROLES.ADMIN);

// Registration sends the ID to private storage before email confirmation, using a one-use token.
r.post('/auth/verification-document', uploadLimiter, uploadIdentityDocument, h(users.uploadRegistrationVerificationDocument));

// Current user (any signed-in account, including pending applicants)
r.get('/me', requireAuth, h(users.me));
r.post('/me/presence', requireAuth, requireWriteAccess, h(users.setPresence));
r.delete('/me/presence', requireAuth, requireWriteAccess, h(users.setPresence));
r.patch('/me', requireAuth, requireWriteAccess, validate(s.meUpdate), h(users.updateMe));
r.post('/me/avatar', requireAuth, requireApproved, uploadLimiter, requireWriteAccess, uploadAvatar, h(users.uploadMyAvatar));
r.post('/me/verification-document', requireAuth, uploadLimiter, requireWriteAccess, uploadIdentityDocument, h(users.uploadMyVerificationDocument));
r.delete('/me/avatar', requireAuth, requireWriteAccess, h(users.deleteMyAvatar));

// User management and staff access requests (System Administrator)
r.get('/users', admin, requireWriteAccess, h(users.listUsers));
r.post('/users', admin, requireWriteAccess, validate(s.userCreate), h(users.createUser));
r.patch('/users/:userId', admin, requireWriteAccess, validate(s.userUpdate), h(users.updateUser));
r.post('/users/:userId/identity-screening', admin, identityScreeningLimiter, requireWriteAccess, h(users.screenIdentity));
r.post('/users/:userId/approve', admin, requireWriteAccess, validate(s.userApprove), h(users.approveUser));
r.post('/users/:userId/reject', admin, requireWriteAccess, validate(s.userReject), h(users.rejectUser));
r.delete('/users/:userId', requireAuth, admin, requireWriteAccess, h(users.deleteUser));
r.post('/users/:userId/suspend', requireAuth, admin, requireWriteAccess, validate(s.userSuspend), h(users.suspendUser));
r.post('/users/:userId/unsuspend', requireAuth, admin, requireWriteAccess, h(users.unsuspendUser));

export default r;
