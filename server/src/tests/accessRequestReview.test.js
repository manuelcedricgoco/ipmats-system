// User Management — declining an access request always needs a reason the applicant can read.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { userReject } from '../routes/schemas.js';

describe('userReject', () => {
  it('refuses a decline without a reason', () => {
    assert.equal(userReject.safeParse({}).success, false);
    assert.equal(userReject.safeParse({ note: null }).success, false);
    assert.equal(userReject.safeParse({ note: '' }).success, false);
    assert.equal(userReject.safeParse({ note: '   ' }).success, false);
  });
  it('refuses a reason shorter than 5 characters or longer than 500', () => {
    assert.equal(userReject.safeParse({ note: 'no' }).success, false);
    assert.equal(userReject.safeParse({ note: 'x'.repeat(501) }).success, false);
  });
  it('accepts and trims a real reason', () => {
    const r = userReject.safeParse({ note: '  Not listed as DEO staff  ' });
    assert.equal(r.success, true);
    assert.equal(r.data.note, 'Not listed as DEO staff');
  });
});
