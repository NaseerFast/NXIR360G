/**
 * NG3GRIDX — Standalone Node.js (Express) + PostgreSQL / MySQL API
 *
 * Replaces laragon-setup/api.php and auth_routes.php with a single unified
 * Node.js backend that supports both PostgreSQL (DB_CLIENT=postgres) and
 * MySQL (DB_CLIENT=mysql), while keeping Cloud Firestore + Firebase Auth
 * as the live primary source of truth.
 *
 * Compatible with BOTH:
 *   - Legacy query routing:  GET/POST /api.php?route=... or /nxir360-api/api.php?route=...
 *   - Clean REST paths:      GET/POST /api/health, /api/projects, /api/auth/login, etc.
 */

import 'dotenv/config';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import express from 'express';
import cors from 'cors';
import pg from 'pg';
import mysql from 'mysql2/promise';

const scryptAsync = promisify(crypto.scrypt);

// ---------------------------------------------------------------------------
// Configuration (strictly from process.env)
// ---------------------------------------------------------------------------
const PORT = Number.parseInt(process.env.PORT || '4000', 10);
const DB_CLIENT = (process.env.DB_CLIENT || 'postgres').trim().toLowerCase();
const DEFAULT_TENANT_ID = 'tenant-gov-ng';
const DEFAULT_ORG_NAME = 'NG3GRIDX Infrastructure Ltd';
const SESSION_TTL_HOURS = Math.max(1, Number.parseInt(process.env.SESSION_TTL_HOURS || '12', 10) || 12);
const BOOTSTRAP_MASTER_EMAIL = (process.env.BOOTSTRAP_MASTER_EMAIL || '').trim().toLowerCase();
const REQUIRE_AUTH_ON_DATA_ROUTES = (process.env.REQUIRE_AUTH_ON_DATA_ROUTES || 'true').trim().toLowerCase() !== 'false';
const FIREBASE_PROJECT_ID = (process.env.FIREBASE_PROJECT_ID || '').trim();
const FIREBASE_REQUIRE_EMAIL_VERIFIED = (process.env.FIREBASE_REQUIRE_EMAIL_VERIFIED || 'true').trim().toLowerCase() !== 'false';
const GOOGLE_SECURETOKEN_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

if (DB_CLIENT !== 'postgres' && DB_CLIENT !== 'mysql') {
  console.error(`Invalid DB_CLIENT "${DB_CLIENT}". Expected "postgres" or "mysql".`);
  process.exit(1);
}

const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000')
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);

// ---------------------------------------------------------------------------
// RBAC Constants (mirrors laragon-setup/auth_routes.php)
// ---------------------------------------------------------------------------
const ORG_ROLES = [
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
  'Procurement Officer',
];

const PLATFORM_ROLES = [
  'None',
  'Master Admin',
  'Platform Operations',
  'Platform Support',
  'Platform Billing',
  'Platform Auditor',
  'Sales / Demo Manager',
];

const ACCOUNT_STATUSES = ['Active', 'Suspended', 'Pending'];
const SECTOR_TYPES = ['GOVERNMENT', 'PRIVATE'];
const COMMERCIAL_TYPES = ['IPC', 'VARIATION'];

const ROLE_PERMISSIONS = {
  Administrator: [
    'dashboard.view', 'projects.view', 'projects.manage', 'projects.delete',
    'map.view', 'fieldReport.submit', 'reviewQueue.view', 'reviewQueue.act',
    'evidence.view', 'evidence.verify', 'risks.view', 'risks.manage',
    'inspections.view', 'inspections.conduct', 'instructions.view',
    'instructions.issue', 'finance.view', 'finance.manage',
    'tenders.view', 'tenders.manage', 'tenders.evaluate.technical',
    'tenders.evaluate.financial', 'tenders.award',
    'reports.view', 'reports.export', 'users.manage', 'settings.manage', 'demo.seed',
  ],
  Executive: [
    'dashboard.view', 'projects.view', 'map.view', 'evidence.view',
    'risks.view', 'inspections.view', 'instructions.view',
    'finance.view', 'tenders.view', 'tenders.award', 'reports.view', 'reports.export',
  ],
  'Project Manager': [
    'dashboard.view', 'projects.view', 'projects.manage', 'map.view',
    'fieldReport.submit', 'reviewQueue.view', 'reviewQueue.act',
    'evidence.view', 'evidence.verify', 'risks.view', 'risks.manage',
    'inspections.view', 'inspections.conduct', 'instructions.view',
    'instructions.issue', 'finance.view', 'finance.manage',
    'tenders.view', 'tenders.manage', 'tenders.evaluate.technical',
    'reports.view', 'reports.export', 'demo.seed',
  ],
  'Site Engineer': [
    'dashboard.view', 'projects.view', 'map.view', 'fieldReport.submit',
    'evidence.view', 'risks.view', 'risks.manage',
    'inspections.view', 'instructions.view',
  ],
  Consultant: [
    'dashboard.view', 'projects.view', 'map.view', 'fieldReport.submit',
    'reviewQueue.view', 'reviewQueue.act', 'evidence.view', 'evidence.verify',
    'risks.view', 'risks.manage', 'inspections.view', 'inspections.conduct',
    'instructions.view', 'instructions.issue', 'finance.view',
    'tenders.view', 'tenders.evaluate.technical',
    'reports.view', 'reports.export',
  ],
  Finance: [
    'dashboard.view', 'projects.view', 'map.view', 'evidence.view',
    'risks.view', 'finance.view', 'finance.manage',
    'tenders.view', 'tenders.evaluate.financial',
    'reports.view', 'reports.export',
  ],
  'Quantity Surveyor': [
    'dashboard.view', 'projects.view', 'map.view', 'evidence.view',
    'risks.view', 'inspections.view', 'instructions.view', 'finance.view',
    'finance.manage', 'tenders.view', 'tenders.evaluate.financial',
    'reports.view', 'reports.export',
  ],
  'HSE Officer': [
    'dashboard.view', 'projects.view', 'map.view', 'fieldReport.submit',
    'evidence.view', 'risks.view', 'risks.manage',
    'inspections.view', 'inspections.conduct', 'instructions.view',
    'tenders.view', 'tenders.evaluate.technical', 'reports.view',
  ],
  Subcontractor: [
    'projects.view', 'map.view', 'fieldReport.submit',
    'evidence.view', 'risks.view', 'inspections.view',
    'instructions.view', 'tenders.view', 'tenders.bid',
  ],
  'External Auditor': [
    'dashboard.view', 'projects.view', 'map.view', 'evidence.view',
    'risks.view', 'inspections.view', 'instructions.view',
    'finance.view', 'tenders.view', 'reports.view', 'reports.export',
  ],
  'QA/QC Inspector': [
    'dashboard.view', 'projects.view', 'map.view', 'reviewQueue.view',
    'reviewQueue.act', 'evidence.view', 'evidence.verify',
    'risks.view', 'risks.manage', 'inspections.view', 'inspections.conduct',
    'instructions.view', 'tenders.view', 'tenders.evaluate.technical', 'reports.view',
  ],
  'Document Controller': [
    'dashboard.view', 'projects.view', 'map.view', 'evidence.view',
    'risks.view', 'inspections.view', 'instructions.view',
    'tenders.view', 'reports.view', 'reports.export',
  ],
  'Procurement Officer': [
    'dashboard.view', 'projects.view', 'map.view', 'evidence.view',
    'risks.view', 'instructions.view', 'finance.view',
    'tenders.view', 'tenders.manage', 'tenders.evaluate.technical',
    'tenders.evaluate.financial', 'reports.view', 'reports.export',
  ],
};

