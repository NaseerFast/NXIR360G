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
      'Finance',
      'Quantity Surveyor',
      'HSE Officer',
      'Subcontractor',
      'External Auditor',
      'QA/QC Inspector',
      'Document Controller',
      'Procurement Officer'
    )),
  platform_role VARCHAR(32) NOT NULL DEFAULT 'None'
    CHECK (platform_role IN (
      'None',
      'Master Admin',
      'Platform Operations',
      'Platform Support',
      'Platform Billing',
      'Platform Auditor',
      'Sales / Demo Manager'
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

-- 8. Procurement Tenders / RFPs
CREATE TABLE IF NOT EXISTS tenders (
  id VARCHAR(128) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  reference_code VARCHAR(64) NOT NULL,
  title VARCHAR(200) NOT NULL,
  client_mda VARCHAR(160),
  estimated_value NUMERIC(18,2) NOT NULL DEFAULT 0,
  closing_date VARCHAR(32),
  status VARCHAR(40) NOT NULL DEFAULT 'Draft',
  visibility VARCHAR(16) NOT NULL DEFAULT 'Open',
  awarded_bid_id VARCHAR(128),
  awarded_contractor_name VARCHAR(160),
  awarded_value NUMERIC(18,2),
  metadata_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tenders_tenant ON tenders (tenant_id);

-- 9. Contractor Statutory Compliance Vault
CREATE TABLE IF NOT EXISTS compliance_docs (
  id VARCHAR(128) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  contractor_uid VARCHAR(128) NOT NULL,
  contractor_name VARCHAR(160) NOT NULL,
  doc_type VARCHAR(32) NOT NULL,
  reference_no VARCHAR(80) NOT NULL,
  expiry_date VARCHAR(40) NOT NULL,
  file_url VARCHAR(500),
  status VARCHAR(24) NOT NULL DEFAULT 'Valid',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_compliance_tenant ON compliance_docs (tenant_id);

-- 10. Site Visitors Log
CREATE TABLE IF NOT EXISTS site_visitors (
  id VARCHAR(128) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  project_id VARCHAR(128) NOT NULL,
  site_id VARCHAR(128) NOT NULL,
  visitor_name VARCHAR(160) NOT NULL,
  organization VARCHAR(160) NOT NULL,
  purpose VARCHAR(500),
  badge_no VARCHAR(64),
  approved_by VARCHAR(160),
  check_in_date VARCHAR(40) NOT NULL,
  check_out_date VARCHAR(40),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_visitors_tenant ON site_visitors (tenant_id);
CREATE INDEX IF NOT EXISTS idx_visitors_project ON site_visitors (project_id);

-- 11. Occupational HSE Safety Incidents
CREATE TABLE IF NOT EXISTS safety_incidents (
  id VARCHAR(128) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  project_id VARCHAR(128) NOT NULL,
  site_id VARCHAR(128) NOT NULL,
  incident_date VARCHAR(40) NOT NULL,
  severity VARCHAR(16) NOT NULL CHECK (severity IN ('Low', 'Medium', 'High', 'Critical')),
  description TEXT NOT NULL,
  reported_by VARCHAR(160) NOT NULL,
  corrective_action TEXT NOT NULL,
  status VARCHAR(24) NOT NULL CHECK (status IN ('Open', 'Investigating', 'Resolved')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_incidents_tenant ON safety_incidents (tenant_id);
CREATE INDEX IF NOT EXISTS idx_incidents_project ON safety_incidents (project_id);

-- 12. Subcontractor Milestone Drawdown Claims
CREATE TABLE IF NOT EXISTS milestone_claims (
  id VARCHAR(128) PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  project_id VARCHAR(128) NOT NULL,
  tender_id VARCHAR(128),
  claimant_uid VARCHAR(128) NOT NULL,
  claimant_name VARCHAR(160) NOT NULL,
  claim_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  description TEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'Submitted',
  linked_payment_certificate_id VARCHAR(128),
  submitted_at VARCHAR(40) NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_claims_tenant ON milestone_claims (tenant_id);
CREATE INDEX IF NOT EXISTS idx_claims_project ON milestone_claims (project_id);

