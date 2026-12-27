-- NXIR360 Connect — Laragon MySQL Authentication & Multi-Tenant RBAC Schema
-- Run this once inside your Laragon MySQL database (nxir360_connect) via HeidiSQL or phpMyAdmin.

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

-- If you already created the `users` table from an earlier version without `platform_role`,
-- run this single statement once:
-- ALTER TABLE users
--   ADD COLUMN platform_role ENUM(
--     'None',
--     'Master Admin',
--     'Platform Operations',
--     'Platform Support',
--     'Platform Billing',
--     'Platform Auditor'
--   ) NOT NULL DEFAULT 'None' AFTER role;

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
