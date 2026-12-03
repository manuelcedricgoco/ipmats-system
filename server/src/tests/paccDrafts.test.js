/** Draft PACC cases from automatic Red flags (migration 058): when a draft is made and what it says. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CHARGES_MAX, draftCharges, draftReasonText, shouldOpenDraft } from '../services/paccDrafts.js';
import { draftAccept, draftDismiss } from '../routes/schemas.js';

describe('when a draft is made', () => {
  it('only when the system flag turns Red', () => {
    assert.equal(shouldOpenDraft({ autoFlag: 'red', flagChanged: true }), true);
    assert.equal(shouldOpenDraft({ autoFlag: 'yellow', flagChanged: true }), false);
    assert.equal(shouldOpenDraft({ autoFlag: 'green', flagChanged: true }), false);
  });
  it('not again while the flag stays Red (so a dismissed draft is not made again)', () => {
    assert.equal(shouldOpenDraft({ autoFlag: 'red', flagChanged: false }), false);
  });
});

describe('what the draft says', () => {
  const reasons = [
    { severity: 'red', message: 'The project is far behind schedule.' },
    { severity: 'yellow', message: 'One photo is undated.' },
    { severity: 'info', message: 'Note only.' },
  ];
  it('lists only the Red reasons', () => {
    assert.equal(draftReasonText('25OM0319', reasons), '- The project is far behind schedule.');
  });
  it('still gives a line when no Red reason text is stored', () => {
    assert.match(draftReasonText('25OM0319', []), /25OM0319/);
  });
  it('starts the charges box with the flag and the reasons, within the case limit', () => {
    const text = draftCharges('25OM0319', draftReasonText('25OM0319', reasons));
    assert.match(text, /Automatic system flag: Red on 25OM0319/);
    assert.ok(text.length <= CHARGES_MAX);
    assert.ok(draftCharges('X', 'x'.repeat(10000)).length <= CHARGES_MAX);
  });
});

describe('PACC decisions on a draft', () => {
  it('opening a case needs charges of at least 10 characters', () => {
    assert.equal(draftAccept.safeParse({ charges: 'short' }).success, false);
    assert.equal(draftAccept.safeParse({ charges: 'Long enough description' }).success, true);
  });
  it('dismissing needs a note of at least 5 characters', () => {
    assert.equal(draftDismiss.safeParse({ note: 'no' }).success, false);
    assert.equal(draftDismiss.safeParse({ note: 'Checked, the photo is fine' }).success, true);
  });
});
