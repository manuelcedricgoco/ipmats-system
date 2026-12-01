import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import PhaseChecklist from './PhaseChecklist.jsx';

vi.mock('../../context/ToastContext.jsx', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));

const phase = {
  id: 'ph', weight: 10, points: 6, complete: false,
  items: [
    { id: 'a', description: 'Clearing and grubbing done', points: 6, checked_at: '2026-11-01', checked_by_name: 'Pia' },
    { id: 'b', description: 'Install the guard rails', points: 4, checked_at: null },
  ],
};

describe('PhaseChecklist: Removed from scope (054)', () => {
  it('the Admin gets "Remove from scope" on open items only', () => {
    const html = renderToStaticMarkup(<PhaseChecklist project={{ id: 'p' }} phase={phase} canRemoveScope />);
    expect(html.match(/Remove from scope/g)).toHaveLength(1);
    expect(renderToStaticMarkup(<PhaseChecklist project={{ id: 'p' }} phase={phase} canReport />)).not.toContain('Remove from scope');
  });
  it('a removed item is labelled with its reason', () => {
    const removed = { ...phase, items: [phase.items[0], { ...phase.items[1], checked_at: '2026-12-02', checked_by_name: 'Al Admin', removed_from_scope: true, removed_reason: 'Deleted by deductive VO no. 2' }] };
    const html = renderToStaticMarkup(<PhaseChecklist project={{ id: 'p' }} phase={removed} />);
    expect(html).toContain('Removed from scope');
    expect(html).toContain('Deleted by deductive VO no. 2');
  });
});
