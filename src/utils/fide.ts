import { z } from 'zod';
import { db } from '../db';

/** Optional FIDE profile for students and staff: FIDE ID + Standard / Rapid / Blitz ratings. */
const rating = z.number().int().min(0, 'Rating cannot be negative').max(3500, 'Rating must be 3500 or less').nullable().optional();

export const fideFields = {
  fideId: z.union([z.literal(''), z.string().trim().regex(/^\d{4,10}$/, 'FIDE ID must be 4–10 digits')]).nullable().optional(),
  ratingStd: rating,
  ratingRpd: rating,
  ratingBlz: rating,
};

/** camelCase field → column (same names in students and staff) */
export const FIDE_COLUMNS: Record<string, string> = { fideId: 'fide_id', ratingStd: 'rating_std', ratingRpd: 'rating_rpd', ratingBlz: 'rating_blz' };

/** '' or null clears a value */
export const fideValue = (v: unknown) => (v === '' ? null : v ?? null);

export const mapFide = (r: any) => ({
  fideId: r.fide_id ?? undefined,
  ratingStd: r.rating_std ?? undefined,
  ratingRpd: r.rating_rpd ?? undefined,
  ratingBlz: r.rating_blz ?? undefined,
});

/** write only the FIDE fields present in `b` (create + partial update) */
export function saveFide(table: 'students' | 'staff', id: string, b: Record<string, unknown>) {
  const sets: string[] = []; const vals: Record<string, unknown> = { id };
  for (const [k, col] of Object.entries(FIDE_COLUMNS)) {
    if (b[k] !== undefined) { sets.push(`${col} = @${k}`); vals[k] = fideValue(b[k]); }
  }
  if (sets.length) db.prepare(`UPDATE ${table} SET ${sets.join(', ')} WHERE id = @id`).run(vals);
}
