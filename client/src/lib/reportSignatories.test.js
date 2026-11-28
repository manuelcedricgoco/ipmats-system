import { describe, expect, it } from 'vitest';
import { buildSignatoriesPayload, signatoriesToForm, validateSignatories } from './reportSignatories.js';

describe('report signatories form', () => {
  it('turns an empty or missing answer into empty strings', () => {
    expect(signatoriesToForm(undefined)).toEqual({ checked_by: { name: '', title: '' }, approved_by: { name: '', title: '' } });
    expect(signatoriesToForm({ signatories: { checked_by: { name: null, title: 'Chief' } } }).checked_by).toEqual({ name: '', title: 'Chief' });
  });
  it('trims and collapses whitespace in the payload', () => {
    expect(buildSignatoriesPayload({ checked_by: { name: '  Ana   Cruz ', title: ' Auditor  IV' }, approved_by: { name: '', title: '' } })).toEqual({
      checked_by: { name: 'Ana Cruz', title: 'Auditor IV' },
      approved_by: { name: '', title: '' },
    });
  });
  it('flags values over 120 characters per field', () => {
    const long = 'x'.repeat(121);
    const f = { checked_by: { name: long, title: '' }, approved_by: { name: '', title: 'x'.repeat(120) } };
    expect(validateSignatories(f)).toEqual({ 'checked_by.name': 'At most 120 characters' });
  });
});
