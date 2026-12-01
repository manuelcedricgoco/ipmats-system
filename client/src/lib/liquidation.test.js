import { describe, expect, it } from 'vitest';
import {
  PRIVACY_REMINDER,
  RECEIPT_MAX_BYTES,
  acceptsReceipts,
  DESCRIPTION_PUBLIC_HINT,
  checkReceiptForm,
  checkReturnNote,
  isPdf,
  liquidationNote,
  liquidationStatusMeta,
  receiptFileType,
  receiptFormData,
  receiptStatusMeta,
  receiptUploader,
  receiptsToggleLabel,
} from './liquidation.js';

const file = (type = 'application/pdf', size = 1000) => ({ type, size, name: 'r.pdf' });

describe('receipt status chips', () => {
  it('labels the three statuses', () => {
    expect(receiptStatusMeta('submitted').label).toBe('Submitted');
    expect(receiptStatusMeta('accepted').label).toBe('Accepted');
    expect(receiptStatusMeta('returned').label).toBe('Returned');
    expect(receiptStatusMeta('accepted').cls).toMatch(/emerald/);
    expect(receiptStatusMeta('returned').cls).toMatch(/red/);
  });
  it('falls back for an unknown status', () => {
    expect(receiptStatusMeta('weird').label).toBe('weird');
  });
});

describe('record liquidation display', () => {
  it('labels the record statuses', () => {
    expect(liquidationStatusMeta('unliquidated').label).toBe('Unliquidated');
    expect(liquidationStatusMeta('partly_liquidated').label).toBe('Partly liquidated');
    expect(liquidationStatusMeta('liquidated').label).toBe('Liquidated');
    expect(liquidationStatusMeta(undefined)).toBeNull();
  });
  it('notes an over-liquidation only when there is one', () => {
    expect(liquidationNote({ over_liquidated_by: 0 })).toBeNull();
    expect(liquidationNote(null)).toBeNull();
    expect(liquidationNote({ over_liquidated_by: 1250.5 })).toMatch(/^Over-liquidated by ₱1,250\.50$/);
  });
  it('only disbursements and expenses take receipts', () => {
    expect(acceptsReceipts('disbursement')).toBe(true);
    expect(acceptsReceipts('expense')).toBe(true);
    expect(acceptsReceipts('obligation')).toBe(false);
    expect(acceptsReceipts('variation_order')).toBe(false);
  });
  it('the receipts toggle shows the count and what awaits review', () => {
    expect(receiptsToggleLabel([])).toBe('Receipts (0)');
    expect(receiptsToggleLabel([{ status: 'accepted' }, { status: 'submitted' }, { status: 'submitted' }])).toBe('Receipts (3) · 2 awaiting review');
  });
});

describe('uploader label', () => {
  it('marks a contractor', () => {
    expect(receiptUploader({ uploaded_by_name: 'Juan', uploaded_by_role: 'contractor' })).toBe('Juan (Contractor)');
    expect(receiptUploader({ uploaded_by_name: 'Ana', uploaded_by_role: 'dpwh_personnel' })).toBe('Ana');
    expect(receiptUploader({ uploaded_by_name: null, uploaded_by_role: null })).toBe('—');
  });
});

describe('upload validation', () => {
  const ok = { amount: '1500.25', receipt_date: '2026-11-20', description: 'Cement, 40 bags', includes_materials: 'false' };
  const today = '2026-11-28';
  it('accepts a good receipt', () => {
    expect(checkReceiptForm({ ...ok, file: file() }, today)).toEqual({});
    for (const t of ['image/jpeg', 'image/png', 'image/webp']) expect(checkReceiptForm({ ...ok, file: file(t) }, today)).toEqual({});
  });
  it('needs a file of the right type and size', () => {
    expect(checkReceiptForm({ ...ok, file: null }, today).file).toBe('Attach a PDF, JPEG, PNG or WebP file.');
    expect(checkReceiptForm({ ...ok, file: file('image/gif') }, today).file).toBe('Attach a PDF, JPEG, PNG or WebP file.');
    expect(checkReceiptForm({ ...ok, file: file('application/pdf', RECEIPT_MAX_BYTES) }, today)).toEqual({});
    expect(checkReceiptForm({ ...ok, file: file('application/pdf', RECEIPT_MAX_BYTES + 1) }, today).file).toBe('The receipt file can be at most 15 MB.');
  });
  it('needs an amount above 0', () => {
    expect(checkReceiptForm({ ...ok, amount: '', file: file() }, today).amount).toBe('Enter the receipt amount.');
    expect(checkReceiptForm({ ...ok, amount: 'abc', file: file() }, today).amount).toBe('Enter the receipt amount.');
    expect(checkReceiptForm({ ...ok, amount: '0', file: file() }, today).amount).toBe('The receipt amount must be more than 0.');
    expect(checkReceiptForm({ ...ok, amount: '-5', file: file() }, today).amount).toBe('The receipt amount must be more than 0.');
  });
  it('needs a receipt date that is not in the future', () => {
    expect(checkReceiptForm({ ...ok, receipt_date: '', file: file() }, today).receipt_date).toBe('Enter the receipt date.');
    expect(checkReceiptForm({ ...ok, receipt_date: '2026-11-28', file: file() }, today)).toEqual({});
    expect(checkReceiptForm({ ...ok, receipt_date: '2026-11-29', file: file() }, today).receipt_date).toBe('The receipt date cannot be in the future.');
  });
  it('limits the description to 500 characters', () => {
    expect(checkReceiptForm({ ...ok, description: 'x'.repeat(500), file: file() }, today)).toEqual({});
    expect(checkReceiptForm({ ...ok, description: 'x'.repeat(501), file: file() }, today).description).toBe('The description can be at most 500 characters.');
  });
  it('requires itemization only when the receipt includes phase materials', () => {
    const item = { phase_material_id: 'm1', purchase_quantity: '10.125', unit_price: '2.5000' };
    expect(checkReceiptForm({ ...ok, includes_materials: 'true', file: file(), items: [item] }, today)).toEqual({});
    expect(checkReceiptForm({ ...ok, includes_materials: 'true', file: file() }, today).items).toMatch(/at least one material item/);
    expect(checkReceiptForm({ ...ok, file: file(), items: [item] }, today).items).toMatch(/Mark this receipt/);
    expect(checkReceiptForm({ ...ok, includes_materials: '', file: file() }, today).includes_materials).toMatch(/Select whether/);
    expect(checkReceiptForm({ ...ok, includes_materials: 'true', file: file(), items: [{ ...item, purchase_quantity: '1.0001' }] }, today).items).toMatch(/3 decimals/);
    expect(checkReceiptForm({ ...ok, includes_materials: 'true', file: file(), items: [{ ...item, phase_material_id: '' }] }, today).items).toMatch(/planned material/);
    expect(checkReceiptForm({ ...ok, file: file() }, today)).toEqual({});
  });
  it('builds the multipart body (no empty description)', () => {
    const f = file();
    const fd = receiptFormData({ amount: ' 1500.25 ', receipt_date: '2026-11-20', description: '  ', includes_materials: 'false' }, f);
    expect(fd.get('amount')).toBe('1500.25');
    expect(fd.get('receipt_date')).toBe('2026-11-20');
    expect(fd.get('includes_materials')).toBe('false');
    expect(fd.has('description')).toBe(false);
    expect(fd.get('file')).toBeTruthy();
    expect(receiptFormData({ ...ok }, f).get('description')).toBe('Cement, 40 bags');
    const item = { phase_material_id: 'm1', purchase_quantity: '12.5', unit_price: '1.25' };
    const itemized = receiptFormData({ ...ok, includes_materials: 'true' }, f, [item]);
    expect(JSON.parse(itemized.get('items'))).toEqual([{ phase_material_id: 'm1', purchase_quantity: 12.5, unit_price: 1.25 }]);
  });
});

