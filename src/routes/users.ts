import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db';
import { asyncHandler, HttpError, parse } from '../middleware/error';
import { requireAuth, requireRole } from '../middleware/auth';
import { sqlToISO } from '../utils/dates';
import { setPassword, unsealPassword } from '../utils/passwords';

const router = Router();
router.use(requireAuth, requireRole('admin'));

// GET /api/users   (admin)  – every login account with its password (null = unknown, set before passwords were stored readable)
router.get('/', (_req, res) => {
  const rows = db.prepare(`SELECT u.ref_id, u.username, u.password_enc, u.role, u.name, u.created_at,
      COALESCE(s.status, t.status, 'Active') AS status
    FROM users u LEFT JOIN students s ON s.id = u.ref_id LEFT JOIN staff t ON t.id = u.ref_id
    ORDER BY CASE u.role WHEN 'admin' THEN 0 WHEN 'staff' THEN 1 ELSE 2 END, u.ref_id`).all() as any[];
  res.json(rows.map(r => ({ refId: r.ref_id, username: r.username, password: unsealPassword(r.password_enc), role: r.role, name: r.name, status: r.status, createdAt: sqlToISO(r.created_at) })));
});

// POST /api/users/:refId/password  { password }   (admin resets anyone's password)
router.post('/:refId/password', asyncHandler(async (req, res) => {
  const { password } = parse(z.object({ password: z.string().min(6, 'Password must be at least 6 characters').max(100) }), req.body);
  if (!setPassword(req.params.refId, password)) throw new HttpError(404, 'That user has no login account');
  res.json({ ok: true });
}));

export default router;
