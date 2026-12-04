import { AlertTriangle, CalendarClock, Camera, CheckCircle2, CloudOff, Columns2, Crosshair, Loader2, MapPin, Star, Trash2, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { FlagBadge, Pill } from '../../../components/common/Badges.jsx';
import Button from '../../../components/common/Button.jsx';
import { Card, CardHeader } from '../../../components/common/Card.jsx';
import ConfirmDialog from '../../../components/common/ConfirmDialog.jsx';
import { Alert, EmptyState, ErrorState } from '../../../components/common/Feedback.jsx';
import { TabSkeleton } from '../../../components/common/RouteSkeleton.jsx';
import { Checkbox, Field, Input, Select } from '../../../components/common/Form.jsx';
import Modal from '../../../components/common/Modal.jsx';
import CameraCapture from '../../../components/viewer360/CameraCapture.jsx';
import PanoramaViewer from '../../../components/viewer360/PanoramaViewer.jsx';
import { useAuth } from '../../../context/AuthContext.jsx';
import { useToast } from '../../../context/ToastContext.jsx';
import { useApi } from '../../../hooks/useApi.js';
import { api } from '../../../lib/api.js';
import { byLabel } from '../../../lib/permissions.js';
import { date, dateTime, todayIso } from '../../../lib/format.js';
import { isNetworkError, queueUpload } from '../../../lib/offlineUploads.js';
import { checkPanoramaFile, shapeLabel, summarizePanorama } from '../../../lib/panoramaCheck.js';
import { VERIFIED_LOCK_MESSAGE } from '../../../lib/progress.js';

/** Where a photo's location came from, in words. */
function gpsSourceLabel(gpsSource, v = {}) {
  if (gpsSource === 'exif') return 'from photo';
  if (gpsSource !== 'manual') return 'none';
  if (v.location_method === 'camera') return `in-app camera${v.location_accuracy_m != null ? `, ±${v.location_accuracy_m} m` : ''}`;
  return v.location_method === 'device' ? 'phone location' : 'entered';
}
/** Where a photo's capture time came from, in words. */
const TIME_SOURCE = { exif: 'from photo', camera: 'in-app camera', manual: 'entered' };

/** What the server found when it checked the photo's GPS and timestamp. */
function Checks({ img }) {
  const v = img.validation || {};
  const far = v.distance_m != null && v.distance_m > 500;
  return (
    <div className="space-y-1 text-xs text-slate-600">
      <p className="inline-flex items-center gap-1">
        <MapPin className="h-3 w-3 shrink-0" aria-hidden />
        {img.latitude != null ? `${Number(img.latitude).toFixed(5)}, ${Number(img.longitude).toFixed(5)}` : 'No GPS'}
        <span className="text-slate-400">({gpsSourceLabel(img.gps_source, v)})</span>
        {v.distance_m != null && <span className={far ? 'font-semibold text-amber-700' : ''}>· {v.distance_m} m from site</span>}
      </p>
      <p className="inline-flex items-center gap-1">
        <CalendarClock className="h-3 w-3 shrink-0" aria-hidden />
        {img.captured_at ? `Taken ${dateTime(img.captured_at)}` : 'No capture time'}
        <span className="text-slate-400">({TIME_SOURCE[v.timestamp_source] || 'none'})</span>
      </p>
      {(v.warnings || []).map((w) => (
        <p key={w} className="flex items-start gap-1 text-amber-800">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
          {w}
        </p>
      ))}
    </div>
  );
}

/**
 * WEEK 3 — 360° image upload and Pannellum viewer (Tracy Ann Milaflores, front-end).
 * Shows the site photos of one project in an interactive 360° viewer, lets DPWH personnel upload new ones, and shows the GPS / timestamp checks made by the server.
 * Every uploaded photo is shown on the public portal at once (no approval step); with no connection a photo is
 * saved on the device and uploaded later (lib/offlineUploads.js).
 */
const NO_PHASES = [];
/** The phase a new photo is for: the first phase not yet complete, else the last one. */
const defaultPhaseId = (phases) => (phases.find((ph) => Number(ph.accomplishment) < 100) || phases.at(-1))?.id || '';

export default function ImagesTab() {
  // canReport: upload (DPWH Personnel); canEdit: the final mark (Personnel);
  // canDelete: delete (System Administrator).
  // locked (030): the completion was verified, so no upload, final mark or delete any more.
  const { project, reloadProject, canEdit: canEditAny, canDelete: canDeleteAny, canReport: canReportAny, canConfirmCompletion, locked } = useOutletContext();
  const canEdit = canEditAny && !locked;
  const canDelete = canDeleteAny && !locked;
  const canReport = canReportAny && !locked;
  const toast = useToast();
  const images = useApi(`/projects/${project.id}/images`, undefined, { select: (r) => r.data });
  const phases = useApi(`/projects/${project.id}/phases`, undefined, { select: (r) => r.data.phases });
  const [selected, setSelected] = useState(null);
  const [compare, setCompare] = useState(false);
  const [compareId, setCompareId] = useState(null);
  const [uploading, setUploading] = useState(false); // false, 'upload' or 'camera' (the form opens on the camera)
  const [deleting, setDeleting] = useState(null); // the image waiting for the delete confirmation

  if (images.loading && !images.data) return <TabSkeleton label="Loading 360° images…" />;
  if (images.error) return <ErrorState error={images.error} onRetry={images.reload} />;
  const list = images.data;
  const current = list.find((i) => i.id === selected) || list[0];
  const previous = list.find((i) => i.id === compareId) || list[1];

  const changed = (message) => {
    toast.success(message);
    images.reload();
    reloadProject();
  };

  const setFinal = async (img) => {
    try {
      await api.patch(`/projects/${project.id}/images/${img.id}`, { is_final: !img.is_final });
      changed(img.is_final ? 'No longer marked as the final as-built image.' : 'Marked as the final as-built image.');
    } catch (e) {
      toast.error(e.message);
    }
  };
  // Called by ConfirmDialog: an error is thrown on so the dialog shows it and stays open.
  const remove = async () => {
    await api.del(`/projects/${project.id}/images/${deleting.id}`);
    setDeleting(null);
    changed('360° image deleted.');
  };

  const uploadModal = (
    <UploadModal
      open={Boolean(uploading)}
      startWithCamera={uploading === 'camera'}
      onClose={() => setUploading(false)}
      project={project}
      phases={phases.data || NO_PHASES}
      canConfirmCompletion={canConfirmCompletion}
      onDone={(msg) => {
        setUploading(false);
        changed(msg);
      }}
    />
  );

  if (!list.length) {
    return (
      <>
        <EmptyState
          title="No 360° images yet"
          description="Projects without panoramic site photos are flagged Yellow automatically."
          action={
            canReport && (
              <div className="flex flex-wrap justify-center gap-2">
                <Button icon={Camera} onClick={() => setUploading('camera')}>Take a photo</Button>
                <Button variant="secondary" icon={Upload} onClick={() => setUploading('upload')}>Upload a 360° image</Button>
              </div>
            )
          }
        />
        {uploadModal}
      </>
    );
  }

  return (
    <div className="space-y-6">
      {locked && <Alert tone="info">{VERIFIED_LOCK_MESSAGE}</Alert>}
      <Card>
        <CardHeader
          title={compare ? 'Compare site conditions' : 'Interactive 360° viewer'}
          description="Drag to look around. Use full screen for a closer look."
          actions={
            <>
              {list.length > 1 && (
                <Button size="sm" variant={compare ? 'primary' : 'secondary'} icon={Columns2} onClick={() => setCompare((c) => !c)} aria-pressed={compare}>
                  Compare two dates
                </Button>
              )}
              {canReport && <Button size="sm" variant="secondary" icon={Camera} onClick={() => setUploading('camera')}>Take photo</Button>}
              {canReport && <Button size="sm" icon={Upload} onClick={() => setUploading('upload')}>Upload 360° image</Button>}
            </>
          }
        />
        <div className={`grid gap-3 p-3 ${compare ? 'md:grid-cols-2' : ''}`}>
          {compare && (
            <div>
              <Select aria-label="Earlier image" value={previous?.id || ''} onChange={(e) => setCompareId(e.target.value)} className="mb-2">
                {list.map((i) => <option key={i.id} value={i.id}>Earlier: {date(i.inspection_date)}</option>)}
              </Select>
              <PanoramaViewer url={previous?.url} title={`Earlier – ${date(previous?.inspection_date)}`} className="h-72 sm:h-80" autoRotate={false} />
            </div>
          )}
          <div>
            {compare && (
              <Select aria-label="Current image" value={current?.id || ''} onChange={(e) => setSelected(e.target.value)} className="mb-2">
                {list.map((i) => <option key={i.id} value={i.id}>Current: {date(i.inspection_date)}</option>)}
              </Select>
            )}
            <PanoramaViewer url={current?.url} title={current?.caption || project.name} className={compare ? 'h-72 sm:h-80' : 'h-80 sm:h-[28rem]'} autoRotate={!compare} />
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="Site photos" description={`${list.length} photo(s), newest first. The server checks each photo's GPS and capture time.`} />
        <ul className="grid grid-cols-1 gap-3 p-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((img) => (
            <li key={img.id}>
              <div className={`group h-full rounded-lg border p-3 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card-hover ${img.id === current?.id ? 'border-brand-600 ring-1 ring-brand-600' : 'border-slate-200 hover:border-slate-300'}`}>
                <button type="button" onClick={() => setSelected(img.id)} className="block w-full text-left" aria-pressed={img.id === current?.id}>
                  <div className="mb-2 aspect-[2/1] overflow-hidden rounded bg-slate-200">
                    {img.url ? <img src={img.url} alt={`360° photo from ${date(img.inspection_date)}`} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" loading="lazy" /> : <div className="flex h-full items-center justify-center text-xs text-slate-500">File not available</div>}
                  </div>
                  <div className="mb-1 flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-semibold text-slate-900">Inspection {date(img.inspection_date)}</span>
                    {img.is_final && <Pill className="bg-emerald-50 text-emerald-800">Final as-built</Pill>}
                    {img.validation?.reused_elsewhere && <Pill className="bg-red-50 text-red-800">Reused file</Pill>}
                  </div>
                  {img.phase_name && <p className="text-xs text-slate-600">{img.phase_name}</p>}
                  <Checks img={img} />
                  <p className="mt-1 text-[11px] text-slate-400">Uploaded by {byLabel(img.uploaded_by_name, img.uploaded_by_role)}</p>
                </button>
                {(canEdit || canDelete) && (
                  <div className="mt-2 flex flex-wrap gap-3 border-t border-slate-100 pt-2">
                    {canEdit && (
                      <button type="button" onClick={() => setFinal(img)} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">
                        <Star className="h-3.5 w-3.5" aria-hidden /> {img.is_final ? 'Unmark final' : 'Mark as final'}
                      </button>
                    )}
                    {canDelete && (
                      <button type="button" onClick={() => setDeleting(img)} className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:underline">
                        <Trash2 className="h-3.5 w-3.5" aria-hidden /> Delete
                      </button>
                    )}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Card>
      {uploadModal}
      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Delete 360° image?"
        confirmLabel="Delete image"
        confirmIcon={Trash2}
        onConfirm={remove}
      >
        {deleting && (
          <>
            <div className="flex gap-3 rounded-md bg-slate-50 p-2">
              <div className="aspect-[2/1] w-28 shrink-0 overflow-hidden rounded bg-slate-200">
                {deleting.url && <img src={deleting.url} alt="" className="h-full w-full object-cover" />}
              </div>
              <dl className="min-w-0 text-xs">
                <dt className="sr-only">Inspection date</dt>
                <dd className="font-semibold text-slate-900">Inspection {date(deleting.inspection_date)}</dd>
                {deleting.phase_name && (
                  <>
                    <dt className="sr-only">Phase</dt>
                    <dd className="break-words text-slate-600">{deleting.phase_name}</dd>
                  </>
                )}
                <dt className="sr-only">Uploaded by</dt>
                <dd className="text-slate-500">Uploaded by {byLabel(deleting.uploaded_by_name, deleting.uploaded_by_role)}</dd>
              </dl>
            </div>
            {deleting.is_final && (
              <Alert tone="warning">This is the final as-built image. Without it the project no longer counts as Completed.</Alert>
            )}
            <p><strong>This cannot be undone.</strong> The photo is removed from the project and from the public portal.</p>
          </>
        )}
      </ConfirmDialog>
    </div>
  );
}

/**
 * Upload one 360° panorama. The server validates GPS + timestamp, stores it and re-evaluates the flag.
 * The "final as-built" mark is for DPWH Personnel only (canConfirmCompletion).
 */
function UploadModal({ open, onClose, project, phases, canConfirmCompletion = false, startWithCamera = false, onDone }) {
  const { profile } = useAuth();
  const toast = useToast();
  const [file, setFile] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null);
  const [result, setResult] = useState(null);
  const [queued, setQueued] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState(null);
  // What the browser found in the chosen photo (lib/panoramaCheck.js): null, { checking: true } or the checklist.
  const [check, setCheck] = useState(null);
  const [camera, setCamera] = useState(false); // the phone's camera is open (components/viewer360/CameraCapture.jsx)
  const chosen = useRef(null); // the file being checked; a slower check of an earlier file is ignored
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setErr(null);
    setResult(null);
    setQueued(false);
    setCheck(null);
    setLocError(null);
    setCamera(startWithCamera);
    chosen.current = null;
    setForm({ inspection_date: todayIso(), phase_id: defaultPhaseId(phases), latitude: '', longitude: '', location_method: '', caption: '', ...(canConfirmCompletion ? { is_final: false } : {}) });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps -- reset only when the form opens
  // phases that arrive after the form opened fill in the phase, without wiping the chosen photo or location
  useEffect(() => {
    if (open && phases.length) setForm((f) => (f.phase_id ? f : { ...f, phase_id: defaultPhaseId(phases) }));
  }, [open, phases]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  // Typing a coordinate makes the location "typed"; the phone's own location is "device" (shown as such to the auditor).
  const setCoord = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value, location_method: 'typed' }));
  /** The phone's location. `overwrite` false (the automatic call): coordinates already typed are kept. */
  const locate = (overwrite = true) => {
    if (!navigator.geolocation) {
      setLocError('This browser cannot share its location. Type the coordinates below.');
      return;
    }
    setLocating(true);
    setLocError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((f) =>
          !overwrite && (f.latitude || f.longitude)
            ? f
            : { ...f, latitude: pos.coords.latitude.toFixed(6), longitude: pos.coords.longitude.toFixed(6), location_method: 'device' },
        );
        setLocating(false);
      },
      (e2) => {
        setLocating(false);
        setLocError(
          e2?.code === 1
            ? 'Location permission was denied. Allow location for this site in the browser, or type the coordinates below.'
            : 'Could not get this phone\'s location. Type the coordinates below.',
        );
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  /** A photo was chosen: check it at once, and use the phone's location when the photo has no GPS. */
  const pickFile = (f) => {
    setFile(f);
    setErr(null);
    chosen.current = f;
    // the GPS and time of an earlier in-app camera shot do not belong to this file
    setForm((fm) => (fm.location_method === 'camera' ? { ...fm, latitude: '', longitude: '', location_method: '', location_accuracy_m: '', captured_at: '' } : fm));
    if (!f) return setCheck(null);
    setCheck({ checking: true });
    checkPanoramaFile(f).then((r) => {
      if (chosen.current !== f) return;
      setCheck(r);
      if (!r.gps.ok) locate(false);
    });
  };

  /** A photo taken with the in-app camera: its GPS fix and time were read at the shot. */
  const takePhoto = ({ file: f, width, height, latitude, longitude, accuracy, capturedAt }) => {
    setCamera(false);
    setFile(f);
    setErr(null);
    setLocError(null);
    chosen.current = f;
    setForm((fm) => ({
      ...fm,
      latitude: latitude.toFixed(6),
      longitude: longitude.toFixed(6),
      location_method: 'camera',
      location_accuracy_m: String(Math.round(accuracy)),
      captured_at: capturedAt,
    }));
    setCheck({ ...summarizePanorama({ width, height, latitude, longitude, capturedAt }), strippedLikely: false, camera: true, accuracy });
  };
  const fromCamera = form.location_method === 'camera';
  /** The GPS was refused: the camera closes (and the form too when it was opened for the camera) with the reason. */
  const locationBlocked = (message) => {
    setCamera(false);
    toast.error(message);
    if (startWithCamera && !file) onClose();
    else setErr({ message });
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!file) return setErr({ message: 'Take a photo or choose a 360° photo to upload.' });
    setSaving(true);
    setErr(null);
    // how the location was found only matters when there is one
    const fields = form.latitude && form.longitude ? form : { ...form, location_method: '' };
    // No signal: keep the photo on this device and send it later.
    const saveOffline = async (idempotencyKey) => {
      try {
        await queueUpload({ projectId: project.id, projectCode: project.project_code, fields, file, ownerId: profile?.id, idempotencyKey });
        setQueued(true);
      } catch (e3) {
        setErr({ message: `No connection, and this browser cannot keep the photo offline (${e3.message}).` });
      }
    };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      await saveOffline();
      setSaving(false);
      return;
    }
    const fd = new FormData();
    fd.append('file', file);
    Object.entries(fields).forEach(([k, v]) => v !== '' && v !== undefined && fd.append(k, String(v)));
    try {
      const res = await api.post(`/projects/${project.id}/images`, fd);
      setResult(res.data);
    } catch (e2) {
      if (isNetworkError(e2)) await saveOffline(e2.idempotencyKey); // the resend reuses this attempt's key
      else setErr(e2);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={result ? () => onDone('360° image uploaded.') : queued ? () => onDone('Photo saved on this device; it will upload when you are back online.') : onClose}
      size="lg"
      title={camera ? 'Take a site photo' : 'Upload 360° panoramic image'}
      description={
        camera
          ? 'Use this phone at the site. The GPS location and time are saved with the photo.'
          : 'Take a photo with this phone, or upload an equirectangular (2:1) JPEG, PNG or WebP, up to 30 MB. GPS and capture time are read from the photo.'
      }
      footer={
        camera && !result && !queued ? null : result ? (
          <Button onClick={() => onDone('360° image uploaded.')}>Done</Button>
        ) : queued ? (
          <Button onClick={() => onDone('Photo saved on this device; it will upload when you are back online.')}>OK</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" form="upload-form" loading={saving} icon={Upload}>Upload and check</Button>
          </>
        )
      }
    >
      {queued ? (
        <Alert tone="info" title="Saved on this device">
          <span className="flex items-start gap-2">
            <CloudOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            There is no connection right now. The photo is kept in this browser and will be uploaded automatically when you are back online —
            keep this page open. You can follow it under “waiting uploads” at the top of the page.
          </span>
        </Alert>
      ) : result ? (
        <div className="space-y-3">
          <Alert tone={result.validation.warnings.length ? 'warning' : 'info'} title="Upload complete">
            {result.validation.warnings.length ? <ul className="list-disc pl-4">{result.validation.warnings.map((w) => <li key={w}>{w}</li>)}</ul> : 'GPS and capture time look right. No issues found.'}
          </Alert>
          <p className="text-xs text-slate-500">
            The photo is now visible to staff and on the public portal.
            {result.validation.compressed ? ' It was compressed for storage (the checks used the original file).' : ''}
          </p>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <dt className="text-slate-500">Distance from site</dt>
            <dd className="font-medium">{result.validation.distance_m != null ? `${result.validation.distance_m} m` : 'No GPS'}</dd>
            <dt className="text-slate-500">Capture time source</dt>
            <dd className="font-medium">{{ exif: 'From the photo', camera: 'In-app camera', manual: 'Entered' }[result.validation.timestamp_source] || 'None'}</dd>
            <dt className="text-slate-500">Project flag now</dt>
            <dd>{result.evaluation ? <FlagBadge flag={result.evaluation.flag} size="sm" /> : '—'}</dd>
          </dl>
        </div>
      ) : camera ? (
        <CameraCapture onCapture={takePhoto} onCancel={() => setCamera(false)} onLocationBlocked={locationBlocked} />
      ) : (
        <form id="upload-form" onSubmit={submit} className="space-y-4">
          {err && (
            <Alert tone="error" title="Upload refused">
              {err.message}
            </Alert>
          )}
          <div className="flex flex-wrap items-center gap-2 rounded-md bg-brand-50 p-3 text-sm text-brand-900">
            <Button size="sm" icon={Camera} onClick={() => setCamera(true)}>{fromCamera ? 'Take again' : 'Take a photo'}</Button>
            <span className="min-w-0 flex-1">At the site? Take the photo here: its GPS and time are saved with it, so it is not flagged.</span>
          </div>
          <Field label={fromCamera ? 'Or upload a 360° photo instead' : 'Or upload a 360° photo'} required={!file}>
            {(a) => (
              <input
                {...a}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => pickFile(e.target.files?.[0] || null)}
                className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-brand-800 hover:file:bg-brand-100"
              />
            )}
          </Field>
          {preview && <img src={preview} alt={fromCamera ? 'The photo just taken' : 'Selected photo preview'} className="aspect-[2/1] w-full rounded-md object-cover" />}
          {check && <PhotoChecklist check={check} form={form} locating={locating} locError={locError} />}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Inspection date" required>{(a) => <Input {...a} type="date" value={form.inspection_date || ''} max={todayIso()} onChange={set('inspection_date')} required />}</Field>
            <Field label="Construction phase">
              {(a) => (
                <Select {...a} value={form.phase_id || ''} onChange={set('phase_id')}>
                  <option value="">Not phase-specific</option>
                  {phases.map((ph) => <option key={ph.id} value={ph.id}>{ph.sequence_no}. {ph.name}</option>)}
                </Select>
              )}
            </Field>
            {!fromCamera && (
              <>
                <Field label="Latitude" hint="Only used when the photo has no GPS">{(a) => <Input {...a} type="number" step="0.000001" value={form.latitude || ''} onChange={setCoord('latitude')} placeholder={String(project.latitude)} />}</Field>
                <Field label="Longitude">{(a) => <Input {...a} type="number" step="0.000001" value={form.longitude || ''} onChange={setCoord('longitude')} placeholder={String(project.longitude)} />}</Field>
              </>
            )}
          </div>
          {!fromCamera && <Button variant="ghost" size="sm" icon={Crosshair} onClick={() => locate(true)} loading={locating}>Use my current location</Button>}
          <Field label="Caption">{(a) => <Input {...a} value={form.caption || ''} onChange={set('caption')} maxLength={300} placeholder="e.g. Station 0+250, facing north" />}</Field>
          {canConfirmCompletion && (
            <Checkbox
              label="Final as-built 360° image"
              description="Needed (with every phase at 100% and an actual completion date) for the project to count as Completed."
              checked={Boolean(form.is_final)}
              onChange={set('is_final')}
            />
          )}
        </form>
      )}
    </Modal>
  );
}

