// Fixes from the 1 Dec 2026 system review.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compareFlagQueue } from '../controllers/flagsController.js';
import { barangayToCheck } from '../controllers/projectsController.js';

describe('project edit: barangay check', () => {
  const current = { barangay_id: 12, municipality_id: 3 };
  it('a cleared barangay (null) is not replaced by the old one when the municipality changes', () => {
    assert.equal(barangayToCheck({ municipality_id: 5, barangay_id: null }, current), null);
  });
  it('keeps the current barangay when the edit does not send one', () => {
    assert.equal(barangayToCheck({ municipality_id: 3 }, current), 12);
    assert.equal(barangayToCheck({ barangay_id: 40 }, current), 40);
  });
});

describe('flag review queue order', () => {
  const row = (project_code, current_flag, flag_review_status) => ({ project_code, current_flag, flag_review_status });
  it('Red first, pending before reviewed within a colour, then by project code', () => {
    const rows = [row('B', 'red', 'confirmed'), row('C', 'red', 'pending'), row('A', 'red', 'pending'), row('D', 'yellow', 'pending'), row('E', null, 'pending')];
    assert.deepEqual([...rows].sort(compareFlagQueue).map((r) => r.project_code), ['A', 'C', 'B', 'D', 'E']);
    assert.equal(compareFlagQueue(row('A', 'red', 'pending'), row('A', 'red', 'pending')), 0);
  });
});