const PLATFORM_PERMISSIONS = {
  'Master Admin': [
    'platform.console', 'platform.tenants.create', 'platform.tenants.edit',
    'platform.tenants.delete', 'platform.tenants.switch',
    'platform.staff.manage', 'platform.billing.manage', 'platform.audit.view', 'platform.demo.manage',
  ],
  'Platform Operations': [
    'platform.console', 'platform.tenants.create', 'platform.tenants.edit',
    'platform.tenants.switch', 'platform.audit.view', 'platform.demo.manage',
  ],
  'Platform Support': ['platform.console', 'platform.tenants.switch', 'platform.demo.manage'],
  'Platform Billing': ['platform.console', 'platform.billing.manage', 'platform.tenants.edit'],
  'Platform Auditor': ['platform.console', 'platform.audit.view', 'platform.tenants.switch'],
  'Sales / Demo Manager': ['platform.console', 'platform.demo.manage'],
  None: [],
};

// ---------------------------------------------------------------------------
// Database Pool Adapter (PostgreSQL or MySQL)
// ---------------------------------------------------------------------------
const isPg = DB_CLIENT === 'postgres';

const pool = isPg
  ? new pg.Pool({
      host: process.env.PG_HOST || '127.0.0.1',
      port: Number.parseInt(process.env.PG_PORT || '5432', 10),
      database: process.env.PG_DATABASE || 'ng3gridx_connect',
      user: process.env.PG_USER || undefined,
      password: process.env.PG_PASSWORD || undefined,
      ssl: process.env.PG_SSL === 'true' ? { rejectUnauthorized: true } : false,
      max: 10,
      idleTimeoutMillis: 30000,
    })
  : mysql.createPool({
      host: process.env.MYSQL_HOST || '127.0.0.1',
      port: Number.parseInt(process.env.MYSQL_PORT || '3306', 10),
      database: process.env.MYSQL_DATABASE || 'nxir360_connect',
      user: process.env.MYSQL_USER || undefined,
      password: process.env.MYSQL_PASSWORD || undefined,
      charset: 'utf8mb4',
      waitForConnections: true,
      connectionLimit: 10,
    });

/**
 * Converts `?` positional placeholders to `$1, $2...` for PostgreSQL
 * while leaving single-quoted string literals untouched.
 */
function toPgPlaceholders(sql) {
  let idx = 0;
  let inSingleQuote = false;
  let out = '';
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" && sql[i - 1] !== '\\') {
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

async function dbQuery(sql, params = []) {
  if (isPg) {
    const result = await pool.query(toPgPlaceholders(sql), params);
    return { rows: result.rows, rowCount: result.rowCount ?? 0 };
  }
  const [rows] = await pool.execute(sql, params);
  if (Array.isArray(rows)) {
    return { rows, rowCount: rows.length };
  }
  return { rows: [], rowCount: rows.affectedRows ?? 0 };
}

async function dbClose() {
  if (pool && typeof pool.end === 'function') {
    await pool.end();
  }
}

// ---------------------------------------------------------------------------
// Security & Validation Helpers
// ---------------------------------------------------------------------------
async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, salt, 64);
  return `scrypt$${salt}$${Buffer.from(derived).toString('hex')}`;
}

