-- 004_sync_v4_to_v9.sql — Jeevni Parivar Foundation (Supabase Postgres)
-- Syncs Supabase Postgres with local SQLite v4–v9 schema changes from db.mjs.
-- Idempotent: safe to re-run with ADD COLUMN IF NOT EXISTS / CREATE TABLE IF NOT EXISTS.

-- ============================================================================
-- 1. Column additions on existing tables (v3–v8)
-- ============================================================================

-- rescue_cases (v3 parity + v4 public_area/public_summary + v5 first_acknowledged_at)
ALTER TABLE rescue_cases ADD COLUMN IF NOT EXISTS title TEXT NOT NULL DEFAULT '';
ALTER TABLE rescue_cases ADD COLUMN IF NOT EXISTS reported_by TEXT NOT NULL DEFAULT '';
ALTER TABLE rescue_cases ADD COLUMN IF NOT EXISTS summary TEXT NOT NULL DEFAULT '';
ALTER TABLE rescue_cases ADD COLUMN IF NOT EXISTS notes TEXT NOT NULL DEFAULT '';
ALTER TABLE rescue_cases ADD COLUMN IF NOT EXISTS image_url TEXT NOT NULL DEFAULT '';
ALTER TABLE rescue_cases ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ DEFAULT NULL;
ALTER TABLE rescue_cases ADD COLUMN IF NOT EXISTS public_area TEXT NOT NULL DEFAULT '';
ALTER TABLE rescue_cases ADD COLUMN IF NOT EXISTS public_summary TEXT NOT NULL DEFAULT '';
ALTER TABLE rescue_cases ADD COLUMN IF NOT EXISTS first_acknowledged_at TIMESTAMPTZ DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_rescue_assignment ON rescue_cases(assigned_to, status);

-- campaigns (v3 parity)
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS body TEXT NOT NULL DEFAULT '';
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS image_url TEXT NOT NULL DEFAULT '';

-- events (v6)
ALTER TABLE events ADD COLUMN IF NOT EXISTS start_at TIMESTAMPTZ DEFAULT NULL;
ALTER TABLE events ADD COLUMN IF NOT EXISTS end_at TIMESTAMPTZ DEFAULT NULL;
ALTER TABLE events ADD COLUMN IF NOT EXISTS registration_until TIMESTAMPTZ DEFAULT NULL;
ALTER TABLE events ADD COLUMN IF NOT EXISTS image_alt TEXT NOT NULL DEFAULT '';
ALTER TABLE events ADD COLUMN IF NOT EXISTS image_consent_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (image_consent_confirmed IN (0, 1));

-- applications (v5)
ALTER TABLE applications ADD COLUMN IF NOT EXISTS assigned_to UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS follow_up_at TEXT DEFAULT NULL
  CHECK (follow_up_at IS NULL OR (length(follow_up_at) = 10 AND follow_up_at ~ '^\d{4}-\d{2}-\d{2}$'));

CREATE INDEX IF NOT EXISTS idx_applications_assignment ON applications(assigned_to, status) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_applications_follow_up ON applications(follow_up_at, status) WHERE deleted_at IS NULL;

-- enquiries (v5 + v8)
ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS assigned_to UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS follow_up_at TEXT DEFAULT NULL
  CHECK (follow_up_at IS NULL OR (length(follow_up_at) = 10 AND follow_up_at ~ '^\d{4}-\d{2}-\d{2}$'));
ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'normal'
  CHECK (priority IN ('low', 'normal', 'high', 'urgent'));
ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS tag TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_enquiries_assignment ON enquiries(assigned_to, status) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_enquiries_follow_up ON enquiries(follow_up_at, status) WHERE deleted_at IS NULL;

-- notification_outbox (v5)
ALTER TABLE notification_outbox ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ DEFAULT NULL;
CREATE INDEX IF NOT EXISTS idx_notification_outbox_due ON notification_outbox(status, next_attempt_at, created_at);

-- ============================================================================
-- 2. New tables (v4–v9)
-- ============================================================================