/** One line of the photo checklist: a green tick or an amber warning, with an optional tip under it. */
function CheckRow({ ok, title, children }) {
  const Icon = ok ? CheckCircle2 : AlertTriangle;
  return (
    <li className="flex items-start gap-2">
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${ok ? 'text-emerald-600' : 'text-amber-600'}`} aria-hidden />
      <div className="min-w-0">
        <p className={`font-medium ${ok ? 'text-slate-900' : 'text-amber-900'}`}>{title}</p>
        {children && <div className="mt-0.5 text-xs text-slate-600">{children}</div>}
      </div>
    </li>
  );
}

/**
 * What the browser found in the chosen photo, before it is uploaded: the same three things the server checks.
 * Nothing here blocks the upload; it tells the uploader on site what to fix while they still can.
 */
function PhotoChecklist({ check, form, locating, locError }) {
  if (check.checking) {
    return (
      <p className="flex items-center gap-2 rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Checking the photo…
      </p>
    );
  }
  const { shape, gps, date } = check;
  if (check.camera) {
    return (
      <section aria-label="Photo check" className="space-y-3 rounded-md border border-slate-200 p-3 text-sm">
        <p className="font-semibold text-slate-900">Photo check</p>
        <ul className="space-y-2.5">
          <CheckRow ok={shape.ok} title={`Phone photo in a 360° frame (2:1), ${shape.width} × ${shape.height}`}>
            The 360° viewer shows it as a view straight ahead.
          </CheckRow>
          <CheckRow ok={gps.ok} title={`GPS of this phone when the photo was taken: ${gps.latitude.toFixed(5)}, ${gps.longitude.toFixed(5)}`}>
            Accurate to about {Math.round(check.accuracy)} m.
          </CheckRow>
          <CheckRow ok={date.ok} title={`Taken ${dateTime(date.capturedAt)}`} />
        </ul>
        <p className="text-xs font-medium text-emerald-700">Everything the system checks is saved with this photo.</p>
      </section>
    );
  }
  const coords = form.latitude && form.longitude ? `${form.latitude}, ${form.longitude}` : null;
  return (
    <section aria-label="Photo check" className="space-y-3 rounded-md border border-slate-200 p-3 text-sm">
      <p className="font-semibold text-slate-900">Photo check</p>
      <ul className="space-y-2.5">
        <CheckRow
          ok={shape.ok}
          title={shape.ok ? `360° panorama shape (2:1), ${shape.width} × ${shape.height}` : shape.width ? `Not a 360° panorama: ${shape.width} × ${shape.height} (${shapeLabel(shape.ratio)} shape)` : 'The photo\'s size could not be read'}
        >
          {!shape.ok && 'In the 360° camera app, save or export the full 360° photo (equirectangular, 2:1), not a screenshot or a flat view. Otherwise the 360° viewer looks distorted.'}
        </CheckRow>
        <CheckRow ok={gps.ok} title={gps.ok ? `GPS saved in the photo: ${gps.latitude.toFixed(5)}, ${gps.longitude.toFixed(5)}` : 'No GPS saved in the photo'}>
          {!gps.ok && (
            <>
              {locating ? (
                <span className="inline-flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" aria-hidden /> Getting this phone&apos;s location…</span>
              ) : coords && form.location_method === 'device' ? (
                <span>This phone&apos;s location will be used: <span className="font-mono">{coords}</span>. Upload while you are at the site.</span>
              ) : coords ? (
                <span>The coordinates you typed will be used: <span className="font-mono">{coords}</span>.</span>
              ) : (
                <span className="text-amber-800">{locError || 'Type the site\'s coordinates below, or press “Use my current location” at the site.'}</span>
              )}
              <span className="mt-0.5 block">Next time: turn on Location on the phone and allow the 360° camera app to use it.</span>
            </>
          )}
        </CheckRow>
        <CheckRow ok={date.ok} title={date.ok ? `Capture date saved in the photo: ${dateTime(date.capturedAt)}` : 'No capture date saved in the photo'}>
          {!date.ok && 'The inspection date below will be used instead.'}
        </CheckRow>
      </ul>
      {check.strippedLikely && (
        <Alert tone="warning" title="Was this photo sent through Messenger or Facebook?">
          Chat apps shrink photos and erase their GPS and date. Upload the original file from the phone&apos;s gallery, or open this system on the phone
          and upload from there.
        </Alert>
      )}
      {check.allOk && <p className="text-xs font-medium text-emerald-700">Everything the system checks is in this photo.</p>}
    </section>
  );
}
