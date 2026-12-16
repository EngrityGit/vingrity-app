-- Vingrity NDT — migration 002
--   1. Two new report types: Coating Inspection (CI) and Third Party Inspection (TPI)
--   2. Timesheets (one per technician, per job, per day) and the clock-in / clock-out time entries behind them
--   3. A few starter standards for the new report types
-- Safe to run more than once. Applied automatically on server start (or with `npm run db:migrate`).

-- ───────────────────────── 1. report types ─────────────────────────
ALTER TABLE reports DROP CONSTRAINT IF EXISTS reports_type_check;
ALTER TABLE reports ADD CONSTRAINT reports_type_check CHECK (type IN ('MT', 'PT', 'UT', 'VT', 'RT', 'CI', 'TPI'));

-- ───────────────────────── 2. timesheets ─────────────────────────
CREATE TABLE IF NOT EXISTS timesheets (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sheet_number          TEXT        NOT NULL UNIQUE,                 -- e.g. TT-120726-PJ-01
  job_id                UUID        NOT NULL REFERENCES jobs(id),
  user_id               UUID        NOT NULL REFERENCES users(id),
  work_date             DATE        NOT NULL,
  status                TEXT        NOT NULL DEFAULT 'draft'
                          CHECK (status IN ('draft', 'pending_review', 'approved', 'rejected')),
  data                  JSONB       NOT NULL DEFAULT '{}',            -- location, scope, PO, equipment, RT film, hazard assessment, crew ...
  technician_signature  TEXT,                                         -- PNG data URL
  technician_signed_at  TIMESTAMPTZ,
  client_rep_name       TEXT,
  client_signature      TEXT,                                         -- PNG data URL (optional)
  client_signed_at      TIMESTAMPTZ,
  submitted_at          TIMESTAMPTZ,
  approved_at           TIMESTAMPTZ,
  approved_by           UUID        REFERENCES users(id),
  reviewed_at           TIMESTAMPTZ,
  review_comment        TEXT,
  locked                BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (job_id, user_id, work_date)
);
CREATE INDEX IF NOT EXISTS timesheets_user_idx   ON timesheets (user_id, work_date DESC);
CREATE INDEX IF NOT EXISTS timesheets_job_idx    ON timesheets (job_id);
CREATE INDEX IF NOT EXISTS timesheets_status_idx ON timesheets (status);

CREATE TABLE IF NOT EXISTS time_entries (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  timesheet_id  UUID        NOT NULL REFERENCES timesheets(id) ON DELETE CASCADE,
  job_id        UUID        NOT NULL REFERENCES jobs(id),
  user_id       UUID        NOT NULL REFERENCES users(id),
  client_ref    TEXT        UNIQUE,                                   -- id made on the device; makes offline clock-in / clock-out safe to repeat
  entry_type    TEXT        NOT NULL DEFAULT 'work' CHECK (entry_type IN ('work', 'travel', 'standby')),
  started_at    TIMESTAMPTZ NOT NULL,
  ended_at      TIMESTAMPTZ,                                          -- NULL while the technician is still on the clock
  break_minutes INTEGER     NOT NULL DEFAULT 0 CHECK (break_minutes >= 0),
  note          TEXT,
  source        TEXT        NOT NULL DEFAULT 'clock',                 -- clock | manual
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ended_at IS NULL OR ended_at > started_at)
);
CREATE INDEX IF NOT EXISTS time_entries_sheet_idx ON time_entries (timesheet_id, started_at);
-- a technician can only be on the clock for one job at a time
CREATE UNIQUE INDEX IF NOT EXISTS time_entries_one_running_idx ON time_entries (user_id) WHERE ended_at IS NULL;

-- ───────────────────────── 3. starter standards ─────────────────────────
INSERT INTO library_items (kind, category, code, title, methods)
SELECT v.kind, v.category, v.code, v.title, v.methods::jsonb
FROM (VALUES
  ('examination_std', 'SSPC',  'SSPC-PA 2',       'Measurement of dry coating thickness with magnetic gauges', '["CI"]'),
  ('examination_std', 'SSPC',  'SSPC-PA 17',      'Steel profile / surface roughness / peak count requirements', '["CI"]'),
  ('examination_std', 'ASTM',  'ASTM D7091',      'Nondestructive measurement of dry film thickness', '["CI"]'),
  ('examination_std', 'ASTM',  'ASTM D4417',      'Field measurement of surface profile of blast cleaned steel', '["CI"]'),
  ('examination_std', 'ASTM',  'ASTM D4541',      'Pull-off strength of coatings using portable adhesion testers', '["CI"]'),
  ('examination_std', 'ASTM',  'ASTM D3359',      'Measuring adhesion by tape test', '["CI"]'),
  ('examination_std', 'ASTM',  'ASTM D5162',      'Discontinuity (holiday) testing of nonconductive coatings on metallic substrates', '["CI"]'),
  ('examination_std', 'ISO',   'ISO 8501-1',      'Visual assessment of surface cleanliness (rust grades and preparation grades)', '["CI"]'),
  ('examination_std', 'ISO',   'ISO 8502-4',      'Guidance on estimating the probability of condensation', '["CI"]'),
  ('examination_std', 'ISO',   'ISO 19840',       'Measurement of dry film thickness on rough surfaces', '["CI"]'),
  ('acceptance_std',  'SSPC',  'SSPC-SP 1',       'Solvent cleaning', '["CI"]'),
  ('acceptance_std',  'SSPC',  'SSPC-SP 6 / NACE No. 3',  'Commercial blast cleaning', '["CI"]'),
  ('acceptance_std',  'SSPC',  'SSPC-SP 10 / NACE No. 2', 'Near-white metal blast cleaning', '["CI"]'),
  ('acceptance_std',  'SSPC',  'SSPC-SP 5 / NACE No. 1',  'White metal blast cleaning', '["CI"]'),
  ('acceptance_std',  'NACE',  'NACE SP0188',     'Discontinuity (holiday) testing of new protective coatings on conductive substrates', '["CI"]'),
  ('examination_std', 'ASME',  'ASME VIII, Div 1',  'Pressure vessels: fabrication and inspection', '["TPI"]'),
  ('examination_std', 'ASME',  'ASME B31.3',        'Process piping', '["TPI"]'),
  ('examination_std', 'CSA',   'CSA B51',           'Boiler, pressure vessel and pressure piping code', '["TPI"]'),
  ('examination_std', 'CSA',   'CSA W59',           'Welded steel construction', '["TPI"]'),
  ('examination_std', 'CSA',   'CSA W47.1',         'Certification of companies for fusion welding of steel', '["TPI"]'),
  ('examination_std', 'API',   'API 510 / 570 / 653', 'In-service inspection codes', '["TPI"]'),
  ('examination_std', 'AWS',   'AWS D1.1',          'Structural welding code, steel', '["TPI"]'),
  ('acceptance_std',  'Other', 'Approved ITP',      'Inspection and test plan approved by the client', '["TPI"]'),
  ('acceptance_std',  'Other', 'Client specification', 'As stated in the purchase order or client specification', '["TPI"]')
) AS v(kind, category, code, title, methods)
WHERE NOT EXISTS (SELECT 1 FROM library_items l WHERE l.kind = v.kind AND lower(l.code) = lower(v.code) AND l.client_id IS NULL);
