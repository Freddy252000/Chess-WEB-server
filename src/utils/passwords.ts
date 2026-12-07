/**
 * Passwords are stored twice:
 *  - password_hash: bcrypt, used for signing in (one-way)
 *  - password_enc:  AES-256-GCM, so an admin can look the password up in "Logins & passwords"
 * The encryption key comes from PASSWORD_KEY (or JWT_SECRET when that isn't set).
 * Changing the key makes stored passwords unreadable (logins keep working) until they are reset.
 */
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { config } from '../config';
import { db } from '../db';

const key = crypto.createHash('sha256').update(process.env.PASSWORD_KEY || config.jwtSecret).digest();

export function sealPassword(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}

/** null when there is no stored copy or it was encrypted with another key */
export function unsealPassword(sealed?: string | null): string | null {
  if (!sealed) return null;
  try {
    const [v, iv, tag, data] = sealed.split(':');
    if (v !== 'v1') return null;
    const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}

/** values for the (password_hash, password_enc) columns */
export function passwordColumns(plain: string): [hash: string, enc: string] {
  return [bcrypt.hashSync(plain, 10), sealPassword(plain)];
}

export function setPassword(refId: string, plain: string): number {
  return db.prepare('UPDATE users SET password_hash = ?, password_enc = ? WHERE ref_id = ?').run(...passwordColumns(plain), refId).changes;
}

export function createLogin(refId: string, username: string, plain: string, role: 'admin' | 'staff' | 'student', name: string) {
  db.prepare('INSERT INTO users (ref_id, username, password_hash, password_enc, role, name) VALUES (?, ?, ?, ?, ?, ?)')
    .run(refId, username, ...passwordColumns(plain), role, name);
}

/** accounts created before password_enc existed: if they still use the demo password, store a readable copy */
export function backfillDemoPasswords() {
  const demo: Record<string, string> = { admin: 'admin123', staff: 'staff123', student: 'student123' };
  const rows = db.prepare('SELECT ref_id, role, password_hash FROM users WHERE password_enc IS NULL').all() as any[];
  for (const r of rows) {
    const p = demo[r.role];
    if (p && bcrypt.compareSync(p, r.password_hash)) db.prepare('UPDATE users SET password_enc = ? WHERE ref_id = ?').run(sealPassword(p), r.ref_id);
  }
}
