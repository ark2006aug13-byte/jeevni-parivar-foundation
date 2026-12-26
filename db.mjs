import { DatabaseSync } from 'node:sqlite';
import { randomUUID, randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
export const DB_PATH = resolve(process.env.JPF_DB_PATH || resolve(ROOT, 'data', 'jpf.sqlite'));
export const UPLOAD_DIR = resolve(process.env.JPF_UPLOAD_DIR || resolve(dirname(DB_PATH), 'uploads'));

mkdirSync(dirname(DB_PATH), { recursive: true });
mkdirSync(UPLOAD_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');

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
  events: ['title', 'summary', 'body', 'program_id', 'image_url', 'location', 'date', 'capacity', 'status', 'published'],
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
  applications: ['role', 'name', 'email', 'phone', 'program_id', 'message', 'consent', 'status', 'notes'],
  enquiries: ['name', 'email', 'phone', 'type', 'message', 'consent', 'status', 'notes'],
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
  programs: { title: 'title', body: "summary || ' ' || body" },
  projects: { title: 'title', body: "summary || ' ' || body || ' ' || location" },
  events: { title: 'title', body: "summary || ' ' || body || ' ' || location" },
  media: { title: 'title', body: 'alt' },
  stories: { title: 'title', body: "summary || ' ' || body" },
  metrics: { title: 'label', body: "unit || ' ' || period || ' ' || source" },
  documents: { title: 'title', body: 'description' },
  team: { title: 'name', body: "role || ' ' || bio" },
  policies: { title: 'title', body: 'body' },
  rescue_cases: { title: 'title', body: "case_code || ' ' || species || ' ' || location || ' ' || summary" },
  campaigns: { title: 'title', body: "summary || ' ' || body" }
};

const SEARCHABLE_TEXT_COLUMNS = {
  applications: ['name', 'email', 'role', 'message', 'notes'],
  enquiries: ['name', 'email', 'type', 'message', 'notes'],
  registrations: ['name', 'email', 'phone', 'notes'],
  donations: ['name', 'email', 'reference', 'receipt_number', 'notes'],
  users: ['name', 'email', 'role']
};

const ALLOWED_TABLES = new Set([
  ...Object.keys(WRITABLE_COLUMNS),
  'sessions',
  'submission_keys'
]);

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

  // Populate FTS5 index for existing records and attach sync triggers so searches stay current.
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

function seedDefaults(database) {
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
    .prepare('INSERT OR IGNORE INTO settings(id,name,tagline,instagramUrl,instagramReelUrl) VALUES(\'main\',?,?,?,?)')
    .run('Jeevni Parivar Foundation', 'Jaha Jeevan, Wahan Jeevni.', instagramProfile, instagramReel);

  // The project owner provided these exact public destinations. Never retrieve or embed the media automatically.
  if (!existingSettingsCols.has('instagramReelUrl')) {
    database
      .prepare("UPDATE settings SET instagramUrl=CASE WHEN instagramUrl='' THEN ? ELSE instagramUrl END,instagramReelUrl=? WHERE id='main'")
      .run(instagramProfile, instagramReel);
  }

  // Focus areas listed by the foundation; no invented campaign or result records.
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

/**
 * Run versioned schema migrations and idempotent baseline seeding.
 * Safe to call repeatedly on both fresh and existing databases.
 */
export function init(database = db) {
  const version = database.prepare('PRAGMA user_version').get().user_version;

  if (version < 1) {
    runInTransaction(database, () => migrateV1(database));
  }
  if (version < 2) {
    runInTransaction(database, () => migrateV2(database));
  }
  if (version < 3) {
    runInTransaction(database, () => migrateV3(database));
  }

  seedDefaults(database);
  return database.prepare('PRAGMA user_version').get().user_version;
}

// Initialize the default database on module load for full backwards compatibility.
init(db);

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

export const publicUser = ({ id, name, email, role, active }) => ({
  id,
  name,
  email,
  role,
  active: !!active
});

export function convertRow(row) {
  if (!row) return row;
  const out = { ...row };
  for (const key of ['published', 'consent_confirmed', 'consent', 'active', 'donationsEnabled']) {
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

export function getOne(table, id) {
  assertTable(table);
  return db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id);
}

export const audit = (user, action, entity, id = null, details = '') =>
  db
    .prepare('INSERT INTO audit(id,actor_id,action,entity,entity_id,details) VALUES(?,?,?,?,?,?)')
    .run(randomUUID(), user?.id || null, action, entity, id, details);

export const queueNotification = (kind, entity, id, payload = {}) =>
  db
    .prepare('INSERT INTO notification_outbox(id,kind,entity,entity_id,payload) VALUES(?,?,?,?,?)')
    .run(randomUUID(), kind, entity, id, typeof payload === 'string' ? payload : JSON.stringify(payload));

export function list(table, limit = 200, offset = 0) {
  assertTable(table);
  const safeLimit = Math.max(1, Math.min(1000, Math.trunc(Number(limit) || 200)));
  const safeOffset = Math.max(0, Math.trunc(Number(offset) || 0));
  const where = SOFT_DELETE_TABLES.has(table) ? 'WHERE deleted_at IS NULL ' : '';
  const rows = db
    .prepare(`SELECT * FROM ${table} ${where}ORDER BY created_at DESC, id ASC LIMIT ? OFFSET ?`)
    .all(safeLimit, safeOffset);
  return rows.map((row) => formatRow(table, row));
}

export function insert(table, data, id = randomUUID()) {
  assertTable(table);
  const keys = Object.keys(data);
  if (!keys.length) {
    throw new Error(`Cannot insert empty payload into "${table}"`);
  }
  assertWritableColumns(table, keys);
  db.prepare(`INSERT INTO ${table}(id,${keys.join(',')}) VALUES(?,${keys.map(() => '?').join(',')})`).run(
    id,
    ...keys.map((k) => data[k])
  );
  return id;
}

export function patch(table, id, data) {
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
  db.prepare(`UPDATE ${table} SET ${assignments.join(',')} WHERE id=?`).run(...values, id);
}

export function del(table, id) {
  assertTable(table);
  if (table === 'audit') {
    throw new Error('Audit log is append-only');
  }
  const result = db.prepare(`DELETE FROM ${table} WHERE id=?`).run(id);
  return { changes: result.changes };
}

export function softDelete(table, id) {
  assertTable(table);
  if (!SOFT_DELETE_TABLES.has(table)) {
    throw new Error(`Table "${table}" does not support soft delete`);
  }
  const now = new Date().toISOString();
  const sql = TABLES_WITH_UPDATED_AT.has(table)
    ? `UPDATE ${table} SET deleted_at=?, updated_at=? WHERE id=? AND deleted_at IS NULL`
    : `UPDATE ${table} SET deleted_at=? WHERE id=? AND deleted_at IS NULL`;
  const params = TABLES_WITH_UPDATED_AT.has(table) ? [now, now, id] : [now, id];
  const result = db.prepare(sql).run(...params);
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

/**
 * Filtered, searchable, sorted, paginated query helper returning `{ items, total }`.
 */
export function queryList(
  table,
  { q = '', filters = {}, sort = '', limit = 200, offset = 0, includeDeleted = false } = {}
) {
  assertTable(table);
  const safeLimit = Math.max(1, Math.min(500, Math.trunc(Number(limit) || 200)));
  const safeOffset = Math.max(0, Math.trunc(Number(offset) || 0));

  const conditions = [];
  const params = [];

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
    if (FTS_CONFIG[table]) {
      const ftsQuery = buildFtsQuery(search);
      if (ftsQuery) {
        conditions.push('id IN (SELECT record_id FROM search_index WHERE entity = ? AND search_index MATCH ?)');
        params.push(table, ftsQuery);
      }
    } else if (SEARCHABLE_TEXT_COLUMNS[table]) {
      const pattern = `%${search}%`;
      const likes = SEARCHABLE_TEXT_COLUMNS[table].map((col) => `${col} LIKE ?`);
      conditions.push(`(${likes.join(' OR ')})`);
      for (let i = 0; i < likes.length; i++) params.push(pattern);
    }
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const orderBy = parseSort(table, sort);

  const total = db.prepare(`SELECT COUNT(*) AS n FROM ${table} ${whereClause}`).get(...params).n;
  const rows = db
    .prepare(`SELECT * FROM ${table} ${whereClause} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
    .all(...params, safeLimit, safeOffset);

  return {
    items: rows.map((row) => formatRow(table, row)),
    total
  };
}

export function trans(fn) {
  return runInTransaction(db, fn);
}

/**
 * Create a clean, consistent SQLite backup using WAL checkpoint + VACUUM INTO.
 */
export function backupDatabase(destPath) {
  const resolved = resolve(destPath);
  mkdirSync(dirname(resolved), { recursive: true });
  const escaped = resolved.replace(/'/g, "''");
  db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  db.exec(`VACUUM INTO '${escaped}';`);
  return resolved;
}

export function bootstrapAdmin() {
  const existing = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='admin' AND active=1").get().n;
  if (existing) return { configured: true };
  const email = (process.env.JPF_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.JPF_ADMIN_PASSWORD || '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12 || password.length > 128) {
    return { configured: false };
  }
  const id = randomUUID();
  db.prepare('INSERT INTO users(id,name,email,password_hash,role) VALUES(?,?,?,?,?)').run(
    id,
    'Foundation Administrator',
    email,
    passwordHash(password),
    'admin'
  );
  audit({ id }, 'bootstrap', 'users', id);
  return { configured: true, created: true, email };
}
