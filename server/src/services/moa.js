/**
 * Memorandum of Agreement (migration 052) between DPWH (the project's implementing office) and the
 * project's contractor, generated for wet signing. DPWH Personnel generate it from the project and
 * contractor data; it is printed, signed by hand by both parties' representatives and two witnesses, and
 * its signed copy is uploaded and reviewed by the Auditor like the signed reports (050).
 *
 * Every value the system does not know (a representative's name, a missing NTP, …) is printed as a blank
 * line to be filled in by hand — never "null". The wording is a standard template, not legal advice.
 *
 *   moaContent(...)   the text of the agreement (pure; tested)
 *   buildMoaPdf(...)  draws it with the report layout (letterhead, ref no., footer on every page)
 */
import { COLORS, Report, fmt, safe } from './pdfLayout.js';
import { signingNote } from './signedReports.js';

export const BLANK = '______________________';

const ONES = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const SCALES = [[1e12, 'Trillion'], [1e9, 'Billion'], [1e6, 'Million'], [1e3, 'Thousand']];

function under1000(n) {
  const parts = [];
  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} Hundred`);
    n %= 100;
  }
  if (n >= 20) parts.push(TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ''));
  else if (n > 0) parts.push(ONES[n]);
  return parts.join(' ');
}

function wholeInWords(n) {
  if (n === 0) return 'Zero';
  const parts = [];
  for (const [value, name] of SCALES) {
    if (n >= value) {
      parts.push(`${under1000(Math.floor(n / value))} ${name}`);
      n %= value;
    }
  }
  if (n > 0) parts.push(under1000(n));
  return parts.join(' ');
}

/** 1234567.5 → "One Million Two Hundred Thirty-Four Thousand Five Hundred Sixty-Seven Pesos and 50/100". */
export function pesoInWords(amount) {
  const cents = Math.round(Number(amount) * 100);
  const whole = Math.floor(cents / 100);
  const rest = cents % 100;
  const words = `${wholeInWords(whole)} ${whole === 1 ? 'Peso' : 'Pesos'}`;
  return rest ? `${words} and ${String(rest).padStart(2, '0')}/100` : words;
}

const has = (v) => v !== null && v !== undefined && String(v).trim() !== '';
const val = (v) => (has(v) ? String(v).trim() : BLANK);
const isAmount = (v) => has(v) && Number.isFinite(Number(v));
const amount = (v) => (isAmount(v) ? `${pesoInWords(v)} (${fmt.peso(Number(v))})` : `${BLANK} (PHP ${BLANK})`);
const day = (v) => (has(v) ? fmt.date(v) : BLANK);
const typeText = (t) => (has(t) ? String(t).replace(/_/g, ' ') : 'infrastructure');

/**
 * @param {object} o
 * @param {object} o.project      a v_project_summary row
 * @param {object} o.contractor   a contractors row ({ name, pcab_license_no, address })
 * @param {string} o.refNo        the MOA's ref no.
 * @returns {{ title, refNo, parties: string[], whereas: string[], articles: { title: string, text: string }[], signatures: object }}
 */
export function moaContent({ project: p = {}, contractor: c = {}, refNo }) {
  const office = val(p.agency_name);
  const location = [p.barangay_name, p.municipality_name].filter(has).join(', ');
  const site = location ? `${location}, Occidental Mindoro` : `${BLANK}, Occidental Mindoro`;
  const projectText = `${val(p.name)} (project code ${val(p.project_code)})`;
  const parties = [
    `The DEPARTMENT OF PUBLIC WORKS AND HIGHWAYS, through its ${office}, represented by ${BLANK}, ${BLANK} (designation), hereinafter called "DPWH";`,
    `${val(c.name)}, a contractor with PCAB license no. ${val(c.pcab_license_no)} and business address at ${val(c.address)}, represented by ${BLANK}, ${BLANK} (designation), hereinafter called the "CONTRACTOR".`,
  ];
  const whereas = [
    `DPWH is implementing the ${typeText(p.project_type)} project ${projectText} located at ${site}, with an approved budget of ${amount(p.approved_budget)}, funded under ${val(p.fund_source)};`,
    `the CONTRACTOR was awarded the contract for the project under contract reference no. ${val(p.contract_ref_no)};`,
    'both parties agree to carry out the project in a transparent manner, with its progress, photos and finances recorded in the Infrastructure Project Monitoring and Transparency System (IPMATS / InfraWatch PH);',
  ];
  const articles = [
    ['Scope of work', `The CONTRACTOR shall complete the project ${projectText} in accordance with the approved plans, program of work and specifications${has(p.description) ? `: ${String(p.description).trim()}` : '.'}`],
    ['Contract price', `The contract price is ${amount(p.contract_amount)}, inclusive of all taxes, payable through progress billings duly verified and approved by DPWH. Any change in the contract price shall be made only through an approved variation order.`],
    ['Contract duration', `The CONTRACTOR shall complete the work within ${has(p.duration_days) ? `${p.duration_days} calendar days` : `${BLANK} calendar days`} from the Notice to Proceed dated ${day(p.notice_to_proceed)}, with a target completion date of ${day(p.target_completion_date)}.`],
    ['Obligations of DPWH', 'DPWH shall issue the Notice to Proceed, make the project site available, inspect and monitor the work, verify progress and payment documents, and pay the verified billings on time.'],
    ['Obligations of the CONTRACTOR', 'The CONTRACTOR shall provide the materials, equipment and qualified personnel; follow the approved plans and safety standards; submit progress reports, geotagged site photos, receipts and other supporting documents for recording in IPMATS; and correct any defective work at its own expense.'],
    ['Monitoring and transparency', 'The project is monitored in IPMATS. Its progress, photos marked public and its status flag are shown on the public portal; the Auditor reviews flags, findings, receipts and signed documents. Both parties shall act promptly on audit findings.'],
    ['Variation orders and time extensions', 'No change in the scope, price or duration takes effect unless it is made in writing, approved by the proper DPWH authority and recorded in IPMATS.'],
    ['Effectivity', 'This Agreement takes effect upon signing by both parties and remains in force until the project is completed, verified and accepted by DPWH, unless terminated earlier in accordance with law.'],
  ].map(([title, text]) => ({ title, text }));
  return {
    title: 'MEMORANDUM OF AGREEMENT',
    refNo,
    parties,
    whereas,
    articles,
    signatures: {
      parties: [
        { label: 'For the Department of Public Works and Highways', org: office },
        { label: 'For the Contractor', org: val(c.name) },
      ],
      witnesses: 2,
    },
  };
}

const SIGN_H = 96;

/** Two signature columns (or witness columns): blank line for the signature over the printed name, designation and date. */
function signRow(r, cols) {
  r.ensureSpace(SIGN_H + 10);
  const gap = 30;
  const w = (r.width - gap * (cols.length - 1)) / cols.length;
  const top = r.y + 4;
  const line = (x, y, width, weight = 0.6) => r.doc.moveTo(x, y).lineTo(x + width, y).lineWidth(weight).stroke(COLORS.text);
  cols.forEach((col, i) => {
    const x = r.left + i * (w + gap);
    r.font('Semibold', 7.5, COLORS.muted).text(String(col.label).toUpperCase(), x, top, { width: w, characterSpacing: 0.4, height: 10, ellipsis: true, lineBreak: false });
    if (col.org) r.font('Body', 8, COLORS.text).text(safe(col.org), x, top + 11, { width: w, height: 10, ellipsis: true, lineBreak: false });
    line(x, top + 50, w, 0.8);
    r.font('Body', 7.4, COLORS.muted).text('Signature over printed name', x, top + 53, { width: w, align: 'center', lineBreak: false });
    line(x, top + 76, w);
    r.font('Body', 7.4, COLORS.muted).text('Designation', x, top + 79, { width: w, align: 'center', lineBreak: false });
    r.font('Body', 7.8, COLORS.text).text('Date:', x, top + 90, { lineBreak: false });
    line(x + 24, top + 98, w - 24);
  });
  r.y = top + SIGN_H + 12;
  return top;
}

/**
 * @param {object} o { project, contractor, preparedBy: { name, title, at }, signing: { refNo } }
 * @returns {PDFKit.PDFDocument}
 */
export function buildMoaPdf({ project, contractor, preparedBy = {}, signing = {} }) {
  const refNo = signing.refNo || `MOA-DRAFT-${project?.project_code ?? ''}`;
  const c = moaContent({ project, contractor, refNo });
  const r = new Report({
    title: 'Memorandum of Agreement',
    docType: 'MEMORANDUM OF AGREEMENT',
    reference: refNo,
    subtitle: `${project?.project_code ?? ''} – ${project?.name ?? ''}`,
    generatedBy: [preparedBy.name, preparedBy.title].filter(Boolean).join(', ') || '—',
    generatedAt: preparedBy.at ? new Date(preparedBy.at) : new Date(),
    meta: [['Contractor', contractor?.name || '—']],
  });

  r.paragraph('KNOW ALL MEN BY THESE PRESENTS:', { kind: 'Bold', size: 10 });
  r.paragraph(`This Memorandum of Agreement (Ref. ${refNo}) is entered into this ${BLANK} day of ${BLANK}, ${BLANK} at ${BLANK}, by and between:`);
  r.paragraph(c.parties[0]);
  r.paragraph('- and -', { kind: 'Semibold' });
  r.paragraph(c.parties[1]);
  r.paragraph('WITNESSETH:', { kind: 'Bold', size: 10 });
  c.whereas.forEach((w) => r.paragraph(`WHEREAS, ${w}`));
  r.paragraph('NOW, THEREFORE, for and in consideration of the foregoing, the parties agree as follows:');
  c.articles.forEach((a, i) => {
    r.ensureSpace(60);
    r.paragraph(`ARTICLE ${i + 1}. ${a.title.toUpperCase()}`, { kind: 'Bold', size: 9.5 });
    r.paragraph(a.text);
  });
  r.paragraph('IN WITNESS WHEREOF, the parties have signed this Agreement on the date and at the place first written above.');

  const top = signRow(r, c.signatures.parties);
  r.ensureSpace(SIGN_H + 30);
  r.paragraph('SIGNED IN THE PRESENCE OF:', { kind: 'Bold', size: 9 });
  signRow(r, Array.from({ length: c.signatures.witnesses }, (_, i) => ({ label: `Witness ${i + 1}` })));
  r.blocks.push({ kind: 'moa-signatures', page: r.page, top, bottom: r.y });
  r.note(signingNote(refNo, 'moa'));
  return r.end();
}
