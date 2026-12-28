-- NXIR360 Connect — Assign Tenant Roles & Platform Sub-Roles to Seeded Demo Users
-- Run this once in HeidiSQL / phpMyAdmin on your `nxir360_connect` database
-- AFTER running the demo user registration (so every account has its proper role).

-- Tenant 1: Federal Infrastructure Authority (6 Org Roles)
UPDATE users SET tenant_id = 'tenant-gov-ng', role = 'Administrator',   platform_role = 'None', account_status = 'Active' WHERE email = 'admin.gov@nxir360.demo';
UPDATE users SET tenant_id = 'tenant-gov-ng', role = 'Executive',       platform_role = 'None', account_status = 'Active' WHERE email = 'exec.gov@nxir360.demo';
UPDATE users SET tenant_id = 'tenant-gov-ng', role = 'Project Manager', platform_role = 'None', account_status = 'Active' WHERE email = 'pm.gov@nxir360.demo';
UPDATE users SET tenant_id = 'tenant-gov-ng', role = 'Site Engineer',   platform_role = 'None', account_status = 'Active' WHERE email = 'engineer.gov@nxir360.demo';
UPDATE users SET tenant_id = 'tenant-gov-ng', role = 'Consultant',      platform_role = 'None', account_status = 'Active' WHERE email = 'consultant.gov@nxir360.demo';
UPDATE users SET tenant_id = 'tenant-gov-ng', role = 'Finance',         platform_role = 'None', account_status = 'Active' WHERE email = 'finance.gov@nxir360.demo';

-- Independent Client Organization Administrators (Tenant-Isolated)
UPDATE users SET tenant_id = 'tenant-priv-ng',     role = 'Administrator', platform_role = 'None', account_status = 'Active' WHERE email = 'admin.crestline@nxir360.demo';
UPDATE users SET tenant_id = 'tenant-apex-civil',  role = 'Administrator', platform_role = 'None', account_status = 'Active' WHERE email = 'admin.apex@nxir360.demo';
UPDATE users SET tenant_id = 'tenant-meridian-eng', role = 'Administrator', platform_role = 'None', account_status = 'Active' WHERE email = 'admin.meridian@nxir360.demo';

-- Platform Sub-Roles under Master Admin
UPDATE users SET tenant_id = 'tenant-gov-ng', role = 'Administrator',   platform_role = 'Platform Operations', account_status = 'Active' WHERE email = 'ops.platform@nxir360.demo';
UPDATE users SET tenant_id = 'tenant-gov-ng', role = 'Project Manager', platform_role = 'Platform Support',    account_status = 'Active' WHERE email = 'support.platform@nxir360.demo';
UPDATE users SET tenant_id = 'tenant-gov-ng', role = 'Finance',         platform_role = 'Platform Billing',    account_status = 'Active' WHERE email = 'billing.platform@nxir360.demo';
UPDATE users SET tenant_id = 'tenant-gov-ng', role = 'Consultant',      platform_role = 'Platform Auditor',    account_status = 'Active' WHERE email = 'auditor.platform@nxir360.demo';

-- Verify seeded accounts
SELECT uid, email, name, tenant_id, role, platform_role, account_status
FROM users
ORDER BY platform_role DESC, tenant_id, role;
