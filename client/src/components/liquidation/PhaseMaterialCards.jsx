import { Boxes, History, Plus, Wrench } from 'lucide-react';
import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import Button from '../common/Button.jsx';
import { Card, CardHeader } from '../common/Card.jsx';
import { EmptyState, ErrorState } from '../common/Feedback.jsx';
import { TabSkeleton } from '../common/RouteSkeleton.jsx';
import { Field, Input, Select, Textarea } from '../common/Form.jsx';
import Modal from '../common/Modal.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useApi } from '../../hooks/useApi.js';
import { api } from '../../lib/api.js';
import { date, todayIso } from '../../lib/format.js';
import { ViewerLink } from '../../context/ImageViewerContext.jsx';

const quantity = (value) => Number(value).toLocaleString('en-PH', { maximumFractionDigits: 3 });
const quantityLabel = (value, unit) => `${quantity(value)} ${unit}`;

const emptyMaterialForm = () => ({ name: '', specification: '', unit: '', planned_quantity: '' });
const emptyEntryForm = () => ({ entry_date: todayIso(), entry_type: 'usage', quantity: '', direction: 'decrease', note: '' });

/**
 * Phase materials & quantities, one card per phase. In the Liquidation tab (048, `embedded`) each card
 * starts with `renderPhaseTop(phase)` (the phase's progress and checklist), and a phase in
 * `completePhaseIds` (100%, locked) offers no Add material / Log quantity.
 */