-- v4: rescue_tracking
CREATE TABLE IF NOT EXISTS rescue_tracking (
  case_id UUID PRIMARY KEY REFERENCES rescue_cases(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE
);

-- v6: featured_event
CREATE TABLE IF NOT EXISTS featured_event (
  id TEXT PRIMARY KEY CHECK (id = 'main'),
  event_id UUID REFERENCES events(id) ON DELETE SET NULL,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
  cta_enabled INTEGER NOT NULL DEFAULT 1 CHECK (cta_enabled IN (0, 1)),
  cta_mode TEXT NOT NULL DEFAULT 'details' CHECK (cta_mode IN ('details', 'register'))
);
INSERT INTO featured_event (id) VALUES ('main') ON CONFLICT (id) DO NOTHING;

-- v6: owner_account
CREATE TABLE IF NOT EXISTS owner_account (
  id TEXT PRIMARY KEY CHECK (id = 'main'),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT
);

-- v7: homepage_revisions & homepage_state
CREATE TABLE IF NOT EXISTS homepage_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  content_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS homepage_state (
  id TEXT PRIMARY KEY CHECK (id = 'main'),
  draft_json JSONB,
  published_revision_id UUID REFERENCES homepage_revisions(id) ON DELETE RESTRICT
);
INSERT INTO homepage_state (id) VALUES ('main') ON CONFLICT (id) DO NOTHING;

-- v8: project_tracking & project_milestones
CREATE TABLE IF NOT EXISTS project_tracking (
  project_id UUID PRIMARY KEY REFERENCES projects(id) ON DELETE RESTRICT,
  progress INTEGER CHECK (progress IS NULL OR (progress BETWEEN 0 AND 100)),
  deadline TEXT,
  assigned_to UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  due_date TEXT,
  completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_project_milestones_project ON project_milestones(project_id);

-- v8: volunteer_profiles & volunteer_attendance
CREATE TABLE IF NOT EXISTS volunteer_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL UNIQUE REFERENCES applications(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS volunteer_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  volunteer_id UUID NOT NULL REFERENCES volunteer_profiles(id) ON DELETE RESTRICT,
  activity_date TEXT NOT NULL,
  activity TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'excused')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_volunteer_attendance_unique
  ON volunteer_attendance(volunteer_id, activity_date, lower(activity));

-- v8: enquiry_history
CREATE TABLE IF NOT EXISTS enquiry_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enquiry_id UUID NOT NULL REFERENCES enquiries(id) ON DELETE RESTRICT,
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  changes_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_enquiry_history_record ON enquiry_history(enquiry_id, created_at);

-- v9: staff_access & staff_invitations
CREATE TABLE IF NOT EXISTS staff_access (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  approved_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS staff_invitations (
  email TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('editor', 'reviewer', 'coordinator', 'finance', 'analyst')),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at BIGINT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_invitations_email_lower ON staff_invitations(lower(email));

-- v9: operations_report_snapshots
CREATE TABLE IF NOT EXISTS operations_report_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  saved_by UUID REFERENCES users(id) ON DELETE SET NULL,
  snapshot_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_operations_report_saved ON operations_report_snapshots(created_at DESC, id DESC);

-- v9: assistant_tasks
CREATE TABLE IF NOT EXISTS assistant_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  intent TEXT NOT NULL,
  agent_ids_json JSONB NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('completed', 'pending', 'approved', 'dismissed')),
  created_at BIGINT NOT NULL,
  expires_at BIGINT,
  resolved_at BIGINT,
  summary_json JSONB
);
CREATE INDEX IF NOT EXISTS idx_assistant_tasks_creator ON assistant_tasks(created_by, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_assistant_tasks_created ON assistant_tasks(created_at);

-- ============================================================================
-- 3. Triggers (v5 rescue acknowledgement, v6 owner protection, v7 immutability)
-- ============================================================================

CREATE OR REPLACE FUNCTION set_rescue_first_acknowledgement()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status = 'reported' AND NEW.status <> 'reported'
     AND NEW.first_acknowledged_at IS NULL AND NEW.deleted_at IS NULL THEN
    NEW.first_acknowledged_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_rescue_first_acknowledgement ON rescue_cases;
CREATE TRIGGER trg_rescue_first_acknowledgement
  BEFORE UPDATE OF status ON rescue_cases
  FOR EACH ROW EXECUTE FUNCTION set_rescue_first_acknowledgement();

CREATE OR REPLACE FUNCTION prevent_owner_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  protected_id UUID;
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
CREATE TRIGGER trg_owner_protect_update
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION prevent_owner_mutation();

DROP TRIGGER IF EXISTS trg_owner_protect_delete ON users;
CREATE TRIGGER trg_owner_protect_delete
  BEFORE DELETE ON users
  FOR EACH ROW EXECUTE FUNCTION prevent_owner_mutation();

CREATE OR REPLACE FUNCTION prevent_homepage_revision_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Homepage revisions are immutable';
END;
$$;

DROP TRIGGER IF EXISTS trg_homepage_revisions_no_update ON homepage_revisions;
CREATE TRIGGER trg_homepage_revisions_no_update
  BEFORE UPDATE ON homepage_revisions
  FOR EACH ROW EXECUTE FUNCTION prevent_homepage_revision_mutation();

DROP TRIGGER IF EXISTS trg_homepage_revisions_no_delete ON homepage_revisions;
CREATE TRIGGER trg_homepage_revisions_no_delete
  BEFORE DELETE ON homepage_revisions
  FOR EACH ROW EXECUTE FUNCTION prevent_homepage_revision_mutation();

-- ============================================================================
-- 4. Row-Level Security (RLS) on all new tables
-- ============================================================================

ALTER TABLE rescue_tracking ENABLE ROW LEVEL SECURITY;
ALTER TABLE featured_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE owner_account ENABLE ROW LEVEL SECURITY;
ALTER TABLE homepage_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE homepage_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_tracking ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE volunteer_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE volunteer_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE enquiry_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE operations_report_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE assistant_tasks ENABLE ROW LEVEL SECURITY;

-- Public read-only policy for enabled featured_event configuration
DROP POLICY IF EXISTS "public_read_featured_event" ON featured_event;
CREATE POLICY "public_read_featured_event" ON featured_event
  FOR SELECT USING (enabled = 1);
