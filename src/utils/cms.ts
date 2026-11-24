import { z, ZodRawShape } from 'zod';
import { db } from '../db';
import { DEFAULT_SETTINGS, SETTING_KEYS } from '../seedCms';
import { sqlToISO } from './dates';

/**
 * Website content types managed from the admin panel.
 * Each resource = one table, a zod shape for create/update and a row → JSON mapper.
 */
export interface Resource {
  table: string;
  label: string;
  shape: ZodRawShape;
  /** camelCase field → column */
  columns: Record<string, string>;
  order: string;
  map: (r: any) => Record<string, unknown>;
}

const img = z.string().max(500).nullable().optional();
const flag = z.boolean().optional();
const sort = z.number().int().min(0).max(9999).optional();
const bool = (v: unknown) => !!Number(v);

export const RESOURCES: Record<string, Resource> = {
  programs: {
    table: 'programs', label: 'Program', order: 'sort, id',
    shape: {
      title: z.string().trim().min(1, 'Title is required').max(100),
      level: z.enum(['Beginner', 'Intermediate', 'Advanced', 'All levels']).optional(),
      ageGroup: z.string().trim().max(50).optional(),
      description: z.string().trim().max(2000).optional(),
      schedule: z.string().trim().max(200).optional(),
      duration: z.string().trim().max(50).optional(),
      fee: z.string().trim().max(50).optional(),
      image: img, sort, active: flag,
    },
    columns: { title: 'title', level: 'level', ageGroup: 'age_group', description: 'description', schedule: 'schedule', duration: 'duration', fee: 'fee', image: 'image', sort: 'sort', active: 'active' },
    map: r => ({
      id: r.id, title: r.title, level: r.level, ageGroup: r.age_group, description: r.description, schedule: r.schedule,
      duration: r.duration, fee: r.fee, image: r.image ?? undefined, sort: r.sort, active: bool(r.active),
    }),
  },
  posts: {
    table: 'posts', label: 'Post', order: 'published_at DESC, id DESC',
    shape: {
      title: z.string().trim().min(1, 'Title is required').max(150),
      slug: z.string().trim().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Slug may only use lowercase letters, numbers and dashes').max(120).optional(),
      category: z.string().trim().max(40).optional(),
      excerpt: z.string().trim().max(300).optional(),
      body: z.string().max(20000).optional(),
      cover: img,
      published: flag,
      publishedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional(),
    },
    columns: { title: 'title', slug: 'slug', category: 'category', excerpt: 'excerpt', body: 'body', cover: 'cover', published: 'published', publishedAt: 'published_at' },
    map: r => ({
      id: r.id, title: r.title, slug: r.slug, category: r.category, excerpt: r.excerpt, body: r.body,
      cover: r.cover ?? undefined, published: bool(r.published), publishedAt: r.published_at,
    }),
  },
  testimonials: {
    table: 'testimonials', label: 'Testimonial', order: 'sort, id',
    shape: {
      name: z.string().trim().min(1, 'Name is required').max(100),
      role: z.string().trim().max(100).optional(),
      text: z.string().trim().min(1, 'Text is required').max(1000),
      rating: z.number().int().min(1).max(5).optional(),
      photo: img, sort, active: flag,
    },
    columns: { name: 'name', role: 'role', text: 'text', rating: 'rating', photo: 'photo', sort: 'sort', active: 'active' },
    map: r => ({ id: r.id, name: r.name, role: r.role, text: r.text, rating: r.rating, photo: r.photo ?? undefined, sort: r.sort, active: bool(r.active) }),
  },
  gallery: {
    table: 'gallery', label: 'Photo', order: 'sort, id DESC',
    shape: {
      title: z.string().trim().max(150).optional(),
      image: z.string().min(1, 'Image is required').max(500),
      sort, active: flag,
    },
    columns: { title: 'title', image: 'image', sort: 'sort', active: 'active' },
    map: r => ({ id: r.id, title: r.title, image: r.image, sort: r.sort, active: bool(r.active) }),
  },
  faqs: {
    table: 'faqs', label: 'FAQ', order: 'sort, id',
    shape: {
      question: z.string().trim().min(1, 'Question is required').max(300),
      answer: z.string().trim().min(1, 'Answer is required').max(2000),
      sort, active: flag,
    },
    columns: { question: 'question', answer: 'answer', sort: 'sort', active: 'active' },
    map: r => ({ id: r.id, question: r.question, answer: r.answer, sort: r.sort, active: bool(r.active) }),
  },
};

export const slugify = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100) || 'post';

/** make a slug unique in the posts table */
export function uniqueSlug(base: string, exceptId?: number) {
  let slug = base, n = 2;
  while (db.prepare('SELECT 1 FROM posts WHERE slug = ? AND id != ?').get(slug, exceptId ?? -1)) slug = `${base}-${n++}`;
  return slug;
}

export function getSettings(): Record<string, string> {
  const rows = db.prepare('SELECT key, value FROM site_settings').all() as { key: string; value: string }[];
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows) if (SETTING_KEYS.includes(r.key)) out[r.key] = r.value;
  return out;
}

export const mapEnquiry = (r: any) => ({
  id: r.id, type: r.type, name: r.name, email: r.email, phone: r.phone, studentName: r.student_name,
  studentAge: r.student_age ?? undefined, program: r.program, message: r.message, status: r.status, notes: r.notes,
  createdAt: sqlToISO(r.created_at),
});
