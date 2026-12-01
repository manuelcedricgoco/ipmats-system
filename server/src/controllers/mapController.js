/**
 * WEEK 3 — Map API (Manuel Cedric Goco, Leader / Back-end)
 *   GET /map/projects        every project's location, flag colour and latest 360° image link
 *   GET /map/projects/:id    side panel: project details + its latest 360° images
 * Filters (query): municipality_id, barangay_id, agency_id, contractor_id, status, type, flag
 */
import { readAllPages } from '../utils/pagination.js';
import { signedUrls } from '../services/storage.js';
import { notFound, unwrap } from '../utils/httpError.js';
import { applyProjectFilters } from './projectsController.js';
import { BUCKET } from './imagesController.js';

const MARKER_COLUMNS =
  'id, project_code, name, project_type, latitude, longitude, current_flag, auto_flag, flag_review_status, status, overall_progress, planned_progress, ' +
  'municipality_id, municipality_name, barangay_name, agency_name, contractor_id, contractor_name, contract_amount, target_completion_date, image_count, latest_inspection_date, completion_verified_at';

/** `list` in pieces of `size` (long id lists would make the query string too long). */
export function chunks(list, size = 200) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** The newest image of each project (latest inspection date, then latest upload), whatever order the rows are in. */
export function pickLatest(rows) {
  const latest = {};
  const newer = (x, y) => x.inspection_date > y.inspection_date || (x.inspection_date === y.inspection_date && String(x.created_at) > String(y.created_at));
  for (const r of rows) if (!latest[r.project_id] || newer(r, latest[r.project_id])) latest[r.project_id] = r;
  return latest;
}

/** Latest image (path) of each project. `publicOnly`: only photos approved for the public. Reads every page. */
export async function latestImages(db, projectIds, { publicOnly = false } = {}) {
  if (!projectIds.length) return {};
  const rows = [];
  for (const ids of chunks(projectIds)) {
    rows.push(
      ...(await readAllPages(() => {
        let q = db.from('site_images').select('id, project_id, storage_path, inspection_date, created_at').in('project_id', ids);
        if (publicOnly) q = q.eq('is_public', true);
        return q;
      })),
    );
  }
  return pickLatest(rows);
}

export async function mapProjects(req, res) {
  const build = () => {
    let q = req.db.from('v_project_summary').select(MARKER_COLUMNS);
    q = applyProjectFilters(q, req.query);
    if (req.query.flag) q = q.eq('current_flag', req.query.flag);
    // PACC: the system (automatic) flag
    if (req.query.system_flag) q = q.eq('auto_flag', req.query.system_flag);
    return q;
  };
  // every project, page by page (a single read stops at 1000 rows)
  const rows = (await readAllPages(build)).sort((x, y) => String(x.project_code).localeCompare(String(y.project_code)));
  const latest = await latestImages(req.db, rows.map((r) => r.id));
  const urls = await signedUrls(BUCKET, Object.values(latest).map((l) => l.storage_path));
  res.json({
    data: rows.map((r) => ({ ...r, latest_image_url: latest[r.id] ? urls[latest[r.id].storage_path] ?? null : null, latest_image_date: latest[r.id]?.inspection_date ?? null })),
  });
}

export async function mapProjectPanel(req, res) {
  const project = unwrap(await req.db.from('v_project_summary').select('*').eq('id', req.params.id).maybeSingle());
  if (!project) throw notFound('Project not found');
  const images = unwrap(
    await req.db.from('site_images').select('id, storage_path, caption, inspection_date, is_final, latitude, longitude, validation').eq('project_id', project.id).order('inspection_date', { ascending: false }).limit(8),
  );
  const urls = await signedUrls(BUCKET, images.map((i) => i.storage_path));
  res.json({ data: { ...project, images: images.map((i) => ({ ...i, url: urls[i.storage_path] ?? null })) } });
}
