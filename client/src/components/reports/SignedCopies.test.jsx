import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SignedCopyList } from './SignedCopies.jsx';
import ReportsPage from '../../pages/auditor/ReportsPage.jsx';
import { checkSignedFile, signingStatusMeta } from '../../lib/signedReports.js';
import { useApi } from '../../hooks/useApi.js';
import { useAuth } from '../../context/AuthContext.jsx';

vi.mock('../../hooks/useApi.js', () => ({ useApi: vi.fn() }));
vi.mock('../../context/AuthContext.jsx', () => ({ useAuth: vi.fn() }));
vi.mock('../../context/ToastContext.jsx', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));
vi.mock('../../hooks/useReference.js', () => ({ useReference: () => ({ ref: { municipalities: [], contractors: [], agencies: [] } }) }));

const copy = (status, extra = {}) => ({
  id: `c-${status}`,
  status,
  file_name: 'signed.pdf',
  mime_type: 'application/pdf',
  url: 'https://signed/x',
  uploaded_by_name: 'Pia Personnel',
  created_at: '2026-11-30T01:00:00Z',
  review_note: null,
  can_review: false,
  can_withdraw: false,
  ...extra,
});
const signing = (status, copies = [], extra = {}) => ({
  id: `s-${status}`,
  ref_no: 'RPT-2026-000123',
  report_type: 'financial',
  report_label: 'Financial report',
  filter_text: 'Municipality: Mamburao',
  project_code: null,
  generated_by_name: 'Pia Personnel',
  created_at: '2026-11-30T00:00:00Z',
  status,
  can_upload: false,
  copies,
  ...extra,
});

describe('signed report helpers', () => {
  it('names every status', () => {
    expect(signingStatusMeta('awaiting_upload').label).toBe('Awaiting upload');
    expect(signingStatusMeta('submitted').label).toBe('Submitted');
    expect(signingStatusMeta('accepted').label).toBe('Accepted');
    expect(signingStatusMeta('returned').label).toBe('Returned');
  });

  it('accepts a PDF or image up to 15 MB and refuses anything else', () => {
    expect(checkSignedFile(null)).toBe('Choose the scanned, signed copy.');
    expect(checkSignedFile({ type: 'application/pdf', size: 1000 })).toBe(null);
    expect(checkSignedFile({ type: 'image/png', size: 1000 })).toBe(null);
    expect(checkSignedFile({ type: 'application/msword', size: 1000 })).toBe('Attach a PDF, JPEG, PNG or WebP file.');
    expect(checkSignedFile({ type: 'application/pdf', size: 15 * 1024 * 1024 + 1 })).toBe('The signed copy can be at most 15 MB.');
  });
});

describe('SignedCopyList', () => {
  const handlers = { onUpload: vi.fn(), onAccept: vi.fn(), onReturn: vi.fn(), onWithdraw: vi.fn(), onOpenOriginal: vi.fn() };

  it('shows the ref no., the report and its status; Upload only when allowed', () => {
    const html = renderToStaticMarkup(<SignedCopyList signings={[signing('awaiting_upload', [], { can_upload: true })]} {...handlers} />);
    expect(html).toContain('RPT-2026-000123');
    expect(html).toContain('Financial report');
    expect(html).toContain('Municipality: Mamburao');
    expect(html).toContain('Awaiting upload');
    expect(html).toContain('Upload signed scan');
    const other = renderToStaticMarkup(<SignedCopyList signings={[signing('awaiting_upload')]} {...handlers} />);
    expect(other).not.toContain('Upload signed scan');
  });

  it('shows Accept and Return only on a scan the viewer may review', () => {
    const html = renderToStaticMarkup(<SignedCopyList signings={[signing('submitted', [copy('submitted', { can_review: true })])]} {...handlers} />);
    expect(html).toContain('>Accept<');
    expect(html).toContain('>Return<');
    const other = renderToStaticMarkup(<SignedCopyList signings={[signing('submitted', [copy('submitted')])]} {...handlers} />);
    expect(other).not.toContain('>Accept<');
  });

  it('shows the reason of a returned scan and keeps earlier scans as history', () => {
    const html = renderToStaticMarkup(
      <SignedCopyList signings={[signing('submitted', [copy('submitted'), { ...copy('returned', { review_note: 'Approved by is not signed', reviewed_by_name: 'Ana Auditor' }), id: 'old' }])]} {...handlers} />,
    );
    expect(html).toContain('Approved by is not signed');
    expect(html).toContain('Earlier scans');
  });

  it('read-only shows the links but no actions', () => {
    const html = renderToStaticMarkup(
      <SignedCopyList readOnly signings={[signing('submitted', [copy('submitted', { can_review: true, can_withdraw: true })], { can_upload: true })]} {...handlers} />,
    );
    expect(html).toContain('Original PDF');
    expect(html).toContain('Signed scan');
    expect(html).not.toContain('>Accept<');
    expect(html).not.toContain('Upload signed scan');
    expect(html).not.toContain('Withdraw');
  });

  it('says so when there is nothing yet', () => {
    expect(renderToStaticMarkup(<SignedCopyList signings={[]} {...handlers} />)).toContain('No signed copies yet.');
  });
});

