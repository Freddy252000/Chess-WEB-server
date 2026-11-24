import { Router } from 'express';
import { z } from 'zod';
import { db, logActivity } from '../db';
import { HttpError, parse } from '../middleware/error';
import { requireAuth, requireRole } from '../middleware/auth';
import { getSettings, mapEnquiry, RESOURCES, Resource, slugify, uniqueSlug } from '../utils/cms';
import { SETTING_KEYS } from '../seedCms';
import { deleteUpload } from '../utils/files';

/**
 * Admin-only management of the public website:
 *   /api/cms/settings                         GET, PUT
 *   /api/cms/{programs|posts|testimonials|gallery|faqs}[/:id]   GET, POST, PUT, DELETE
 *   /api/cms/enquiries[/:id]                  GET, PUT (status/notes), DELETE
 */
const router = Router();
router.use(requireAuth, requireRole('admin'));

/* ───────── settings ───────── */
router.get('/settings', (_req, res) => { res.json(getSettings()); });

router.put('/settings', (req, res) => {
  const shape = Object.fromEntries(SETTING_KEYS.map(k => [k, z.string().max(5000).optional()]));
  const hex = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, 'Colours must look like #1B4332').optional();
  const b = parse(z.object({
    ...shape,
    primaryColor: hex, accentColor: hex, secondaryColor: hex,
    academyName: z.string().trim().min(1, 'Academy name is required').max(80).optional(),
    logo: z.string().trim().max(500).optional(),
  }).strict(), req.body);
  const before = getSettings();
  const up = db.prepare('INSERT INTO site_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  db.transaction(() => {
    for (const [k, v] of Object.entries(b)) if (v !== undefined) up.run(k, v.trim());
    logActivity(b.primaryColor || b.logo !== undefined ? 'Branding / website settings updated' : 'Website settings updated');
  })();
  if (b.logo !== undefined && before.logo && before.logo !== b.logo) deleteUpload(before.logo);
  res.json(getSettings());
});

/* ───────── enquiries ───────── */
router.get('/enquiries', (req, res) => {
  const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : null;
  const rows = db.prepare(`SELECT * FROM enquiries ${status ? 'WHERE status = ?' : ''} ORDER BY created_at DESC, id DESC`)
    .all(...(status ? [status] : []));
  res.json(rows.map(mapEnquiry));
});

router.put('/enquiries/:id', (req, res) => {
  const b = parse(z.object({
    status: z.enum(['New', 'Contacted', 'Enrolled', 'Closed']).optional(),
    notes: z.string().max(2000).optional(),
  }), req.body);
  const cur = db.prepare('SELECT * FROM enquiries WHERE id = ?').get(req.params.id) as any;
  if (!cur) throw new HttpError(404, 'Enquiry not found');
  db.prepare('UPDATE enquiries SET status = ?, notes = ? WHERE id = ?').run(b.status ?? cur.status, b.notes ?? cur.notes, cur.id);
  res.json(mapEnquiry(db.prepare('SELECT * FROM enquiries WHERE id = ?').get(cur.id)));
});

router.delete('/enquiries/:id', (req, res) => {
  const r = db.prepare('DELETE FROM enquiries WHERE id = ?').run(req.params.id);
  if (!r.changes) throw new HttpError(404, 'Enquiry not found');
  res.status(204).end();
});

/* ───────── generic content CRUD ───────── */
const IMAGE_COLS = ['image', 'cover', 'photo'];

function mount(name: string, R: Resource) {
  const create = z.object(R.shape);
  const update = create.partial();
  const getOne = (id: string | number) => {
    const r = db.prepare(`SELECT * FROM ${R.table} WHERE id = ?`).get(id);
    if (!r) throw new HttpError(404, `${R.label} not found`);
    return r as any;
  };
  const toRow = (b: Record<string, unknown>) => {
    const vals: Record<string, unknown> = {};
    for (const [k, col] of Object.entries(R.columns)) if (b[k] !== undefined) vals[col] = b[k];
    return vals;
  };

  router.get(`/${name}`, (_req, res) => {
    res.json((db.prepare(`SELECT * FROM ${R.table} ORDER BY ${R.order}`).all() as any[]).map(R.map));
  });
  router.get(`/${name}/:id`, (req, res) => { res.json(R.map(getOne(req.params.id))); });

  router.post(`/${name}`, (req, res) => {
    const b = parse(create, req.body) as Record<string, unknown>;
    if (name === 'posts') b.slug = uniqueSlug((b.slug as string) || slugify(b.title as string));
    const vals = toRow(b);
    const cols = Object.keys(vals);
    const r = db.prepare(`INSERT INTO ${R.table} (${cols.join(', ')}) VALUES (${cols.map(c => `@${c}`).join(', ')})`).run(vals);
    logActivity(`Website: ${R.label.toLowerCase()} "${String(b.title ?? b.name ?? b.question ?? '').slice(0, 60)}" added`, 'primary');
    res.status(201).json(R.map(getOne(r.lastInsertRowid)));
  });

  router.put(`/${name}/:id`, (req, res) => {
    const cur = getOne(req.params.id);
    const b = parse(update, req.body) as Record<string, unknown>;
    if (name === 'posts' && b.slug !== undefined) b.slug = uniqueSlug((b.slug as string) || slugify((b.title as string) ?? cur.title), cur.id);
    const vals = toRow(b);
    const cols = Object.keys(vals);
    if (cols.length) db.prepare(`UPDATE ${R.table} SET ${cols.map(c => `${c} = @${c}`).join(', ')} WHERE id = @id`).run({ ...vals, id: cur.id });
    for (const c of IMAGE_COLS) if (c in vals && cur[c] && cur[c] !== vals[c]) deleteUpload(cur[c]);
    res.json(R.map(getOne(cur.id)));
  });

  router.delete(`/${name}/:id`, (req, res) => {
    const cur = getOne(req.params.id);
    db.prepare(`DELETE FROM ${R.table} WHERE id = ?`).run(cur.id);
    for (const c of IMAGE_COLS) if (cur[c]) deleteUpload(cur[c]);
    res.status(204).end();
  });
}
for (const [name, R] of Object.entries(RESOURCES)) mount(name, R);

export default router;
