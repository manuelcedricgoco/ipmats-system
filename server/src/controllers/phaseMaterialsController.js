import { randomUUID } from 'node:crypto';
import { adminClient } from '../config/supabase.js';
import { assertNotLocked } from '../services/completionVerification.js';
import { logActivity, projectCode } from '../services/activityLog.js';
import { assertImageFormat } from '../services/imageFormat.js';
import { fillMissingNames } from '../services/profileNames.js';
import { signedUrls } from '../services/storage.js';
import { readAllPages } from '../utils/pagination.js';
import { HttpError, badRequest, conflict, notFound, unwrap } from '../utils/httpError.js';
import { isPhaseComplete, PHASE_LOCK_MESSAGE } from '../services/checklist.js';

export const MATERIAL_PHOTO_BUCKET = 'phase-material-photos';
const PHOTO_EXT = { jpeg: 'jpg', png: 'png', webp: 'webp' };
async function loadProject(db, id) {
  const project = unwrap(await db.from('projects').select('id, completion_verified_at').eq('id', id).maybeSingle());
  if (!project) throw notFound('Project not found');
  return project;
}

const quantityNumber = (value) => Number(value);

/**
 * "Reported purchased" per material: the itemized quantities of submitted and accepted receipts. A returned receipt is
 * refused evidence, so it never counts (its corrected re-upload would otherwise be counted twice).
 */
export function purchasedByMaterial(items, receiptStatus) {
  const out = new Map();
  for (const item of items) {
    const status = receiptStatus.get(item.receipt_id);
    if (!status || status === 'returned') continue;
    out.set(item.phase_material_id, (out.get(item.phase_material_id) ?? 0) + quantityNumber(item.purchase_quantity));
  }
  return out;
}
const quantityText = (value, unit) => `${Number(value).toLocaleString('en-PH', { maximumFractionDigits: 3 })} ${unit}`;

async function removeMaterialPhotoFiles(paths) {
  if (!paths.length) return;
  try {
    const cleanup = await adminClient.storage.from(MATERIAL_PHOTO_BUCKET).remove(paths);
    if (cleanup.error) console.error('[phase-material-photos] cleanup failed', cleanup.error.message);
  } catch (err) {
    console.error('[phase-material-photos] cleanup failed', err.message);
  }
}

export async function listPhaseMaterials(req, res) {
  const { id } = req.params;
  await loadProject(req.db, id);
  const phases = unwrap(
    await req.db.from('project_phases').select('id, sequence_no, name').eq('project_id', id).order('sequence_no'),
  );
  if (!phases.length) {
    res.json({ data: { phases: [] } });
    return;
  }

  const phaseIds = phases.map((phase) => phase.id);
  const materials = await readAllPages(() =>
    req.db.from('phase_materials').select('id, phase_id, name, specification, unit, planned_quantity, created_by, created_at').in('phase_id', phaseIds),
  );
  const entries = materials.length
    ? await readAllPages(() =>
        req.db
          .from('phase_material_entries')
          .select('id, material_id, entry_date, entry_type, quantity_delta, note, created_by, created_at')
          .in('material_id', materials.map((material) => material.id)),
      )
    : [];
  const photoRows = entries.length
    ? await readAllPages(() =>
        req.db.from('phase_material_photos').select('id, entry_id, storage_path, size_bytes, uploaded_by, created_at').in('entry_id', entries.map((entry) => entry.id)),
      )
    : [];
  const photoUrls = await signedUrls(MATERIAL_PHOTO_BUCKET, photoRows.map((photo) => photo.storage_path));
  const photosByEntry = new Map();
  for (const photo of photoRows) {
    const list = photosByEntry.get(photo.entry_id) ?? [];
    list.push({
      id: photo.id,
      url: photoUrls[photo.storage_path] ?? null,
      size_bytes: photo.size_bytes,
      created_at: photo.created_at,
    });
    photosByEntry.set(photo.entry_id, list);
  }
  const purchaseRows = materials.length
    ? await readAllPages(() =>
        req.db.from('finance_receipt_items').select('phase_material_id, receipt_id, purchase_quantity').in('phase_material_id', materials.map((material) => material.id)),
      )
    : [];
  const receiptIds = [...new Set(purchaseRows.map((item) => item.receipt_id))];
  const receiptStatus = new Map(
    (receiptIds.length ? await readAllPages(() => req.db.from('finance_receipts').select('id, status').in('id', receiptIds)) : []).map((r) => [r.id, r.status]),
  );
  const purchased = purchasedByMaterial(purchaseRows, receiptStatus);
  const namedEntries = entries.length
    ? await fillMissingNames(
        entries,
        [{ id: 'created_by', name: 'created_by_name' }],
      )
    : [];
  const entriesByMaterial = new Map();
  for (const entry of namedEntries) {
    const list = entriesByMaterial.get(entry.material_id) ?? [];
    list.push({ ...entry, quantity_delta: quantityNumber(entry.quantity_delta), photos: photosByEntry.get(entry.id) ?? [] });
    entriesByMaterial.set(entry.material_id, list);
  }

  const materialsByPhase = new Map(phaseIds.map((phaseId) => [phaseId, []]));
  for (const material of materials) {
    const history = (entriesByMaterial.get(material.id) ?? []).sort(
      (a, b) => String(b.entry_date).localeCompare(String(a.entry_date)) || String(b.created_at).localeCompare(String(a.created_at)),
    );
    const installed = Math.round(history.reduce((total, entry) => total + entry.quantity_delta, 0) * 1000) / 1000;
    materialsByPhase.get(material.phase_id).push({
      ...material,
      planned_quantity: quantityNumber(material.planned_quantity),
      purchased_quantity: Math.round((purchased.get(material.id) ?? 0) * 1000) / 1000,
      installed_quantity: installed,
      remaining_quantity: Math.round((quantityNumber(material.planned_quantity) - installed) * 1000) / 1000,
      entries: history,
    });
  }

  res.json({
    data: {
      phases: phases.map((phase) => ({
        ...phase,
        materials: materialsByPhase.get(phase.id),
      })),
    },
  });
}

