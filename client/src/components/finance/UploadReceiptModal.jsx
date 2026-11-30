import { Plus, Trash2, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import Button from '../common/Button.jsx';
import { Alert } from '../common/Feedback.jsx';
import { Field, Input, Select, Textarea } from '../common/Form.jsx';
import Modal from '../common/Modal.jsx';
import { api } from '../../lib/api.js';
import { RECORD_TYPES } from '../../lib/constants.js';
import { peso, todayIso } from '../../lib/format.js';
import { useApi } from '../../hooks/useApi.js';
import { DESCRIPTION_PUBLIC_HINT, PRIVACY_REMINDER, RECEIPT_ACCEPT, checkReceiptForm, receiptFormData } from '../../lib/liquidation.js';

const EMPTY = { amount: '', receipt_date: '', description: '', includes_materials: '' };
let lineSequence = 0;
const emptyLine = () => ({ id: ++lineSequence, phase_material_id: '', purchase_quantity: '', unit_price: '' });

/**
 * Finance liquidation (031): upload a receipt for one disbursement or expense (DPWH Personnel). The receipt waits for the Auditor (Submitted); only accepted receipts count as liquidated
 * and are shown to the public, hence the privacy reminder. The API checks the file's bytes, the amount and the date
 * again; its message is shown as it comes.
 */
export default function UploadReceiptModal({ open, onClose, projectId, record, onDone }) {
  const [form, setForm] = useState(EMPTY);
  const [file, setFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [err, setErr] = useState(null);
  const [saving, setSaving] = useState(false);
  const [items, setItems] = useState([]);
  const { data: materialsData, loading: materialsLoading, error: materialsError } = useApi(
    open && projectId ? `/projects/${projectId}/materials` : null,
    undefined,
    { enabled: open && Boolean(projectId), select: (response) => response.data },
  );
  const plannedMaterials = (materialsData?.phases || []).flatMap((phase) =>
    (phase.materials || []).map((material) => ({ ...material, phase })),
  );
  const itemizedTotal = items.reduce((total, item) => {
    const quantity = Number(item.purchase_quantity);
    const unitPrice = Number(item.unit_price);
    return total + (Number.isFinite(quantity) && Number.isFinite(unitPrice) ? quantity * unitPrice : 0);
  }, 0);
  const itemizedDifference = Number(form.amount) - itemizedTotal;
  const itemizationComplete = items.length > 0 && items.every((item) =>
    item.phase_material_id && Number(item.purchase_quantity) > 0 && Number(item.unit_price) > 0,
  );
  useEffect(() => {
    if (!open) return;
    setForm({ ...EMPTY, receipt_date: todayIso() });
    setFile(null);
    setErrors({});
    setErr(null);
    setItems([]);
  }, [open]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const pick = (f) => {
    setFile(f);
    setErr(null);
    setErrors((x) => ({ ...x, file: f ? checkReceiptForm({ ...form, file: f }, todayIso()).file : undefined }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const problems = checkReceiptForm({ ...form, file, items }, todayIso());
    setErrors(problems);
    setErr(null);
    if (Object.keys(problems).length) return;
    setSaving(true);
    try {
      const res = await api.post(`/projects/${projectId}/finance/${record.id}/receipts`, receiptFormData(form, file, items));
      onDone(res?.data);
    } catch (e2) {
      setErr(e2);
    } finally {
      setSaving(false);
    }
  };

  const details = (err?.details || []).filter((d) => d.message !== err?.message);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Upload receipt"
      description={record ? `${RECORD_TYPES[record.record_type]} ${record.reference_no || ''} · ${peso(record.amount)}` : ''}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="receipt-form" icon={Upload} loading={saving}>Upload receipt</Button></>}
    >
      <form id="receipt-form" onSubmit={submit} noValidate className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Alert tone="warning" className="sm:col-span-2">
          {PRIVACY_REMINDER}
        </Alert>
        {err && (
          <Alert tone="error" title="The receipt was not uploaded" className="sm:col-span-2">
            <p>{err.message}</p>
            {details.length > 0 && <ul className="mt-1 list-disc pl-4">{details.map((d, i) => <li key={i}>{d.message}</li>)}</ul>}
          </Alert>
        )}
        <Field label="Receipt file" required hint="PDF, JPEG, PNG or WebP, up to 15 MB." error={errors.file} className="sm:col-span-2">
          {(a) => (
            <input
              {...a}
              type="file"
              accept={RECEIPT_ACCEPT}
              onChange={(e) => pick(e.target.files?.[0] || null)}
              className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-brand-800 hover:file:bg-brand-100"
            />
          )}
        </Field>
        <Field label="Amount (PHP)" required error={errors.amount}>
          {(a) => <Input {...a} type="number" step="0.01" min="0.01" inputMode="decimal" value={form.amount} onChange={set('amount')} invalid={Boolean(errors.amount)} />}
        </Field>
        <Field label="Receipt date" required error={errors.receipt_date}>
          {(a) => <Input {...a} type="date" value={form.receipt_date} max={todayIso()} onChange={set('receipt_date')} />}
        </Field>
        <Field label="Description" hint="Optional: what the receipt is for (at most 500 characters)." error={errors.description} className="sm:col-span-2">
          {(a) => (
            <>
              <Textarea {...a} value={form.description} onChange={set('description')} rows={2} maxLength={500} placeholder="e.g. Cement, 40 bags" />
              <p className="mt-1 text-xs text-slate-500">{DESCRIPTION_PUBLIC_HINT}</p>
            </>
          )}
        </Field>
        <Field label="Does this receipt include phase materials?" required error={errors.includes_materials} className="sm:col-span-2">
          {(a) => (
            <Select
              {...a}
              value={form.includes_materials}
              onChange={(event) => {
                const value = event.target.value;
                setForm((current) => ({ ...current, includes_materials: value }));
                if (value === 'false') setItems([]);
                setErrors((current) => ({ ...current, items: undefined }));
              }}
            >
              <option value="">Choose one…</option>
              <option value="true">Yes — it includes phase materials</option>
              <option value="false">No — it is for other purchases or expenses</option>
            </Select>
          )}
        </Field>
        {form.includes_materials === 'true' ? (
          <section className="sm:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-800">Material items (required)</h3>
                <p className="mt-0.5 text-xs text-slate-500">Add each purchased item and link it to a material planned for a project phase. This does not change installed/used quantities.</p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={Plus}
                disabled={materialsLoading || plannedMaterials.length === 0 || items.length >= 100}
                onClick={() => setItems((current) => [...current, emptyLine()])}
              >
                Add item
              </Button>
            </div>
            {materialsLoading && <p className="mt-2 text-xs text-slate-500">Loading planned phase materials…</p>}
            {materialsError && <p className="mt-2 text-xs text-red-700">Could not load planned materials. Try closing and reopening this dialog.</p>}
            {!materialsLoading && !materialsError && plannedMaterials.length === 0 && (
              <p className="mt-2 text-xs text-red-700">No phase materials are planned for this project. Plan the materials first before uploading this as a material receipt.</p>
            )}
            {errors.items && <p className="mt-2 text-xs text-red-700">{errors.items}</p>}
            <div className="mt-3 space-y-3">
              {items.map((item) => {
                const material = plannedMaterials.find((candidate) => candidate.id === item.phase_material_id);
                return (
                  <div key={item.id} className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-12">
                    <Field label="Planned phase material" className="sm:col-span-5">
                      {(a) => (
                        <>
                          <Select
                            {...a}
                            value={item.phase_material_id}
                            onChange={(event) => setItems((current) => current.map((line) => line.id === item.id ? { ...line, phase_material_id: event.target.value } : line))}
                          >
                            <option value="">Choose material…</option>
                            {plannedMaterials.map((option) => (
                              <option key={option.id} value={option.id}>
                                {option.phase.sequence_no}. {option.phase.name} · {option.name}{option.specification ? ` · ${option.specification}` : ''}
                              </option>
                            ))}
                          </Select>
                          {material && <p className="mt-1 text-xs text-slate-500">Unit: {material.unit}</p>}
                        </>
                      )}
                    </Field>
                    <Field label="Purchased quantity" hint="Up to 3 decimals" className="sm:col-span-3">
                      {(a) => (
                        <Input
                          {...a}
                          type="number"
                          min="0.001"
                          max="99999999999.999"
                          step="0.001"
                          value={item.purchase_quantity}
                          onChange={(event) => setItems((current) => current.map((line) => line.id === item.id ? { ...line, purchase_quantity: event.target.value } : line))}
                        />
                      )}
                    </Field>
                    <Field label="Unit price (PHP)" hint="Up to 4 decimals" className="sm:col-span-3">
                      {(a) => (
                        <>
                          <Input
                            {...a}
                            type="number"
                            min="0.0001"
                            max="99999999999.9999"
                            step="0.0001"
                            value={item.unit_price}
                            onChange={(event) => setItems((current) => current.map((line) => line.id === item.id ? { ...line, unit_price: event.target.value } : line))}
                          />
                          {Number(item.purchase_quantity) > 0 && Number(item.unit_price) > 0 && (
                            <p className="mt-1 text-xs text-slate-500">Line total: {peso(Number(item.purchase_quantity) * Number(item.unit_price))}</p>
                          )}
                        </>
                      )}
                    </Field>
                    <div className="flex items-start justify-end sm:col-span-1">
                      <button
                        type="button"
                        onClick={() => setItems((current) => current.filter((line) => line.id !== item.id))}
                        className="rounded-md p-2 text-slate-500 hover:bg-red-50 hover:text-red-700"
                        aria-label="Remove material item"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            {itemizationComplete && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50 px-3 py-2 text-sm">
                <span className="text-slate-700">Itemized material total: <strong className="tabular-nums">{peso(itemizedTotal)}</strong></span>
                {form.amount && Math.round(itemizedDifference * 100) !== 0 && (
                  <span className="text-xs font-medium text-amber-800">
                    {itemizedDifference > 0
                      ? `Receipt amount exceeds the itemized total by ${peso(itemizedDifference)}.`
                      : `Itemized total exceeds the receipt amount by ${peso(Math.abs(itemizedDifference))}.`}
                    {' '}The Auditor will review the receipt.
                  </span>
                )}
              </div>
            )}
          </section>
        ) : (
          <p className="sm:col-span-2 text-xs text-slate-500">
            {form.includes_materials === 'false'
              ? 'No phase-material itemization is needed for this receipt.'
              : 'Select whether this receipt includes phase materials. Material receipts require itemized lines.'}
          </p>
        )}
      </form>
    </Modal>
  );
}
