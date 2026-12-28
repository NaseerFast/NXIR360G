-- NXIR360 Connect — Complete Laragon MySQL Schema
-- Run this once inside HeidiSQL or phpMyAdmin in Laragon.

CREATE DATABASE IF NOT EXISTS nxir360_connect
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE nxir360_connect;

-- 1. Organizations / Tenants
CREATE TABLE IF NOT EXISTS tenants (
  id VARCHAR(64) NOT NULL PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  sector_type ENUM('GOVERNMENT', 'PRIVATE') NOT NULL DEFAULT 'GOVERNMENT',
  code VARCHAR(32) NULL,
  status ENUM('Active', 'Suspended', 'Trial') NOT NULL DEFAULT 'Active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed default SaaS organizations (safe to re-run)
INSERT IGNORE INTO tenants (id, name, sector_type, code, status) VALUES
  ('tenant-gov-ng', 'Federal Infrastructure Authority', 'GOVERNMENT', 'FIA-NG', 'Active'),
  ('tenant-priv-ng', 'Crestline Developments Ltd', 'PRIVATE', 'CDL-NG', 'Active'),
  ('tenant-apex-civil', 'Apex Civil & Roads Construction', 'PRIVATE', 'ACRC-NG', 'Active'),
  ('tenant-meridian-eng', 'Meridian Engineering Partners', 'PRIVATE', 'MEP-NG', 'Active');

-- 2. Users (Tenant Role + Platform Master Admin Sub-Role)
CREATE TABLE IF NOT EXISTS users (
  uid VARCHAR(64) NOT NULL PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL DEFAULT 'tenant-gov-ng',
  name VARCHAR(160) NOT NULL,
  email VARCHAR(200) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM(
    'Administrator',
    'Executive',
    'Project Manager',
    'Site Engineer',
    'Consultant',
    'Finance'
  ) NOT NULL DEFAULT 'Site Engineer',
  platform_role ENUM(
    'None',
    'Master Admin',
    'Platform Operations',
    'Platform Support',
    'Platform Billing',
    'Platform Auditor'
  ) NOT NULL DEFAULT 'None',
  organisation VARCHAR(160) NOT NULL DEFAULT 'NXIR360 Infrastructure Ltd',
  account_status ENUM('Active', 'Suspended', 'Pending') NOT NULL DEFAULT 'Active',
  assigned_project_ids JSON NULL,
  last_login_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_tenant (tenant_id),
  INDEX idx_users_platform_role (platform_role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Bearer Session Tokens (SHA-256 hashed)
CREATE TABLE IF NOT EXISTS user_sessions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_user_sessions_user (user_id),
  INDEX idx_user_sessions_expires (expires_at),
  CONSTRAINT fk_user_sessions_user
    FOREIGN KEY (user_id) REFERENCES users(uid)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Projects (Tenant Isolated)
CREATE TABLE IF NOT EXISTS projects (
  id VARCHAR(128) NOT NULL PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  title VARCHAR(200) NOT NULL,
  reference_no VARCHAR(64) NULL,
  state_or_region VARCHAR(80) NULL,
  lga_or_zone VARCHAR(120) NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'Active',
  contract_value DECIMAL(18,2) NOT NULL DEFAULT 0,
  weighted_progress DECIMAL(6,2) NOT NULL DEFAULT 0,
  health_score DECIMAL(6,2) NOT NULL DEFAULT 100,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_projects_tenant (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Field Reports (Deduplicated via client_request_id)
CREATE TABLE IF NOT EXISTS field_reports (
  id VARCHAR(128) NOT NULL PRIMARY KEY,
  client_request_id VARCHAR(128) NOT NULL UNIQUE,
  tenant_id VARCHAR(64) NOT NULL,
  project_id VARCHAR(128) NOT NULL,
  site_id VARCHAR(128) NULL,
  submitted_by VARCHAR(160) NOT NULL DEFAULT 'Unknown',
  role VARCHAR(64) NOT NULL DEFAULT 'Site Engineer',
  weather VARCHAR(80) NULL,
  latitude DECIMAL(10,7) NULL,
  longitude DECIMAL(10,7) NULL,
  review_status VARCHAR(40) NOT NULL DEFAULT 'Pending',
  payload_json JSON NULL,
  submitted_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_reports_tenant (tenant_id),
  INDEX idx_reports_project (project_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Commercial Records (IPCs & Variations)
CREATE TABLE IF NOT EXISTS commercial_records (
  id VARCHAR(128) NOT NULL PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  project_id VARCHAR(128) NOT NULL,
  record_type ENUM('IPC', 'VARIATION') NOT NULL,
  reference_code VARCHAR(64) NOT NULL,
  amount DECIMAL(18,2) NOT NULL DEFAULT 0,
  status VARCHAR(40) NOT NULL,
  metadata_json JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_commercial_tenant (tenant_id),
  INDEX idx_commercial_project (project_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Append-Only Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  tenant_id VARCHAR(64) NOT NULL,
  actor_email VARCHAR(200) NOT NULL,
  actor_role VARCHAR(64) NOT NULL,
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id VARCHAR(128) NOT NULL,
  details_json JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_tenant (tenant_id),
  INDEX idx_audit_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