export async function createPhaseMaterial(req, res) {
  const { id } = req.params;
  const project = await loadProject(adminClient, id);
  assertNotLocked(project);
  const phase = unwrap(
    await adminClient
      .from('project_phases')
      .select('id, name, weight, points')
      .eq('id', req.body.phase_id)
      .eq('project_id', id)
      .maybeSingle(),
  );
  if (!phase) throw badRequest('The selected phase does not belong to this project.', [{ field: 'phase_id', message: 'Choose a phase of this project.' }]);
  if (isPhaseComplete(phase)) throw conflict(PHASE_LOCK_MESSAGE);

  const row = unwrap(
    await adminClient
      .from('phase_materials')
      .insert({
        phase_id: phase.id,
        name: req.body.name,
        specification: req.body.specification || '',
        unit: req.body.unit,
        planned_quantity: req.body.planned_quantity,
        created_by: req.user.id,
      })
      .select('id, phase_id, name, specification, unit, planned_quantity, created_by, created_at')
      .single(),
  );
  await logActivity(req, {
    action: 'phase_material.create',
    entityType: 'phase_material',
    entityId: row.id,
    projectId: id,
    summary: `Planned ${row.name} for phase "${phase.name}" of ${await projectCode(id)}`,
    details: {
      phase_id: phase.id,
      name: row.name,
      specification: row.specification,
      unit: row.unit,
      planned_quantity: quantityNumber(row.planned_quantity),
    },
  });

  res.status(201).json({
    data: {
      material: {
        ...row,
        planned_quantity: quantityNumber(row.planned_quantity),
        installed_quantity: 0,
        purchased_quantity: 0,
        remaining_quantity: quantityNumber(row.planned_quantity),
        entries: [],
      },
    },
  });
}

export async function addPhaseMaterialEntry(req, res) {
  const { id, materialId } = req.params;
  const project = await loadProject(adminClient, id);
  assertNotLocked(project);
  const material = unwrap(
    await adminClient
      .from('phase_materials')
      .select('id, phase_id, name, specification, unit')
      .eq('id', materialId)
      .maybeSingle(),
  );
  if (!material) throw notFound('Phase material not found');
  const phase = unwrap(
    await adminClient
      .from('project_phases')
      .select('id, name, weight, points')
      .eq('id', material.phase_id)
      .eq('project_id', id)
      .maybeSingle(),
  );
  if (!phase) throw notFound('Phase material not found');
  if (isPhaseComplete(phase)) throw conflict(PHASE_LOCK_MESSAGE);

  const quantityDelta = req.body.entry_type === 'usage'
    ? req.body.quantity
    : req.body.direction === 'decrease'
      ? -req.body.quantity
      : req.body.quantity;
  const photos = req.files || [];
  const storedPhotos = [];
  let entryId;
  try {
    for (const file of photos) {
      const format = assertImageFormat(file.buffer);
      const path = `${id}/${material.id}/${randomUUID()}.${PHOTO_EXT[format]}`;
      const result = await adminClient.storage.from(MATERIAL_PHOTO_BUCKET).upload(path, file.buffer, {
        contentType: `image/${format}`,
        upsert: false,
      });
      if (result.error) throw Object.assign(new HttpError(500, 'Storage upload failed'), { cause: result.error });
      storedPhotos.push({ path, size: file.buffer.length });
    }

    entryId = unwrap(
      await adminClient.rpc('record_phase_material_entry', {
        p_project_id: id,
        p_material_id: material.id,
        p_entry_date: req.body.entry_date,
        p_entry_type: req.body.entry_type,
        p_quantity_delta: quantityDelta,
        p_note: req.body.note || null,
        p_created_by: req.user.id,
        p_photos: storedPhotos.map((photo) => ({
          storage_path: photo.path,
          size_bytes: photo.size,
          uploaded_by: req.user.id,
        })),
      }),
    );
    if (!entryId) throw notFound('Phase material not found');
  } catch (err) {
    await removeMaterialPhotoFiles(storedPhotos.map((photo) => photo.path));
    throw err;
  }

  await logActivity(req, {
    action: req.body.entry_type === 'usage' ? 'phase_material.use' : 'phase_material.adjust',
    entityType: 'phase_material_entry',
    entityId: entryId,
    projectId: id,
    summary: `${req.body.entry_type === 'usage' ? 'Recorded installed/used quantity' : 'Adjusted installed/used quantity'}: ${quantityText(quantityDelta, material.unit)} of ${material.name} in phase "${phase.name}"`,
    details: {
      phase_id: phase.id,
      material_id: material.id,
      material_name: material.name,
      entry_date: req.body.entry_date,
      entry_type: req.body.entry_type,
      quantity_delta: quantityDelta,
      note: req.body.note || null,
      photo_count: storedPhotos.length,
    },
  });

  res.status(201).json({ data: { id: entryId } });
}
