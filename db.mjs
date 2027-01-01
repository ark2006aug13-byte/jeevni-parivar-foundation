import { DatabaseSync } from 'node:sqlite';
import { randomUUID, randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  closePgPool,
  ensurePgSchema,
  isPgConfigured,
  pgAll,
  pgExec,
  pgGet,
  pgRun,
  pgTrans
} from './src/db/postgres.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
export const isPg = () => isPgConfigured();

export const DB_PATH = resolve(process.env.JPF_DB_PATH || resolve(ROOT, 'data', 'jpf.sqlite'));
export const UPLOAD_DIR = resolve(process.env.JPF_UPLOAD_DIR || resolve(dirname(DB_PATH), 'uploads'));

export let db = null;
if (!isPg()) {
  mkdirSync(dirname(DB_PATH), { recursive: true });
  mkdirSync(UPLOAD_DIR, { recursive: true });
  db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
}

const ts = "TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))";
const base = `id TEXT PRIMARY KEY, created_at ${ts}, updated_at ${ts}`;
const pub = 'published INTEGER NOT NULL DEFAULT 0 CHECK(published IN (0,1))';

export const roles = ['admin', 'editor', 'reviewer', 'coordinator', 'finance', 'analyst'];

export const contentEntities = [
  'programs',
  'projects',
  'events',
  'media',
  'stories',
  'metrics',
  'documents',
  'team',
  'policies'
];

export const ngoEntities = ['rescue_cases', 'campaigns'];
export const publicEntities = [...contentEntities, ...ngoEntities];
export const operationsEntities = ['applications', 'enquiries', 'registrations'];

export const fields = {
  programs: ['slug', 'title', 'summary', 'body', 'image_url', 'published'],
  projects: ['slug', 'title', 'summary', 'body', 'program_id', 'image_url', 'location', 'date', 'status', 'published'],
  events: [
    'title',
    'summary',
    'body',
    'program_id',
    'image_url',
    'location',
    'date',
    'capacity',
    'status',
    'published',
    'start_at',
    'end_at',
    'registration_until',
    'image_alt',
    'image_consent_confirmed'
  ],
  media: ['title', 'url', 'type', 'program_id', 'alt', 'consent_confirmed', 'published'],
  stories: ['title', 'summary', 'body', 'image_url', 'consent_confirmed', 'published'],
  metrics: ['label', 'value', 'unit', 'period', 'source', 'published'],
  documents: ['title', 'url', 'description', 'published'],
  team: ['name', 'role', 'bio', 'image_url', 'consent_confirmed', 'published'],
  policies: ['slug', 'title', 'body', 'published'],
  rescue_cases: [
    'case_code',
    'title',
    'species',
    'location',
    'urgency',
    'status',
    'reported_by',
    'reporter_phone',
    'assigned_to',
    'public_area',
    'public_summary',
    'summary',
    'notes',
    'image_url',
    'consent_confirmed',
    'published',
    'resolved_at'
  ],
  campaigns: [
    'slug',
    'title',
    'summary',
    'body',
    'program_id',
    'image_url',
    'goal_amount',
    'raised_amount',
    'start_date',
    'end_date',
    'status',
    'published'
  ],
  applications: ['role', 'name', 'email', 'phone', 'program_id', 'message', 'consent', 'status', 'notes', 'assigned_to', 'follow_up_at'],
  enquiries: ['name', 'email', 'phone', 'type', 'message', 'consent', 'status', 'notes', 'assigned_to', 'follow_up_at', 'priority', 'tag'],
  registrations: ['event_id', 'name', 'email', 'phone', 'consent', 'status', 'notes'],
  donations: [
    'name',
    'email',
    'amount',
    'currency',
    'status',
    'reference',
    'notes',
    'campaign_id',
    'receipt_number',
    'fy_year',
    'payment_mode',
    'donor_pan',
    'donor_address'
  ],
  users: ['name', 'email', 'password_hash', 'role', 'active'],
  audit: []
};

const WRITABLE_COLUMNS = {
  ...Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, new Set(v)])),
  settings: new Set([
    'name',
    'tagline',
    'mission',
    'vision',
    'email',
    'phone',
    'address',
    'instagramUrl',
    'instagramReelUrl',
    'logo_url',
    'hero_image',
    'hero_alt',
    'donationsEnabled'
  ]),
  uploads: new Set(['filename', 'mime', 'size', 'uploader_id']),
  notification_outbox: new Set([
    'kind',
    'entity',
    'entity_id',
    'status',
    'attempts',
    'payload',
    'last_error',
    'next_attempt_at',
    'claimed_at',
    'sent_at'
  ])
};

const SOFT_DELETE_TABLES = new Set([
  ...contentEntities,
  ...ngoEntities,
  ...operationsEntities,
  'donations',
  'users'
]);

const TABLES_WITH_UPDATED_AT = new Set([
  'settings',
  'users',
  ...contentEntities,
  ...ngoEntities,
  ...operationsEntities,
  'donations',
  'audit',
  'notification_outbox'
]);

const QUERYABLE_COLUMNS = Object.fromEntries(
  Object.keys(WRITABLE_COLUMNS).map((table) => {
    const cols = new Set(WRITABLE_COLUMNS[table]);
    if (table !== 'sessions' && table !== 'submission_keys') cols.add('id');
    if (table !== 'settings') cols.add('created_at');
    if (TABLES_WITH_UPDATED_AT.has(table)) cols.add('updated_at');
    if (SOFT_DELETE_TABLES.has(table)) cols.add('deleted_at');
    return [table, cols];
  })
);

const FTS_CONFIG = {
  programs: { title: 'title', body: "summary || ' ' || body", cols: ['title', 'summary', 'body'] },
  projects: { title: 'title', body: "summary || ' ' || body || ' ' || location", cols: ['title', 'summary', 'body', 'location'] },
  events: { title: 'title', body: "summary || ' ' || body || ' ' || location", cols: ['title', 'summary', 'body', 'location'] },
  media: { title: 'title', body: 'alt', cols: ['title', 'alt'] },
  stories: { title: 'title', body: "summary || ' ' || body", cols: ['title', 'summary', 'body'] },
  metrics: { title: 'label', body: "unit || ' ' || period || ' ' || source", cols: ['label', 'unit', 'period', 'source'] },
  documents: { title: 'title', body: 'description', cols: ['title', 'description'] },
  team: { title: 'name', body: "role || ' ' || bio", cols: ['name', 'role', 'bio'] },
  policies: { title: 'title', body: 'body', cols: ['title', 'body'] },
  rescue_cases: {
    title: 'title',
    body: "case_code || ' ' || species || ' ' || location || ' ' || summary",
    cols: ['title', 'case_code', 'species', 'location', 'summary']
  },
  campaigns: { title: 'title', body: "summary || ' ' || body", cols: ['title', 'summary', 'body'] }
};

