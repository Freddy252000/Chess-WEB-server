import fs from 'fs';
import { config } from './config';
import { openDatabase } from './sqlite';

fs.mkdirSync(config.uploadDir, { recursive: true });

export const db = openDatabase(config.dbPath);

export function migrate() {
  const hadBatches = !!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'batches'").get();
  db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    ref_id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin','staff','student')),
    name TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS students (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    dob TEXT,
    age INTEGER NOT NULL DEFAULT 12,
    level TEXT NOT NULL DEFAULT 'Beginner',
    batch TEXT NOT NULL DEFAULT 'Batch A',
    phone TEXT NOT NULL DEFAULT '',
    parent TEXT NOT NULL DEFAULT '',
    parent_phone TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    gender TEXT NOT NULL DEFAULT 'Male',
    joined TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Active',
    photo TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS staff (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    batch TEXT NOT NULL DEFAULT 'Batch A',
    status TEXT NOT NULL DEFAULT 'Active',
    joined TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    photo TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS attendance (
    student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    present INTEGER NOT NULL CHECK (present IN (0,1)),
    marked_by TEXT,
    PRIMARY KEY (student_id, date)
  );
  CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(date);

  CREATE TABLE IF NOT EXISTS assessments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    score INTEGER NOT NULL,
    tactics INTEGER, openings INTEGER, endgame INTEGER, analysis INTEGER, tournament INTEGER,
    comments TEXT,
    coach_id TEXT,
    coach_name TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_assessments_student ON assessments(student_id, date);

  CREATE TABLE IF NOT EXISTS matches (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    type TEXT NOT NULL,
    venue TEXT NOT NULL DEFAULT '',
    date TEXT NOT NULL,
    start_time TEXT NOT NULL DEFAULT '',
    end_time TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS match_students (
    match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    PRIMARY KEY (match_id, student_id)
  );
  CREATE TABLE IF NOT EXISTS match_staff (
    match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    staff_id TEXT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
    PRIMARY KEY (match_id, staff_id)
  );
  CREATE TABLE IF NOT EXISTS match_results (
    match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
    played INTEGER NOT NULL, wins INTEGER NOT NULL, draws INTEGER NOT NULL, losses INTEGER NOT NULL,
    points TEXT NOT NULL DEFAULT '', rank TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (match_id, student_id)
  );

  CREATE TABLE IF NOT EXISTS activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'default',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  /* ───────── public website (CMS) ───────── */
  CREATE TABLE IF NOT EXISTS site_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS programs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    level TEXT NOT NULL DEFAULT 'Beginner',
    age_group TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    schedule TEXT NOT NULL DEFAULT '',
    duration TEXT NOT NULL DEFAULT '',
    fee TEXT NOT NULL DEFAULT '',
    image TEXT,
    sort INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    category TEXT NOT NULL DEFAULT 'News',
    excerpt TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    cover TEXT,
    published INTEGER NOT NULL DEFAULT 1,
    published_at TEXT NOT NULL DEFAULT (date('now')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS testimonials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT '',
    text TEXT NOT NULL,
    rating INTEGER NOT NULL DEFAULT 5,
    photo TEXT,
    sort INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS gallery (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL DEFAULT '',
    image TEXT NOT NULL,
    sort INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS faqs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    sort INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS batches (
    name TEXT PRIMARY KEY COLLATE NOCASE,
    sort INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS enquiries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL DEFAULT 'contact' CHECK (type IN ('contact','admission')),
    name TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    student_name TEXT NOT NULL DEFAULT '',
    student_age INTEGER,
    program TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'New' CHECK (status IN ('New','Contacted','Enrolled','Closed')),
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_enquiries_status ON enquiries(status, created_at);
  `);

  // batches used to be fixed (A–D): start the managed list with them
  if (!hadBatches) for (const [i, l] of ['A', 'B', 'C', 'D'].entries()) db.prepare('INSERT OR IGNORE INTO batches (name, sort) VALUES (?, ?)').run(`Batch ${l}`, i + 1);

  // columns added after the first release – ALTER only when missing, so existing databases keep their data
  addColumn('users', 'password_enc', 'TEXT'); // readable copy for admins, see utils/passwords.ts
  for (const table of ['students', 'staff']) {
    addColumn(table, 'fide_id', 'TEXT');
    addColumn(table, 'rating_std', 'INTEGER');
    addColumn(table, 'rating_rpd', 'INTEGER');
    addColumn(table, 'rating_blz', 'INTEGER');
  }
}

function addColumn(table: string, column: string, type: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (!cols.some(c => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
}

export function logActivity(text: string, type: 'success' | 'primary' | 'default' = 'default') {
  db.prepare('INSERT INTO activity (text, type) VALUES (?, ?)').run(text, type);
}
