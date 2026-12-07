/**
 * Batches are managed by admins (table `batches`). Students have one batch (students.batch = its name);
 * staff can teach several (staff.batch = names joined with ", ", e.g. "Batch A, Saturday Kids").
 * Older data stored staff batches as "Batch B, C" – parseBatches still understands that.
 */
import { z } from 'zod';
import { db } from '../db';

export const BATCH_SEPARATOR = ', ';

/** "Batch B, C" | "Batch A, Saturday Kids" -> ["Batch B", "Batch C"] | ["Batch A", "Saturday Kids"] */
export function parseBatches(value?: string | null): string[] {
  const out: string[] = [];
  for (const raw of (value ?? '').split(',')) {
    const part = raw.trim();
    if (!part) continue;
    const name = /^[A-Z]$/.test(part) ? `Batch ${part}` : part;
    if (!out.some(n => n.toLowerCase() === name.toLowerCase())) out.push(name);
  }
  return out;
}

export const formatBatches = (names: string[]) => names.join(BATCH_SEPARATOR);

/** the stored spelling of a batch name (names are case-insensitive), or undefined */
export function findBatch(name: string): string | undefined {
  return (db.prepare('SELECT name FROM batches WHERE name = ?').get(name.trim()) as { name: string } | undefined)?.name;
}

export function listBatchNames(): string[] {
  return (db.prepare('SELECT name FROM batches ORDER BY sort, name').all() as { name: string }[]).map(r => r.name);
}

/** add batches that students/staff use but the list doesn't have yet (old data, imports) */
export function syncBatchesFromData() {
  const used = new Set<string>();
  for (const r of db.prepare("SELECT DISTINCT batch FROM students WHERE batch <> ''").all() as { batch: string }[]) used.add(r.batch.trim());
  for (const r of db.prepare("SELECT DISTINCT batch FROM staff WHERE batch <> ''").all() as { batch: string }[]) parseBatches(r.batch).forEach(b => used.add(b));
  const ins = db.prepare('INSERT OR IGNORE INTO batches (name, sort) VALUES (?, ?)');
  const max = () => (db.prepare('SELECT COALESCE(MAX(sort), 0) m FROM batches').get() as { m: number }).m;
  for (const name of [...used].sort()) if (!findBatch(name)) ins.run(name, max() + 1);
}

/** "Batch B, C" style values in staff.batch are rewritten as full names once */
export function normaliseStaffBatches() {
  const rows = db.prepare('SELECT id, batch FROM staff').all() as { id: string; batch: string }[];
  const up = db.prepare('UPDATE staff SET batch = ? WHERE id = ?');
  for (const r of rows) {
    const next = formatBatches(parseBatches(r.batch).map(b => findBatch(b) ?? b));
    if (next !== r.batch) up.run(next, r.id);
  }
}

/* ───────── validation (students: one batch, staff: one or more) ───────── */
const unknown = (name: string) => `Unknown batch "${name}". An admin can add it under Batches.`;

/** a single existing batch; returns its stored spelling */
export const batchField = z.string().trim().min(1, 'Choose a batch').max(40).transform((v, ctx) => {
  const found = findBatch(v);
  if (!found) { ctx.addIssue({ code: 'custom', message: unknown(v) }); return z.NEVER; }
  return found;
});

/** "Batch A, Saturday Kids" (or an array) of existing batches; returns the stored "A, B" string */
export const batchListField = z.union([z.string(), z.array(z.string())]).transform((v, ctx) => {
  const names = Array.isArray(v) ? parseBatches(v.join(',')) : parseBatches(v);
  if (!names.length) { ctx.addIssue({ code: 'custom', message: 'Choose at least one batch' }); return z.NEVER; }
  const out: string[] = [];
  for (const n of names) {
    const found = findBatch(n);
    if (!found) { ctx.addIssue({ code: 'custom', message: unknown(n) }); return z.NEVER; }
    out.push(found);
  }
  return formatBatches(out);
});
