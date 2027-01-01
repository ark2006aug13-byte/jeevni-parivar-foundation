import { AsyncLocalStorage } from 'node:async_hooks';

const txStorage = new AsyncLocalStorage();
let poolPromise = null;
let poolInstance = null;

function getConnectionString() {
  return (
    process.env.JPF_DATABASE_URL ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    ''
  ).trim();
}

export function isPgConfigured() {
  return Boolean(getConnectionString());
}

/**
 * Convert SQLite-style `?` positional parameters outside string literals to Postgres `$1, $2, ...`.
 */
export function toPgSql(sql) {
  let out = '';
  let index = 0;
  let inSingle = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingle && sql[i + 1] === "'") {
        out += "'";
        i++;
      } else {
        inSingle = !inSingle;
      }
      continue;
    }
    if (!inSingle && ch === '?') {
      index++;
      out += `$${index}`;
      continue;
    }
    out += ch;
  }
  return out;
}

export async function getPgPool() {
  if (poolInstance) return poolInstance;
  if (!poolPromise) {
    poolPromise = (async () => {
      const pgMod = await import('pg');
      const pg = pgMod.default || pgMod;
      // Parse INT8 (COUNT(*), epoch ms) and FLOAT8/NUMERIC cleanly as JS numbers.
      pg.types.setTypeParser(20, (val) => (val === null ? null : Number(val)));
      pg.types.setTypeParser(701, (val) => (val === null ? null : Number(val)));
      pg.types.setTypeParser(1700, (val) => (val === null ? null : Number(val)));

      const connectionString = getConnectionString();
      const useSsl =
        !/localhost|127\.0\.0\.1/i.test(connectionString) &&
        !/sslmode=disable/i.test(connectionString);

      const pool = new pg.Pool({
        connectionString,
        max: Number(process.env.JPF_PG_POOL_MAX || 10),
        idleTimeoutMillis: 20_000,
        connectionTimeoutMillis: 10_000,
        ssl: useSsl ? { rejectUnauthorized: false } : undefined
      });

      // Best-effort attach Vercel Fluid Compute pool helper if present.
      try {
        const vf = await import('@vercel/functions');
        if (typeof vf.attachDatabasePool === 'function') {
          vf.attachDatabasePool(pool);
        }
      } catch {
        // Optional dependency only used when installed on Vercel.
      }

      poolInstance = pool;
      return pool;
    })();
  }
  return poolPromise;
}

export async function closePgPool() {
  if (poolInstance) {
    const p = poolInstance;
    poolInstance = null;
    poolPromise = null;
    await p.end();
  }
}

async function executor() {
  const txClient = txStorage.getStore();
  if (txClient) return txClient;
  return getPgPool();
}

export async function pgGet(sql, params = []) {
  const exec = await executor();
  const res = await exec.query(toPgSql(sql), params);
  return res.rows[0];
}

export async function pgAll(sql, params = []) {
  const exec = await executor();
  const res = await exec.query(toPgSql(sql), params);
  return res.rows;
}

export async function pgRun(sql, params = []) {
  const exec = await executor();
  const res = await exec.query(toPgSql(sql), params);
  return { changes: res.rowCount ?? 0, rows: res.rows };
}

export async function pgExec(sql) {
  const exec = await executor();
  await exec.query(sql);
}

export async function pgTrans(fn) {
  const existing = txStorage.getStore();
  if (existing) {
    return fn();
  }
  const pool = await getPgPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await txStorage.run(client, fn);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback failures after an aborted transaction.
    }
    throw err;
  } finally {
    client.release();
  }
}

const PG_TS_DEFAULT = "to_char((now() AT TIME ZONE 'UTC'), 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"')";

