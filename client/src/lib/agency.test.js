import { describe, expect, it } from 'vitest';
import { activeImplementingOffices } from './agency.js';

describe('active implementing offices', () => {
  it('includes only active district engineering and field offices', () => {
    const offices = [
      { id: 1, code: 'DPWH-OMDEO', office_type: 'district_engineering_office', is_active: true },
      { id: 2, code: 'DPWH-SJFO', office_type: 'field_office', is_active: true },
      { id: 3, code: 'COMMISSION-ON-AUDIT', office_type: 'other', is_active: false },
      { id: 4, code: 'NATIONAL-GOVERNMENT-OFFICES', office_type: 'other', is_active: false },
      { id: 5, code: 'INACTIVE-DEO', office_type: 'district_engineering_office', is_active: false },
      { id: 6, code: 'OTHER-OFFICE', office_type: 'other', is_active: true },
    ];

    expect(activeImplementingOffices(offices).map((office) => office.code)).toEqual(['DPWH-OMDEO', 'DPWH-SJFO']);
  });
});
