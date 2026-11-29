import { describe, expect, it } from 'vitest';
import { ROLE_LABELS, STAFF_ROLES, WORKSPACE_ROLES } from './constants.js';
import { ASSIGNABLE_ROLES, byLabel, projectPermissions, signUpMetadata, userAccountPayload } from './permissions.js';

describe('staff roles', () => {
  it('keeps PACC outside staff workspaces but allows the Administrator to assign PACC accounts', () => {
    expect(STAFF_ROLES).toEqual(['admin', 'dpwh_personnel', 'auditor']);
    expect(WORKSPACE_ROLES).toEqual(STAFF_ROLES);
    expect(ASSIGNABLE_ROLES).toEqual([...STAFF_ROLES, 'pacc']);
    expect(WORKSPACE_ROLES).not.toContain('pacc');
  });
  it('allows PACC to be requested through registration without granting staff workspace access', () => {
    expect(signUpMetadata({ full_name: 'Ana Cruz', requested_role: 'pacc', agency_id: 1, position: 'Investigator' }))
      .toEqual({ full_name: 'Ana Cruz', requested_role: 'pacc', agency_id: 1, position: 'Investigator' });
    expect(WORKSPACE_ROLES).not.toContain('pacc');
  });
  it('still labels old records made by a contractor account', () => {
    expect(ROLE_LABELS.contractor).toBe('Contractor');
  });
});

describe('projectPermissions', () => {
  it('DPWH Personnel edit, report and confirm completion', () => {
    expect(projectPermissions('dpwh_personnel')).toEqual({ canEdit: true, canDelete: false, canReport: true, canConfirmCompletion: true, showPacc: true, isStaff: true });
  });
  it('the Admin deletes; the Admin and the Auditor do not report', () => {
    expect(projectPermissions('admin')).toMatchObject({ canEdit: false, canDelete: true, canReport: false, canConfirmCompletion: false, showPacc: true });
    expect(projectPermissions('auditor')).toMatchObject({ canEdit: false, canDelete: false, canReport: false, canConfirmCompletion: false, showPacc: true });
  });
  it('an unknown role, or the old contractor role, gets nothing', () => {
    for (const role of [null, 'contractor']) {
      expect(projectPermissions(role)).toEqual({ canEdit: false, canDelete: false, canReport: false, canConfirmCompletion: false, showPacc: false, isStaff: false });
    }
  });
});

describe('byLabel', () => {
  it('marks records made by an old contractor account', () => {
    expect(byLabel('Juan Dela Cruz', 'contractor')).toBe('Juan Dela Cruz (Contractor)');
  });
  it('shows staff names as they are, or a dash', () => {
    expect(byLabel('Ana Reyes', 'dpwh_personnel')).toBe('Ana Reyes');
    expect(byLabel('Ana Reyes', undefined)).toBe('Ana Reyes');
    expect(byLabel(null, null)).toBe('—');
  });
});

describe('signUpMetadata', () => {
  const base = { full_name: 'Juan Dela Cruz', agency_id: '3', position: ' Site engineer ' };
  it('sends the keys handle_new_user reads', () => {
    expect(signUpMetadata({ ...base, requested_role: 'dpwh_personnel' })).toEqual({ full_name: 'Juan Dela Cruz', requested_role: 'dpwh_personnel', agency_id: '3', position: 'Site engineer' });
  });
  it('sends null for an empty office or position', () => {
    expect(signUpMetadata({ full_name: 'A B', requested_role: 'auditor', agency_id: '', position: '' })).toEqual({ full_name: 'A B', requested_role: 'auditor', agency_id: null, position: null });
  });
  it('never asks for the admin or legacy contractor role', () => {
    for (const role of ['admin', 'contractor']) expect(signUpMetadata({ full_name: 'A B', requested_role: role }).requested_role).toBeNull();
  });
});

describe('userAccountPayload', () => {
  it('sends role, office and position only', () => {
    expect(userAccountPayload({ role: 'auditor', contractor_id: 'c-1', agency_id: 2, position: 'Auditor III' })).toEqual({ role: 'auditor', agency_id: 2, position: 'Auditor III' });
    expect(userAccountPayload({ role: 'dpwh_personnel', agency_id: '', position: '' })).toEqual({ role: 'dpwh_personnel', agency_id: null, position: null });
  });
});