const SEARCHABLE_TEXT_COLUMNS = {
  applications: ['name', 'email', 'role', 'message', 'notes'],
  enquiries: ['name', 'email', 'type', 'message', 'notes', 'tag'],
  registrations: ['name', 'email', 'phone', 'notes'],
  donations: ['name', 'email', 'reference', 'receipt_number', 'notes'],
  users: ['name', 'email', 'role']
};

const ALLOWED_TABLES = new Set([...Object.keys(WRITABLE_COLUMNS), 'sessions', 'submission_keys']);

function assertTable(table) {
  if (typeof table !== 'string' || !ALLOWED_TABLES.has(table)) {
    throw new Error(`Invalid table: ${String(table)}`);
  }
}

function assertWritableColumns(table, keys) {
  const allowed = WRITABLE_COLUMNS[table];
  if (!allowed) {
    throw new Error(`Table does not support writes via helper: ${table}`);
  }
  for (const key of keys) {
    if (!allowed.has(key)) {
      throw new Error(`Invalid column "${key}" for table "${table}"`);
    }
  }
}

function assertQueryableColumn(table, column) {
  const allowed = QUERYABLE_COLUMNS[table];
  if (!allowed || !allowed.has(column)) {
    throw new Error(`Invalid query column "${column}" for table "${table}"`);
  }
}

function addColumnIfMissing(database, table, column, definition) {
  const cols = new Set(database.prepare(`PRAGMA table_info(${table})`).all().map((row) => row.name));
  if (!cols.has(column)) {
    database.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function runInTransaction(database, fn) {
  database.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    database.exec('COMMIT');
    return result;
  } catch (err) {
    database.exec('ROLLBACK');
    throw err;
  }
}

// ============================================================================
// Unified Query Primitives (SQLite sync-backed OR Postgres pool-backed)
// ============================================================================

export async function qGet(sql, ...params) {
  if (isPg()) return pgGet(sql, params);
  return db.prepare(sql).get(...params);
}

export async function qAll(sql, ...params) {
  if (isPg()) return pgAll(sql, params);
  return db.prepare(sql).all(...params);
}

export async function qRun(sql, ...params) {
  if (isPg()) return pgRun(sql, params);
  const res = db.prepare(sql).run(...params);
  return { changes: Number(res.changes || 0) };
}

export async function qExec(sql) {
  if (isPg()) return pgExec(sql);
  db.exec(sql);
}

let sqliteTxDepth = 0;
let sqliteTxQueue = Promise.resolve();

export async function trans(fn) {
  if (isPg()) {
    return pgTrans(fn);
  }
  if (sqliteTxDepth > 0) {
    return fn();
  }
  let release;
  const gate = new Promise((res) => {
    release = res;
  });
  const prev = sqliteTxQueue;
  sqliteTxQueue = prev.then(() => gate);
  await prev;

  sqliteTxDepth++;
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = await fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback errors if connection already closed.
    }
    throw err;
  } finally {
    sqliteTxDepth--;
    release();
  }
}

export function monthExpr(col = 'created_at') {
  return isPg()
    ? `to_char(((${col})::timestamptz AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM')`
    : `strftime('%Y-%m', ${col}, '+330 minutes')`;
}

export function todayIstExpr() {
  return isPg()
    ? "to_char((now() AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM-DD')"
    : "date('now','+5 hours','+30 minutes')";
}

// ============================================================================
// SQLite Schema Migrations (v1–v9)
// ============================================================================

