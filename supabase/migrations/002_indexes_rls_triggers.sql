-- 002_indexes_rls_triggers.sql — Performance indexes, audit immutability, and RLS policies.

CREATE INDEX IF NOT EXISTS idx_projects_program ON projects(program_id);
CREATE INDEX IF NOT EXISTS idx_events_program ON events(program_id);
CREATE INDEX IF NOT EXISTS idx_media_program ON media(program_id);
CREATE INDEX IF NOT EXISTS idx_registrations_event ON registrations(event_id, status);
CREATE INDEX IF NOT EXISTS idx_applications_status ON applications(status, created_at);
CREATE INDEX IF NOT EXISTS idx_enquiries_status ON enquiries(status, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit(created_at);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit(entity, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit(actor_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_submission_keys_expiry ON submission_keys(expires_at);
CREATE INDEX IF NOT EXISTS idx_donations_status ON donations(status, created_at);
CREATE INDEX IF NOT EXISTS idx_outbox_status ON notification_outbox(status, created_at);
CREATE INDEX IF NOT EXISTS idx_rescue_cases_status ON rescue_cases(status, urgency, created_at);
CREATE INDEX IF NOT EXISTS idx_campaigns_status ON campaigns(status, published);

-- Published content indexes
CREATE INDEX IF NOT EXISTS idx_programs_published ON programs(published, created_at);
CREATE INDEX IF NOT EXISTS idx_projects_published ON projects(published, created_at);
CREATE INDEX IF NOT EXISTS idx_events_published ON events(published, created_at);
CREATE INDEX IF NOT EXISTS idx_media_published ON media(published, created_at);
CREATE INDEX IF NOT EXISTS idx_stories_published ON stories(published, created_at);
CREATE INDEX IF NOT EXISTS idx_metrics_published ON metrics(published, created_at);
CREATE INDEX IF NOT EXISTS idx_documents_published ON documents(published, created_at);
CREATE INDEX IF NOT EXISTS idx_team_published ON team(published, created_at);
CREATE INDEX IF NOT EXISTS idx_policies_published ON policies(published, created_at);

-- Case-insensitive email uniqueness for users & registrations
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users(lower(email));
CREATE UNIQUE INDEX IF NOT EXISTS idx_registrations_event_email_lower ON registrations(event_id, lower(email));

-- Append-only audit immutability trigger
CREATE OR REPLACE FUNCTION prevent_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Audit log is append-only';
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_no_update ON audit;
CREATE TRIGGER trg_audit_no_update
  BEFORE UPDATE ON audit
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_mutation();

DROP TRIGGER IF EXISTS trg_audit_no_delete ON audit;
CREATE TRIGGER trg_audit_no_delete
  BEFORE DELETE ON audit
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_mutation();

-- Enable Row-Level Security on all tables
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE media ENABLE ROW LEVEL SECURITY;
ALTER TABLE stories ENABLE ROW LEVEL SECURITY;
ALTER TABLE metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE team ENABLE ROW LEVEL SECURITY;
ALTER TABLE policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE rescue_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE donations ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE submission_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_outbox ENABLE ROW LEVEL SECURITY;

-- Public read-only policies for published non-PII content
DROP POLICY IF EXISTS "public_read_programs" ON programs;
CREATE POLICY "public_read_programs" ON programs FOR SELECT USING (published = 1 AND deleted_at IS NULL);

DROP POLICY IF EXISTS "public_read_projects" ON projects;
CREATE POLICY "public_read_projects" ON projects FOR SELECT USING (published = 1 AND deleted_at IS NULL);

DROP POLICY IF EXISTS "public_read_events" ON events;
CREATE POLICY "public_read_events" ON events FOR SELECT USING (published = 1 AND deleted_at IS NULL);

DROP POLICY IF EXISTS "public_read_media" ON media;
CREATE POLICY "public_read_media" ON media FOR SELECT USING (published = 1 AND deleted_at IS NULL);

DROP POLICY IF EXISTS "public_read_stories" ON stories;
CREATE POLICY "public_read_stories" ON stories FOR SELECT USING (published = 1 AND deleted_at IS NULL);

DROP POLICY IF EXISTS "public_read_metrics" ON metrics;
CREATE POLICY "public_read_metrics" ON metrics FOR SELECT USING (published = 1 AND deleted_at IS NULL);

DROP POLICY IF EXISTS "public_read_documents" ON documents;
CREATE POLICY "public_read_documents" ON documents FOR SELECT USING (published = 1 AND deleted_at IS NULL);

DROP POLICY IF EXISTS "public_read_team" ON team;
CREATE POLICY "public_read_team" ON team FOR SELECT USING (published = 1 AND deleted_at IS NULL);

DROP POLICY IF EXISTS "public_read_policies" ON policies;
CREATE POLICY "public_read_policies" ON policies FOR SELECT USING (published = 1 AND deleted_at IS NULL);

DROP POLICY IF EXISTS "public_read_campaigns" ON campaigns;
CREATE POLICY "public_read_campaigns" ON campaigns FOR SELECT USING (published = 1 AND deleted_at IS NULL);
