// Migration 051: the public portal shows a project's flag right away (current_flag), no more "Under review".
// The Auditor still reviews flags, and 100% still needs both the Auditor and PACC (030).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { reviewedFlagOf } from '../services/citizenReports.js';
import { isFullyVerified, currentVerifications } from '../services/completionVerification.js';
import { officialProgress } from '../services/completion.js';

const sql = readFileSync(new URL('../../../database/migrations/051_public_flag_immediate.sql', import.meta.url), 'utf8');
const sql030 = readFileSync(new URL('../../../database/migrations/030_progress_rules.sql', import.meta.url), 'utf8');
/** The SELECT of the v_public_projects definition that follows `head` (line endings normalised). */
const viewBody = (code, head) => {
  const text = code.replace(/\r\n/g, '\n');
  const start = text.indexOf(`${head} public.v_public_projects with (security_invoker = true) as`);
  assert.ok(start >= 0, head);
  return text.slice(start, text.indexOf(';', start)).split(' as\n').slice(1).join(' as\n').trim();
};

describe('051 public flag shown right away', () => {
  it('public_flag is generated as current_flag (no review condition)', () => {
    assert.match(sql, /add column public_flag public\.flag_color\s+generated always as \(current_flag\) stored;/);
    assert.doesNotMatch(sql.replace(/--.*$/gm, ''), /flag_review_status/);
  });
  it('anon still reads only public_flag of the flag columns', () => {
    assert.match(sql, /grant select \(public_flag\) on public\.projects to anon;/);
    assert.doesNotMatch(sql, /grant select \([^)]*(auto_flag|current_flag|flag_review_status)/);
  });
  it('the public view is re-created exactly as in 030, with its grants', () => {
    assert.equal(viewBody(sql, 'create view'), viewBody(sql030, 'create or replace view'));
    assert.match(sql, /drop view if exists public\.v_public_projects;[\s\S]*alter table public\.projects drop column if exists public_flag;/);
    assert.match(sql, /grant select on public\.v_public_projects to anon, service_role;/);
  });
});

describe('the Auditor still reviews: PACC reads the reviewed flag, not public_flag', () => {
  it('reviewedFlagOf is the flag only once confirmed or overridden', () => {
    assert.equal(reviewedFlagOf({ current_flag: 'red', flag_review_status: 'pending' }), null);
    assert.equal(reviewedFlagOf({ current_flag: 'red', flag_review_status: 'confirmed' }), 'red');
    assert.equal(reviewedFlagOf({ current_flag: 'green', flag_review_status: 'overridden' }), 'green');
    assert.equal(reviewedFlagOf(undefined), null);
  });
  it('no PACC code reads public_flag as the Auditor-confirmed flag any more', () => {
    for (const f of ['paccController.js', 'paccOverviewController.js']) {
      assert.doesNotMatch(readFileSync(new URL(`../controllers/${f}`, import.meta.url), 'utf8'), /public_flag/, f);
    }
  });
});

describe('100% still needs both the Auditor and PACC (030)', () => {
  const at = '2026-12-01T00:00:00Z';
  const row = (role, decision, t = '2026-12-02T00:00:00Z') => ({ verifier_role: role, decision, created_at: t });
  it('one side alone is not enough', () => {
    assert.equal(isFullyVerified(currentVerifications([row('auditor', 'verified')], at)), false);
    assert.equal(isFullyVerified(currentVerifications([row('pacc', 'verified')], at)), false);
    assert.equal(isFullyVerified(currentVerifications([row('auditor', 'verified'), row('pacc', 'not_yet')], at)), false);
    assert.equal(isFullyVerified(currentVerifications([row('auditor', 'verified'), row('pacc', 'verified')], at)), true);
  });
  it('progress stays at most 99% until verified, whatever the phases say', () => {
    assert.equal(officialProgress(100, null), 99);
    assert.equal(officialProgress(100, at), 100);
  });
});
