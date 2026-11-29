import { describe, expect, it } from 'vitest';
import { HOME_TITLE, titleFor } from './pageTitle.js';

describe('page titles', () => {
  it('the public portal pages have their own titles', () => {
    expect(titleFor('/')).toBe(HOME_TITLE);
    expect(titleFor('/projects')).toBe('Infrastructure projects in Occidental Mindoro · InfraWatch PH');
    expect(titleFor('/map?project=x')).toBe('Project map of Occidental Mindoro · InfraWatch PH');
    expect(titleFor('/report-status')).toBe('Check a citizen report · InfraWatch PH');
  });
  it('the workspaces share one title each; anything else is the site name', () => {
    expect(titleFor('/app/projects/abc/progress')).toBe('Staff workspace · InfraWatch PH');
    expect(titleFor('/pacc')).toBe('PACC portal · InfraWatch PH');
    expect(titleFor('/nowhere')).toBe('InfraWatch PH');
  });
});
