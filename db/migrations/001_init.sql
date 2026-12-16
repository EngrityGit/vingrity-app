-- Vingrity NDT — PostgreSQL schema (Neon compatible)
-- Safe to run more than once. Applied automatically by `npm run db:migrate`.

-- ───────────────────────── users ─────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                 TEXT        NOT NULL,
  email                TEXT        NOT NULL,
  password_hash        TEXT        NOT NULL,
  role                 TEXT        NOT NULL DEFAULT 'viewer'
                         CHECK (role IN ('admin', 'supervisor', 'technician', 'viewer')),   -- viewer = client
  requested_role       TEXT,
  status               TEXT        NOT NULL DEFAULT 'pending'
                         CHECK (status IN ('pending', 'approved', 'rejected')),
  is_active            BOOLEAN     NOT NULL DEFAULT TRUE,                                   -- deactivate / reactivate
  cert_level           TEXT,
  cert_number          TEXT,
  phone                TEXT,
  avatar               TEXT,
  employment_type      TEXT        NOT NULL DEFAULT 'employee',
  company_name         TEXT,
  saved_signature      TEXT,                                                                -- PNG data URL, optional
  must_change_password BOOLEAN     NOT NULL DEFAULT FALSE,
  last_login_at        TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_key ON users (lower(email));
CREATE INDEX IF NOT EXISTS users_status_idx ON users (status);

