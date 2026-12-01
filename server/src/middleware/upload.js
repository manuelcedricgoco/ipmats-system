import multer from 'multer';
import { RECEIPT_FILE_MESSAGE, RECEIPT_MAX_BYTES, receiptTooLarge } from '../services/liquidation.js';
import { SIGNED_COPY_MAX_BYTES, SIGNED_FILE_MESSAGE, SIGNED_SIZE_MESSAGE } from '../services/signedReports.js';
import { HttpError, badRequest } from '../utils/httpError.js';

const MB = 1024 * 1024;

/** Profile photo upload: one image, max 2 MB, kept in memory for validation. */
export const uploadAvatar = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * MB, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) return cb(badRequest(`Unsupported file type: ${file.mimetype}`));
    return cb(null, true);
  },
}).single('avatar');

/** One private ID image (JPEG / PNG / WebP), max 10 MB. */
const identityDocumentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * MB, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) return cb(badRequest('Upload a JPEG, PNG or WebP image of your government ID.'));
    return cb(null, true);
  },
}).single('document');
export function uploadIdentityDocument(req, res, next) {
  identityDocumentUpload(req, res, (err) => {
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') return next(badRequest('Your ID image must be 10 MB or smaller.'));
    return next(err);
  });
}

// WEEK 3
function make(maxBytes, mimeTypes, field, message) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: 1 },
    fileFilter: (_req, file, cb) => {
      if (!mimeTypes.includes(file.mimetype)) return cb(badRequest(message ?? `Unsupported file type: ${file.mimetype}`));
      return cb(null, true);
    },
  }).single(field);
}
/** 360° panorama: JPEG / PNG / WebP up to 30 MB (field "file"). */
export const uploadPanorama = make(30 * MB, ['image/jpeg', 'image/png', 'image/webp'], 'file');
/** Audit evidence: PDF or image up to 20 MB (field "evidence"). */
export const uploadEvidence = make(20 * MB, ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'], 'evidence');

// Gap fix: supporting project documents — PDF, images, Word, Excel up to 25 MB (field "file").
const DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];
export const uploadDocument = make(25 * MB, DOCUMENT_MIME_TYPES, 'file');

/** PACC case document: PDF or image up to 25 MB (field "file"), the same limits as the pacc-case-documents bucket. */
export const uploadCaseDocument = make(25 * MB, ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'], 'file', 'Attach a PDF, JPEG, PNG or WebP file.');

/** Finance receipt (031): one PDF / JPEG / PNG / WebP up to 15 MB (field "file"), the limits of the finance-receipts bucket. */
const receiptFile = make(RECEIPT_MAX_BYTES, ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'], 'file', RECEIPT_FILE_MESSAGE);
export function uploadReceipt(req, res, next) {
  receiptFile(req, res, (err) => {
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') return next(receiptTooLarge());
    return next(err);
  });
}

/**
 * Wet-signed copy (050, 052): either one PDF / JPEG / PNG / WebP up to 15 MB (field "file", a scan), or 1–10
 * page photos taken with the camera (field "pages", JPEG / PNG / WebP up to 15 MB each), which the controller
 * combines into one PDF. Sets req.file (the scan) or req.pages (the photos, in order).
 */
export const SIGNED_PAGES_MAX = 10;
export const SIGNED_BOTH_MESSAGE = 'Send either one file or the page photos, not both.';
export const SIGNED_PAGES_MESSAGE = `Attach at most ${SIGNED_PAGES_MAX} page photos.`;
const SIGNED_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
const signedCopyParts = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: SIGNED_COPY_MAX_BYTES, files: SIGNED_PAGES_MAX + 1 },
  fileFilter: (_req, file, cb) => {
    const types = file.fieldname === 'pages' ? SIGNED_TYPES.slice(1) : SIGNED_TYPES;
    if (!types.includes(file.mimetype)) return cb(badRequest(SIGNED_FILE_MESSAGE, [{ field: file.fieldname, message: SIGNED_FILE_MESSAGE }]));
    return cb(null, true);
  },
}).fields([
  { name: 'file', maxCount: 1 },
  { name: 'pages', maxCount: SIGNED_PAGES_MAX },
]);
export function uploadSignedCopy(req, res, next) {
  signedCopyParts(req, res, (err) => {
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') return next(new HttpError(400, SIGNED_SIZE_MESSAGE, [{ field: err.field || 'file', message: SIGNED_SIZE_MESSAGE }]));
    if (err instanceof multer.MulterError && (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT')) {
      return next(err.field === 'pages' || err.code === 'LIMIT_FILE_COUNT' ? badRequest(SIGNED_PAGES_MESSAGE, [{ field: 'pages', message: SIGNED_PAGES_MESSAGE }]) : badRequest(SIGNED_FILE_MESSAGE));
    }
    if (err) return next(err);
    const file = req.files?.file?.[0] ?? null;
    const pages = req.files?.pages ?? [];
    if (file && pages.length) return next(badRequest(SIGNED_BOTH_MESSAGE, [{ field: 'pages', message: SIGNED_BOTH_MESSAGE }]));
    req.file = file ?? undefined;
    req.pages = pages.length ? pages : undefined;
    return next();
  });
}

/** Site photos for a dated phase material entry: up to 3 private JPEG / PNG / WebP images, 10 MB each. */
const phaseMaterialPhotos = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * MB, files: 3 },
  fileFilter: (_req, file, cb) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) return cb(badRequest('The file is not a JPEG, PNG or WebP image.'));
    return cb(null, true);
  },
}).array('photos', 3);
export function uploadPhaseMaterialPhotos(req, res, next) {
  phaseMaterialPhotos(req, res, (err) => {
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      return next(badRequest('Each site photo can be at most 10 MB.', [{ field: 'photos', message: 'Each site photo can be at most 10 MB.' }]));
    }
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_COUNT') {
      return next(badRequest('Attach at most 3 site photos.', [{ field: 'photos', message: 'Attach at most 3 site photos.' }]));
    }
    return next(err);
  });
}