describe('Reports page', () => {
  beforeEach(() => {
    useApi.mockImplementation(() => ({ data: [], loading: false, error: null, reload: vi.fn() }));
  });

  it('offers Download for signing to DPWH Personnel', () => {
    useAuth.mockReturnValue({ hasRole: (...r) => r.flat().includes('dpwh_personnel') });
    const html = renderToStaticMarkup(<ReportsPage />);
    expect(html.match(/Download for signing/g)?.length).toBe(3);
    expect(html).toContain('Signed copies');
  });

  it('does not offer it to the Auditor, who still sees the signed copies', () => {
    useAuth.mockReturnValue({ hasRole: (...r) => r.flat().includes('auditor') });
    const html = renderToStaticMarkup(<ReportsPage />);
    expect(html).not.toContain('Download for signing');
    expect(html).toContain('Signed copies');
  });
});

describe('Memorandum of Agreement (052)', () => {
  beforeEach(() => {
    useApi.mockImplementation(() => ({ data: [], loading: false, error: null, reload: vi.fn() }));
  });

  it('a project MOA list asks only for that project\'s MOAs', async () => {
    const { default: SignedCopies } = await import('./SignedCopies.jsx');
    const html = renderToStaticMarkup(<SignedCopies projectId="p1" reportType="moa" />);
    expect(useApi).toHaveBeenLastCalledWith('/reports/signings', { project_id: 'p1', report_type: 'moa' }, expect.anything());
    expect(html).toContain('No MOA generated yet.');
  });

  it('shows the MOA label and ref no. in the list', () => {
    const html = renderToStaticMarkup(
      <SignedCopyList signings={[signing('awaiting_upload', [], { ref_no: 'MOA-2026-000001', report_type: 'moa', report_label: 'Memorandum of Agreement', filter_text: null, project_code: '26OM0115' })]} onOpenOriginal={vi.fn()} />,
    );
    expect(html).toContain('MOA-2026-000001');
    expect(html).toContain('Memorandum of Agreement');
    expect(html).toContain('generated');
  });

  it('DPWH Personnel who can edit get Generate MOA; without a contractor it says why', async () => {
    const { default: MoaCard } = await import('./MoaCard.jsx');
    useAuth.mockReturnValue({ hasRole: (...r) => r.flat().includes('dpwh_personnel') });
    const html = renderToStaticMarkup(<MoaCard project={{ id: 'p1', project_code: '26OM0115', contractor_id: 'c1' }} canEdit />);
    expect(html).toContain('Generate MOA');
    expect(html).toContain('Memorandum of Agreement');
    const none = renderToStaticMarkup(<MoaCard project={{ id: 'p1', project_code: '26OM0115', contractor_id: null }} canEdit />);
    expect(none).toContain('Assign a contractor first.');
    useAuth.mockReturnValue({ hasRole: (...r) => r.flat().includes('auditor') });
    expect(renderToStaticMarkup(<MoaCard project={{ id: 'p1', contractor_id: 'c1' }} canEdit={false} />)).not.toContain('Generate MOA');
  });
});