function migrateV1(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS settings(
      id TEXT PRIMARY KEY CHECK(id='main'),
      name TEXT NOT NULL,
      tagline TEXT NOT NULL DEFAULT '',
      mission TEXT NOT NULL DEFAULT '',
      vision TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      instagramUrl TEXT NOT NULL DEFAULT '',
      instagramReelUrl TEXT NOT NULL DEFAULT '',
      logo_url TEXT NOT NULL DEFAULT '',
      hero_image TEXT NOT NULL DEFAULT '',
      hero_alt TEXT NOT NULL DEFAULT '',
      donationsEnabled INTEGER NOT NULL DEFAULT 0 CHECK(donationsEnabled=0),
      updated_at ${ts}
    );
    CREATE TABLE IF NOT EXISTS users(
      ${base},
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin','editor','reviewer','coordinator','finance','analyst')),
      active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
    );
    CREATE TABLE IF NOT EXISTS sessions(
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS programs(
      ${base},
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      ${pub}
    );
    CREATE TABLE IF NOT EXISTS projects(
      ${base},
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      program_id TEXT REFERENCES programs(id) ON DELETE RESTRICT,
      image_url TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'planned' CHECK(status IN ('planned','ongoing','completed','archived')),
      ${pub}
    );
    CREATE TABLE IF NOT EXISTS events(
      ${base},
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      program_id TEXT REFERENCES programs(id) ON DELETE RESTRICT,
      image_url TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL DEFAULT '',
      capacity INTEGER NOT NULL DEFAULT 0 CHECK(capacity>=0),
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed','cancelled','completed')),
      ${pub}
    );
    CREATE TABLE IF NOT EXISTS media(
      ${base},
      title TEXT NOT NULL,
      url TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL DEFAULT 'image' CHECK(type IN ('image','video')),
      program_id TEXT REFERENCES programs(id) ON DELETE SET NULL,
      alt TEXT NOT NULL DEFAULT '',
      consent_confirmed INTEGER NOT NULL DEFAULT 0 CHECK(consent_confirmed IN (0,1)),
      ${pub}
    );
    CREATE TABLE IF NOT EXISTS stories(
      ${base},
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      consent_confirmed INTEGER NOT NULL DEFAULT 0 CHECK(consent_confirmed IN (0,1)),
      ${pub}
    );
    CREATE TABLE IF NOT EXISTS metrics(
      ${base},
      label TEXT NOT NULL,
      value REAL NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT '',
      period TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT '',
      ${pub}
    );
    CREATE TABLE IF NOT EXISTS documents(
      ${base},
      title TEXT NOT NULL,
      url TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      ${pub}
    );
    CREATE TABLE IF NOT EXISTS team(
      ${base},
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      consent_confirmed INTEGER NOT NULL DEFAULT 0 CHECK(consent_confirmed IN (0,1)),
      ${pub}
    );
    CREATE TABLE IF NOT EXISTS policies(
      ${base},
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      ${pub}
    );
    CREATE TABLE IF NOT EXISTS applications(
      ${base},
      role TEXT NOT NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      program_id TEXT REFERENCES programs(id) ON DELETE SET NULL,
      message TEXT NOT NULL DEFAULT '',
      consent INTEGER NOT NULL CHECK(consent=1),
      consent_version TEXT NOT NULL DEFAULT 'local-v1',
      status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','pending','reviewing','reviewed','shortlisted','accepted','rejected','declined','completed','archived')),
      notes TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS enquiries(
      ${base},
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL,
      message TEXT NOT NULL,
      consent INTEGER NOT NULL CHECK(consent=1),
      consent_version TEXT NOT NULL DEFAULT 'local-v1',
      status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','pending','reviewing','in_progress','reviewed','resolved','closed','archived')),
      notes TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS registrations(
      ${base},
      event_id TEXT NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
      name TEXT NOT NULL,
      email TEXT NOT NULL COLLATE NOCASE,
      phone TEXT NOT NULL DEFAULT '',
      consent INTEGER NOT NULL CHECK(consent=1),
      consent_version TEXT NOT NULL DEFAULT 'local-v1',
      status TEXT NOT NULL DEFAULT 'registered' CHECK(status IN ('registered','pending','confirmed','cancelled','completed','attended','waitlisted')),
      notes TEXT NOT NULL DEFAULT '',
      UNIQUE(event_id, email)
    );
    CREATE TABLE IF NOT EXISTS donations(
      ${base},
      name TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      amount INTEGER NOT NULL CHECK(amount>0),
      currency TEXT NOT NULL DEFAULT 'INR' CHECK(currency='INR'),
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','verified','completed','refunded','failed','cancelled')),
      reference TEXT NOT NULL UNIQUE,
      notes TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS audit(
      ${base},
      actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      entity TEXT NOT NULL,
      entity_id TEXT,
      details TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS uploads(
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      mime TEXT NOT NULL,
      size INTEGER NOT NULL,
      created_at ${ts},
      uploader_id TEXT REFERENCES users(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS submission_keys(
      scope TEXT NOT NULL,
      key_hash TEXT NOT NULL,
      record_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      PRIMARY KEY(scope, key_hash)
    );
    CREATE TABLE IF NOT EXISTS notification_outbox(
      ${base},
      kind TEXT NOT NULL,
      entity TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending_configuration',
      attempts INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_projects_program ON projects(program_id);
    CREATE INDEX IF NOT EXISTS idx_events_program ON events(program_id);
    CREATE INDEX IF NOT EXISTS idx_media_program ON media(program_id);
    CREATE INDEX IF NOT EXISTS idx_registrations_event ON registrations(event_id, status);
    CREATE INDEX IF NOT EXISTS idx_applications_status ON applications(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_enquiries_status ON enquiries(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit(created_at);
    CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
  `);

  for (const col of ['logo_url', 'hero_image', 'hero_alt', 'instagramReelUrl']) {
    addColumnIfMissing(database, 'settings', col, "TEXT NOT NULL DEFAULT ''");
  }

  database.exec('PRAGMA user_version = 1;');
}

function migrateV2(database) {
  for (const entity of contentEntities) {
    database.exec(`CREATE INDEX IF NOT EXISTS idx_${entity}_published_created ON ${entity}(published, created_at);`);
  }

  database.exec(`
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_submission_keys_expiry ON submission_keys(expires_at);
    CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit(entity, entity_id);
    CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit(actor_id);

    CREATE TRIGGER IF NOT EXISTS audit_no_update
    BEFORE UPDATE ON audit
    BEGIN
      SELECT RAISE(ABORT, 'Audit log is append-only');
    END;

    CREATE TRIGGER IF NOT EXISTS audit_no_delete
    BEFORE DELETE ON audit
    BEGIN
      SELECT RAISE(ABORT, 'Audit log is append-only');
    END;

    PRAGMA user_version = 2;
  `);
}

function migrateV3(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS rescue_cases(
      ${base},
      deleted_at TEXT DEFAULT NULL,
      case_code TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      species TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      urgency TEXT NOT NULL DEFAULT 'medium' CHECK(urgency IN ('low','medium','high','critical')),
      status TEXT NOT NULL DEFAULT 'reported' CHECK(status IN ('reported','triaged','in_care','rescued','rehabilitated','released','closed','archived')),
      reported_by TEXT NOT NULL DEFAULT '',
      reporter_phone TEXT NOT NULL DEFAULT '',
      assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
      summary TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      consent_confirmed INTEGER NOT NULL DEFAULT 0 CHECK(consent_confirmed IN (0,1)),
      ${pub},
      resolved_at TEXT DEFAULT NULL
    );

    CREATE TABLE IF NOT EXISTS campaigns(
      ${base},
      deleted_at TEXT DEFAULT NULL,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      program_id TEXT REFERENCES programs(id) ON DELETE SET NULL,
      image_url TEXT NOT NULL DEFAULT '',
      goal_amount INTEGER NOT NULL DEFAULT 0 CHECK(goal_amount>=0),
      raised_amount INTEGER NOT NULL DEFAULT 0 CHECK(raised_amount>=0),
      start_date TEXT NOT NULL DEFAULT '',
      end_date TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','paused','completed','archived')),
      ${pub}
    );
  `);

  addColumnIfMissing(database, 'donations', 'campaign_id', 'TEXT REFERENCES campaigns(id) ON DELETE SET NULL');
  addColumnIfMissing(database, 'donations', 'receipt_number', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(database, 'donations', 'fy_year', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(database, 'donations', 'payment_mode', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(database, 'donations', 'donor_pan', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(database, 'donations', 'donor_address', "TEXT NOT NULL DEFAULT ''");

  addColumnIfMissing(database, 'notification_outbox', 'payload', "TEXT NOT NULL DEFAULT '{}'");
  addColumnIfMissing(database, 'notification_outbox', 'last_error', "TEXT NOT NULL DEFAULT ''");
  addColumnIfMissing(database, 'notification_outbox', 'next_attempt_at', 'TEXT DEFAULT NULL');
  addColumnIfMissing(database, 'notification_outbox', 'sent_at', 'TEXT DEFAULT NULL');

  for (const table of SOFT_DELETE_TABLES) {
    addColumnIfMissing(database, table, 'deleted_at', 'TEXT DEFAULT NULL');
  }

  database.exec(`
    CREATE INDEX IF NOT EXISTS idx_donations_status ON donations(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_donations_receipt ON donations(receipt_number);
    CREATE INDEX IF NOT EXISTS idx_notification_outbox_status ON notification_outbox(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_rescue_cases_status ON rescue_cases(status, urgency, created_at);
    CREATE INDEX IF NOT EXISTS idx_campaigns_status ON campaigns(status, published);

    CREATE VIRTUAL TABLE IF NOT EXISTS search_index USING fts5(
      entity UNINDEXED,
      record_id UNINDEXED,
      title,
      body,
      tokenize = 'unicode61'
    );
  `);

  database.exec('DELETE FROM search_index;');
  for (const [entity, cfg] of Object.entries(FTS_CONFIG)) {
    database.exec(`
      INSERT INTO search_index(entity, record_id, title, body)
      SELECT '${entity}', id, ${cfg.title}, ${cfg.body}
      FROM ${entity}
      WHERE deleted_at IS NULL;

      CREATE TRIGGER IF NOT EXISTS fts_${entity}_ai AFTER INSERT ON ${entity}
      WHEN NEW.deleted_at IS NULL
      BEGIN
        INSERT INTO search_index(entity, record_id, title, body)
        VALUES ('${entity}', NEW.id, ${cfg.title.replace(/\b([a-z_]+)\b/g, 'NEW.$1')}, ${cfg.body.replace(/\b([a-z_]+)\b/g, 'NEW.$1')});
      END;

      CREATE TRIGGER IF NOT EXISTS fts_${entity}_au AFTER UPDATE ON ${entity}
      BEGIN
        DELETE FROM search_index WHERE entity = '${entity}' AND record_id = OLD.id;
        INSERT INTO search_index(entity, record_id, title, body)
        SELECT '${entity}', NEW.id, ${cfg.title.replace(/\b([a-z_]+)\b/g, 'NEW.$1')}, ${cfg.body.replace(/\b([a-z_]+)\b/g, 'NEW.$1')}
        WHERE NEW.deleted_at IS NULL;
      END;

      CREATE TRIGGER IF NOT EXISTS fts_${entity}_ad AFTER DELETE ON ${entity}
      BEGIN
        DELETE FROM search_index WHERE entity = '${entity}' AND record_id = OLD.id;
      END;
    `);
  }

  database.exec('PRAGMA user_version = 3;');
}

function migrateV5(database) {
  for (const table of ['applications', 'enquiries']) {
    addColumnIfMissing(database, table, 'assigned_to', 'TEXT REFERENCES users(id) ON DELETE SET NULL');
    addColumnIfMissing(
      database,
      table,
      'follow_up_at',
      "TEXT DEFAULT NULL CHECK(follow_up_at IS NULL OR (length(follow_up_at)=10 AND date(follow_up_at,'+0 days') IS follow_up_at))"
    );
    database.exec(`
      CREATE INDEX IF NOT EXISTS idx_${table}_assignment ON ${table}(assigned_to,status) WHERE deleted_at IS NULL;
      CREATE INDEX IF NOT EXISTS idx_${table}_follow_up ON ${table}(follow_up_at,status) WHERE deleted_at IS NULL;
    `);
  }
  addColumnIfMissing(database, 'notification_outbox', 'claimed_at', 'TEXT DEFAULT NULL');
  addColumnIfMissing(database, 'rescue_cases', 'first_acknowledged_at', 'TEXT DEFAULT NULL');
  database.exec(`
    CREATE INDEX IF NOT EXISTS idx_notification_outbox_due ON notification_outbox(status,next_attempt_at,created_at);
    CREATE TRIGGER IF NOT EXISTS rescue_first_acknowledgement
    AFTER UPDATE OF status ON rescue_cases
    WHEN OLD.status='reported' AND NEW.status<>'reported'
      AND NEW.first_acknowledged_at IS NULL AND NEW.deleted_at IS NULL
    BEGIN
      UPDATE rescue_cases SET first_acknowledged_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=NEW.id;
    END;
    PRAGMA user_version = 5;
  `);
}

function seedDefaultsSqlite(database) {
  const existingSettingsCols = new Set(database.prepare('PRAGMA table_info(settings)').all().map((row) => row.name));
  if (!existingSettingsCols.has('instagramReelUrl')) {
    database.exec("ALTER TABLE settings ADD COLUMN instagramReelUrl TEXT NOT NULL DEFAULT ''");
  }
  if (!existingSettingsCols.has('hero_alt')) {
    database.exec("ALTER TABLE settings ADD COLUMN hero_alt TEXT NOT NULL DEFAULT ''");
  }
  const instagramProfile = 'https://www.instagram.com/jeevniparivarfoundation/reels/';
  const instagramReel = 'https://www.instagram.com/reel/DeZTzViyuI8/';

  database
    .prepare("INSERT OR IGNORE INTO settings(id,name,tagline,instagramUrl,instagramReelUrl) VALUES('main',?,?,?,?)")
    .run('Jeevni Parivar Foundation', 'Jaha Jeevan, Wahan Jeevni.', instagramProfile, instagramReel);

  if (!existingSettingsCols.has('instagramReelUrl')) {
    database
      .prepare("UPDATE settings SET instagramUrl=CASE WHEN instagramUrl='' THEN ? ELSE instagramUrl END,instagramReelUrl=? WHERE id='main'")
      .run(instagramProfile, instagramReel);
  }

  if (database.prepare('SELECT COUNT(*) AS n FROM programs').get().n === 0) {
    const stmt = database.prepare('INSERT INTO programs(id,slug,title,summary,body,published) VALUES(?,?,?,?,?,1)');
    for (const [slug, title, summary] of [
      ['animal-welfare', 'Animal Welfare', 'Care and compassion for animals.'],
      ['women-empowerment', 'Women Empowerment', 'Dignity and opportunities for women.'],
      ['skill-development', 'Skill Development', 'Practical learning and growth.'],
      ['sports-development', 'Sports Development', 'Participation, fitness and teamwork.'],
      ['environment-cleanliness', 'Environment & Cleanliness', 'Plantation, environmental protection and cleaner surroundings.']
    ]) {
      stmt.run(randomUUID(), slug, title, summary, 'Approved activity details will be added when available.');
    }
  }
}

async function seedDefaultsPg() {
  const instagramProfile = 'https://www.instagram.com/jeevniparivarfoundation/reels/';
  const instagramReel = 'https://www.instagram.com/reel/DeZTzViyuI8/';
  await qRun(
    "INSERT INTO settings(id,name,tagline,instagramUrl,instagramReelUrl) VALUES('main',?,?,?,?) ON CONFLICT (id) DO NOTHING",
    'Jeevni Parivar Foundation',
    'Jaha Jeevan, Wahan Jeevni.',
    instagramProfile,
    instagramReel
  );
  const countRow = await qGet('SELECT COUNT(*) AS n FROM programs');
  if ((countRow?.n || 0) === 0) {
    for (const [slug, title, summary] of [
      ['animal-welfare', 'Animal Welfare', 'Care and compassion for animals.'],
      ['women-empowerment', 'Women Empowerment', 'Dignity and opportunities for women.'],
      ['skill-development', 'Skill Development', 'Practical learning and growth.'],
      ['sports-development', 'Sports Development', 'Participation, fitness and teamwork.'],
      ['environment-cleanliness', 'Environment & Cleanliness', 'Plantation, environmental protection and cleaner surroundings.']
    ]) {
      await qRun(
        'INSERT INTO programs(id,slug,title,summary,body,published) VALUES(?,?,?,?,?,1) ON CONFLICT (slug) DO NOTHING',
        randomUUID(),
        slug,
        title,
        summary,
        'Approved activity details will be added when available.'
      );
    }
  }
}

export function init(database = db) {
  if (isPg() || !database) return 9;
  const version = database.prepare('PRAGMA user_version').get().user_version;

  if (version < 1) runInTransaction(database, () => migrateV1(database));
  if (version < 2) runInTransaction(database, () => migrateV2(database));
  if (version < 3) runInTransaction(database, () => migrateV3(database));
  if (version < 4) {
    runInTransaction(database, () => {
      addColumnIfMissing(database, 'rescue_cases', 'public_area', "TEXT NOT NULL DEFAULT ''");
      addColumnIfMissing(database, 'rescue_cases', 'public_summary', "TEXT NOT NULL DEFAULT ''");
      database.exec(`
        UPDATE rescue_cases SET published=0, consent_confirmed=0
          WHERE published=1 OR consent_confirmed=1;
        CREATE TABLE IF NOT EXISTS rescue_tracking(
          case_id TEXT PRIMARY KEY REFERENCES rescue_cases(id) ON DELETE CASCADE,
          token_hash TEXT NOT NULL UNIQUE
        );
        CREATE INDEX IF NOT EXISTS idx_rescue_assignment ON rescue_cases(assigned_to,status);
        PRAGMA user_version = 4;
      `);
    });
  }
  if (version < 5) runInTransaction(database, () => migrateV5(database));
  if (version < 6) {
    runInTransaction(database, () => {
      for (const key of ['start_at', 'end_at', 'registration_until']) {
        addColumnIfMissing(database, 'events', key, 'TEXT DEFAULT NULL');
      }
      addColumnIfMissing(database, 'events', 'image_alt', "TEXT NOT NULL DEFAULT ''");
      addColumnIfMissing(database, 'events', 'image_consent_confirmed', 'INTEGER NOT NULL DEFAULT 0 CHECK(image_consent_confirmed IN (0,1))');
      database.exec(`CREATE TABLE IF NOT EXISTS featured_event (
        id TEXT PRIMARY KEY CHECK(id='main'), event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
        enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
        cta_enabled INTEGER NOT NULL DEFAULT 1 CHECK(cta_enabled IN (0,1)),
        cta_mode TEXT NOT NULL DEFAULT 'details' CHECK(cta_mode IN ('details','register'))
      );
      INSERT OR IGNORE INTO featured_event(id) VALUES('main');
      CREATE TABLE IF NOT EXISTS owner_account (
        id TEXT PRIMARY KEY CHECK(id='main'), user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT
      );
      CREATE TRIGGER IF NOT EXISTS owner_protect_update BEFORE UPDATE ON users
        WHEN OLD.id=(SELECT user_id FROM owner_account WHERE id='main') AND
        (NEW.role<>'admin' OR NEW.active<>1 OR NEW.deleted_at IS NOT NULL OR NEW.id<>OLD.id OR NEW.email<>OLD.email)
        BEGIN SELECT RAISE(ABORT,'CHECK constraint: protected owner account'); END;
      CREATE TRIGGER IF NOT EXISTS owner_protect_delete BEFORE DELETE ON users
        WHEN OLD.id=(SELECT user_id FROM owner_account WHERE id='main')
        BEGIN SELECT RAISE(ABORT,'CHECK constraint: protected owner account'); END;
      PRAGMA user_version=6;`);
    });
  }
  if (version < 7) {
    runInTransaction(database, () => {
      database.exec(`CREATE TABLE IF NOT EXISTS homepage_revisions (
        id TEXT PRIMARY KEY, content_json TEXT NOT NULL CHECK(json_valid(content_json)),
        created_at ${ts}
      );
      CREATE TABLE IF NOT EXISTS homepage_state (
        id TEXT PRIMARY KEY CHECK(id='main'),
        draft_json TEXT CHECK(draft_json IS NULL OR json_valid(draft_json)),
        published_revision_id TEXT REFERENCES homepage_revisions(id) ON DELETE RESTRICT
      );
      INSERT OR IGNORE INTO homepage_state(id) VALUES('main');
      CREATE TRIGGER IF NOT EXISTS homepage_revisions_no_update BEFORE UPDATE ON homepage_revisions
        BEGIN SELECT RAISE(ABORT,'Homepage revisions are immutable'); END;
      CREATE TRIGGER IF NOT EXISTS homepage_revisions_no_delete BEFORE DELETE ON homepage_revisions
        BEGIN SELECT RAISE(ABORT,'Homepage revisions are immutable'); END;
      PRAGMA user_version=7;`);
    });
  }
  if (version < 8) {
    runInTransaction(database, () => {
      addColumnIfMissing(database, 'enquiries', 'priority', "TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('low','normal','high','urgent'))");
      addColumnIfMissing(database, 'enquiries', 'tag', "TEXT NOT NULL DEFAULT ''");
      database.exec(`CREATE TABLE IF NOT EXISTS project_tracking (
        project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE RESTRICT,
        progress INTEGER CHECK(progress IS NULL OR (typeof(progress)='integer' AND progress BETWEEN 0 AND 100)),
        deadline TEXT, assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL, updated_at ${ts}
      );
      CREATE TABLE IF NOT EXISTS project_milestones (
        id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
        title TEXT NOT NULL, due_date TEXT, completed INTEGER NOT NULL DEFAULT 0 CHECK(completed IN (0,1)),
        created_at ${ts}, updated_at ${ts}
      );
      CREATE INDEX IF NOT EXISTS idx_project_milestones_project ON project_milestones(project_id);
      CREATE TABLE IF NOT EXISTS volunteer_profiles (
        id TEXT PRIMARY KEY, application_id TEXT NOT NULL UNIQUE REFERENCES applications(id) ON DELETE RESTRICT,
        status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive')), notes TEXT NOT NULL DEFAULT '',
        created_at ${ts}, updated_at ${ts}
      );
      CREATE TABLE IF NOT EXISTS volunteer_attendance (
        id TEXT PRIMARY KEY, volunteer_id TEXT NOT NULL REFERENCES volunteer_profiles(id) ON DELETE RESTRICT,
        activity_date TEXT NOT NULL, activity TEXT NOT NULL COLLATE NOCASE,
        status TEXT NOT NULL CHECK(status IN ('present','absent','excused')), notes TEXT NOT NULL DEFAULT '',
        created_at ${ts}, updated_at ${ts}, UNIQUE(volunteer_id,activity_date,activity)
      );
      CREATE TABLE IF NOT EXISTS enquiry_history (
        id TEXT PRIMARY KEY, enquiry_id TEXT NOT NULL REFERENCES enquiries(id) ON DELETE RESTRICT,
        actor_id TEXT REFERENCES users(id) ON DELETE SET NULL, changes_json TEXT NOT NULL CHECK(json_valid(changes_json)), created_at ${ts}
      );
      CREATE INDEX IF NOT EXISTS idx_enquiry_history_record ON enquiry_history(enquiry_id,created_at);
      PRAGMA user_version=8;`);
    });
  }
  if (version < 9) {
    runInTransaction(database, () => {
      database.exec(`
        CREATE TABLE IF NOT EXISTS staff_access (
          user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          approved_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS staff_invitations (
          email TEXT PRIMARY KEY COLLATE NOCASE,
          name TEXT NOT NULL,
          role TEXT NOT NULL CHECK(role IN ('editor','reviewer','coordinator','finance','analyst')),
          token_hash TEXT NOT NULL UNIQUE,
          expires_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS operations_report_snapshots (
          id TEXT PRIMARY KEY, saved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
          snapshot_json TEXT NOT NULL CHECK(json_valid(snapshot_json)), created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_operations_report_saved ON operations_report_snapshots(created_at DESC,id DESC);
        CREATE TABLE IF NOT EXISTS assistant_tasks (
          id TEXT PRIMARY KEY, created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          intent TEXT NOT NULL, agent_ids_json TEXT NOT NULL CHECK(json_valid(agent_ids_json)),
          status TEXT NOT NULL CHECK(status IN ('completed','pending','approved','dismissed')),
          created_at INTEGER NOT NULL, expires_at INTEGER, resolved_at INTEGER,
          summary_json TEXT CHECK(summary_json IS NULL OR json_valid(summary_json))
        );
        CREATE INDEX IF NOT EXISTS idx_assistant_tasks_creator ON assistant_tasks(created_by,created_at DESC,id DESC);
        CREATE INDEX IF NOT EXISTS idx_assistant_tasks_created ON assistant_tasks(created_at);
        PRAGMA user_version=9;
      `);
    });
  }

  seedDefaultsSqlite(database);
  return database.prepare('PRAGMA user_version').get().user_version;
}

let cachedOwnerId = null;
let readyPromise = null;

if (!isPg()) {
  init(db);
  cachedOwnerId = db.prepare("SELECT user_id FROM owner_account WHERE id='main'").get()?.user_id || null;
}

export async function ensureReady() {
  if (!readyPromise) {
    readyPromise = (async () => {
      if (isPg()) {
        await ensurePgSchema();
        await seedDefaultsPg();
      }
      await ownerId();
    })();
  }
  return readyPromise;
}

export async function closeDb() {
  if (isPg()) {
    await closePgPool();
  } else if (db) {
    db.close();
  }
}

export function hash(value) {
  return createHash('sha256').update(value).digest('hex');
}

export function passwordHash(password) {
  const salt = randomBytes(16).toString('hex');
  return `scrypt:${salt}:${scryptSync(password, salt, 64).toString('hex')}`;
}

export function checkPassword(password, stored) {
  try {
    const [, salt, digest] = stored.split(':');
    const actual = scryptSync(password, salt, 64);
    const expected = Buffer.from(digest, 'hex');
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function setCachedOwnerId(id) {
  cachedOwnerId = id || null;
}

export async function ownerId() {
  const row = await qGet("SELECT user_id FROM owner_account WHERE id='main'");
  cachedOwnerId = row?.user_id || null;
  return cachedOwnerId;
}

export async function ownerAccessAllowed(user) {
  if (!user) return false;
  const owner = await ownerId();
  if (!owner || user.id === owner) return true;
  if (user.role === 'admin') return false;
  return Boolean(await qGet('SELECT 1 AS ok FROM staff_access WHERE user_id=?', user.id));
}

export const publicUser = ({ id, name, email, role, active }) => ({
  id,
  name,
  email,
  role,
  active: !!active,
  isOwner: cachedOwnerId === id
});

export function convertRow(row) {
  if (!row) return row;
  const out = { ...row };
  if ('instagramurl' in out && !('instagramUrl' in out)) {
    out.instagramUrl = out.instagramurl;
    delete out.instagramurl;
  }
  if ('instagramreelurl' in out && !('instagramReelUrl' in out)) {
    out.instagramReelUrl = out.instagramreelurl;
    delete out.instagramreelurl;
  }
  if ('donationsenabled' in out && !('donationsEnabled' in out)) {
    out.donationsEnabled = out.donationsenabled;
    delete out.donationsenabled;
  }
  for (const key of ['published', 'consent_confirmed', 'consent', 'active', 'donationsEnabled', 'image_consent_confirmed']) {
    if (key in out) out[key] = !!out[key];
  }
  return out;
}

function formatRow(table, row) {
  if (!row) return row;
  if (table === 'users') {
    return { ...publicUser(row), created_at: row.created_at, updated_at: row.updated_at };
  }
  if (table === 'donations') {
    return { ...convertRow(row), amount: row.amount / 100 };
  }
  return convertRow(row);
}

export async function getOne(table, id) {
  assertTable(table);
  return qGet(`SELECT * FROM ${table} WHERE id=?`, id);
}

export async function audit(user, action, entity, id = null, details = '') {
  return qRun(
    'INSERT INTO audit(id,actor_id,action,entity,entity_id,details) VALUES(?,?,?,?,?,?)',
    randomUUID(),
    user?.id || null,
    action,
    entity,
    id,
    details
  );
}

export async function queueNotification(kind, entity, id, payload = {}) {
  return qRun(
    'INSERT INTO notification_outbox(id,kind,entity,entity_id,payload) VALUES(?,?,?,?,?)',
    randomUUID(),
    kind,
    entity,
    id,
    typeof payload === 'string' ? payload : JSON.stringify(payload)
  );
}

export async function list(table, limit = 200, offset = 0) {
  assertTable(table);
  const safeLimit = Math.max(1, Math.min(1000, Math.trunc(Number(limit) || 200)));
  const safeOffset = Math.max(0, Math.trunc(Number(offset) || 0));
  const where = SOFT_DELETE_TABLES.has(table) ? 'WHERE deleted_at IS NULL ' : '';
  const rows = await qAll(
    `SELECT * FROM ${table} ${where}ORDER BY created_at DESC, id ASC LIMIT ? OFFSET ?`,
    safeLimit,
    safeOffset
  );
  return rows.map((row) => formatRow(table, row));
}

export async function insert(table, data, id = randomUUID()) {
  assertTable(table);
  const keys = Object.keys(data);
  if (!keys.length) {
    throw new Error(`Cannot insert empty payload into "${table}"`);
  }
  assertWritableColumns(table, keys);
  await qRun(
    `INSERT INTO ${table}(id,${keys.join(',')}) VALUES(?,${keys.map(() => '?').join(',')})`,
    id,
    ...keys.map((k) => data[k])
  );
  return id;
}

export async function patch(table, id, data) {
  assertTable(table);
  const keys = Object.keys(data);
  if (!keys.length) return;
  assertWritableColumns(table, keys);
  const assignments = keys.map((k) => `${k}=?`);
  const values = keys.map((k) => data[k]);
  if (TABLES_WITH_UPDATED_AT.has(table)) {
    assignments.push('updated_at=?');
    values.push(new Date().toISOString());
  }
  await qRun(`UPDATE ${table} SET ${assignments.join(',')} WHERE id=?`, ...values, id);
}

export async function del(table, id) {
  assertTable(table);
  if (table === 'audit') {
    throw new Error('Audit log is append-only');
  }
  const result = await qRun(`DELETE FROM ${table} WHERE id=?`, id);
  return { changes: result.changes };
}

export async function softDelete(table, id) {
  assertTable(table);
  if (!SOFT_DELETE_TABLES.has(table)) {
    throw new Error(`Table "${table}" does not support soft delete`);
  }
  const now = new Date().toISOString();
  const sql = TABLES_WITH_UPDATED_AT.has(table)
    ? `UPDATE ${table} SET deleted_at=?, updated_at=? WHERE id=? AND deleted_at IS NULL`
    : `UPDATE ${table} SET deleted_at=? WHERE id=? AND deleted_at IS NULL`;
  const params = TABLES_WITH_UPDATED_AT.has(table) ? [now, now, id] : [now, id];
  const result = await qRun(sql, ...params);
  return { changes: result.changes };
}

function buildFtsQuery(raw) {
  const tokens = String(raw || '')
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/"/g, '').trim())
    .filter(Boolean);
  if (!tokens.length) return '';
  return tokens.map((t) => `"${t}"*`).join(' ');
}

function parseSort(table, sort) {
  const fallback = table === 'settings' ? 'updated_at DESC' : 'created_at DESC, id ASC';
  if (!sort || typeof sort !== 'string') return fallback;
  const trimmed = sort.trim();
  if (!trimmed) return fallback;

  let col = trimmed;
  let dir = 'ASC';
  if (trimmed.startsWith('-')) {
    col = trimmed.slice(1);
    dir = 'DESC';
  } else if (trimmed.includes(':')) {
    const [c, d] = trimmed.split(':');
    col = c;
    dir = String(d || '').toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
  }
  assertQueryableColumn(table, col);
  return `${col} ${dir}, id ASC`;
}

const FOLLOW_UP_OPEN = Object.freeze({
  applications: "status NOT IN ('accepted','rejected','declined','completed','archived')",
  enquiries: "status NOT IN ('resolved','closed','archived')"
});

export function assignmentEligibleSql(alias = 'users') {
  return `${alias}.active=1 AND ${alias}.deleted_at IS NULL AND ${alias}.role IN ('admin','coordinator')
    AND (NOT EXISTS (SELECT 1 FROM owner_account) OR
      EXISTS (SELECT 1 FROM owner_account WHERE user_id=${alias}.id) OR
      (${alias}.role<>'admin' AND EXISTS (SELECT 1 FROM staff_access WHERE user_id=${alias}.id)))`;
}

export function activeAssignee(table) {
  return `EXISTS (SELECT 1 FROM users WHERE users.id=${table}.assigned_to AND ${assignmentEligibleSql()})`;
}

function followUpOverdueSql() {
  return `follow_up_at IS NOT NULL AND follow_up_at < ${todayIstExpr()}`;
}

export async function queryList(
  table,
  { q = '', filters = {}, sort = '', limit = 200, offset = 0, includeDeleted = false, queue = '', userId = null } = {}
) {
  assertTable(table);
  const safeLimit = Math.max(1, Math.min(500, Math.trunc(Number(limit) || 200)));
  const safeOffset = Math.max(0, Math.trunc(Number(offset) || 0));

  const conditions = [];
  const params = [];
  if (table === 'rescue_cases' && ['urgent', 'unassigned'].includes(queue)) {
    conditions.push("status NOT IN ('closed','released','archived')");
    conditions.push(queue === 'urgent' ? "urgency IN ('high','critical')" : `NOT ${activeAssignee(table)}`);
  }
  if (Object.hasOwn(FOLLOW_UP_OPEN, table) && ['mine', 'unassigned', 'overdue'].includes(queue)) {
    conditions.push(FOLLOW_UP_OPEN[table], 'deleted_at IS NULL');
    if (queue === 'mine') {
      conditions.push('assigned_to = ?', activeAssignee(table));
      params.push(userId);
    } else if (queue === 'unassigned') {
      conditions.push(`NOT ${activeAssignee(table)}`);
    } else {
      conditions.push(followUpOverdueSql());
    }
  }

  if (SOFT_DELETE_TABLES.has(table) && !includeDeleted) {
    conditions.push('deleted_at IS NULL');
  }

  if (filters && typeof filters === 'object') {
    for (const [col, val] of Object.entries(filters)) {
      if (val === undefined) continue;
      assertQueryableColumn(table, col);
      if (val === null) {
        conditions.push(`${col} IS NULL`);
      } else if (Array.isArray(val)) {
        if (val.length === 0) {
          conditions.push('1=0');
        } else {
          conditions.push(`${col} IN (${val.map(() => '?').join(',')})`);
          params.push(...val);
        }
      } else {
        conditions.push(`${col} = ?`);
        params.push(val);
      }
    }
  }

  const search = typeof q === 'string' ? q.trim() : '';
  if (search) {
    if (FTS_CONFIG[table] && !isPg()) {
      const ftsQuery = buildFtsQuery(search);
      if (ftsQuery) {
        conditions.push('id IN (SELECT record_id FROM search_index WHERE entity = ? AND search_index MATCH ?)');
        params.push(table, ftsQuery);
      }
    } else if (FTS_CONFIG[table] && isPg()) {
      const pattern = `%${search.toLowerCase()}%`;
      const likes = FTS_CONFIG[table].cols.map((col) => `lower(${col}) LIKE ?`);
      conditions.push(`(${likes.join(' OR ')})`);
      for (let i = 0; i < likes.length; i++) params.push(pattern);
    } else if (SEARCHABLE_TEXT_COLUMNS[table]) {
      const pattern = `%${search.toLowerCase()}%`;
      const likes = SEARCHABLE_TEXT_COLUMNS[table].map((col) => `lower(${col}) LIKE ?`);
      conditions.push(`(${likes.join(' OR ')})`);
      for (let i = 0; i < likes.length; i++) params.push(pattern);
    }
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const orderBy = parseSort(table, sort);

  const countRow = await qGet(`SELECT COUNT(*) AS n FROM ${table} ${whereClause}`, ...params);
  const total = Number(countRow?.n || 0);
  const rows = await qAll(
    `SELECT * FROM ${table} ${whereClause} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
    ...params,
    safeLimit,
    safeOffset
  );

  return {
    items: rows.map((row) => formatRow(table, row)),
    total
  };
}

export async function followUpMetrics() {
  const counts = {};
  const overdueExpr = followUpOverdueSql();
  for (const [table, open] of Object.entries(FOLLOW_UP_OPEN)) {
    counts[table] = await qGet(
      `SELECT COUNT(*) AS open,
        COUNT(CASE WHEN NOT ${activeAssignee(table)} THEN 1 END) AS unassigned,
        COUNT(CASE WHEN ${overdueExpr} THEN 1 END) AS overdue
      FROM ${table} WHERE deleted_at IS NULL AND ${open}`
    );
  }
  const ackHoursExpr = isPg()
    ? 'ROUND(AVG(EXTRACT(EPOCH FROM (first_acknowledged_at::timestamptz - created_at::timestamptz)) / 3600.0)::numeric, 2)::double precision'
    : 'ROUND(AVG((julianday(first_acknowledged_at)-julianday(created_at))*24), 2)';
  const rescue = await qGet(
    `SELECT
      COUNT(CASE WHEN status NOT IN ('closed','released','archived') AND NOT ${activeAssignee('rescue_cases')} THEN 1 END) AS unassigned,
      COUNT(first_acknowledged_at) AS acknowledgedCount,
      ${ackHoursExpr} AS meanAcknowledgementHours
    FROM rescue_cases WHERE deleted_at IS NULL`
  );
  return { ...counts, rescue };
}

export async function saveUploadBytes(id, buf) {
  if (isPg()) {
    await qRun(
      'INSERT INTO upload_blobs(id,data) VALUES(?,?) ON CONFLICT (id) DO UPDATE SET data=excluded.data',
      id,
      buf
    );
    return;
  }
  writeFileSync(resolve(UPLOAD_DIR, id), buf);
}

export async function readUploadBytes(id) {
  if (isPg()) {
    const row = await qGet('SELECT data FROM upload_blobs WHERE id=?', id);
    return row ? Buffer.from(row.data) : null;
  }
  const full = resolve(UPLOAD_DIR, id);
  return existsSync(full) ? readFileSync(full) : null;
}

export async function uploadExists(id) {
  if (isPg()) {
    return Boolean(await qGet('SELECT 1 AS ok FROM upload_blobs WHERE id=?', id));
  }
  return existsSync(resolve(UPLOAD_DIR, id));
}

export async function deleteUploadBytes(id) {
  if (isPg()) {
    await qRun('DELETE FROM upload_blobs WHERE id=?', id);
    return;
  }
  const full = resolve(UPLOAD_DIR, id);
  if (existsSync(full)) unlinkSync(full);
}

export function backupDatabase(destPath) {
  if (isPg()) {
    throw new Error('SQLite backup is not supported in Postgres mode.');
  }
  const resolved = resolve(destPath);
  mkdirSync(dirname(resolved), { recursive: true });
  const escaped = resolved.replace(/'/g, "''");
  db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  db.exec(`VACUUM INTO '${escaped}';`);
  return resolved;
}

export async function bootstrapAdmin() {
  const existing = await qGet("SELECT COUNT(*) AS n FROM users WHERE role='admin' AND active=1 AND deleted_at IS NULL");
  if (existing?.n) return { configured: true };
  const email = (process.env.JPF_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.JPF_ADMIN_PASSWORD || '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12 || password.length > 128) {
    return { configured: false };
  }
  const id = randomUUID();
  await qRun('INSERT INTO users(id,name,email,password_hash,role) VALUES(?,?,?,?,?)', id, 'Foundation Administrator', email, passwordHash(password), 'admin');
  await audit({ id }, 'bootstrap', 'users', id);
  return { configured: true, created: true, email };
}