describe('return reason', () => {
  it('needs 5–500 characters after trimming', () => {
    const msg = 'Give a reason (5–500 characters) for returning this receipt.';
    expect(checkReturnNote('')).toBe(msg);
    expect(checkReturnNote('   abcd   ')).toBe(msg);
    expect(checkReturnNote('abcde')).toBeNull();
    expect(checkReturnNote('x'.repeat(500))).toBeNull();
    expect(checkReturnNote('x'.repeat(501))).toBe(msg);
  });
});

describe('misc', () => {
  it('the privacy reminder is exact', () => {
    expect(PRIVACY_REMINDER).toBe('Before uploading, cover personal information such as names of private persons, TIN and home addresses. Accepted receipts are shown to the public.');
  });
  it('tells a PDF from an image', () => {
    expect(isPdf('application/pdf')).toBe(true);
    expect(isPdf('image/png')).toBe(false);
  });
});

describe('a file the browser gives no type', () => {
  const named = (name, type = '') => new File(['%PDF-1.7'], name, { type });
  it('takes the type its extension names', () => {
    expect(receiptFileType(named('or.pdf'))).toBe('application/pdf');
    expect(receiptFileType(named('OR.JPG'))).toBe('image/jpeg');
    expect(receiptFileType(named('or.jpeg'))).toBe('image/jpeg');
    expect(receiptFileType(named('or.png'))).toBe('image/png');
    expect(receiptFileType(named('or.webp'))).toBe('image/webp');
    expect(receiptFileType(named('or.gif'))).toBe('');
    expect(receiptFileType(named('or'))).toBe('');
    expect(receiptFileType(named('or.pdf', 'image/gif'))).toBe('');
    expect(receiptFileType(null)).toBe('');
  });
  it('is accepted by the form and sent with that type', () => {
    const ok = { amount: '10', receipt_date: '2026-11-20', includes_materials: 'false' };
    expect(checkReceiptForm({ ...ok, file: named('scan.pdf') }, '2026-11-28')).toEqual({});
    expect(checkReceiptForm({ ...ok, file: named('scan.txt') }, '2026-11-28').file).toBe('Attach a PDF, JPEG, PNG or WebP file.');
    const sent = receiptFormData(ok, named('scan.pdf')).get('file');
    expect(sent.type).toBe('application/pdf');
    expect(sent.name).toBe('scan.pdf');
    const typed = named('photo.png', 'image/png');
    expect(receiptFormData(ok, typed).get('file')).toBe(typed);
  });
  it('the description hint is exact', () => {
    expect(DESCRIPTION_PUBLIC_HINT).toBe('Shown to the public once the receipt is accepted.');
  });
});

describe('receipt material items: decimals (2026-12-02 review)', () => {
  it('accepts 16.1 units at PHP 0.57 (floating point used to refuse them)', async () => {
    const { checkReceiptForm } = await import('./liquidation.js');
    const file = { type: 'image/jpeg', size: 1000, name: 'r.jpg' };
    const errors = checkReceiptForm({ file, amount: '9.18', receipt_date: '2026-11-01', includes_materials: true, items: [{ phase_material_id: 'm1', purchase_quantity: '16.1', unit_price: '0.57' }] }, '2026-12-01');
    expect(errors.items).toBeUndefined();
  });
});