export default function PhaseMaterialCards({ embedded = false, completePhaseIds = new Set(), renderPhaseTop } = {}) {
  const { project, canEdit, locked } = useOutletContext();
  const toast = useToast();
  const { data, loading, error, reload } = useApi(`/projects/${project.id}/materials`, undefined, { select: (response) => response.data });
  const [materialPhase, setMaterialPhase] = useState(null);
  const [materialForm, setMaterialForm] = useState(emptyMaterialForm);
  const [entryMaterial, setEntryMaterial] = useState(null);
  const [entryForm, setEntryForm] = useState(emptyEntryForm);
  const [entryPhotos, setEntryPhotos] = useState([]);
  const [entryPhotoError, setEntryPhotoError] = useState('');
  const [saving, setSaving] = useState(false);
  const canWrite = canEdit && !locked;

  const saveMaterial = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.post(`/projects/${project.id}/materials`, {
        phase_id: materialPhase.id,
        ...materialForm,
        planned_quantity: Number(materialForm.planned_quantity),
      });
      setMaterialPhase(null);
      setMaterialForm(emptyMaterialForm());
      toast.success('Planned material added to the phase.');
      reload();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const saveEntry = async (event) => {
    event.preventDefault();
    if (entryPhotoError) {
      toast.error(entryPhotoError);
      return;
    }
    setSaving(true);
    const body = {
      ...entryForm,
      quantity: Number(entryForm.quantity),
      direction: entryForm.entry_type === 'adjustment' ? entryForm.direction : undefined,
      note: entryForm.note.trim() || undefined,
    };
    try {
      if (entryPhotos.length) {
        const formData = new FormData();
        for (const [key, value] of Object.entries(body)) {
          if (value !== undefined) formData.append(key, String(value));
        }
        entryPhotos.forEach((photo) => formData.append('photos', photo));
        await api.post(`/projects/${project.id}/materials/${entryMaterial.id}/entries`, formData);
      } else {
        await api.post(`/projects/${project.id}/materials/${entryMaterial.id}/entries`, body);
      }
      setEntryMaterial(null);
      setEntryForm(emptyEntryForm());
      setEntryPhotos([]);
      setEntryPhotoError('');
      toast.success(entryForm.entry_type === 'usage' ? 'Installed/used quantity recorded.' : 'Quantity adjustment recorded.');
      reload();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) return <TabSkeleton label="Loading phase materials…" />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  const phases = data?.phases || [];
  if (!phases.length) {
    return (
      <EmptyState
        icon={Boxes}
        title="Set up phases before planning materials"
        description="Material targets and installed/used quantities belong to a specific construction phase."
        action={<Button icon={Wrench} to={`/app/projects/${project.id}/progress`}>Open phases & progress</Button>}
      />
    );
  }

  return (
    <div className="space-y-5">
      {!embedded && <Card>
        <CardHeader
          title="Phase materials & quantities"
          description="Track planned quantities, reported purchases from receipt item lines, and dated installed/used updates per phase. Receipt status remains subject to Auditor review; purchases do not change installed/used totals or phase completion."
        />
      </Card>}

      {phases.map((phase) => (
        <Card className="overflow-hidden" key={phase.id}>
          <CardHeader
            title={`${phase.sequence_no}. ${phase.name}`}
            description={`${phase.materials.length} planned material${phase.materials.length === 1 ? '' : 's'}`}
            actions={canWrite && !completePhaseIds.has(phase.id) && (
              <Button
                size="sm"
                icon={Plus}
                onClick={() => {
                  setMaterialForm(emptyMaterialForm());
                  setMaterialPhase(phase);
                }}
              >
                Add material
              </Button>
            )}
          />
          {renderPhaseTop?.(phase)}
          {embedded && <h4 className="px-5 pt-4 text-sm font-semibold text-slate-800">Materials</h4>}
          {phase.materials.length === 0 ? (
            <p className="px-5 py-5 text-sm text-slate-500">No material quantities planned for this phase yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {phase.materials.map((material) => (
                <section key={material.id} className="p-4 sm:p-5">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div className="min-w-0">
                      <h3 className="font-semibold text-slate-900">{material.name}</h3>
                      {material.specification && <p className="text-sm text-slate-500">{material.specification}</p>}
                    </div>
                    {canWrite && !completePhaseIds.has(phase.id) && (
                      <Button size="sm" variant="secondary" icon={Plus} onClick={() => {
                        setEntryForm(emptyEntryForm());
                        setEntryPhotos([]);
                        setEntryPhotoError('');
                        setEntryMaterial(material);
                      }}>
                        Log quantity
                      </Button>
                    )}
                  </div>
                  <dl className="mt-4 grid grid-cols-1 gap-3 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                    <QuantityValue label="Planned" value={quantityLabel(material.planned_quantity, material.unit)} />
                    <QuantityValue label="Reported purchased" value={quantityLabel(material.purchased_quantity, material.unit)} />
                    <QuantityValue label="Installed / used" value={quantityLabel(material.installed_quantity, material.unit)} />
                    <QuantityValue
                      label={material.remaining_quantity < 0 ? 'Over planned' : 'Remaining'}
                      value={quantityLabel(Math.abs(material.remaining_quantity), material.unit)}
                      tone={material.remaining_quantity < 0 ? 'text-amber-700' : ''}
                    />
                  </dl>
                  <details className="mt-3">
                    <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-brand-800 hover:text-brand-950">
                      <History className="h-4 w-4" aria-hidden />
                      Quantity history ({material.entries.length})
                    </summary>
                    {material.entries.length === 0 ? (
                      <p className="mt-3 text-sm text-slate-500">No installed/used quantities recorded yet.</p>
                    ) : (
                      <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
                        <table className="min-w-full divide-y divide-slate-200 text-sm">
                          <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                            <tr>
                              <th className="px-3 py-2">Date</th>
                              <th className="px-3 py-2">Entry</th>
                              <th className="px-3 py-2 text-right">Quantity change</th>
                              <th className="px-3 py-2">Note</th>
                              <th className="px-3 py-2">Site photos</th>
                              <th className="px-3 py-2">Recorded by</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {material.entries.map((entry) => (
                              <tr key={entry.id}>
                                <td className="whitespace-nowrap px-3 py-2">{date(entry.entry_date)}</td>
                                <td className="px-3 py-2">{entry.entry_type === 'usage' ? 'Installed / used' : 'Adjustment'}</td>
                                <td className="whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums">
                                  {entry.quantity_delta > 0 ? '+' : '−'}{quantityLabel(Math.abs(entry.quantity_delta), material.unit)}
                                </td>
                                <td className="max-w-xs px-3 py-2 text-slate-600">{entry.note || '—'}</td>
                                <td className="px-3 py-2">
                                  {entry.photos?.some((photo) => photo.url) ? (
                                    <div className="flex flex-wrap gap-1.5">
                                      {entry.photos.filter((photo) => photo.url).map((photo, i, list) => (
                                        <ViewerLink key={photo.id} images={list.map((x) => ({ url: x.url, alt: 'Material installation site evidence', caption: entry.note || undefined }))} index={i} aria-label="View site photo">
                                          <img src={photo.url} alt="Material installation site evidence" className="h-10 w-10 rounded object-cover ring-1 ring-slate-200" />
                                        </ViewerLink>
                                      ))}
                                    </div>
                                  ) : '—'}
                                </td>
                                <td className="whitespace-nowrap px-3 py-2 text-slate-600">{entry.created_by_name || 'Staff member'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </details>
                </section>
              ))}
            </div>
          )}
        </Card>
      ))}

      {locked && <p className="text-sm text-slate-500">This project’s completion is verified; material quantities are read-only.</p>}

      <Modal
        open={Boolean(materialPhase)}
        onClose={() => setMaterialPhase(null)}
        title="Plan a phase material"
        description={materialPhase ? `Add a target quantity for ${materialPhase.name}.` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setMaterialPhase(null)}>Cancel</Button>
            <Button type="submit" form="phase-material-form" loading={saving}>Save material</Button>
          </>
        }
      >
        <form id="phase-material-form" className="space-y-4" onSubmit={saveMaterial}>
          <Field label="Material" required hint="Example: Concrete block">
            <Input required minLength={2} maxLength={100} value={materialForm.name} onChange={(event) => setMaterialForm({ ...materialForm, name: event.target.value })} />
          </Field>
          <Field label="Specification" hint="Add details that distinguish the item, e.g. 6-inch block or 12 mm × 6 m rebar.">
            <Input maxLength={120} value={materialForm.specification} onChange={(event) => setMaterialForm({ ...materialForm, specification: event.target.value })} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Unit" required hint="Examples: pcs, kg, m, bags, m³">
              <Input required maxLength={24} value={materialForm.unit} onChange={(event) => setMaterialForm({ ...materialForm, unit: event.target.value })} />
            </Field>
            <Field label="Planned quantity" required hint="Up to 3 decimal places">
              <Input required type="number" min="0.001" max="99999999999.999" step="0.001" value={materialForm.planned_quantity} onChange={(event) => setMaterialForm({ ...materialForm, planned_quantity: event.target.value })} />
            </Field>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(entryMaterial)}
        onClose={() => setEntryMaterial(null)}
        title="Log installed / used quantity"
        description={entryMaterial ? `${entryMaterial.name}${entryMaterial.specification ? ` · ${entryMaterial.specification}` : ''} (${entryMaterial.unit})` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setEntryMaterial(null)}>Cancel</Button>
            <Button type="submit" form="phase-material-entry-form" loading={saving}>Save entry</Button>
          </>
        }
      >
        <form id="phase-material-entry-form" className="space-y-4" onSubmit={saveEntry}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Date" required>
              <Input required type="date" value={entryForm.entry_date} onChange={(event) => setEntryForm({ ...entryForm, entry_date: event.target.value })} />
            </Field>
            <Field label="Entry type" required>
              <Select value={entryForm.entry_type} onChange={(event) => setEntryForm({ ...entryForm, entry_type: event.target.value })}>
                <option value="usage">Installed / used</option>
                <option value="adjustment">Adjustment</option>
              </Select>
            </Field>
          </div>
          {entryForm.entry_type === 'adjustment' && (
            <Field label="Adjustment direction" required>
              <Select value={entryForm.direction} onChange={(event) => setEntryForm({ ...entryForm, direction: event.target.value })}>
                <option value="decrease">Decrease the total</option>
                <option value="increase">Increase the total</option>
              </Select>
            </Field>
          )}
          <Field label={`Quantity (${entryMaterial?.unit || ''})`} required hint="Enter a positive quantity; use adjustment direction if correcting the total.">
            <Input required type="number" min="0.001" max="99999999999.999" step="0.001" value={entryForm.quantity} onChange={(event) => setEntryForm({ ...entryForm, quantity: event.target.value })} />
          </Field>
          <Field label={entryForm.entry_type === 'adjustment' ? 'Reason' : 'Note'} required={entryForm.entry_type === 'adjustment'} hint={entryForm.entry_type === 'adjustment' ? 'Required for an adjustment (at least 5 characters).' : 'Optional'}>
            <Textarea maxLength={500} minLength={entryForm.entry_type === 'adjustment' ? 5 : undefined} value={entryForm.note} onChange={(event) => setEntryForm({ ...entryForm, note: event.target.value })} />
          </Field>
          <Field label="Site photos" error={entryPhotoError} hint="Optional: attach up to 3 JPEG, PNG or WebP photos, 10 MB each.">
            {(a) => (
              <>
                <input
                  {...a}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-brand-800"
                  onChange={(event) => {
                    const selected = Array.from(event.target.files || []);
                    if (selected.length > 3) {
                      setEntryPhotos([]);
                      setEntryPhotoError('Attach at most 3 site photos.');
                      event.target.value = '';
                      return;
                    }
                    setEntryPhotos(selected);
                    setEntryPhotoError('');
                  }}
                />
                {entryPhotos.length > 0 && <p className="mt-1 text-xs text-slate-500">{entryPhotos.length} site photo{entryPhotos.length === 1 ? '' : 's'} selected.</p>}
              </>
            )}
          </Field>
        </form>
      </Modal>
    </div>
  );
}

function QuantityValue({ label, value, tone = '' }) {
  return (
    <div>
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className={`mt-1 font-semibold tabular-nums text-slate-900 ${tone}`}>{value}</dd>
    </div>
  );
}
