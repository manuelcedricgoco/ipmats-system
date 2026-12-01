export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const badRequest = (msg, details) => new HttpError(400, msg, details);
export const unauthorized = (msg = 'Authentication required') => new HttpError(401, msg);
export const forbidden = (msg = 'You do not have permission to perform this action') => new HttpError(403, msg);
export const notFound = (msg = 'Not found') => new HttpError(404, msg);
export const conflict = (msg) => new HttpError(409, msg);

/**
 * Unwrap a Supabase { data, error } result, mapping DB errors to HTTP errors.
 * conflictMessage / foreignKeyMessage replace the generic text for 23505 (unique) / 23503 (foreign key).
 */
export function unwrap({ data, error }, { notFoundMessage, conflictMessage, foreignKeyMessage } = {}) {
  if (error) {
    if (error.code === 'PGRST116') throw notFound(notFoundMessage);
    if (error.code === '23505') throw conflict(conflictMessage ?? 'A record with the same unique value already exists.');
    if (error.code === '23503') throw badRequest(foreignKeyMessage ?? 'A referenced record does not exist.');
    if (error.code === '23514') throw badRequest('The data violates a validation rule.', error.message);
    // A filter value of the wrong type (e.g. ?project_id=abc against a uuid column) is the caller's mistake, not a 500.
    if (error.code === '22P02') throw badRequest('Invalid value in the request.');
    if (error.code === '42501') throw forbidden();
    if (error.code === '55000') throw conflict(error.message);
    // Business-rule errors raised by our own database triggers (e.g. the Project ID cannot change).
    if (error.code === 'P0001') throw badRequest(error.message);
    const err = new HttpError(500, 'Database error');
    err.cause = error;
    throw err;
  }
  return data;
}
