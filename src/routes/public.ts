import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { db, logActivity } from '../db';
import { HttpError, parse } from '../middleware/error';
import { getSettings, mapEnquiry, RESOURCES } from '../utils/cms';
import { todayISO } from '../utils/dates';
import { mapFide } from '../utils/fide';

/**
 * Public endpoints for the website – no login.
 * Only published/active content is returned and student data is reduced to "First L." on podiums.
 */
const router = Router();

const shortName = (n: string) => {
  const [first, ...rest] = n.trim().split(/\s+/);
  return rest.length ? `${first} ${rest[rest.length - 1][0]}.` : first;
};
const active = (table: string, order: string, map: (r: any) => any) =>
  (db.prepare(`SELECT * FROM ${table} WHERE active = 1 ORDER BY ${order}`).all() as any[]).map(map);

// GET /api/public/site  – settings + headline numbers (one call for the whole layout/home page)
router.get('/site', (_req, res) => {
  const n = (sql: string) => (db.prepare(sql).get() as { n: number }).n;
  res.json({
    settings: getSettings(),
    stats: {
      students: n("SELECT COUNT(*) AS n FROM students WHERE status = 'Active'"),
      coaches: n("SELECT COUNT(*) AS n FROM staff WHERE status = 'Active'"),
      events: n('SELECT COUNT(*) AS n FROM matches'),
      podiums: n("SELECT COUNT(*) AS n FROM match_results WHERE rank IN ('1st','2nd','3rd','1','2','3')"),
    },
  });
});

router.get('/programs', (_req, res) => { res.json(active('programs', 'sort, id', RESOURCES.programs.map)); });
router.get('/testimonials', (_req, res) => { res.json(active('testimonials', 'sort, id', RESOURCES.testimonials.map)); });
router.get('/gallery', (_req, res) => { res.json(active('gallery', 'sort, id DESC', RESOURCES.gallery.map)); });
router.get('/faqs', (_req, res) => { res.json(active('faqs', 'sort, id', RESOURCES.faqs.map)); });

router.get('/coaches', (_req, res) => {
  const rows = db.prepare("SELECT * FROM staff WHERE status = 'Active' ORDER BY id").all() as any[];
  res.json(rows.map(r => ({ id: r.id, name: r.name, batch: r.batch, joined: r.joined, photo: r.photo ?? undefined, ...mapFide(r) })));
});

// GET /api/public/posts?limit=3
router.get('/posts', (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
  const rows = db.prepare('SELECT * FROM posts WHERE published = 1 AND published_at <= ? ORDER BY published_at DESC, id DESC LIMIT ?').all(todayISO(), limit) as any[];
  res.json(rows.map(r => { const { body: _b, ...rest } = RESOURCES.posts.map(r); return rest; }));
});
router.get('/posts/:slug', (req, res) => {
  const r = db.prepare('SELECT * FROM posts WHERE slug = ? AND published = 1 AND published_at <= ?').get(req.params.slug, todayISO());
  if (!r) throw new HttpError(404, 'Post not found');
  res.json(RESOURCES.posts.map(r));
});

// GET /api/public/events  – upcoming + recent tournaments with podium finishers
router.get('/events', (_req, res) => {
  const today = todayISO();
  const rows = db.prepare(`SELECT m.*, (SELECT COUNT(*) FROM match_students ms WHERE ms.match_id = m.id) AS players
    FROM matches m ORDER BY m.date DESC, m.start_time`).all() as any[];
  const podium = db.prepare(`SELECT s.name, r.rank, r.points FROM match_results r JOIN students s ON s.id = r.student_id
    WHERE r.match_id = ? AND r.rank IN ('1st','2nd','3rd','1','2','3') ORDER BY r.rank`);
  const events = rows.map(m => {
    const hasResults = !!db.prepare('SELECT 1 FROM match_results WHERE match_id = ?').get(m.id);
    const status = hasResults || m.date < today ? 'Completed' : m.date === today ? 'Ongoing' : 'Upcoming';
    return {
      id: m.id, name: m.name, type: m.type, venue: m.venue, date: m.date, startTime: m.start_time, endTime: m.end_time,
      players: m.players, status,
      podium: (podium.all(m.id) as any[]).map(p => ({ name: shortName(p.name), rank: p.rank, points: p.points })),
    };
  });
  res.json({
    upcoming: events.filter(e => e.status !== 'Completed').reverse(),
    past: events.filter(e => e.status === 'Completed'),
  });
});

// POST /api/public/enquiries  – contact / admission form
const enquiryLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false,
  message: { message: 'Too many messages from this device, please try again later' },
});
const enquirySchema = z.object({
  type: z.enum(['contact', 'admission']).default('contact'),
  name: z.string().trim().min(2, 'Please enter your name').max(100),
  email: z.union([z.literal(''), z.string().trim().email('Please enter a valid email')]).default(''),
  phone: z.string().trim().max(30).default(''),
  studentName: z.string().trim().max(100).default(''),
  studentAge: z.number().int().min(3).max(99).nullable().optional(),
  program: z.string().trim().max(100).default(''),
  message: z.string().trim().max(2000).default(''),
  website: z.string().optional(), // honeypot – real people leave it empty
}).refine(b => b.email || b.phone, { message: 'Please give an email or a phone number', path: ['email'] });

router.post('/enquiries', enquiryLimiter, (req, res) => {
  const b = parse(enquirySchema, req.body);
  if (b.website) return res.status(201).json({ ok: true }); // bot – pretend success
  if (b.type === 'admission' && !b.studentName) throw new HttpError(400, "studentName: Please enter the student's name");
  const r = db.prepare(`INSERT INTO enquiries (type, name, email, phone, student_name, student_age, program, message)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(b.type, b.name, b.email, b.phone, b.studentName, b.studentAge ?? null, b.program, b.message);
  logActivity(b.type === 'admission' ? `New admission enquiry from ${b.name}` : `New website message from ${b.name}`, 'primary');
  const e = mapEnquiry(db.prepare('SELECT * FROM enquiries WHERE id = ?').get(r.lastInsertRowid));
  res.status(201).json({ ok: true, id: e.id });
});

export default router;