CREATE TABLE IF NOT EXISTS invitations (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email            TEXT        NOT NULL,
  role             TEXT        NOT NULL DEFAULT 'technician',
  cert_level       TEXT,
  employment_type  TEXT        NOT NULL DEFAULT 'employee',
  message          TEXT,
  token_hash       TEXT        NOT NULL UNIQUE,
  status           TEXT        NOT NULL DEFAULT 'pending',
  invited_by       UUID        NOT NULL REFERENCES users(id),
  expires_at       TIMESTAMPTZ NOT NULL,
  accepted_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS password_resets (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT        NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ───────────────────────── clients, jobs ─────────────────────────
CREATE TABLE IF NOT EXISTS clients (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name           TEXT        NOT NULL,
  client_code    TEXT, industry TEXT, website TEXT,
  contact_name   TEXT, contact_email TEXT, contact_phone TEXT,
  billing_email  TEXT, payment_terms TEXT,
  address        TEXT, city TEXT, province TEXT, postal_code TEXT,
  notes          TEXT,
  is_active      BOOLEAN     NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS client_contacts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id   UUID        NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  name        TEXT        NOT NULL,
  title TEXT, email TEXT, phone TEXT,
  is_primary  BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS jobs (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_number     TEXT        NOT NULL UNIQUE,
  title          TEXT        NOT NULL,
  client_id      UUID        NOT NULL REFERENCES clients(id),
  location TEXT, project TEXT, description TEXT, scope_of_work TEXT,
  job_type       TEXT,
  methods        JSONB       NOT NULL DEFAULT '[]',
  po_number      TEXT,
  contact_id     UUID,
  status         TEXT        NOT NULL DEFAULT 'active',
  priority       TEXT        NOT NULL DEFAULT 'medium',
  start_date     DATE,
  end_date       DATE,
  created_by     UUID        NOT NULL REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS jobs_client_idx ON jobs (client_id);

CREATE TABLE IF NOT EXISTS job_assignments (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id        UUID        NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  user_id       UUID        NOT NULL REFERENCES users(id),
  status        TEXT        NOT NULL DEFAULT 'assigned',      -- assigned | accepted | declined | completed
  notes         TEXT,
  assigned_by   UUID        REFERENCES users(id),
  assigned_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  responded_at  TIMESTAMPTZ,
  UNIQUE (job_id, user_id)
);
CREATE INDEX IF NOT EXISTS job_assignments_user_idx ON job_assignments (user_id);

-- ───────────────────────── reports ─────────────────────────
CREATE TABLE IF NOT EXISTS reports (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_number         TEXT        NOT NULL UNIQUE,
  client_ref            TEXT        UNIQUE,                    -- id made on the device; makes offline sync safe to repeat
  type                  TEXT        NOT NULL CHECK (type IN ('MT', 'PT', 'UT', 'VT', 'RT')),
  job_id                UUID        NOT NULL REFERENCES jobs(id),
  status                TEXT        NOT NULL DEFAULT 'draft'
                          CHECK (status IN ('draft', 'pending_review', 'approved', 'rejected')),
  title                 TEXT,
  inspection_date       DATE,
  data                  JSONB       NOT NULL DEFAULT '{}',     -- all report fields and result rows
  share_token           TEXT        UNIQUE,
  -- sign-off
  technician_signature  TEXT,                                  -- PNG data URL
  technician_signed_at  TIMESTAMPTZ,
  supervisor_signature  TEXT,                                  -- CWB supervisor, set only by the approval action
  supervisor_signed_at  TIMESTAMPTZ,
  supervisor_id         UUID        REFERENCES users(id),
  -- workflow
  submitted_at          TIMESTAMPTZ,
  approved_at           TIMESTAMPTZ,
  reviewed_at           TIMESTAMPTZ,
  review_comment        TEXT,
  locked                BOOLEAN     NOT NULL DEFAULT FALSE,    -- true once approved
  ai_review             JSONB,
  created_by            UUID        NOT NULL REFERENCES users(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reports_job_idx ON reports (job_id);
CREATE INDEX IF NOT EXISTS reports_status_idx ON reports (status);
CREATE INDEX IF NOT EXISTS reports_created_by_idx ON reports (created_by);

-- Indications / findings, one row per examined item (kept in step with reports.data on every save)
CREATE TABLE IF NOT EXISTS report_findings (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id   UUID        NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  row_type    TEXT        NOT NULL,                             -- weld | thickness | visual
  position    INTEGER     NOT NULL DEFAULT 0,
  item_no     TEXT, weld_id TEXT,
  result      TEXT,                                             -- accept | reject | (blank)
  indication  TEXT,
  comments    TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS report_findings_report_idx ON report_findings (report_id);
CREATE INDEX IF NOT EXISTS report_findings_result_idx ON report_findings (result);

CREATE TABLE IF NOT EXISTS attachments (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id      UUID        NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  client_ref     TEXT,                                          -- device-side id, prevents duplicate uploads on retry
  filename       TEXT        NOT NULL,
  original_name  TEXT        NOT NULL,
  mimetype       TEXT        NOT NULL,
  size           INTEGER     NOT NULL,
  url            TEXT        NOT NULL,
  caption        TEXT,
  uploaded_by    UUID        NOT NULL REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (report_id, client_ref)
);

-- ───────────────────────── equipment & calibration ─────────────────────────
CREATE TABLE IF NOT EXISTS files (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id  UUID        REFERENCES users(id),
  original_name  TEXT        NOT NULL,
  mimetype       TEXT        NOT NULL,
  size           INTEGER     NOT NULL,
  path           TEXT        NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS equipment (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name               TEXT        NOT NULL,
  category TEXT, manufacturer TEXT, model TEXT, serial_number TEXT, asset_tag TEXT,
  owner_user_id      UUID        REFERENCES users(id),
  assigned_user_id   UUID        REFERENCES users(id),
  status             TEXT        NOT NULL DEFAULT 'in_service',
  cal_interval_days  INTEGER,
  last_cal_date      DATE,
  cal_due_date       DATE,
  notes              TEXT,
  created_by         UUID        REFERENCES users(id),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS equipment_due_idx ON equipment (cal_due_date);

CREATE TABLE IF NOT EXISTS equipment_calibrations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  equipment_id        UUID        NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
  calibrated_on       DATE        NOT NULL,
  due_on              DATE,
  certificate_number  TEXT,
  performed_by        TEXT,
  file_id             UUID        REFERENCES files(id),
  notes               TEXT,
  created_by          UUID        REFERENCES users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS credentials (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID        NOT NULL REFERENCES users(id),
  type        TEXT        NOT NULL DEFAULT 'safety_ticket',
  name        TEXT        NOT NULL,
  number TEXT, issuer TEXT,
  issued_on   DATE,
  expires_on  DATE,
  file_id     UUID        REFERENCES files(id),
  notes       TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS credentials_exp_idx ON credentials (expires_on);

-- ───────────────────────── library, notifications, settings ─────────────────────────
CREATE TABLE IF NOT EXISTS library_items (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind        TEXT        NOT NULL CHECK (kind IN ('procedure', 'examination_std', 'acceptance_std', 'client_spec')),
  category    TEXT        NOT NULL DEFAULT 'Other',
  code        TEXT        NOT NULL,
  title TEXT, revision TEXT,
  methods     JSONB       NOT NULL DEFAULT '[]',                -- [] = all methods
  client_id   UUID        REFERENCES clients(id),
  is_active   BOOLEAN     NOT NULL DEFAULT TRUE,
  created_by  UUID        REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS library_kind_idx ON library_items (kind, is_active);

CREATE TABLE IF NOT EXISTS notifications (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        TEXT        NOT NULL,
  title       TEXT        NOT NULL,
  body TEXT, link TEXT,
  is_read     BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications (user_id, is_read);

CREATE TABLE IF NOT EXISTS reminder_log (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind       TEXT        NOT NULL,
  entity_id  TEXT        NOT NULL,
  bucket     TEXT        NOT NULL,
  sent_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (kind, entity_id, bucket)
);

-- Company settings (key = 'company'), AI provider settings (key = 'ai'), sign-up mode, etc.
CREATE TABLE IF NOT EXISTS settings (
  key         TEXT PRIMARY KEY,
  value       JSONB       NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_log (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID        REFERENCES users(id) ON DELETE SET NULL,
  action       TEXT        NOT NULL,
  entity_type  TEXT        NOT NULL,
  entity_id    TEXT,
  details      JSONB,
  ip           TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS audit_entity_idx ON audit_log (entity_type, entity_id);