export async function ensurePgSchema() {
  const pool = await getPgPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS settings (
      id TEXT PRIMARY KEY CHECK (id = 'main'),
      name TEXT NOT NULL DEFAULT 'Jeevni Parivar Foundation',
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
      donationsEnabled INTEGER NOT NULL DEFAULT 0 CHECK (donationsEnabled = 0),
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT})
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      deleted_at TEXT DEFAULT NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin','editor','reviewer','coordinator','finance','analyst')),
      active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users(lower(email));

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at BIGINT NOT NULL,
      created_at BIGINT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS programs (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      deleted_at TEXT DEFAULT NULL,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0,1))
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      deleted_at TEXT DEFAULT NULL,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      program_id TEXT REFERENCES programs(id) ON DELETE RESTRICT,
      image_url TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','ongoing','completed','archived')),
      published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0,1))
    );
    CREATE INDEX IF NOT EXISTS idx_projects_program ON projects(program_id);

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      deleted_at TEXT DEFAULT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      program_id TEXT REFERENCES programs(id) ON DELETE RESTRICT,
      image_url TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL DEFAULT '',
      capacity INTEGER NOT NULL DEFAULT 0 CHECK (capacity >= 0),
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed','cancelled','completed')),
      published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0,1)),
      start_at TEXT DEFAULT NULL,
      end_at TEXT DEFAULT NULL,
      registration_until TEXT DEFAULT NULL,
      image_alt TEXT NOT NULL DEFAULT '',
      image_consent_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (image_consent_confirmed IN (0,1))
    );
    CREATE INDEX IF NOT EXISTS idx_events_program ON events(program_id);

    CREATE TABLE IF NOT EXISTS media (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      deleted_at TEXT DEFAULT NULL,
      title TEXT NOT NULL,
      url TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL DEFAULT 'image' CHECK (type IN ('image','video')),
      program_id TEXT REFERENCES programs(id) ON DELETE SET NULL,
      alt TEXT NOT NULL DEFAULT '',
      consent_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (consent_confirmed IN (0,1)),
      published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0,1))
    );
    CREATE INDEX IF NOT EXISTS idx_media_program ON media(program_id);

    CREATE TABLE IF NOT EXISTS stories (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      deleted_at TEXT DEFAULT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      consent_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (consent_confirmed IN (0,1)),
      published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0,1))
    );

    CREATE TABLE IF NOT EXISTS metrics (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      deleted_at TEXT DEFAULT NULL,
      label TEXT NOT NULL,
      value DOUBLE PRECISION NOT NULL DEFAULT 0,
      unit TEXT NOT NULL DEFAULT '',
      period TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT '',
      published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0,1))
    );

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      deleted_at TEXT DEFAULT NULL,
      title TEXT NOT NULL,
      url TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0,1))
    );

    CREATE TABLE IF NOT EXISTS team (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      deleted_at TEXT DEFAULT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      consent_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (consent_confirmed IN (0,1)),
      published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0,1))
    );

    CREATE TABLE IF NOT EXISTS policies (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      deleted_at TEXT DEFAULT NULL,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0,1))
    );

    CREATE TABLE IF NOT EXISTS campaigns (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      deleted_at TEXT DEFAULT NULL,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      program_id TEXT REFERENCES programs(id) ON DELETE SET NULL,
      image_url TEXT NOT NULL DEFAULT '',
      goal_amount INTEGER NOT NULL DEFAULT 0 CHECK (goal_amount >= 0),
      raised_amount INTEGER NOT NULL DEFAULT 0 CHECK (raised_amount >= 0),
      start_date TEXT NOT NULL DEFAULT '',
      end_date TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','paused','completed','archived')),
      published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0,1))
    );
    CREATE INDEX IF NOT EXISTS idx_campaigns_status ON campaigns(status, published);

    CREATE TABLE IF NOT EXISTS rescue_cases (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      deleted_at TEXT DEFAULT NULL,
      case_code TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      species TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      urgency TEXT NOT NULL DEFAULT 'medium' CHECK (urgency IN ('low','medium','high','critical')),
      status TEXT NOT NULL DEFAULT 'reported' CHECK (status IN ('reported','triaged','in_care','rescued','rehabilitated','released','closed','archived')),
      reported_by TEXT NOT NULL DEFAULT '',
      reporter_phone TEXT NOT NULL DEFAULT '',
      assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
      summary TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      consent_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (consent_confirmed IN (0,1)),
      published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0,1)),
      resolved_at TEXT DEFAULT NULL,
      public_area TEXT NOT NULL DEFAULT '',
      public_summary TEXT NOT NULL DEFAULT '',
      first_acknowledged_at TEXT DEFAULT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_rescue_cases_status ON rescue_cases(status, urgency, created_at);
    CREATE INDEX IF NOT EXISTS idx_rescue_assignment ON rescue_cases(assigned_to, status);

    CREATE TABLE IF NOT EXISTS rescue_tracking (
      case_id TEXT PRIMARY KEY REFERENCES rescue_cases(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS applications (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      deleted_at TEXT DEFAULT NULL,
      role TEXT NOT NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      program_id TEXT REFERENCES programs(id) ON DELETE SET NULL,
      message TEXT NOT NULL DEFAULT '',
      consent INTEGER NOT NULL CHECK (consent = 1),
      consent_version TEXT NOT NULL DEFAULT 'local-v1',
      status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','pending','reviewing','reviewed','shortlisted','accepted','rejected','declined','completed','archived')),
      notes TEXT NOT NULL DEFAULT '',
      assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
      follow_up_at TEXT DEFAULT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_applications_status ON applications(status, created_at);

    CREATE TABLE IF NOT EXISTS enquiries (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      deleted_at TEXT DEFAULT NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL,
      message TEXT NOT NULL,
      consent INTEGER NOT NULL CHECK (consent = 1),
      consent_version TEXT NOT NULL DEFAULT 'local-v1',
      status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','pending','reviewing','in_progress','reviewed','resolved','closed','archived')),
      notes TEXT NOT NULL DEFAULT '',
      assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
      follow_up_at TEXT DEFAULT NULL,
      priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
      tag TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_enquiries_status ON enquiries(status, created_at);

    CREATE TABLE IF NOT EXISTS registrations (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      deleted_at TEXT DEFAULT NULL,
      event_id TEXT NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      consent INTEGER NOT NULL CHECK (consent = 1),
      consent_version TEXT NOT NULL DEFAULT 'local-v1',
      status TEXT NOT NULL DEFAULT 'registered' CHECK (status IN ('registered','pending','confirmed','cancelled','completed','attended','waitlisted')),
      notes TEXT NOT NULL DEFAULT '',
      UNIQUE (event_id, email)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_registrations_event_email_lower ON registrations(event_id, lower(email));
    CREATE INDEX IF NOT EXISTS idx_registrations_event ON registrations(event_id, status);

    CREATE TABLE IF NOT EXISTS donations (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      deleted_at TEXT DEFAULT NULL,
      name TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      amount INTEGER NOT NULL CHECK (amount > 0),
      currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','completed','refunded','failed','cancelled')),
      reference TEXT NOT NULL UNIQUE,
      notes TEXT NOT NULL DEFAULT '',
      campaign_id TEXT REFERENCES campaigns(id) ON DELETE SET NULL,
      receipt_number TEXT NOT NULL DEFAULT '',
      fy_year TEXT NOT NULL DEFAULT '',
      payment_mode TEXT NOT NULL DEFAULT '',
      donor_pan TEXT NOT NULL DEFAULT '',
      donor_address TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_donations_status ON donations(status, created_at);

    CREATE TABLE IF NOT EXISTS audit (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      entity TEXT NOT NULL,
      entity_id TEXT,
      details TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit(created_at);
    CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit(entity, entity_id);
    CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit(actor_id);

    CREATE TABLE IF NOT EXISTS uploads (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      mime TEXT NOT NULL,
      size INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      uploader_id TEXT REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS upload_blobs (
      id TEXT PRIMARY KEY REFERENCES uploads(id) ON DELETE CASCADE,
      data BYTEA NOT NULL,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT})
    );

    CREATE TABLE IF NOT EXISTS submission_keys (
      scope TEXT NOT NULL,
      key_hash TEXT NOT NULL,
      record_id TEXT NOT NULL,
      expires_at BIGINT NOT NULL,
      PRIMARY KEY (scope, key_hash)
    );
    CREATE INDEX IF NOT EXISTS idx_submission_keys_expiry ON submission_keys(expires_at);

    CREATE TABLE IF NOT EXISTS notification_outbox (
      id TEXT PRIMARY KEY,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      kind TEXT NOT NULL,
      entity TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending_configuration',
      attempts INTEGER NOT NULL DEFAULT 0,
      payload TEXT NOT NULL DEFAULT '{}',
      last_error TEXT NOT NULL DEFAULT '',
      next_attempt_at TEXT DEFAULT NULL,
      sent_at TEXT DEFAULT NULL,
      claimed_at TEXT DEFAULT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_notification_outbox_due ON notification_outbox(status, next_attempt_at, created_at);

    CREATE TABLE IF NOT EXISTS featured_event (
      id TEXT PRIMARY KEY CHECK (id = 'main'),
      event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
      enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0,1)),
      cta_enabled INTEGER NOT NULL DEFAULT 1 CHECK (cta_enabled IN (0,1)),
      cta_mode TEXT NOT NULL DEFAULT 'details' CHECK (cta_mode IN ('details','register'))
    );
    INSERT INTO featured_event(id) VALUES('main') ON CONFLICT (id) DO NOTHING;

    CREATE TABLE IF NOT EXISTS owner_account (
      id TEXT PRIMARY KEY CHECK (id = 'main'),
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS homepage_revisions (
      id TEXT PRIMARY KEY,
      content_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT})
    );

    CREATE TABLE IF NOT EXISTS homepage_state (
      id TEXT PRIMARY KEY CHECK (id = 'main'),
      draft_json TEXT,
      published_revision_id TEXT REFERENCES homepage_revisions(id) ON DELETE RESTRICT
    );
    INSERT INTO homepage_state(id) VALUES('main') ON CONFLICT (id) DO NOTHING;

    CREATE TABLE IF NOT EXISTS project_tracking (
      project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE RESTRICT,
      progress INTEGER CHECK (progress IS NULL OR (progress BETWEEN 0 AND 100)),
      deadline TEXT,
      assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT})
    );

    CREATE TABLE IF NOT EXISTS project_milestones (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
      title TEXT NOT NULL,
      due_date TEXT,
      completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0,1)),
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT})
    );
    CREATE INDEX IF NOT EXISTS idx_project_milestones_project ON project_milestones(project_id);

    CREATE TABLE IF NOT EXISTS volunteer_profiles (
      id TEXT PRIMARY KEY,
      application_id TEXT NOT NULL UNIQUE REFERENCES applications(id) ON DELETE RESTRICT,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT})
    );

    CREATE TABLE IF NOT EXISTS volunteer_attendance (
      id TEXT PRIMARY KEY,
      volunteer_id TEXT NOT NULL REFERENCES volunteer_profiles(id) ON DELETE RESTRICT,
      activity_date TEXT NOT NULL,
      activity TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('present','absent','excused')),
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT}),
      updated_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT})
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_volunteer_attendance_unique
      ON volunteer_attendance(volunteer_id, activity_date, lower(activity));

    CREATE TABLE IF NOT EXISTS enquiry_history (
      id TEXT PRIMARY KEY,
      enquiry_id TEXT NOT NULL REFERENCES enquiries(id) ON DELETE RESTRICT,
      actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      changes_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT})
    );
    CREATE INDEX IF NOT EXISTS idx_enquiry_history_record ON enquiry_history(enquiry_id, created_at);

    CREATE TABLE IF NOT EXISTS staff_access (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      approved_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS staff_invitations (
      email TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('editor','reviewer','coordinator','finance','analyst')),
      token_hash TEXT NOT NULL UNIQUE,
      expires_at BIGINT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_invitations_email_lower ON staff_invitations(lower(email));

    CREATE TABLE IF NOT EXISTS operations_report_snapshots (
      id TEXT PRIMARY KEY,
      saved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      snapshot_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (${PG_TS_DEFAULT})
    );
    CREATE INDEX IF NOT EXISTS idx_operations_report_saved ON operations_report_snapshots(created_at DESC, id DESC);

    CREATE TABLE IF NOT EXISTS assistant_tasks (
      id TEXT PRIMARY KEY,
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      intent TEXT NOT NULL,
      agent_ids_json TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('completed','pending','approved','dismissed')),
      created_at BIGINT NOT NULL,
      expires_at BIGINT,
      resolved_at BIGINT,
      summary_json TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_assistant_tasks_creator ON assistant_tasks(created_by, created_at DESC, id DESC);
    CREATE INDEX IF NOT EXISTS idx_assistant_tasks_created ON assistant_tasks(created_at);

    -- Postgres immutability triggers matching SQLite v2/v5/v6/v7
    CREATE OR REPLACE FUNCTION prevent_audit_mutation()
    RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      RAISE EXCEPTION 'Audit log is append-only';
    END;
    $$;
    DROP TRIGGER IF EXISTS trg_audit_no_update ON audit;
    CREATE TRIGGER trg_audit_no_update BEFORE UPDATE ON audit FOR EACH ROW EXECUTE FUNCTION prevent_audit_mutation();
    DROP TRIGGER IF EXISTS trg_audit_no_delete ON audit;
    CREATE TRIGGER trg_audit_no_delete BEFORE DELETE ON audit FOR EACH ROW EXECUTE FUNCTION prevent_audit_mutation();

    CREATE OR REPLACE FUNCTION set_rescue_first_acknowledgement()
    RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF OLD.status = 'reported' AND NEW.status <> 'reported'
         AND NEW.first_acknowledged_at IS NULL AND NEW.deleted_at IS NULL THEN
        NEW.first_acknowledged_at := to_char((now() AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
      END IF;
      RETURN NEW;
    END;
    $$;
    DROP TRIGGER IF EXISTS trg_rescue_first_acknowledgement ON rescue_cases;
    CREATE TRIGGER trg_rescue_first_acknowledgement BEFORE UPDATE OF status ON rescue_cases FOR EACH ROW EXECUTE FUNCTION set_rescue_first_acknowledgement();

    CREATE OR REPLACE FUNCTION prevent_owner_mutation()
    RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE protected_id TEXT;
    BEGIN
      SELECT user_id INTO protected_id FROM owner_account WHERE id = 'main';
      IF protected_id IS NOT NULL AND OLD.id = protected_id THEN
        IF TG_OP = 'DELETE' THEN
          RAISE EXCEPTION 'CHECK constraint: protected owner account';
        END IF;
        IF NEW.role <> 'admin' OR NEW.active <> 1 OR NEW.deleted_at IS NOT NULL
           OR NEW.id <> OLD.id OR NEW.email <> OLD.email THEN
          RAISE EXCEPTION 'CHECK constraint: protected owner account';
        END IF;
      END IF;
      RETURN NEW;
    END;
    $$;
    DROP TRIGGER IF EXISTS trg_owner_protect_update ON users;
    CREATE TRIGGER trg_owner_protect_update BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION prevent_owner_mutation();
    DROP TRIGGER IF EXISTS trg_owner_protect_delete ON users;
    CREATE TRIGGER trg_owner_protect_delete BEFORE DELETE ON users FOR EACH ROW EXECUTE FUNCTION prevent_owner_mutation();

    CREATE OR REPLACE FUNCTION prevent_homepage_revision_mutation()
    RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      RAISE EXCEPTION 'Homepage revisions are immutable';
    END;
    $$;
    DROP TRIGGER IF EXISTS trg_homepage_revisions_no_update ON homepage_revisions;
    CREATE TRIGGER trg_homepage_revisions_no_update BEFORE UPDATE ON homepage_revisions FOR EACH ROW EXECUTE FUNCTION prevent_homepage_revision_mutation();
    DROP TRIGGER IF EXISTS trg_homepage_revisions_no_delete ON homepage_revisions;
    CREATE TRIGGER trg_homepage_revisions_no_delete BEFORE DELETE ON homepage_revisions FOR EACH ROW EXECUTE FUNCTION prevent_homepage_revision_mutation();
  `);
}