async function verifyPassword(password, storedHash) {
  if (typeof storedHash !== 'string' || !storedHash.startsWith('scrypt$')) {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, hexKey] = parts;
  if (!salt || !hexKey) return false;
  const derived = Buffer.from(await scryptAsync(password, salt, 64));
  const expected = Buffer.from(hexKey, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function validTenantId(raw) {
  const trimmed = String(raw || '').trim();
  return /^[a-zA-Z0-9_-]{1,64}$/.test(trimmed) ? trimmed : DEFAULT_TENANT_ID;
}

function strictTenantId(raw) {
  const trimmed = String(raw || '').trim();
  return /^[a-zA-Z0-9_-]{1,64}$/.test(trimmed) ? trimmed : null;
}

function isValidEmail(email) {
  return typeof email === 'string' && email.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function asString(value, fallback = '', maxLen = 255) {
  if (value === null || value === undefined) return fallback;
  return String(value).trim().slice(0, maxLen);
}

function asFiniteNumber(value, fallback = 0) {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function asNullableNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function asIsoDateTime(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function toDbDateTime(date) {
  const d = date instanceof Date ? date : new Date(date);
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  return isPg ? safe.toISOString() : safe.toISOString().slice(0, 19).replace('T', ' ');
}

function parseJsonColumn(raw, fallback) {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function extractBearerToken(req) {
  const header = String(req.headers.authorization || '').trim();
  const match = header.match(/^Bearer\s+([a-f0-9]{64})$/i);
  return match ? match[1] : null;
}

function extractRawBearer(req) {
  const header = String(req.headers.authorization || '').trim();
  const match = header.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
}

// ---------------------------------------------------------------------------
// Firebase ID Token Verification (pure Node.js crypto + Google x509 certs)
// ---------------------------------------------------------------------------
let cachedGoogleCerts = { certs: null, expiresAt: 0, lastAttemptAt: 0 };

function parseMaxAgeSeconds(cacheControlHeader) {
  const match = String(cacheControlHeader || '').match(/max-age=(\d+)/i);
  const parsed = match ? Number.parseInt(match[1], 10) : 3600;
  if (!Number.isFinite(parsed) || parsed < 60) return 3600;
  return Math.min(parsed, 86400);
}

async function fetchGoogleSecureTokenCerts(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedGoogleCerts.certs && now < cachedGoogleCerts.expiresAt) {
    return cachedGoogleCerts.certs;
  }
  // Rate-limit forced refreshes during key rotation to prevent upstream storms
  if (forceRefresh && now - cachedGoogleCerts.lastAttemptAt < 10_000 && cachedGoogleCerts.certs) {
    return cachedGoogleCerts.certs;
  }
  cachedGoogleCerts.lastAttemptAt = now;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(GOOGLE_SECURETOKEN_CERTS_URL, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) {
      throw new Error(`Cert endpoint returned ${resp.status}`);
    }
    const json = await resp.json();
    if (!json || typeof json !== 'object' || Array.isArray(json)) {
      throw new Error('Invalid cert response shape');
    }
    const maxAgeSec = parseMaxAgeSeconds(resp.headers.get('cache-control'));
    cachedGoogleCerts = {
      certs: json,
      expiresAt: now + maxAgeSec * 1000,
      lastAttemptAt: now,
    };
    return json;
  } finally {
    clearTimeout(timer);
  }
}

function decodeBase64UrlJson(segment) {
  const buf = Buffer.from(segment, 'base64url');
  return JSON.parse(buf.toString('utf8'));
}

async function verifyFirebaseIdToken(token) {
  if (!FIREBASE_PROJECT_ID) return null;
  if (typeof token !== 'string' || token.length < 32 || token.length > 8192) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  let header;
  let payload;
  try {
    header = decodeBase64UrlJson(headerB64);
    payload = decodeBase64UrlJson(payloadB64);
  } catch {
    return null;
  }

  // Enforce RS256 and a valid key ID strictly (reject alg:none / HS256 / confusion)
  if (!header || header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
  if (!payload || typeof payload !== 'object') return null;
  if (payload.aud !== FIREBASE_PROJECT_ID) return null;
  if (payload.iss !== expectedIssuer) return null;
  if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 128) return null;
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp <= nowSec) return null;
  if (typeof payload.iat !== 'number' || !Number.isFinite(payload.iat) || payload.iat > nowSec + 60) return null;
  if (payload.auth_time !== undefined && (typeof payload.auth_time !== 'number' || payload.auth_time > nowSec + 60)) {
    return null;
  }

  let certs;
  try {
    certs = await fetchGoogleSecureTokenCerts(false);
    if (!Object.hasOwn(certs, header.kid) || typeof certs[header.kid] !== 'string') {
      certs = await fetchGoogleSecureTokenCerts(true);
    }
  } catch {
    return null;
  }
  const certPem = Object.hasOwn(certs, header.kid) ? certs[header.kid] : null;
  if (typeof certPem !== 'string' || !certPem.includes('BEGIN CERTIFICATE')) {
    return null;
  }

  const signature = Buffer.from(sigB64, 'base64url');
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  let signatureValid = false;
  try {
    signatureValid = verifier.verify(certPem, signature);
  } catch {
    signatureValid = false;
  }
  if (!signatureValid) return null;

  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const emailVerified = payload.email_verified === true;
  if (FIREBASE_REQUIRE_EMAIL_VERIFIED && (!emailVerified || !isValidEmail(email))) {
    return null;
  }

  return {
    uid: payload.sub,
    email,
    emailVerified,
    name: typeof payload.name === 'string' ? payload.name.trim().slice(0, 120) : '',
  };
}

async function resolveFirebaseSessionUser(claims) {
  // Match by Firebase UID first for deterministic identity binding
  const byUid = await dbQuery('SELECT * FROM users WHERE uid = ? LIMIT 1', [claims.uid]);
  if (byUid.rows[0]) {
    return { row: byUid.rows[0], authMethod: 'firebase' };
  }

  // Only fall back to email lookup when email_verified is true to prevent account takeover
  if (claims.emailVerified && claims.email) {
    const byEmail = await dbQuery('SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1', [claims.email]);
    if (byEmail.rows[0]) {
      return { row: byEmail.rows[0], authMethod: 'firebase' };
    }
  }

  // Allow configured bootstrap master admin even before first SQL row exists
  if (BOOTSTRAP_MASTER_EMAIL && claims.emailVerified && claims.email === BOOTSTRAP_MASTER_EMAIL) {
    return {
      row: {
        uid: claims.uid,
        tenant_id: DEFAULT_TENANT_ID,
        name: claims.name || claims.email,
        email: claims.email,
        role: 'Administrator',
        platform_role: 'Master Admin',
        organisation: DEFAULT_ORG_NAME,
        account_status: 'Active',
        assigned_project_ids: '[]',
        last_login_at: null,
        created_at: null,
        updated_at: null,
      },
      authMethod: 'firebase',
    };
  }

  return { row: null, notProvisioned: true, authMethod: 'firebase' };
}

function effectiveRoles(row) {
  const email = String(row.email || '').trim().toLowerCase();
  let role = ORG_ROLES.includes(row.role) ? row.role : 'Site Engineer';
  let platformRole = PLATFORM_ROLES.includes(row.platform_role) ? row.platform_role : 'None';
  if (BOOTSTRAP_MASTER_EMAIL && email === BOOTSTRAP_MASTER_EMAIL) {
    role = 'Administrator';
    platformRole = 'Master Admin';
  }
  return { role, platformRole };
}

function resolveAccess(row, tenantRow) {
  const { role, platformRole } = effectiveRoles(row);
  const isPlatformStaff = platformRole !== 'None' && Boolean(PLATFORM_PERMISSIONS[platformRole]);
  const isMasterAdmin = platformRole === 'Master Admin';

  const basePermissions = [...(ROLE_PERMISSIONS[role] || [])];
  if (isPlatformStaff && !basePermissions.includes('tenants.switch')) {
    basePermissions.push('tenants.switch');
  }
  const platformPermissions = PLATFORM_PERMISSIONS[platformRole] || [];

  return {
    tenantId: row.tenant_id || DEFAULT_TENANT_ID,
    tenantName: tenantRow?.name || row.organisation || 'NG3GRIDX Workspace',
    sectorType: tenantRow?.sector_type || 'GOVERNMENT',
    tenantStatus: tenantRow?.status || 'Active',
    role,
    platformRole,
    isPlatformStaff,
    isMasterAdmin,
    canSwitchTenants: platformPermissions.includes('platform.tenants.switch'),
    permissions: basePermissions,
    platformPermissions,
  };
}

function publicUser(row) {
  const { role, platformRole } = effectiveRoles(row);
  const rawAssigned = parseJsonColumn(row.assigned_project_ids, []);
  const assignedProjectIds = Array.isArray(rawAssigned)
    ? rawAssigned.filter((item) => typeof item === 'string')
    : [];

  return {
    uid: row.uid,
    tenantId: row.tenant_id || DEFAULT_TENANT_ID,
    name: row.name,
    email: row.email,
    role,
    platformRole,
    organisation: row.organisation || DEFAULT_ORG_NAME,
    accountStatus: row.account_status,
    assignedProjectIds,
    lastLoginAt: asIsoDateTime(row.last_login_at),
    createdAt: asIsoDateTime(row.created_at),
    updatedAt: asIsoDateTime(row.updated_at),
  };
}

async function fetchTenant(tenantId) {
  const { rows } = await dbQuery('SELECT * FROM tenants WHERE id = ? LIMIT 1', [tenantId]);
  return rows[0] || null;
}

async function issueSession(userId) {
  const nowDb = toDbDateTime(new Date());
  await dbQuery('DELETE FROM user_sessions WHERE user_id = ? AND expires_at <= ?', [userId, nowDb]);

  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = sha256Hex(token);
  const expiresAt = toDbDateTime(new Date(Date.now() + SESSION_TTL_HOURS * 3600 * 1000));

  await dbQuery(
    'INSERT INTO user_sessions (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
    [userId, tokenHash, expiresAt]
  );
  return token;
}

async function getSessionUser(req) {
  const token = extractBearerToken(req);
  if (!token) return null;

  const tokenHash = sha256Hex(token);
  const nowDb = toDbDateTime(new Date());
  const { rows } = await dbQuery(
    `SELECT u.* FROM user_sessions s
     INNER JOIN users u ON u.uid = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ?
     LIMIT 1`,
    [tokenHash, nowDb]
  );
  return rows[0] || null;
}

async function requireAuth(req, res, requestedTenantId = null) {
  let userRow = await getSessionUser(req);
  let authMethod = 'sql-session';

  if (!userRow) {
    const rawBearer = extractRawBearer(req);
    if (rawBearer && rawBearer.includes('.') && FIREBASE_PROJECT_ID) {
      const claims = await verifyFirebaseIdToken(rawBearer);
      if (claims) {
        const resolved = await resolveFirebaseSessionUser(claims);
        if (resolved.notProvisioned) {
          res.status(403).json({
            ok: false,
            error: 'Verified Firebase account is not yet provisioned in this SQL workspace.',
          });
          return null;
        }
        userRow = resolved.row;
        authMethod = 'firebase';
      }
    }
  }

  if (!userRow) {
    res.status(401).json({ ok: false, error: 'Authentication required or session expired.' });
    return null;
  }
  if (userRow.account_status !== 'Active') {
    res.status(403).json({ ok: false, error: 'Account is not active.' });
    return null;
  }

  const tenantRow = await fetchTenant(userRow.tenant_id || DEFAULT_TENANT_ID);
  const access = resolveAccess(userRow, tenantRow);

  if (!access.isPlatformStaff && access.tenantStatus === 'Suspended') {
    res.status(403).json({ ok: false, error: 'Your organization workspace is currently suspended.' });
    return null;
  }

  let effectiveTenantId = access.tenantId;
  if (requestedTenantId !== null && String(requestedTenantId).trim() !== '') {
    const cleanReq = strictTenantId(requestedTenantId);
    if (!cleanReq) {
      res.status(400).json({ ok: false, error: 'Invalid tenant ID format.' });
      return null;
    }
    if (cleanReq !== access.tenantId) {
      if (!access.canSwitchTenants) {
        res.status(403).json({ ok: false, error: 'Cross-tenant access denied.' });
        return null;
      }
      effectiveTenantId = cleanReq;
    }
  }

  return { userRow, user: publicUser(userRow), access, effectiveTenantId, authMethod };
}

async function resolveDataTenant(req, res) {
  const requestedRaw = req.headers['x-tenant-id'] || req.query.tenantId || null;
  if (REQUIRE_AUTH_ON_DATA_ROUTES) {
    const auth = await requireAuth(req, res, requestedRaw ? String(requestedRaw) : null);
    if (!auth) return null;
    return auth.effectiveTenantId;
  }

  const clean = strictTenantId(requestedRaw);
  if (!clean) {
    res.status(400).json({ ok: false, error: 'Missing or invalid X-Tenant-ID header.' });
    return null;
  }
  return clean;
}

// ---------------------------------------------------------------------------
// Unified Route Dispatcher (supports ?route=... and /api/<route>)
// ---------------------------------------------------------------------------
function resolveRoute(req) {
  if (typeof req.query.route === 'string' && req.query.route.trim()) {
    return req.query.route.trim().replace(/^\/+|\/+$/g, '');
  }
  const path = String(req.path || '')
    .replace(/^\/nxir360-api\/api\.php\/?/i, '')
    .replace(/^\/api\.php\/?/i, '')
    .replace(/^\/api\/?/i, '')
    .replace(/^\/+|\/+$/g, '');
  return path || 'health';
}

async function handleApiRequest(req, res) {
  const route = resolveRoute(req);
  const method = req.method.toUpperCase();
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};

  try {
    // 1. Health Check
    if (route === 'health' && method === 'GET') {
      await dbQuery('SELECT 1 AS ok');
      return res.json({
        ok: true,
        service: 'NG3GRIDX Node.js SQL Bridge',
        dbClient: DB_CLIENT,
        authRequiredOnDataRoutes: REQUIRE_AUTH_ON_DATA_ROUTES,
        firebaseIdTokenAuthEnabled: Boolean(FIREBASE_PROJECT_ID),
        timestamp: new Date().toISOString(),
      });
    }

    // 2. Tenants
    if (route === 'tenants') {
      if (method === 'GET') {
        if (REQUIRE_AUTH_ON_DATA_ROUTES) {
          const auth = await requireAuth(req, res);
          if (!auth) return undefined;
          if (auth.access.isPlatformStaff) {
            const { rows } = await dbQuery('SELECT * FROM tenants ORDER BY created_at DESC');
            return res.json({ ok: true, data: rows });
          }
          const tenant = await fetchTenant(auth.access.tenantId);
          return res.json({ ok: true, data: tenant ? [tenant] : [] });
        }
        const { rows } = await dbQuery('SELECT * FROM tenants ORDER BY created_at DESC');
        return res.json({ ok: true, data: rows });
      }

      if (method === 'POST') {
        if (REQUIRE_AUTH_ON_DATA_ROUTES) {
          const auth = await requireAuth(req, res);
          if (!auth) return undefined;
          if (!auth.access.isPlatformStaff && auth.access.role !== 'Administrator') {
            return res.status(403).json({ ok: false, error: 'Insufficient permissions to manage tenants.' });
          }
        }
        const id = strictTenantId(body.id);
        const name = asString(body.name, '', 160);
        const sectorType = SECTOR_TYPES.includes(body.sectorType) ? body.sectorType : 'GOVERNMENT';
        const code = body.code ? asString(body.code, '', 32) : null;
        if (!id || !name) {
          return res.status(400).json({ ok: false, error: 'Valid tenant id and name are required.' });
        }

        if (isPg) {
          await dbQuery(
            `INSERT INTO tenants (id, name, sector_type, code)
             VALUES (?, ?, ?, ?)
             ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, sector_type = EXCLUDED.sector_type, code = EXCLUDED.code`,
            [id, name, sectorType, code]
          );
        } else {
          await dbQuery(
            `INSERT INTO tenants (id, name, sector_type, code)
             VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE name = VALUES(name), sector_type = VALUES(sector_type), code = VALUES(code)`,
            [id, name, sectorType, code]
          );
        }
        return res.json({ ok: true });
      }
    }

    // 3. Projects (Tenant Isolated)
    if (route === 'projects') {
      const tenantId = await resolveDataTenant(req, res);
      if (!tenantId) return undefined;

      if (method === 'GET') {
        const { rows } = await dbQuery(
          'SELECT * FROM projects WHERE tenant_id = ? ORDER BY updated_at DESC',
          [tenantId]
        );
        return res.json({ ok: true, data: rows });
      }

      if (method === 'POST') {
        const id = asString(body.id, '', 128);
        const title = asString(body.title, '', 200);
        if (!id || !title) {
          return res.status(400).json({ ok: false, error: 'Project id and title are required.' });
        }
        const params = [
          id,
          tenantId,
          title,
          body.referenceNo ? asString(body.referenceNo, '', 64) : null,
          body.state ? asString(body.state, '', 80) : null,
          body.lga ? asString(body.lga, '', 120) : null,
          asString(body.status, 'Active', 40),
          asFiniteNumber(body.contractValue, 0),
          asFiniteNumber(body.weightedProgress, 0),
          asFiniteNumber(body.healthScore, 100),
        ];
        if (isPg) {
          await dbQuery(
            `INSERT INTO projects (id, tenant_id, title, reference_no, state_or_region, lga_or_zone, status, contract_value, weighted_progress, health_score)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (id) DO UPDATE SET
               title = EXCLUDED.title,
               status = EXCLUDED.status,
               contract_value = EXCLUDED.contract_value,
               weighted_progress = EXCLUDED.weighted_progress,
               health_score = EXCLUDED.health_score,
               updated_at = NOW()
             WHERE projects.tenant_id = EXCLUDED.tenant_id`,
            params
          );
        } else {
          await dbQuery(
            `INSERT INTO projects (id, tenant_id, title, reference_no, state_or_region, lga_or_zone, status, contract_value, weighted_progress, health_score)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               title = IF(tenant_id = VALUES(tenant_id), VALUES(title), title),
               status = IF(tenant_id = VALUES(tenant_id), VALUES(status), status),
               contract_value = IF(tenant_id = VALUES(tenant_id), VALUES(contract_value), contract_value),
               weighted_progress = IF(tenant_id = VALUES(tenant_id), VALUES(weighted_progress), weighted_progress),
               health_score = IF(tenant_id = VALUES(tenant_id), VALUES(health_score), health_score)`,
            params
          );
        }
        return res.json({ ok: true });
      }
    }

    // 4. Field Reports (Deduplicated via client_request_id)
    if (route === 'field-reports') {
      const tenantId = await resolveDataTenant(req, res);
      if (!tenantId) return undefined;

      if (method === 'GET') {
        const { rows } = await dbQuery(
          'SELECT * FROM field_reports WHERE tenant_id = ? ORDER BY submitted_at DESC LIMIT 200',
          [tenantId]
        );
        return res.json({ ok: true, data: rows });
      }

      if (method === 'POST') {
        const id = asString(body.id, '', 128);
        const projectId = asString(body.projectId, '', 128);
        if (!id || !projectId) {
          return res.status(400).json({ ok: false, error: 'Field report id and projectId are required.' });
        }
        const clientRequestId = asString(body.clientRequestId, id, 128);
        const params = [
          id,
          clientRequestId,
          tenantId,
          projectId,
          body.siteId ? asString(body.siteId, '', 128) : null,
          asString(body.submittedBy, 'Unknown', 160),
          asString(body.role, 'Site Engineer', 64),
          body.weather ? asString(body.weather, '', 80) : null,
          asNullableNumber(body.latitude),
          asNullableNumber(body.longitude),
          asString(body.reviewStatus, 'Pending', 40),
          JSON.stringify(body),
          toDbDateTime(body.submittedAt || new Date()),
        ];

        if (isPg) {
          await dbQuery(
            `INSERT INTO field_reports (id, client_request_id, tenant_id, project_id, site_id, submitted_by, role, weather, latitude, longitude, review_status, payload_json, submitted_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?)
             ON CONFLICT (client_request_id) DO UPDATE SET
               review_status = EXCLUDED.review_status,
               payload_json = EXCLUDED.payload_json
             WHERE field_reports.tenant_id = EXCLUDED.tenant_id`,
            params
          );
        } else {
          await dbQuery(
            `INSERT INTO field_reports (id, client_request_id, tenant_id, project_id, site_id, submitted_by, role, weather, latitude, longitude, review_status, payload_json, submitted_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               review_status = IF(tenant_id = VALUES(tenant_id), VALUES(review_status), review_status),
               payload_json = IF(tenant_id = VALUES(tenant_id), VALUES(payload_json), payload_json)`,
            params
          );
        }
        return res.json({ ok: true });
      }
    }

    // 5. Commercial Records (IPCs & Variations)
    if (route === 'commercial') {
      const tenantId = await resolveDataTenant(req, res);
      if (!tenantId) return undefined;

      if (method === 'GET') {
        const { rows } = await dbQuery(
          'SELECT * FROM commercial_records WHERE tenant_id = ? ORDER BY created_at DESC',
          [tenantId]
        );
        return res.json({ ok: true, data: rows });
      }

      if (method === 'POST') {
        const id = asString(body.id, '', 128);
        const projectId = asString(body.projectId, '', 128);
        const recordType = asString(body.recordType, '', 16).toUpperCase();
        const referenceCode = asString(body.referenceCode, '', 64);
        const status = asString(body.status, '', 40);
        if (!id || !projectId || !COMMERCIAL_TYPES.includes(recordType) || !referenceCode || !status) {
          return res.status(400).json({ ok: false, error: 'Invalid commercial record payload.' });
        }
        const params = [
          id,
          tenantId,
          projectId,
          recordType,
          referenceCode,
          asFiniteNumber(body.amount, 0),
          status,
          JSON.stringify(body),
        ];

        if (isPg) {
          await dbQuery(
            `INSERT INTO commercial_records (id, tenant_id, project_id, record_type, reference_code, amount, status, metadata_json)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?::jsonb)
             ON CONFLICT (id) DO UPDATE SET
               amount = EXCLUDED.amount,
               status = EXCLUDED.status,
               metadata_json = EXCLUDED.metadata_json,
               updated_at = NOW()
             WHERE commercial_records.tenant_id = EXCLUDED.tenant_id`,
            params
          );
        } else {
          await dbQuery(
            `INSERT INTO commercial_records (id, tenant_id, project_id, record_type, reference_code, amount, status, metadata_json)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               amount = IF(tenant_id = VALUES(tenant_id), VALUES(amount), amount),
               status = IF(tenant_id = VALUES(tenant_id), VALUES(status), status),
               metadata_json = IF(tenant_id = VALUES(tenant_id), VALUES(metadata_json), metadata_json)`,
            params
          );
        }
        return res.json({ ok: true });
      }
    }

    // 6. Append-Only Audit Logs
    if (route === 'audit-logs') {
      const tenantId = await resolveDataTenant(req, res);
      if (!tenantId) return undefined;

      if (method === 'GET') {
        const { rows } = await dbQuery(
          'SELECT * FROM audit_logs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200',
          [tenantId]
        );
        return res.json({ ok: true, data: rows });
      }

      if (method === 'POST') {
        const action = asString(body.action, '', 100);
        const entityType = asString(body.entityType, '', 80);
        const entityId = asString(body.entityId, '', 128);
        if (!action || !entityType || !entityId) {
          return res.status(400).json({ ok: false, error: 'action, entityType, and entityId are required.' });
        }
        const detailsJson = JSON.stringify(body.details && typeof body.details === 'object' ? body.details : {});
        const params = [
          tenantId,
          asString(body.actorEmail, 'system@ng3gridx.local', 200),
          asString(body.actorRole, 'System', 64),
          action,
          entityType,
          entityId,
          detailsJson,
        ];
        if (isPg) {
          await dbQuery(
            `INSERT INTO audit_logs (tenant_id, actor_email, actor_role, action, entity_type, entity_id, details_json)
             VALUES (?, ?, ?, ?, ?, ?, ?::jsonb)`,
            params
          );
        } else {
          await dbQuery(
            `INSERT INTO audit_logs (tenant_id, actor_email, actor_role, action, entity_type, entity_id, details_json)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            params
          );
        }
        return res.json({ ok: true });
      }
    }

    // 6b. Tenders & Awards Mirror
    if (route === 'tenders') {
      const tenantId = await resolveDataTenant(req, res);
      if (!tenantId) return undefined;

      if (method === 'GET') {
        const { rows } = await dbQuery(
          'SELECT * FROM tenders WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200',
          [tenantId]
        );
        return res.json({ ok: true, data: rows });
      }

      if (method === 'POST') {
        const id = asString(body.id, '', 128);
        const referenceCode = asString(body.referenceCode, '', 64);
        const title = asString(body.title, '', 200);
        if (!id || !referenceCode || !title) {
          return res.status(400).json({ ok: false, error: 'Tender id, referenceCode, and title are required.' });
        }
        const params = [
          id,
          tenantId,
          referenceCode,
          title,
          asString(body.clientMda, '', 160),
          asFiniteNumber(body.estimatedValue, 0),
          asString(body.closingDate, '', 32),
          asString(body.status, 'Draft', 40),
          asString(body.visibility, 'Open', 16),
          body.awardedBidId ? asString(body.awardedBidId, '', 128) : null,
          body.awardedContractorName ? asString(body.awardedContractorName, '', 160) : null,
          asNullableNumber(body.awardedValue),
          JSON.stringify(body),
        ];
        if (isPg) {
          await dbQuery(
            `INSERT INTO tenders (id, tenant_id, reference_code, title, client_mda, estimated_value, closing_date, status, visibility, awarded_bid_id, awarded_contractor_name, awarded_value, metadata_json)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb)
             ON CONFLICT (id) DO UPDATE SET
               status = EXCLUDED.status,
               visibility = EXCLUDED.visibility,
               awarded_bid_id = EXCLUDED.awarded_bid_id,
               awarded_contractor_name = EXCLUDED.awarded_contractor_name,
               awarded_value = EXCLUDED.awarded_value,
               metadata_json = EXCLUDED.metadata_json,
               updated_at = NOW()
             WHERE tenders.tenant_id = EXCLUDED.tenant_id`,
            params
          );
        } else {
          await dbQuery(
            `INSERT INTO tenders (id, tenant_id, reference_code, title, client_mda, estimated_value, closing_date, status, visibility, awarded_bid_id, awarded_contractor_name, awarded_value, metadata_json)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               status = IF(tenant_id = VALUES(tenant_id), VALUES(status), status),
               visibility = IF(tenant_id = VALUES(tenant_id), VALUES(visibility), visibility),
               awarded_bid_id = IF(tenant_id = VALUES(tenant_id), VALUES(awarded_bid_id), awarded_bid_id),
               awarded_contractor_name = IF(tenant_id = VALUES(tenant_id), VALUES(awarded_contractor_name), awarded_contractor_name),
               awarded_value = IF(tenant_id = VALUES(tenant_id), VALUES(awarded_value), awarded_value),
               metadata_json = IF(tenant_id = VALUES(tenant_id), VALUES(metadata_json), metadata_json)`,
            params
          );
        }
        return res.json({ ok: true });
      }
    }

    // 6c. Contractor Compliance Vault Mirror
    if (route === 'compliance-docs') {
      const tenantId = await resolveDataTenant(req, res);
      if (!tenantId) return undefined;

      if (method === 'GET') {
        const { rows } = await dbQuery(
          'SELECT * FROM compliance_docs WHERE tenant_id = ? ORDER BY updated_at DESC LIMIT 200',
          [tenantId]
        );
        return res.json({ ok: true, data: rows });
      }

      if (method === 'POST') {
        const id = asString(body.id, '', 128);
        const contractorUid = asString(body.contractorUid, '', 128);
        const contractorName = asString(body.contractorName, '', 160);
        const docType = asString(body.docType, 'Other', 32);
        const referenceNo = asString(body.referenceNo, '', 80);
        const expiryDate = asString(body.expiryDate, '', 40);
        const status = asString(body.status, 'Valid', 24);
        if (!id || !contractorUid || !contractorName || !referenceNo || !expiryDate) {
          return res.status(400).json({ ok: false, error: 'Invalid compliance document payload.' });
        }
        const params = [
          id,
          tenantId,
          contractorUid,
          contractorName,
          docType,
          referenceNo,
          expiryDate,
          body.fileUrl ? asString(body.fileUrl, '', 500) : null,
          status,
        ];
        if (isPg) {
          await dbQuery(
            `INSERT INTO compliance_docs (id, tenant_id, contractor_uid, contractor_name, doc_type, reference_no, expiry_date, file_url, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (id) DO UPDATE SET
               doc_type = EXCLUDED.doc_type,
               reference_no = EXCLUDED.reference_no,
               expiry_date = EXCLUDED.expiry_date,
               file_url = EXCLUDED.file_url,
               status = EXCLUDED.status,
               updated_at = NOW()
             WHERE compliance_docs.tenant_id = EXCLUDED.tenant_id`,
            params
          );
        } else {
          await dbQuery(
            `INSERT INTO compliance_docs (id, tenant_id, contractor_uid, contractor_name, doc_type, reference_no, expiry_date, file_url, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               doc_type = IF(tenant_id = VALUES(tenant_id), VALUES(doc_type), doc_type),
               reference_no = IF(tenant_id = VALUES(tenant_id), VALUES(reference_no), reference_no),
               expiry_date = IF(tenant_id = VALUES(tenant_id), VALUES(expiry_date), expiry_date),
               file_url = IF(tenant_id = VALUES(tenant_id), VALUES(file_url), file_url),
               status = IF(tenant_id = VALUES(tenant_id), VALUES(status), status)`,
            params
          );
        }
        return res.json({ ok: true });
      }
    }

    // 6d. Site Visitors Mirror
    if (route === 'site-visitors') {
      const tenantId = await resolveDataTenant(req, res);
      if (!tenantId) return undefined;

      if (method === 'GET') {
        const { rows } = await dbQuery(
          'SELECT * FROM site_visitors WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200',
          [tenantId]
        );
        return res.json({ ok: true, data: rows });
      }

      if (method === 'POST') {
        const id = asString(body.id, '', 128);
        const projectId = asString(body.projectId, '', 128);
        const siteId = asString(body.siteId, '', 128);
        const visitorName = asString(body.visitorName, '', 160);
        const organization = asString(body.organization, '', 160);
        const checkInDate = asString(body.checkInDate, '', 40);
        if (!id || !projectId || !siteId || !visitorName || !organization || !checkInDate) {
          return res.status(400).json({ ok: false, error: 'Invalid site visitor payload.' });
        }
        const params = [
          id,
          tenantId,
          projectId,
          siteId,
          visitorName,
          organization,
          asString(body.purpose, '', 500),
          asString(body.badgeNo, '', 64),
          asString(body.approvedBy, '', 160),
          checkInDate,
          body.checkOutDate ? asString(body.checkOutDate, '', 40) : null,
        ];
        if (isPg) {
          await dbQuery(
            `INSERT INTO site_visitors (id, tenant_id, project_id, site_id, visitor_name, organization, purpose, badge_no, approved_by, check_in_date, check_out_date)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (id) DO UPDATE SET
               check_out_date = EXCLUDED.check_out_date,
               purpose = EXCLUDED.purpose
             WHERE site_visitors.tenant_id = EXCLUDED.tenant_id`,
            params
          );
        } else {
          await dbQuery(
            `INSERT INTO site_visitors (id, tenant_id, project_id, site_id, visitor_name, organization, purpose, badge_no, approved_by, check_in_date, check_out_date)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               check_out_date = IF(tenant_id = VALUES(tenant_id), VALUES(check_out_date), check_out_date),
               purpose = IF(tenant_id = VALUES(tenant_id), VALUES(purpose), purpose)`,
            params
          );
        }
        return res.json({ ok: true });
      }
    }

    // 6e. Safety Incidents Mirror
    if (route === 'safety-incidents') {
      const tenantId = await resolveDataTenant(req, res);
      if (!tenantId) return undefined;

      if (method === 'GET') {
        const { rows } = await dbQuery(
          'SELECT * FROM safety_incidents WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 200',
          [tenantId]
        );
        return res.json({ ok: true, data: rows });
      }

      if (method === 'POST') {
        const id = asString(body.id, '', 128);
        const projectId = asString(body.projectId, '', 128);
        const siteId = asString(body.siteId, '', 128);
        const incidentDate = asString(body.incidentDate, '', 40);
        const severity = asString(body.severity, 'Low', 16);
        const description = asString(body.description, '', 1000);
        const reportedBy = asString(body.reportedBy, '', 160);
        const correctiveAction = asString(body.correctiveAction, '', 1000);
        const status = asString(body.status, 'Open', 24);
        if (!id || !projectId || !siteId || !incidentDate || !description || !reportedBy) {
          return res.status(400).json({ ok: false, error: 'Invalid safety incident payload.' });
        }
        const params = [id, tenantId, projectId, siteId, incidentDate, severity, description, reportedBy, correctiveAction, status];
        if (isPg) {
          await dbQuery(
            `INSERT INTO safety_incidents (id, tenant_id, project_id, site_id, incident_date, severity, description, reported_by, corrective_action, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (id) DO UPDATE SET
               severity = EXCLUDED.severity,
               corrective_action = EXCLUDED.corrective_action,
               status = EXCLUDED.status
             WHERE safety_incidents.tenant_id = EXCLUDED.tenant_id`,
            params
          );
        } else {
          await dbQuery(
            `INSERT INTO safety_incidents (id, tenant_id, project_id, site_id, incident_date, severity, description, reported_by, corrective_action, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               severity = IF(tenant_id = VALUES(tenant_id), VALUES(severity), severity),
               corrective_action = IF(tenant_id = VALUES(tenant_id), VALUES(corrective_action), corrective_action),
               status = IF(tenant_id = VALUES(tenant_id), VALUES(status), status)`,
            params
          );
        }
        return res.json({ ok: true });
      }
    }

    // 6f. Milestone Claims Mirror
    if (route === 'milestone-claims') {
      const tenantId = await resolveDataTenant(req, res);
      if (!tenantId) return undefined;

      if (method === 'GET') {
        const { rows } = await dbQuery(
          'SELECT * FROM milestone_claims WHERE tenant_id = ? ORDER BY updated_at DESC LIMIT 200',
          [tenantId]
        );
        return res.json({ ok: true, data: rows });
      }

      if (method === 'POST') {
        const id = asString(body.id, '', 128);
        const projectId = asString(body.projectId, '', 128);
        const claimantUid = asString(body.claimantUid, '', 128);
        const claimantName = asString(body.claimantName, '', 160);
        const claimAmount = asFiniteNumber(body.claimAmount, 0);
        const description = asString(body.description, '', 1000);
        const status = asString(body.status, 'Submitted', 32);
        const submittedAt = asString(body.submittedAt, '', 40);
        if (!id || !projectId || !claimantUid || !claimantName || claimAmount <= 0 || !submittedAt) {
          return res.status(400).json({ ok: false, error: 'Invalid milestone claim payload.' });
        }
        const params = [
          id,
          tenantId,
          projectId,
          body.tenderId ? asString(body.tenderId, '', 128) : null,
          claimantUid,
          claimantName,
          claimAmount,
          description,
          status,
          body.linkedPaymentCertificateId ? asString(body.linkedPaymentCertificateId, '', 128) : null,
          submittedAt,
        ];
        if (isPg) {
          await dbQuery(
            `INSERT INTO milestone_claims (id, tenant_id, project_id, tender_id, claimant_uid, claimant_name, claim_amount, description, status, linked_payment_certificate_id, submitted_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (id) DO UPDATE SET
               claim_amount = EXCLUDED.claim_amount,
               description = EXCLUDED.description,
               status = EXCLUDED.status,
               linked_payment_certificate_id = EXCLUDED.linked_payment_certificate_id,
               updated_at = NOW()
             WHERE milestone_claims.tenant_id = EXCLUDED.tenant_id`,
            params
          );
        } else {
          await dbQuery(
            `INSERT INTO milestone_claims (id, tenant_id, project_id, tender_id, claimant_uid, claimant_name, claim_amount, description, status, linked_payment_certificate_id, submitted_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE
               claim_amount = IF(tenant_id = VALUES(tenant_id), VALUES(claim_amount), claim_amount),
               description = IF(tenant_id = VALUES(tenant_id), VALUES(description), description),
               status = IF(tenant_id = VALUES(tenant_id), VALUES(status), status),
               linked_payment_certificate_id = IF(tenant_id = VALUES(tenant_id), VALUES(linked_payment_certificate_id), linked_payment_certificate_id)`,
            params
          );
        }
        return res.json({ ok: true });
      }
    }

    // 7. Auth: Register
    if (route === 'auth/register' && method === 'POST') {
      const name = asString(body.name, '', 160);
      const email = asString(body.email, '', 200).toLowerCase();
      const password = typeof body.password === 'string' ? body.password : '';
      const organisation = asString(body.organisation, DEFAULT_ORG_NAME, 160);
      const tenantId = validTenantId(body.tenantId);

      if (!name) return res.status(400).json({ ok: false, error: 'Please enter your full name.' });
      if (!isValidEmail(email)) return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
      if (password.length < 8) return res.status(400).json({ ok: false, error: 'Password must be at least 8 characters long.' });

      const tenantRow = await fetchTenant(tenantId);
      const isBootstrap = Boolean(BOOTSTRAP_MASTER_EMAIL) && email === BOOTSTRAP_MASTER_EMAIL;
      if (tenantRow && tenantRow.status === 'Suspended' && !isBootstrap) {
        return res.status(403).json({
          ok: false,
          error: 'This organization is currently suspended and cannot accept new signups.',
        });
      }

      const existing = await dbQuery('SELECT uid FROM users WHERE email = ? LIMIT 1', [email]);
      if (existing.rows.length > 0) {
        return res.status(409).json({ ok: false, error: 'An account with this email already exists.' });
      }

      const countRes = await dbQuery('SELECT COUNT(*) AS cnt FROM users');
      const isFirstUser = Number(countRes.rows[0]?.cnt || 0) === 0;
      const role = isBootstrap || isFirstUser ? 'Administrator' : 'Site Engineer';
      const platformRole = isBootstrap ? 'Master Admin' : 'None';

      const uid = `usr_${crypto.randomBytes(8).toString('hex')}`;
      const passwordHash = await hashPassword(password);
      const nowDb = toDbDateTime(new Date());
      const cleanOrg = organisation || tenantRow?.name || DEFAULT_ORG_NAME;
      const assignedJson = JSON.stringify([]);

      if (isPg) {
        await dbQuery(
          `INSERT INTO users (uid, tenant_id, name, email, password_hash, role, platform_role, organisation, account_status, assigned_project_ids, last_login_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?, ?, ?)`,
          [uid, tenantId, name, email, passwordHash, role, platformRole, cleanOrg, 'Active', assignedJson, nowDb, nowDb, nowDb]
        );
      } else {
        await dbQuery(
          `INSERT INTO users (uid, tenant_id, name, email, password_hash, role, platform_role, organisation, account_status, assigned_project_ids, last_login_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [uid, tenantId, name, email, passwordHash, role, platformRole, cleanOrg, 'Active', assignedJson, nowDb, nowDb, nowDb]
        );
      }

      const { rows } = await dbQuery('SELECT * FROM users WHERE uid = ? LIMIT 1', [uid]);
      const userRow = rows[0];
      const token = await issueSession(uid);

      return res.status(201).json({
        ok: true,
        data: {
          token,
          expiresIn: SESSION_TTL_HOURS * 3600,
          user: publicUser(userRow),
          access: resolveAccess(userRow, tenantRow),
        },
      });
    }

    // 8. Auth: Login
    if (route === 'auth/login' && method === 'POST') {
      const email = asString(body.email, '', 200).toLowerCase();
      const password = typeof body.password === 'string' ? body.password : '';
      if (!isValidEmail(email) || !password) {
        return res.status(400).json({ ok: false, error: 'Email and password are required.' });
      }

      const { rows } = await dbQuery('SELECT * FROM users WHERE email = ? LIMIT 1', [email]);
      const userRow = rows[0];
      const valid = userRow ? await verifyPassword(password, userRow.password_hash) : false;
      if (!userRow || !valid) {
        return res.status(401).json({ ok: false, error: 'Invalid email or password.' });
      }

      if (userRow.account_status !== 'Active') {
        return res.status(403).json({
          ok: false,
          error: `Your account is currently ${userRow.account_status}. Contact an Administrator.`,
        });
      }

      const tenantRow = await fetchTenant(userRow.tenant_id || DEFAULT_TENANT_ID);
      const access = resolveAccess(userRow, tenantRow);
      if (!access.isPlatformStaff && access.tenantStatus === 'Suspended') {
        return res.status(403).json({
          ok: false,
          error: 'Your organization workspace is currently suspended. Contact platform support.',
        });
      }

      const nowDb = toDbDateTime(new Date());
      await dbQuery('UPDATE users SET last_login_at = ?, updated_at = ? WHERE uid = ?', [nowDb, nowDb, userRow.uid]);
      userRow.last_login_at = nowDb;

      const token = await issueSession(userRow.uid);
      return res.json({
        ok: true,
        data: {
          token,
          expiresIn: SESSION_TTL_HOURS * 3600,
          user: publicUser(userRow),
          access,
        },
      });
    }

    // 9. Auth: Me
    if (route === 'auth/me' && method === 'GET') {
      const auth = await requireAuth(req, res);
      if (!auth) return undefined;
      return res.json({
        ok: true,
        data: { user: auth.user, access: auth.access },
      });
    }

    // 10. Auth: Logout
    if (route === 'auth/logout' && method === 'POST') {
      const token = extractBearerToken(req);
      if (token) {
        await dbQuery('DELETE FROM user_sessions WHERE token_hash = ?', [sha256Hex(token)]);
      }
      return res.json({ ok: true });
    }

    // 11. Auth: Tenants directory scoped to user
    if (route === 'auth/tenants' && method === 'GET') {
      const auth = await requireAuth(req, res);
      if (!auth) return undefined;
      if (auth.access.isPlatformStaff) {
        const { rows } = await dbQuery('SELECT * FROM tenants ORDER BY created_at DESC');
        return res.json({ ok: true, data: rows });
      }
      const tenant = await fetchTenant(auth.access.tenantId);
      return res.json({ ok: true, data: tenant ? [tenant] : [] });
    }

    // 12. Auth: Assign Role (RBAC protected)
    if (route === 'auth/assign-role' && method === 'POST') {
      const auth = await requireAuth(req, res);
      if (!auth) return undefined;

      const targetUid = asString(body.uid, '', 64);
      if (!targetUid) return res.status(400).json({ ok: false, error: 'Target user uid is required.' });

      const { rows } = await dbQuery('SELECT * FROM users WHERE uid = ? LIMIT 1', [targetUid]);
      const target = rows[0];
      if (!target) return res.status(404).json({ ok: false, error: 'User not found.' });

      const isActorMaster = auth.access.isMasterAdmin;
      const isActorTenantAdmin = auth.access.role === 'Administrator';
      const sameTenant = target.tenant_id === auth.access.tenantId;
      if (!isActorMaster && !(isActorTenantAdmin && sameTenant)) {
        return res.status(403).json({ ok: false, error: 'Insufficient permissions to modify this user.' });
      }

      let newRole = typeof body.role === 'string' ? body.role : target.role;
      if (!ORG_ROLES.includes(newRole)) {
        return res.status(400).json({ ok: false, error: 'Invalid organization role.' });
      }

      let newStatus = typeof body.accountStatus === 'string' ? body.accountStatus : target.account_status;
      if (!ACCOUNT_STATUSES.includes(newStatus)) {
        return res.status(400).json({ ok: false, error: 'Invalid account status.' });
      }

      let newTenantId = target.tenant_id;
      if (body.tenantId !== undefined) {
        const requestedTenant = strictTenantId(body.tenantId);
        if (!requestedTenant) return res.status(400).json({ ok: false, error: 'Invalid tenantId.' });
        if (requestedTenant !== target.tenant_id && !isActorMaster) {
          return res.status(403).json({ ok: false, error: 'Only the Master Admin can move users across organizations.' });
        }
        newTenantId = requestedTenant;
      }

      let newPlatformRole = target.platform_role || 'None';
      if (body.platformRole !== undefined) {
        if (!isActorMaster) {
          return res.status(403).json({ ok: false, error: 'Only the Master Admin can assign platform sub-roles.' });
        }
        if (!PLATFORM_ROLES.includes(body.platformRole)) {
          return res.status(400).json({ ok: false, error: 'Invalid platform role.' });
        }
        newPlatformRole = body.platformRole;
      }

      if (BOOTSTRAP_MASTER_EMAIL && String(target.email).toLowerCase() === BOOTSTRAP_MASTER_EMAIL) {
        newRole = 'Administrator';
        newPlatformRole = 'Master Admin';
        newStatus = 'Active';
      }

      let assignedIds = parseJsonColumn(target.assigned_project_ids, []);
      if (Array.isArray(body.assignedProjectIds)) {
        assignedIds = body.assignedProjectIds.filter((item) => typeof item === 'string');
      }
      const assignedJson = JSON.stringify(assignedIds);
      const nowDb = toDbDateTime(new Date());

      if (isPg) {
        await dbQuery(
          `UPDATE users
           SET tenant_id = ?, role = ?, platform_role = ?, account_status = ?, assigned_project_ids = ?::jsonb, updated_at = ?
           WHERE uid = ?`,
          [newTenantId, newRole, newPlatformRole, newStatus, assignedJson, nowDb, targetUid]
        );
      } else {
        await dbQuery(
          `UPDATE users
           SET tenant_id = ?, role = ?, platform_role = ?, account_status = ?, assigned_project_ids = ?, updated_at = ?
           WHERE uid = ?`,
          [newTenantId, newRole, newPlatformRole, newStatus, assignedJson, nowDb, targetUid]
        );
      }

      if (newStatus !== 'Active') {
        await dbQuery('DELETE FROM user_sessions WHERE user_id = ?', [targetUid]);
      }

      const refreshed = await dbQuery('SELECT * FROM users WHERE uid = ? LIMIT 1', [targetUid]);
      const updatedRow = refreshed.rows[0];
      const tenantRow = await fetchTenant(updatedRow.tenant_id || DEFAULT_TENANT_ID);

      return res.json({
        ok: true,
        data: {
          user: publicUser(updatedRow),
          access: resolveAccess(updatedRow, tenantRow),
        },
      });
    }

    return res.status(404).json({ ok: false, error: 'Unknown route.' });
  } catch (err) {
    console.error(`[NG3GRIDX API] ${method} ${route} failed:`, err?.message || err);
    return res.status(500).json({ ok: false, error: 'Internal server error.' });
  }
}

// ---------------------------------------------------------------------------
// Express App Setup
// ---------------------------------------------------------------------------
const app = express();
app.disable('x-powered-by');

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      const clean = origin.replace(/\/+$/, '');
      if (allowedOrigins.includes(clean)) return callback(null, true);
      return callback(new Error('Origin not allowed by CORS'));
    },
    methods: ['GET', 'POST', 'PUT', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Tenant-ID', 'ngrok-skip-browser-warning'],
    maxAge: 600,
  })
);

app.use(express.json({ limit: '2mb' }));

// Reject CORS origin errors cleanly as 403 JSON
app.use((err, _req, res, next) => {
  if (err && err.message === 'Origin not allowed by CORS') {
    return res.status(403).json({ ok: false, error: 'Origin not allowed.' });
  }
  return next(err);
});

// Mount unified handler for both legacy ?route= and clean /api/* paths
app.all(['/', '/api', '/api.php', '/nxir360-api/api.php'], handleApiRequest);
app.all('/api/{*rest}', handleApiRequest);

const server = app.listen(PORT, () => {
  console.log(`NG3GRIDX Node.js API listening on http://localhost:${PORT} (DB_CLIENT=${DB_CLIENT})`);
});

async function shutdown() {
  server.close(async () => {
    await dbClose().catch(() => {});
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
