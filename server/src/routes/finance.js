/**
 * WEEK 2 — Financial monitoring routes (Objective 4)
 * View: every staff role.
 * Add and edit records: DPWH Personnel only. Delete a wrong entry: Admin.
 * An edit never changes the record type and never pushes the project past its revised contract amount.
 *
 * Finance liquidation (031) — receipts of disbursements and expenses:
 *   upload  DPWH Personnel; multipart/form-data: "file" + amount, receipt_date, description.
 *   review  the Auditor only (accept, or return with a reason).
 *   delete  the uploader while not accepted, the Admin any not accepted (checked in the controller).
 * Finance is not locked by completion verification.
 */
import { Router } from 'express';
import * as c from '../controllers/financeController.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadLimiter } from '../middleware/rateLimits.js';
import { requireRole, requireWriteAccess, ROLES, STAFF } from '../middleware/role.js';
import { uploadReceipt } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { assertCanReviewReceipt } from '../services/liquidation.js';
import { asyncHandler as h } from '../utils/asyncHandler.js';
import { uuidParams } from './params.js';
import * as s from './schemas.js';

const r = Router();
uuidParams(r, 'id', 'recordId', 'receiptId');
const staff = requireRole(STAFF);
const editors = requireRole(ROLES.PERSONNEL);
/** Any approved account; the next guard decides (so the refusal carries its own message). */
const approved = requireRole(Object.values(ROLES));
/** 403 "Only the Auditor can accept or return receipts." for every other role. */
const receiptReviewers = (req, _res, next) => {
  try {
    assertCanReviewReceipt(req.user);
    return next();
  } catch (err) {
    return next(err);
  }
};

r.get('/finance/overview', requireAuth, staff, h(c.financeOverview));
r.get('/projects/:id/finance', requireAuth, requireRole(STAFF), h(c.listFinance));
r.post('/projects/:id/finance', requireAuth, editors, requireWriteAccess, validate(s.financialRecord), h(c.addFinancialRecord));
r.patch('/projects/:id/finance/order', requireAuth, editors, requireWriteAccess, validate(s.financialRecordOrder), h(c.reorderFinancialRecords));
// after /order, so "order" is never read as a record id
r.patch('/projects/:id/finance/:recordId', requireAuth, editors, requireWriteAccess, validate(s.financialRecordUpdate), h(c.updateFinancialRecord));
r.delete('/projects/:id/finance/:recordId', requireAuth, requireRole(ROLES.ADMIN), requireWriteAccess, h(c.deleteFinancialRecord));

r.post(
  '/projects/:id/finance/:recordId/receipts',
  requireAuth,
  requireRole(ROLES.PERSONNEL),
  uploadLimiter,
  requireWriteAccess,
 
  uploadReceipt,
  validate(s.receiptUpload),
  h(c.uploadReceipt),
);
r.post('/finance/receipts/:receiptId/accept', requireAuth, approved, receiptReviewers, requireWriteAccess, h(c.acceptReceipt));
r.post('/finance/receipts/:receiptId/return', requireAuth, approved, receiptReviewers, requireWriteAccess, h(c.returnReceipt));
r.delete('/finance/receipts/:receiptId', requireAuth, requireRole(ROLES.ADMIN, ROLES.PERSONNEL), requireWriteAccess, h(c.deleteReceipt));

export default r;