/** Photos that prove a ticked checklist item (048): 1–3 JPEG / PNG / WebP images, 10 MB each (field "photos"). */
const checklistPhotos = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * MB, files: 3 },
  fileFilter: (_req, file, cb) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) return cb(badRequest('The file is not a JPEG, PNG or WebP image.'));
    return cb(null, true);
  },
}).array('photos', 3);
export function uploadChecklistPhotos(req, res, next) {
  checklistPhotos(req, res, (err) => {
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      return next(badRequest('Each photo can be at most 10 MB.', [{ field: 'photos', message: 'Each photo can be at most 10 MB.' }]));
    }
    if (err instanceof multer.MulterError && (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE')) {
      return next(badRequest('Attach 1 to 3 photos that prove this item.', [{ field: 'photos', message: 'Attach 1 to 3 photos that prove this item.' }]));
    }
    return next(err);
  });
}

/** Citizen report proof: 1-3 JPEG / PNG / WebP photos up to 10 MB each (field "proof"). */
export const uploadProof = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * MB, files: 3 },
  fileFilter: (_req, file, cb) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) return cb(badRequest('The file is not a JPEG, PNG or WebP image.'));
    return cb(null, true);
  },
}).array('proof', 3);

// ---------------------------------------------------------------------------
// Progress report (030, 035): multipart/form-data with 1–3 photos per changed phase
// ---------------------------------------------------------------------------
/** A report's photos come in "photos_<phase_id>", one field per phase whose points change. */
export const PHASE_PHOTO_FIELD = /^photos_([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
export const MAX_REPORT_PHOTOS = 15;
export const REPORT_PHOTOS_LIMIT_MESSAGE = `At most ${MAX_REPORT_PHOTOS} photos per report: report fewer phases at a time.`;
const PHOTO_FIELD_MESSAGE = 'Send each photo in the field of its phase ("photos_<phase id>").';

const progressPhotos = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * MB, files: MAX_REPORT_PHOTOS },
  fileFilter: (_req, file, cb) => {
    if (!PHASE_PHOTO_FIELD.test(file.fieldname)) return cb(badRequest(PHOTO_FIELD_MESSAGE, [{ field: 'photos', message: PHOTO_FIELD_MESSAGE }]));
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) return cb(badRequest('The file is not a JPEG, PNG or WebP image.'));
    return cb(null, true);
  },
}).any();

/**
 * Progress report photos: JPEG / PNG / WebP up to 10 MB each, at most 15 per report, in the
 * field of their phase. 1–3 per changed phase is checked with the report (services/validationRules.js).
 */
export function uploadProgressPhotos(req, res, next) {
  progressPhotos(req, res, (err) => {
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_COUNT') {
      return next(badRequest(REPORT_PHOTOS_LIMIT_MESSAGE, [{ field: 'photos', message: REPORT_PHOTOS_LIMIT_MESSAGE }]));
    }
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      return next(badRequest('Each photo can be at most 10 MB.', [{ field: 'photos', message: 'Each photo can be at most 10 MB.' }]));
    }
    return next(err);
  });
}

/** The uploaded photos per phase: Map(phase_id (lower case) → files). */
export function photosByPhase(files = []) {
  const out = new Map();
  for (const f of files) {
    const m = PHASE_PHOTO_FIELD.exec(f.fieldname || '');
    if (!m) continue;
    const id = m[1].toLowerCase();
    out.set(id, [...(out.get(id) ?? []), f]);
  }
  return out;
}

/**
 * Multipart forms that carry nested data send it as one JSON string in the field "payload":
 * req.body becomes the parsed object (then validated by zod). 400 when it is missing or not JSON.
 */
export function parseJsonPayload(req, _res, next) {
  const raw = req.body?.payload;
  if (typeof raw !== 'string' || !raw.trim()) return next(badRequest('Send the report fields as JSON in the "payload" field.'));
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
    req.body = parsed;
    return next();
  } catch {
    return next(badRequest('The "payload" field is not valid JSON.'));
  }
}
