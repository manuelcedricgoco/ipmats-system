import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { adminClient } from '../config/supabase.js';
import { assertImageFormat } from './imageFormat.js';
import { badRequest, unwrap } from '../utils/httpError.js';

const BUCKET = 'identity-verifications';

/** Validate image bytes/dimensions and remove EXIF/GPS metadata before an ID is retained. */
export async function sanitizeIdentityDocument(buffer) {
  assertImageFormat(buffer);
  let metadata;
  try {
    metadata = await sharp(buffer, { failOn: 'error', limitInputPixels: 40_000_000 }).metadata();
  } catch {
    throw badRequest('The ID image is not readable. Upload a clear JPEG, PNG or WebP image.');
  }
  if (!metadata.width || !metadata.height || Math.max(metadata.width, metadata.height) < 400 || Math.min(metadata.width, metadata.height) < 250) {
    throw badRequest('Upload a clear ID image at least 400 × 250 pixels.');
  }

  let sanitized;
  try {
    sanitized = await sharp(buffer, { failOn: 'error', limitInputPixels: 40_000_000 }).rotate().webp({ quality: 92 }).toBuffer();
  } catch {
    throw badRequest('The ID image could not be processed. Upload a readable JPEG, PNG or WebP image.');
  }
  if (sanitized.byteLength > 10 * 1024 * 1024) throw badRequest('The processed ID image is too large. Upload a smaller or more compressed image.');
  return sanitized;
}

/** Validate and store a private identity image under the authenticated applicant's account folder. */
export async function storeIdentityDocument(userId, buffer) {
  const sanitized = await sanitizeIdentityDocument(buffer);
  const path = `${userId}/${randomUUID()}.webp`;
  const result = await adminClient.storage.from(BUCKET).upload(path, sanitized, { contentType: 'image/webp', upsert: false });
  if (result.error) throw Object.assign(new Error('The ID image could not be saved.'), { cause: result.error });
  return path;
}

export async function removeIdentityDocument(path) {
  if (!path) return;
  const result = await adminClient.storage.from(BUCKET).remove([path]);
  if (result.error) console.error('[identity-verification] old document cleanup failed', result.error.message);
}

export async function identityDocumentUrl(path) {
  if (!path || !adminClient) return null;
  const { data, error } = await adminClient.storage.from(BUCKET).createSignedUrl(path, 10 * 60);
  return error ? null : data.signedUrl;
}

export async function identityDocumentExists(path) {
  return Boolean(path && await identityDocumentUrl(path));
}

export function saveIdentityDocumentPath(userId, path) {
  return adminClient.from('profiles').select('verification_document_path').eq('id', userId).single().then(async ({ data, error }) => {
    unwrap({ data, error });
    unwrap(await adminClient.from('profiles').update({
      verification_document_path: path,
      verification_document_uploaded_at: new Date().toISOString(),
    }).eq('id', userId));
    if (data.verification_document_path && data.verification_document_path !== path) {
      await removeIdentityDocument(data.verification_document_path);
    }
  });
}
