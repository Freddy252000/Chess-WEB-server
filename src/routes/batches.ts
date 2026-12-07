import { Router } from 'express';
import { z } from 'zod';
import { db, logActivity } from '../db';
import { HttpError, parse } from '../middleware/error';
import { requireAuth, requireRole } from '../middleware/auth';
import { findBatch, formatBatches, parseBatches } from '../utils/batches';

const router = Router();
router.use(requireAuth);

const nameField = z.string().trim()
  .min(1, 'Batch name is required').max(40, 'Batch name can be at most 40 characters')
  .refine(v => !v.includes(','), 'Batch name cannot contain a comma');

/** staff rows that teach `name` */
const staffIn = (name: string) =>
  (db.prepare('SELECT id, name, batch FROM staff').all() as { id: string; name: string; batch: string }[])
    .filter(s => parseBatches(s.batch).some(b => b.toLowerCase() === name.toLowerCase()));

function list() {
  const students = new Map((db.prepare("SELECT batch, COUNT(*) n FROM students WHERE status = 'Active' GROUP BY batch").all() as { batch: string; n: number }[])
    .map(r => [r.batch.toLowerCase(), r.n]));
  const staff = new Map<string, number>();
  for (const s of db.prepare("SELECT batch FROM staff WHERE status = 'Active'").all() as { batch: string }[]) {
    for (const b of parseBatches(s.batch)) staff.set(b.toLowerCase(), (staff.get(b.toLowerCase()) ?? 0) + 1);
  }
  return (db.prepare('SELECT name, sort FROM batches ORDER BY sort, name').all() as { name: string; sort: number }[])
    .map(r => ({ name: r.name, students: students.get(r.name.toLowerCase()) ?? 0, staff: staff.get(r.name.toLowerCase()) ?? 0 }));
}

// GET /api/batches   (any signed-in user) -> [{ name, students, staff }]  (active counts)
router.get('/', (_req, res) => { res.json(list()); });

// POST /api/batches   (admin)  { name }
router.post('/', requireRole('admin'), (req, res) => {
  const { name } = parse(z.object({ name: nameField }), req.body);
  if (findBatch(name)) throw new HttpError(409, `"${name}" already exists`);
  const { m } = db.prepare('SELECT COALESCE(MAX(sort), 0) m FROM batches').get() as { m: number };
  db.prepare('INSERT INTO batches (name, sort) VALUES (?, ?)').run(name, m + 1);
  logActivity(`New batch ${name} added`, 'primary');
  res.status(201).json(list());
});

// PUT /api/batches/:name   (admin)  { name }  – renames it everywhere (students and staff)
router.put('/:name', requireRole('admin'), (req, res) => {
  const cur = findBatch(req.params.name);
  if (!cur) throw new HttpError(404, 'Batch not found');
  const { name } = parse(z.object({ name: nameField }), req.body);
  const other = findBatch(name);
  if (other && other.toLowerCase() !== cur.toLowerCase()) throw new HttpError(409, `"${name}" already exists`);
  if (name === cur) return res.json(list());

  db.transaction(() => {
    db.prepare('UPDATE batches SET name = ? WHERE name = ?').run(name, cur);
    db.prepare('UPDATE students SET batch = ? WHERE batch = ?').run(name, cur);
    const up = db.prepare('UPDATE staff SET batch = ? WHERE id = ?');
    for (const s of staffIn(cur)) {
      up.run(formatBatches(parseBatches(s.batch).map(b => (b.toLowerCase() === cur.toLowerCase() ? name : b))), s.id);
    }
    logActivity(`Batch ${cur} renamed to ${name}`);
  })();
  res.json(list());
});

// DELETE /api/batches/:name   (admin) – only when no student or staff member is in it
router.delete('/:name', requireRole('admin'), (req, res) => {
  const cur = findBatch(req.params.name);
  if (!cur) throw new HttpError(404, 'Batch not found');
  const { n } = db.prepare('SELECT COUNT(*) n FROM students WHERE batch = ?').get(cur) as { n: number };
  const staff = staffIn(cur);
  if (n || staff.length) {
    const parts = [n && `${n} student${n === 1 ? '' : 's'}`, staff.length && `${staff.length} staff member${staff.length === 1 ? '' : 's'}`].filter(Boolean);
    throw new HttpError(409, `${cur} still has ${parts.join(' and ')} (including inactive). Move them to another batch first.`);
  }
  db.prepare('DELETE FROM batches WHERE name = ?').run(cur);
  logActivity(`Batch ${cur} deleted`);
  res.json(list());
});

export default router;
