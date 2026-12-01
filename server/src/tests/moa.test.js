// Memorandum of Agreement (052): the DPWH ↔ Contractor MOA generated for wet signing.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BLANK, buildMoaPdf, moaContent, pesoInWords } from '../services/moa.js';

const collect = (doc) =>
  new Promise((resolve, reject) => {
    const parts = [];
    doc.on('data', (c) => parts.push(c));
    doc.on('end', () => resolve(Buffer.concat(parts)));
    doc.on('error', reject);
  });

const project = {
  id: 'p1', project_code: '26OM0115', name: 'Road Widening of Sablayan-Claudio Salgado Section', project_type: 'road',
  description: 'Widening of 1.2 km of national road with drainage.', agency_name: 'Occidental Mindoro District Engineering Office',
  municipality_name: 'Sablayan', barangay_name: 'Poblacion', approved_budget: 25000000, contract_amount: 24350000.5,
  contract_ref_no: 'CT-2026-0042', notice_to_proceed: '2026-03-02', duration_days: 180, target_completion_date: '2026-08-29', fund_source: 'GAA 2026',
};
const contractor = { id: 'c1', name: 'Mindoro Builders Corp.', pcab_license_no: '12345', address: 'Mamburao, Occidental Mindoro' };
const preparedBy = { name: 'Engr. Jose Reyes', title: 'Project Engineer', at: new Date('2026-12-01T02:12:00Z') };
const allText = (c) => JSON.stringify(c);

describe('pesoInWords', () => {
  it('spells amounts the way contracts write them', () => {
    assert.equal(pesoInWords(0), 'Zero Pesos');
    assert.equal(pesoInWords(1), 'One Peso');
    assert.equal(pesoInWords(21), 'Twenty-One Pesos');
    assert.equal(pesoInWords(1000000), 'One Million Pesos');
    assert.equal(pesoInWords(1234567.5), 'One Million Two Hundred Thirty-Four Thousand Five Hundred Sixty-Seven Pesos and 50/100');
  });
});

describe('moaContent', () => {
  it('names both parties, the project, the price and the duration', () => {
    const c = moaContent({ project, contractor, refNo: 'MOA-2026-000001' });
    const text = allText(c);
    for (const s of ['MOA-2026-000001', 'Mindoro Builders Corp.', '12345', 'Occidental Mindoro District Engineering Office', '26OM0115', 'Road Widening of Sablayan-Claudio Salgado Section', 'Sablayan', 'CT-2026-0042', '180', 'Twenty-Four Million Three Hundred Fifty Thousand Pesos and 50/100']) {
      assert.ok(text.includes(s), `contains ${s}`);
    }
    assert.ok(c.articles.length >= 8);
  });

  it('leaves the representatives blank, to be written by hand', () => {
    const c = moaContent({ project, contractor, refNo: 'MOA-2026-000001' });
    assert.ok(c.parties.every((p) => p.includes(`represented by ${BLANK}`)));
    assert.deepEqual(c.signatures.parties.map((s) => s.label), ['For the Department of Public Works and Highways', 'For the Contractor']);
    assert.equal(c.signatures.witnesses, 2);
  });

  it('prints blank lines, never null / undefined / NaN, when project data is missing', () => {
    const bare = { id: 'p2', project_code: '26OM0002', name: 'Bare Project', project_type: 'building' };
    const text = allText(moaContent({ project: bare, contractor: { name: 'X Corp.' }, refNo: 'MOA-2026-000002' }));
    for (const bad of ['null', 'undefined', 'NaN']) assert.ok(!text.includes(bad), `no ${bad}`);
    assert.ok(text.includes(BLANK));
  });
});

describe('buildMoaPdf', () => {
  it('draws a PDF with the ref no. and the wet-signing note', async () => {
    const doc = buildMoaPdf({ project, contractor, preparedBy, signing: { refNo: 'MOA-2026-000001' } });
    const pdf = await collect(doc);
    assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
    assert.equal(doc.reportReference, 'MOA-2026-000001');
    assert.match(doc.closingNote, /DPWH, the Contractor and two witnesses/);
    assert.ok(doc.layoutBlocks.some((b) => b.kind === 'moa-signatures'));
  });

  it('builds with missing data too', async () => {
    const doc = buildMoaPdf({ project: { id: 'p2', project_code: '26OM0002', name: 'Bare', project_type: 'road' }, contractor: { name: 'X' }, preparedBy, signing: { refNo: 'MOA-2026-000002' } });
    await collect(doc);
  });
});
