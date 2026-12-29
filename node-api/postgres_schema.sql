-- NG3GRIDX — PostgreSQL Schema (Equivalent to laragon-setup/full_schema.sql)
-- Run once against your PostgreSQL database:
--   psql -U <user> -d <database> -f postgres_schema.sql

-- 1. Organizations / Tenants
CREATE TABLE IF NOT EXISTS tenants (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  sector_type VARCHAR(16) NOT NULL DEFAULT 'GOVERNMENT'
    CHECK (sector_type IN ('GOVERNMENT', 'PRIVATE')),
  code VARCHAR(32),
  status VARCHAR(16) NOT NULL DEFAULT 'Active'
    CHECK (status IN ('Active', 'Suspended', 'Trial')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed default SaaS organizations (safe to re-run)
INSERT INTO tenants (id, name, sector_type, code, status) VALUES
  ('tenant-gov-ng', 'Federal Infrastructure Authority', 'GOVERNMENT', 'FIA-NG', 'Active'),
  ('tenant-priv-ng', 'Crestline Developments Ltd', 'PRIVATE', 'CDL-NG', 'Active'),
  ('tenant-apex-civil', 'Apex Civil & Roads Construction', 'PRIVATE', 'ACRC-NG', 'Active'),
  ('tenant-meridian-eng', 'Meridian Engineering Partners', 'PRIVATE', 'MEP-NG', 'Active')
ON CONFLICT (id) DO NOTHING;

-- 2. Users (Tenant Role + Platform Master Admin Sub-Role)
CREATE TABLE IF NOT EXISTS users (
  uid VARCHAR(64) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL DEFAULT 'tenant-gov-ng',
  name VARCHAR(160) NOT NULL,
  email VARCHAR(200) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(32) NOT NULL DEFAULT 'Site Engineer'
    CHECK (role IN (
      'Administrator',
      'Executive',
      'Project Manager',
      'Site Engineer',
      'Consultant',
      'Finance'
    )),
  platform_role VARCHAR(32) NOT NULL DEFAULT 'None'
    CHECK (platform_role IN (
      'None',
      'Master Admin',
      'Platform Operations',
      'Platform Support',
      'Platform Billing',
      'Platform Auditor'
    )),
  organisation VARCHAR(160) NOT NULL DEFAULT 'NG3GRIDX Infrastructure Ltd',
  account_status VARCHAR(16) NOT NULL DEFAULT 'Active'
    CHECK (account_status IN ('Active', 'Suspended', 'Pending')),
  assigned_project_ids JSONB DEFAULT '[]'::jsonb,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_tenant ON users (tenant_id);
CREATE INDEX IF NOT EXISTS idx_users_platform_role ON users (platform_role);

-- 3. Bearer Session Tokens (SHA-256 hashed)
CREATE TABLE IF NOT EXISTS user_sessions (
  id BIGSERIAL PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions (user_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expires ON user_sessions (expires_at);

-- 4. Projects (Tenant Isolated)
CREATE TABLE IF NOT EXISTS projects (
  id VARCHAR(128) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  title VARCHAR(200) NOT NULL,
  reference_no VARCHAR(64),
  state_or_region VARCHAR(80),
  lga_or_zone VARCHAR(120),
  status VARCHAR(40) NOT NULL DEFAULT 'Active',
  contract_value NUMERIC(18,2) NOT NULL DEFAULT 0,
  weighted_progress NUMERIC(6,2) NOT NULL DEFAULT 0,
  health_score NUMERIC(6,2) NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_projects_tenant ON projects (tenant_id);

-- 5. Field Reports (Deduplicated via client_request_id)
CREATE TABLE IF NOT EXISTS field_reports (
  id VARCHAR(128) PRIMARY KEY,
  client_request_id VARCHAR(128) NOT NULL UNIQUE,
  tenant_id VARCHAR(64) NOT NULL,
  project_id VARCHAR(128) NOT NULL,
  site_id VARCHAR(128),
  submitted_by VARCHAR(160) NOT NULL DEFAULT 'Unknown',
  role VARCHAR(64) NOT NULL DEFAULT 'Site Engineer',
  weather VARCHAR(80),
  latitude NUMERIC(10,7),
  longitude NUMERIC(10,7),
  review_status VARCHAR(40) NOT NULL DEFAULT 'Pending',
  payload_json JSONB,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reports_tenant ON field_reports (tenant_id);
CREATE INDEX IF NOT EXISTS idx_reports_project ON field_reports (project_id);

-- 6. Commercial Records (IPCs & Variations)
CREATE TABLE IF NOT EXISTS commercial_records (
  id VARCHAR(128) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  project_id VARCHAR(128) NOT NULL,
  record_type VARCHAR(16) NOT NULL CHECK (record_type IN ('IPC', 'VARIATION')),
  reference_code VARCHAR(64) NOT NULL,
  amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  status VARCHAR(40) NOT NULL,
  metadata_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_commercial_tenant ON commercial_records (tenant_id);
CREATE INDEX IF NOT EXISTS idx_commercial_project ON commercial_records (project_id);

-- 7. Append-Only Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  actor_email VARCHAR(200) NOT NULL,
  actor_role VARCHAR(64) NOT NULL,
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id VARCHAR(128) NOT NULL,
  details_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_tenant ON audit_logs (tenant_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs (created_at);
