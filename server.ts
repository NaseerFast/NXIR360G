import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Load Firebase projectId from provisioned config (public non-secret identifier)
let FIREBASE_PROJECT_ID = '';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
  FIREBASE_PROJECT_ID = typeof raw.projectId === 'string' ? raw.projectId.trim() : '';
} catch {
  FIREBASE_PROJECT_ID = '';
}

const BOOTSTRAP_ADMIN_EMAIL = 'jaafar.nasir71@gmail.com';
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SAFE_SESSION_ID_RE = /^[A-Za-z0-9_\-]{3,64}$/;
const SAFE_HOST_RE = /^[a-zA-Z0-9.\-:]+$/;

type NotifyEvent =
  | 'request_submitted'
  | 'request_approved'
  | 'request_rejected'
  | 'session_revoked';

interface VerifiedFirebaseToken {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
  role?: string;
  platformRole?: string;
}

interface AuthedRequest extends Request {
  firebaseUser?: VerifiedFirebaseToken;
}

// --- Google x509 cert cache for IAM-free Firebase ID token verification ---
let certCache: { certs: Record<string, string>; expiresAtMs: number } = {
  certs: {},
  expiresAtMs: 0,
};

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certCache.expiresAtMs && Object.keys(certCache.certs).length > 0) {
    return certCache.certs;
  }
  const resp = await fetch(GOOGLE_CERTS_URL, { method: 'GET' });
  if (!resp.ok) {
    throw new Error(`Failed to fetch Google token certificates (${resp.status})`);
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cc = resp.headers.get('cache-control') || '';
  const match = cc.match(/max-age=(\d+)/i);
  const maxAgeSec = match ? Math.max(60, Math.min(86400, Number(match[1]))) : 3600;
  certCache = {
    certs,
    expiresAtMs: now + maxAgeSec * 1000,
  };
  return certs;
}

function base64UrlToBuffer(segment: string): Buffer {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseToken> {
  if (!FIREBASE_PROJECT_ID) {
    throw new Error('Firebase project configuration is missing');
  }
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed token');
  }
  const [encodedHeader, encodedPayload, encodedSig] = parts;
  const header = JSON.parse(base64UrlToBuffer(encodedHeader).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token header');
  }
  const certs = await getGooglePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Unknown signing key');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${encodedHeader}.${encodedPayload}`);
  verifier.end();
  const signature = base64UrlToBuffer(encodedSig);
  if (!verifier.verify(certPem, signature)) {
    throw new Error('Invalid token signature');
  }

  const payload = JSON.parse(base64UrlToBuffer(encodedPayload).toString('utf8')) as Record<
    string,
    unknown
  >;
  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
  if (payload.aud !== FIREBASE_PROJECT_ID || payload.iss !== expectedIssuer) {
    throw new Error('Invalid token audience or issuer');
  }
  if (typeof payload.sub !== 'string' || payload.sub.length === 0) {
    throw new Error('Invalid token subject');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Token expired');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 60) {
    throw new Error('Token issued-at invalid');
  }
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const emailVerified = payload.email_verified === true;
  if (!email || !emailVerified) {
    throw new Error('Verified email required');
  }

  return {
    uid: payload.sub,
    email,
    emailVerified,
    name: typeof payload.name === 'string' ? payload.name.trim().slice(0, 120) : '',
    role: typeof payload.role === 'string' ? payload.role : undefined,
    platformRole: typeof payload.platformRole === 'string' ? payload.platformRole : undefined,
  };
}

function getAdminNotifyEmails(): string[] {
  const configured = (process.env.DEMO_ADMIN_NOTIFY_EMAIL || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => EMAIL_RE.test(e));
  if (configured.length > 0) return Array.from(new Set(configured));
  return [BOOTSTRAP_ADMIN_EMAIL];
}

function getAdminAllowlistEmails(): Set<string> {
  const set = new Set<string>([BOOTSTRAP_ADMIN_EMAIL]);
  for (const e of getAdminNotifyEmails()) set.add(e);
  const extra = (process.env.DEMO_ADMIN_ALLOWLIST_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => EMAIL_RE.test(e));
  for (const e of extra) set.add(e);
  return set;
}

function isAdminToken(user: VerifiedFirebaseToken): boolean {
  if (getAdminAllowlistEmails().has(user.email)) return true;
  if (
    user.platformRole === 'Master Admin' ||
    user.platformRole === 'Platform Operations' ||
    user.platformRole === 'Platform Support' ||
    user.platformRole === 'Sales / Demo Manager'
  ) {
    return true;
  }
  if (user.role === 'Administrator') return true;
  return false;
}

// --- Sliding-window in-memory rate limiter ---
const rateBuckets = new Map<string, number[]>();

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const hits = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= maxRequests) {
    rateBuckets.set(key, hits);
    return false;
  }
  hits.push(now);
  rateBuckets.set(key, hits);
  return true;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

function resolveSafeAppUrl(req: Request): string {
  const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl) {
    try {
      const parsed = new URL(envUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // fall through
    }
  }
  const xfHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();
  const xfProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (xfHost && SAFE_HOST_RE.test(xfHost) && (xfProto === 'https' || xfProto === 'http')) {
    return `${xfProto}://${xfHost}`;
  }
  return 'http://localhost:3000';
}

function renderEmailShell(params: {
  badge: string;
  badgeColor: string;
  heading: string;
  intro: string;
  details: Array<{ label: string; value: string }>;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}): { html: string; text: string } {
  const detailRows = params.details
    .map(
      (d) =>
        `<tr>
          <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#64748b;font-weight:600;white-space:nowrap;">${escapeHtml(d.label)}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;color:#0f172a;">${escapeHtml(d.value)}</td>
        </tr>`
    )
    .join('');

  const ctaBlock =
    params.ctaLabel && params.ctaUrl
      ? `<div style="margin-top:24px;">
          <a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;padding:11px 20px;border-radius:8px;">
            ${escapeHtml(params.ctaLabel)}
          </a>
        </div>`
      : '';

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
      <div style="background:#0f172a;padding:18px 24px;color:#ffffff;">
        <span style="font-size:14px;font-weight:700;letter-spacing:0.06em;">NG3GRIDX</span>
        <span style="margin-left:10px;font-size:11px;color:#94a3b8;">Demo Access Management</span>
      </div>
      <div style="padding:24px;">
        <div style="display:inline-block;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;padding:4px 8px;border-radius:4px;background:${params.badgeColor};color:#0f172a;margin-bottom:12px;">
          ${escapeHtml(params.badge)}
        </div>
        <h1 style="margin:0 0 10px 0;font-size:20px;line-height:1.3;color:#0f172a;">${escapeHtml(params.heading)}</h1>
        <p style="margin:0 0 20px 0;font-size:14px;line-height:1.55;color:#334155;">${escapeHtml(params.intro)}</p>
        <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
          ${detailRows}
        </table>
        ${ctaBlock}
        ${params.footerNote ? `<p style="margin:20px 0 0 0;font-size:12px;color:#64748b;line-height:1.5;">${escapeHtml(params.footerNote)}</p>` : ''}
      </div>
      <div style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
        This is an automated notification from NG3GRIDX Construction Project Intelligence.
      </div>
    </div>
  </body>
</html>`;

  const text = [
    `NG3GRIDX — ${params.heading}`,
    '',
    params.intro,
    '',
    ...params.details.map((d) => `${d.label}: ${d.value}`),
    ...(params.ctaUrl ? ['', `${params.ctaLabel || 'Open'}: ${params.ctaUrl}`] : []),
    ...(params.footerNote ? ['', params.footerNote] : []),
  ].join('\n');

  return { html, text };
}

const DEFAULT_RESEND_FROM = 'NG3GRIDX Demo <onboarding@resend.dev>';
const SIMPLE_EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const NAMED_EMAIL_RE = /^([^<>]+?)\s*<([^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)>$/;

function normalizeResendFrom(raw: string | undefined): string {
  let candidate = (raw || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .trim();

  // Strip accidental surrounding quotes from .env / secret UI copy-paste
  if (
    candidate.length >= 2 &&
    ((candidate.startsWith('"') && candidate.endsWith('"')) ||
      (candidate.startsWith("'") && candidate.endsWith("'")))
  ) {
    candidate = candidate.slice(1, -1).trim();
  }

  if (!candidate) return DEFAULT_RESEND_FROM;
  if (SIMPLE_EMAIL_RE.test(candidate)) return candidate;

  const namedMatch = candidate.match(NAMED_EMAIL_RE);
  if (namedMatch) {
    const displayName = namedMatch[1].replace(/^["']+|["']+$/g, '').trim();
    const addr = namedMatch[2].trim();
    return displayName ? `${displayName} <${addr}>` : addr;
  }

  // If someone supplied a plain display name without an email, pair it with the default sandbox sender
  if (!candidate.includes('@') && /^[a-zA-Z0-9][a-zA-Z0-9 ._'-]{1,60}$/.test(candidate)) {
    console.warn(
      'DEMO_EMAIL_FROM is missing an email address; pairing display name with onboarding@resend.dev.'
    );
    return `${candidate} <onboarding@resend.dev>`;
  }

  console.warn(
    'DEMO_EMAIL_FROM is not in valid "Name <email@example.com>" format; falling back to default sender.'
  );
  return DEFAULT_RESEND_FROM;
}

async function sendResendEmail(params: {
  to: string[];
  subject: string;
  html: string;
  text: string;
}): Promise<{ delivered: boolean; id?: string; reason?: string }> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) {
    return { delivered: false, reason: 'not_configured' };
  }
  const from = normalizeResendFrom(process.env.DEMO_EMAIL_FROM);

  const resp = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
    }),
  });

  if (!resp.ok) {
    const errBody = await resp.text().catch(() => '');
    console.warn('Resend delivery failed:', resp.status, errBody.slice(0, 300));
    return { delivered: false, reason: `provider_error_${resp.status}` };
  }

  const data = (await resp.json().catch(() => ({}))) as { id?: string };
  return { delivered: true, id: data.id };
}

async function requireFirebaseAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication token required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token required.' });
    return;
  }
  try {
    req.firebaseUser = await verifyFirebaseIdToken(token);
    next();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid token';
    res.status(401).json({ error: `Unauthorized: ${msg}` });
  }
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '64kb' }));
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // --- Visitor & demo sandbox telemetry (privacy-preserving, persisted to disk, no raw IP storage) ---
  const VALID_DEMO_TRACKS = new Set([
    'executive',
    'field_verification',
    'commercial',
    'vendor_bidding',
  ]);
  const VALID_DEMO_SECTORS = new Set(['GOVERNMENT', 'PRIVATE']);
  const VALID_SOFT_GATE_ACTIONS = new Set([
    'export_pdf_brief',
    'award_contract',
    'create_real_account',
  ]);
  const SAFE_TELEMETRY_SID_RE = /^[A-Za-z0-9_-]{8,64}$/;
  const SAFE_REF_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,47}$/;
  const SAFE_ROUTE_RE = /^[a-z0-9-]{2,40}$/;

  interface DemoTelemetryRecord {
    demo_session_id: string;
    visitor_kind: 'site' | 'demo';
    visitor_name?: string;
    visitor_email?: string;
    visitor_organisation?: string;
    ref_slug: string | null;
    sector: 'GOVERNMENT' | 'PRIVATE';
    tracks_visited: string[];
    routes_visited: string[];
    active_seconds: number;
    reset_count: number;
    soft_gate_triggers: string[];
    first_seen_at: string;
    last_seen_at: string;
    pilot_requests: Array<{
      action: string;
      work_email: string;
      organisation: string;
      note?: string;
      submitted_at: string;
    }>;
  }

  const MAX_DEMO_TELEMETRY_RECORDS = 1000;
  const TELEMETRY_DATA_DIR = path.resolve(__dirname, '.data');
  const TELEMETRY_FILE_PATH = path.resolve(TELEMETRY_DATA_DIR, 'demo-telemetry.json');
  const demoTelemetryStore = new Map<string, DemoTelemetryRecord>();
  let telemetryFlushTimer: ReturnType<typeof setTimeout> | null = null;

  function loadTelemetryFromDisk(): void {
    try {
      if (!fs.existsSync(TELEMETRY_FILE_PATH)) return;
      const raw = JSON.parse(fs.readFileSync(TELEMETRY_FILE_PATH, 'utf8'));
      if (!Array.isArray(raw)) return;
      for (const item of raw.slice(-MAX_DEMO_TELEMETRY_RECORDS)) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Partial<DemoTelemetryRecord>;
        if (!rec.demo_session_id || !SAFE_TELEMETRY_SID_RE.test(rec.demo_session_id)) continue;
        demoTelemetryStore.set(rec.demo_session_id, {
          demo_session_id: rec.demo_session_id,
          visitor_kind: rec.visitor_kind === 'site' ? 'site' : 'demo',
          ...(rec.visitor_name ? { visitor_name: sanitizeText(rec.visitor_name, 120) } : {}),
          ...(rec.visitor_email ? { visitor_email: sanitizeText(rec.visitor_email, 200) } : {}),
          ...(rec.visitor_organisation
            ? { visitor_organisation: sanitizeText(rec.visitor_organisation, 160) }
            : {}),
          ref_slug: rec.ref_slug ? sanitizeText(rec.ref_slug, 48).toLowerCase() : null,
          sector: rec.sector === 'PRIVATE' ? 'PRIVATE' : 'GOVERNMENT',
          tracks_visited: Array.isArray(rec.tracks_visited) ? rec.tracks_visited.slice(0, 8) : [],
          routes_visited: Array.isArray(rec.routes_visited) ? rec.routes_visited.slice(0, 40) : [],
          active_seconds: Math.max(0, Math.min(86_400, Number(rec.active_seconds) || 0)),
          reset_count: Math.max(0, Math.min(500, Number(rec.reset_count) || 0)),
          soft_gate_triggers: Array.isArray(rec.soft_gate_triggers)
            ? rec.soft_gate_triggers.slice(0, 50)
            : [],
          first_seen_at: typeof rec.first_seen_at === 'string' ? rec.first_seen_at : new Date().toISOString(),
          last_seen_at: typeof rec.last_seen_at === 'string' ? rec.last_seen_at : new Date().toISOString(),
          pilot_requests: Array.isArray(rec.pilot_requests) ? rec.pilot_requests.slice(0, 10) : [],
        });
      }
    } catch (err) {
      console.warn('Could not load persisted telemetry store:', err instanceof Error ? err.message : err);
    }
  }

  function flushTelemetryToDisk(): void {
    try {
      fs.mkdirSync(TELEMETRY_DATA_DIR, { recursive: true });
      const payload = JSON.stringify(Array.from(demoTelemetryStore.values()).slice(-MAX_DEMO_TELEMETRY_RECORDS));
      const tmpPath = `${TELEMETRY_FILE_PATH}.tmp`;
      fs.writeFileSync(tmpPath, payload, 'utf8');
      fs.renameSync(tmpPath, TELEMETRY_FILE_PATH);
    } catch (err) {
      console.warn('Could not persist telemetry store:', err instanceof Error ? err.message : err);
    }
  }

  function scheduleTelemetryPersist(immediate = false): void {
    if (immediate) {
      if (telemetryFlushTimer) {
        clearTimeout(telemetryFlushTimer);
        telemetryFlushTimer = null;
      }
      flushTelemetryToDisk();
      return;
    }
    if (telemetryFlushTimer) return;
    telemetryFlushTimer = setTimeout(() => {
      telemetryFlushTimer = null;
      flushTelemetryToDisk();
    }, 3000);
  }

  loadTelemetryFromDisk();

  function isAllowedTelemetryOrigin(req: Request): boolean {
    const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
    if (fetchSite === 'cross-site') return false;

    const rawOrigin = String(req.headers.origin || '').trim();
    const rawReferer = String(req.headers.referer || '').trim();
    const candidate = rawOrigin || rawReferer;
    if (!candidate) {
      // Allow direct same-origin beacons lacking Origin only when not flagged cross-site
      return true;
    }
    try {
      const candidateHost = new URL(candidate).host.toLowerCase();
      const allowedHosts = new Set<string>();
      const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
      if (reqHost) allowedHosts.add(reqHost);
      const envAppUrl = (process.env.APP_URL || '').trim();
      if (envAppUrl) {
        try {
          allowedHosts.add(new URL(envAppUrl).host.toLowerCase());
        } catch {
          // ignore invalid env URL
        }
      }
      return allowedHosts.size === 0 || allowedHosts.has(candidateHost);
    } catch {
      return false;
    }
  }

  function storeTelemetryRecord(record: DemoTelemetryRecord): void {
    if (!demoTelemetryStore.has(record.demo_session_id) && demoTelemetryStore.size >= MAX_DEMO_TELEMETRY_RECORDS) {
      const oldestKey = demoTelemetryStore.keys().next().value;
      if (oldestKey) demoTelemetryStore.delete(oldestKey);
    }
    demoTelemetryStore.set(record.demo_session_id, record);
  }

  app.post('/api/demo/telemetry', async (req: Request, res: Response) => {
    if (!isAllowedTelemetryOrigin(req)) {
      res.status(403).json({ ok: false, error: 'Cross-origin telemetry rejected.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : null) as Record<
      string,
      unknown
    > | null;
    if (!body) {
      res.status(400).json({ ok: false, error: 'Invalid telemetry payload.' });
      return;
    }

    const sessionId = sanitizeText(body.demo_session_id, 64);
    if (!SAFE_TELEMETRY_SID_RE.test(sessionId)) {
      res.status(400).json({ ok: false, error: 'Invalid demo session identifier.' });
      return;
    }

    // Rate-limit per anonymous session ID and globally (never stores raw IP addresses)
    if (
      !checkRateLimit(`demo_tel_sid:${sessionId}`, 60, 10 * 60 * 1000) ||
      !checkRateLimit('demo_tel_global', 600, 60 * 1000)
    ) {
      res.status(429).json({ ok: false, error: 'Telemetry rate limit exceeded.' });
      return;
    }

    const eventType = sanitizeText(body.event_type, 24) || 'heartbeat';
    const rawRef = sanitizeText(body.ref_slug, 48).toLowerCase();
    const refSlug = rawRef && SAFE_REF_SLUG_RE.test(rawRef) ? rawRef : null;
    const rawSector = sanitizeText(body.sector, 16).toUpperCase();
    const sector: 'GOVERNMENT' | 'PRIVATE' = VALID_DEMO_SECTORS.has(rawSector)
      ? (rawSector as 'GOVERNMENT' | 'PRIVATE')
      : 'GOVERNMENT';

    const tracksVisited = Array.isArray(body.tracks_visited)
      ? Array.from(
          new Set(
            body.tracks_visited
              .map((t) => sanitizeText(t, 32))
              .filter((t) => VALID_DEMO_TRACKS.has(t))
          )
        ).slice(0, 8)
      : [];

    const routesVisited = Array.isArray(body.routes_visited)
      ? Array.from(
          new Set(
            body.routes_visited
              .map((r) => sanitizeText(r, 40).toLowerCase())
              .filter((r) => SAFE_ROUTE_RE.test(r))
          )
        ).slice(0, 40)
      : [];

    const softGateTriggers = Array.isArray(body.soft_gate_triggers)
      ? body.soft_gate_triggers
          .map((a) => sanitizeText(a, 40))
          .filter((a) => VALID_SOFT_GATE_ACTIONS.has(a))
          .slice(0, 50)
      : [];

    const activeSeconds = Math.max(
      0,
      Math.min(86_400, Math.round(Number(body.active_seconds) || 0))
    );
    const resetCount = Math.max(0, Math.min(500, Math.round(Number(body.reset_count) || 0)));
    const nowIso = new Date().toISOString();

    const prev = demoTelemetryStore.get(sessionId);
    const incomingKind = sanitizeText(body.visitor_kind, 16).toLowerCase() === 'site' ? 'site' : 'demo';
    const visitorKind: 'site' | 'demo' =
      prev?.visitor_kind === 'demo' || incomingKind === 'demo' ? 'demo' : 'site';
    const visitorName = sanitizeText(body.visitor_name, 120) || prev?.visitor_name;
    const rawVisitorEmail = sanitizeText(body.visitor_email, 200).toLowerCase();
    const visitorEmail = (EMAIL_RE.test(rawVisitorEmail) ? rawVisitorEmail : undefined) || prev?.visitor_email;
    const visitorOrganisation = sanitizeText(body.visitor_organisation, 160) || prev?.visitor_organisation;

    const mergedTracks = Array.from(new Set([...(prev?.tracks_visited || []), ...tracksVisited])).slice(0, 8);
    const mergedRoutes = Array.from(new Set([...(prev?.routes_visited || []), ...routesVisited])).slice(0, 40);
    const nextRecord: DemoTelemetryRecord = {
      demo_session_id: sessionId,
      visitor_kind: visitorKind,
      ...(visitorName ? { visitor_name: visitorName } : {}),
      ...(visitorEmail ? { visitor_email: visitorEmail } : {}),
      ...(visitorOrganisation ? { visitor_organisation: visitorOrganisation } : {}),
      ref_slug: refSlug ?? prev?.ref_slug ?? null,
      sector,
      tracks_visited: mergedTracks,
      routes_visited: mergedRoutes,
      active_seconds: Math.max(prev?.active_seconds || 0, activeSeconds),
      reset_count: Math.max(prev?.reset_count || 0, resetCount),
      soft_gate_triggers:
        softGateTriggers.length >= (prev?.soft_gate_triggers.length || 0)
          ? softGateTriggers
          : prev?.soft_gate_triggers || [],
      first_seen_at: prev?.first_seen_at || nowIso,
      last_seen_at: nowIso,
      pilot_requests: prev?.pilot_requests ? [...prev.pilot_requests] : [],
    };

    if (eventType === 'pilot_request' && body.pilot_request && typeof body.pilot_request === 'object') {
      if (!checkRateLimit(`demo_pilot_sid:${sessionId}`, 5, 15 * 60 * 1000)) {
        res.status(429).json({ ok: false, error: 'Too many pilot requests from this session.' });
        return;
      }
      const pr = body.pilot_request as Record<string, unknown>;
      const workEmail = sanitizeText(pr.work_email, 200).toLowerCase();
      const organisation = sanitizeText(pr.organisation, 160);
      const note = sanitizeText(pr.note, 600);
      const action = sanitizeText(pr.action, 40);
      if (!EMAIL_RE.test(workEmail) || organisation.length < 2) {
        res.status(400).json({ ok: false, error: 'Valid work email and organization name are required.' });
        return;
      }
      const safeAction = VALID_SOFT_GATE_ACTIONS.has(action) ? action : 'create_real_account';
      if (nextRecord.pilot_requests.length < 10) {
        nextRecord.pilot_requests.push({
          action: safeAction,
          work_email: workEmail,
          organisation,
          ...(note ? { note } : {}),
          submitted_at: nowIso,
        });
      }
      // Best-effort admin email alert if Resend is configured (non-blocking)
      if ((process.env.RESEND_API_KEY || '').trim()) {
        const email = renderEmailShell({
          badge: 'Sandbox Pilot Request',
          badgeColor: '#fef3c7',
          heading: `New Demo Pilot Request (${organisation})`,
          intro: `${workEmail} submitted a pilot request from the zero-login sandbox via "${safeAction}".`,
          details: [
            { label: 'Organisation', value: organisation },
            { label: 'Work Email', value: workEmail },
            { label: 'Sector', value: sector },
            { label: 'Active Time', value: `${nextRecord.active_seconds}s` },
            { label: 'Tracks Visited', value: mergedTracks.join(', ') || 'None' },
            ...(nextRecord.ref_slug ? [{ label: 'Prospect Ref', value: nextRecord.ref_slug }] : []),
            ...(note ? [{ label: 'Note', value: note }] : []),
          ],
          ctaLabel: 'Open NG3GRIDX',
          ctaUrl: resolveSafeAppUrl(req),
        });
        void sendResendEmail({
          to: getAdminNotifyEmails(),
          subject: `[NG3GRIDX] Demo pilot request — ${organisation}`,
          html: email.html,
          text: email.text,
        }).catch(() => {});
      }
    }

    storeTelemetryRecord(nextRecord);
    scheduleTelemetryPersist(eventType === 'pilot_request' || eventType === 'pagehide');
    res.status(202).json({ ok: true });
  });

  app.get('/api/demo/telemetry/summary', requireFirebaseAuth, (req: AuthedRequest, res: Response) => {
    const user = req.firebaseUser;
    if (!user || !isAdminToken(user)) {
      res.status(403).json({ error: 'Administrator access required.' });
      return;
    }
    const allRecords = Array.from(demoTelemetryStore.values()).sort((a, b) =>
      b.last_seen_at.localeCompare(a.last_seen_at)
    );
    const records = allRecords.slice(0, 250);
    const totalActiveSeconds = allRecords.reduce((sum, r) => sum + r.active_seconds, 0);
    const demoSessions = allRecords.filter((r) => r.visitor_kind !== 'site').length;
    const siteVisits = allRecords.filter((r) => r.visitor_kind === 'site').length;
    res.json({
      totalSessions: allRecords.length,
      demoSessions,
      siteVisits,
      totalActiveSeconds,
      avgActiveSeconds: allRecords.length > 0 ? Math.round(totalActiveSeconds / allRecords.length) : 0,
      totalPilotRequests: allRecords.reduce((sum, r) => sum + r.pilot_requests.length, 0),
      sessions: records,
    });
  });

  // Check outbound email provider readiness (admin only, never exposes secrets)
  app.get('/api/demo/notify/status', requireFirebaseAuth, (req: AuthedRequest, res: Response) => {
    const user = req.firebaseUser;
    if (!user || !isAdminToken(user)) {
      res.status(403).json({ error: 'Administrator access required.' });
      return;
    }
    const configured = Boolean((process.env.RESEND_API_KEY || '').trim());
    const adminEmails = getAdminNotifyEmails();
    res.json({
      configured,
      provider: configured ? 'resend' : null,
      adminRecipientsCount: adminEmails.length,
    });
  });

  // Send transactional email notification for demo access events
  app.post('/api/demo/notify', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const caller = req.firebaseUser;
    if (!caller) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const event = sanitizeText(body.event, 40) as NotifyEvent;
    const validEvents: NotifyEvent[] = [
      'request_submitted',
      'request_approved',
      'request_rejected',
      'session_revoked',
    ];
    if (!validEvents.includes(event)) {
      res.status(400).json({ error: 'Unsupported notification event.' });
      return;
    }

    const sessionId = sanitizeText(body.sessionId, 64);
    if (!SAFE_SESSION_ID_RE.test(sessionId)) {
      res.status(400).json({ error: 'Invalid session ID.' });
      return;
    }

    const appOrigin = resolveSafeAppUrl(req);
    const demoUrl = `${appOrigin}/?view=demo`;
    const adminUrl = appOrigin;

    try {
      if (event === 'request_submitted') {
        if (!checkRateLimit(`req_sub:${caller.uid}`, 3, 15 * 60 * 1000)) {
          res.status(429).json({ error: 'Too many requests. Please wait before submitting again.' });
          return;
        }
        const reason = sanitizeText(body.reason, 800) || 'No reason provided.';
        const previousRole = sanitizeText(body.previousRole, 60) || 'Demo Visitor';
        const requestedMinutes = Math.max(
          15,
          Math.min(480, Math.round(Number(body.requestedDurationMinutes) || 60))
        );
        const visitorName = sanitizeText(body.visitorName, 120) || caller.name || caller.email;
        const adminRecipients = getAdminNotifyEmails();

        const email = renderEmailShell({
          badge: 'New Request',
          badgeColor: '#fef3c7',
          heading: 'Demo Extension Request Pending Review',
          intro: `${visitorName} has requested additional time after their 60-minute demo session expired.`,
          details: [
            { label: 'Visitor', value: `${visitorName} (${caller.email})` },
            { label: 'Session ID', value: sessionId },
            { label: 'Previous Role', value: previousRole },
            { label: 'Requested Duration', value: `+${requestedMinutes} minutes` },
            { label: 'Reason', value: reason },
          ],
          ctaLabel: 'Review in Admin Console',
          ctaUrl: adminUrl,
          footerNote:
            'Open Master Admin → Demo Access (or Team Users → Demo Access Management) to approve with a custom duration or reject this request.',
        });

        const result = await sendResendEmail({
          to: adminRecipients,
          subject: `[NG3GRIDX] Demo extension request from ${visitorName} (${sessionId})`,
          html: email.html,
          text: email.text,
        });
        res.json({ ok: true, event, ...result });
        return;
      }

      // Admin-only events: request_approved, request_rejected, session_revoked
      if (!isAdminToken(caller)) {
        res.status(403).json({ error: 'Administrator privileges required to notify visitors.' });
        return;
      }
      if (!checkRateLimit(`admin_notify:${caller.uid}`, 30, 10 * 60 * 1000)) {
        res.status(429).json({ error: 'Rate limit exceeded for outbound notifications.' });
        return;
      }

      const recipientEmail = sanitizeText(body.recipientEmail, 200).toLowerCase();
      if (!EMAIL_RE.test(recipientEmail)) {
        res.status(400).json({ error: 'Valid recipientEmail is required.' });
        return;
      }
      const recipientName = sanitizeText(body.recipientName, 120) || 'there';
      const note = sanitizeText(body.note, 500);
      const adminName = sanitizeText(body.adminName, 120) || caller.name || 'NG3GRIDX Admin';

      if (event === 'request_approved') {
        const extraMinutes = Math.max(
          5,
          Math.min(1440, Math.round(Number(body.grantedMinutes) || 60))
        );
        const email = renderEmailShell({
          badge: 'Approved',
          badgeColor: '#d1fae5',
          heading: `Your Demo Access Was Extended (+${extraMinutes} Minutes)`,
          intro: `Hi ${recipientName}, ${adminName} approved your request for additional access to the NG3GRIDX demo workspace.`,
          details: [
            { label: 'Session ID', value: sessionId },
            { label: 'Additional Time Granted', value: `+${extraMinutes} minutes` },
            ...(note ? [{ label: 'Administrator Note', value: note }] : []),
          ],
          ctaLabel: 'Resume NG3GRIDX Demo',
          ctaUrl: demoUrl,
          footerNote:
            'Sign in using the same email address to resume your extended demo session immediately.',
        });
        const result = await sendResendEmail({
          to: [recipientEmail],
          subject: `Your NG3GRIDX demo access has been extended (+${extraMinutes} min)`,
          html: email.html,
          text: email.text,
        });
        res.json({ ok: true, event, ...result });
        return;
      }

      if (event === 'request_rejected') {
        const email = renderEmailShell({
          badge: 'Update',
          badgeColor: '#fee2e2',
          heading: 'Update on Your Demo Access Request',
          intro: `Hi ${recipientName}, ${adminName} reviewed your request for additional time on session ${sessionId} and was unable to approve an extension at this time.`,
          details: [
            { label: 'Session ID', value: sessionId },
            { label: 'Decision', value: 'Declined' },
            ...(note ? [{ label: 'Administrator Note', value: note }] : []),
          ],
          ctaLabel: 'Return to NG3GRIDX',
          ctaUrl: demoUrl,
          footerNote:
            'If you would like to schedule a guided live walkthrough with our team, reply to this email or register with a colleague email.',
        });
        const result = await sendResendEmail({
          to: [recipientEmail],
          subject: `Update on your NG3GRIDX demo access request (${sessionId})`,
          html: email.html,
          text: email.text,
        });
        res.json({ ok: true, event, ...result });
        return;
      }

      // session_revoked
      const email = renderEmailShell({
        badge: 'Session Ended',
        badgeColor: '#fee2e2',
        heading: 'Your NG3GRIDX Demo Session Has Ended',
        intro: `Hi ${recipientName}, your demo evaluation session was ended early by ${adminName}.`,
        details: [
          { label: 'Session ID', value: sessionId },
          { label: 'Status', value: 'Revoked' },
          ...(note ? [{ label: 'Reason', value: note }] : []),
        ],
        ctaLabel: 'Open Demo Portal',
        ctaUrl: demoUrl,
        footerNote:
          'You can request additional access from the demo portal if you still need to evaluate NG3GRIDX.',
      });
      const result = await sendResendEmail({
        to: [recipientEmail],
        subject: `Your NG3GRIDX demo session (${sessionId}) has been ended`,
        html: email.html,
        text: email.text,
      });
      res.json({ ok: true, event, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Notification dispatch failed';
      console.error('Demo notification error:', msg);
      res.status(500).json({ error: 'Could not dispatch email notification.' });
    }
  });

  // Dispatch automated operational alerts digest via Resend (authenticated + rate-limited)
  app.post('/api/alerts/send-email', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const caller = req.firebaseUser;
    if (!caller) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    if (!checkRateLimit(`alerts_email:${caller.uid}`, 10, 10 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many alert emails sent. Please wait a few minutes.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const toEmail = sanitizeText(body.toEmail, 200).toLowerCase();
    if (!EMAIL_RE.test(toEmail)) {
      res.status(400).json({ error: 'Valid recipient email address is required.' });
      return;
    }

    const organisation = sanitizeText(body.organisation, 140) || 'NG3GRIDX Workspace';
    const rawAlerts = Array.isArray(body.alerts) ? body.alerts.slice(0, 20) : [];
    const safeAlerts = rawAlerts
      .map((item) => {
        const rec = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        const rawSev = sanitizeText(rec.severity, 16).toLowerCase();
        const severity = rawSev === 'critical' ? 'CRITICAL' : rawSev === 'warning' ? 'WARNING' : 'INFO';
        const title = sanitizeText(rec.title, 180);
        const detail = sanitizeText(rec.detail, 260);
        const dueLabel = sanitizeText(rec.dueLabel, 60);
        if (!title) return null;
        return { severity, title, detail, dueLabel };
      })
      .filter((x): x is { severity: string; title: string; detail: string; dueLabel: string } => Boolean(x));

    if (safeAlerts.length === 0) {
      res.status(400).json({ error: 'No alerts provided to dispatch.' });
      return;
    }

    const criticalCount = safeAlerts.filter((a) => a.severity === 'CRITICAL').length;
    const email = renderEmailShell({
      badge: criticalCount > 0 ? `${criticalCount} Critical` : 'Alert Digest',
      badgeColor: criticalCount > 0 ? '#fee2e2' : '#fef3c7',
      heading: `Operational Alerts Digest — ${organisation}`,
      intro: `${caller.name || caller.email} dispatched ${safeAlerts.length} automated alert(s) covering compliance, reviews, inspections, RFIs, snags, and tender deadlines.`,
      details: safeAlerts.map((a) => ({
        label: `[${a.severity}]${a.dueLabel ? ` ${a.dueLabel}` : ''}`,
        value: a.detail ? `${a.title} — ${a.detail}` : a.title,
      })),
      ctaLabel: 'Open NG3GRIDX Workspace',
      ctaUrl: resolveSafeAppUrl(req),
      footerNote: 'Sent from the NG3GRIDX Automated Alerts Center.',
    });

    try {
      const result = await sendResendEmail({
        to: [toEmail],
        subject: `[NG3GRIDX Alerts] ${organisation} — ${safeAlerts.length} active item(s)`,
        html: email.html,
        text: email.text,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Alert email dispatch failed';
      console.error('Alerts email error:', msg);
      res.status(500).json({ error: 'Could not dispatch alert email.' });
    }
  });

  // Server-side Gemini Executive Risk & Recovery Brief
  app.post('/api/ai/risk-brief', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const caller = req.firebaseUser;
    if (!caller) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    if (!checkRateLimit(`ai_risk:${caller.uid}`, 20, 10 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many AI brief requests. Please wait a few minutes.' });
      return;
    }
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini AI is not configured. Add GEMINI_API_KEY in server environment secrets.',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const projectName = sanitizeText(body.projectName, 160);
    if (!projectName) {
      res.status(400).json({ error: 'projectName is required.' });
      return;
    }
    const contextPayload = {
      projectName,
      healthScore: Number(body.healthScore ?? 0),
      healthLevel: sanitizeText(body.healthLevel, 40),
      scheduleStatus: sanitizeText(body.scheduleStatus, 40),
      physicalProgress: Number(body.physicalProgress ?? 0),
      plannedProgress: Number(body.plannedProgress ?? 0),
      variance: Number(body.variance ?? 0),
      openHighRisks: Array.isArray(body.highRisks)
        ? body.highRisks.slice(0, 8).map((r) => sanitizeText(JSON.stringify(r), 220))
        : [],
      criticalIssues: Array.isArray(body.criticalIssues)
        ? body.criticalIssues.slice(0, 8).map((i) => sanitizeText(JSON.stringify(i), 220))
        : [],
      overdueInspections: Number(body.overdueInspections ?? 0),
      openSafetyIncidents: Number(body.openSafetyIncidents ?? 0),
    };

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are a Principal Infrastructure Programme Director and Risk Analyst for public/private capital works in Nigeria. Write concise, factual, executive briefings grounded strictly in the provided metrics without inventing figures or contractors. Output 3 short plain-text sections: (1) Executive Risk Posture, (2) Immediate Schedule & HSE Recovery Actions (3 bullets), and (3) Commercial/Governance Watchpoint.',
        input: `Analyze this project telemetry and draft an executive recovery brief:\n${JSON.stringify(contextPayload, null, 2)}`,
        store: false,
      });
      const summary = (interaction.output_text || '').trim();
      if (!summary) {
        res.status(502).json({ error: 'Gemini returned an empty response.' });
        return;
      }
      res.json({ ok: true, summary });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI generation failed';
      console.error('Gemini risk-brief error:', msg);
      res.status(502).json({ error: `AI service error: ${msg}` });
    }
  });

  // Server-side Gemini Comparative Tender Analysis (unsealed tenders only; internal evaluators)
  app.post('/api/ai/tender-analysis', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const caller = req.firebaseUser;
    if (!caller) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    if (caller.role === 'Subcontractor') {
      res.status(403).json({ error: 'Bidders cannot run internal comparative tender analysis.' });
      return;
    }
    if (!checkRateLimit(`ai_tender:${caller.uid}`, 20, 10 * 60 * 1000)) {
      res.status(429).json({ error: 'Too many AI tender analysis requests. Please wait a few minutes.' });
      return;
    }
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini AI is not configured. Add GEMINI_API_KEY in server environment secrets.',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const tender = (body.tender && typeof body.tender === 'object' ? body.tender : {}) as Record<string, unknown>;
    const tenderStatus = sanitizeText(tender.status, 40);
    const unsealedStatuses = ['Closed', 'Under Evaluation', 'Pending Award Approval', 'Awarded', 'Cancelled'];
    if (!unsealedStatuses.includes(tenderStatus)) {
      res.status(403).json({ error: 'Comparative analysis is locked until the tender is closed and unsealed.' });
      return;
    }
    const bidsRaw = Array.isArray(body.bids) ? body.bids.slice(0, 15) : [];
    if (bidsRaw.length === 0) {
      res.status(400).json({ error: 'At least one unsealed bid is required for analysis.' });
      return;
    }

    const evaluationPacket = {
      referenceCode: sanitizeText(tender.referenceCode, 64),
      title: sanitizeText(tender.title, 180),
      estimatedValueNgn: Number(tender.estimatedValue ?? 0),
      technicalWeightPct: Number(tender.technicalWeight ?? 60),
      financialWeightPct: Number(tender.financialWeight ?? 40),
      status: tenderStatus,
      bids: bidsRaw.map((b) => {
        const rec = (b && typeof b === 'object' ? b : {}) as Record<string, unknown>;
        return {
          bidderName: sanitizeText(rec.bidderName, 140),
          bidAmountNgn: Number(rec.bidAmount ?? 0),
          deliveryMonths: Number(rec.deliveryMonths ?? 0),
          technicalScore: rec.technicalScore ?? null,
          financialScore: rec.financialScore ?? null,
          compositeScore: rec.compositeScore ?? null,
          status: sanitizeText(rec.status, 32),
          complianceDeclared: Boolean(rec.complianceDeclared),
          complianceReadiness: sanitizeText(rec.complianceReadiness, 40),
          proposalSummary: sanitizeText(rec.proposalSummary, 300),
        };
      }),
    };

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are a Senior Public Procurement & Quantity Surveying Advisor auditing sealed construction bids under Bureau of Public Procurement (BPP) principles. Compare value-for-money, variance vs engineer estimate, delivery duration realism, statutory compliance readiness, and technical vs financial weighting. Never invent scores or bidders not in the packet. Provide 3 concise plain-text sections: (1) Comparative Value & Technical Standing, (2) Risk & Compliance Flags, and (3) Evaluation Committee Consideration.',
        input: `Evaluate this unsealed tender packet:\n${JSON.stringify(evaluationPacket, null, 2)}`,
        store: false,
      });
      const summary = (interaction.output_text || '').trim();
      if (!summary) {
        res.status(502).json({ error: 'Gemini returned an empty response.' });
        return;
      }
      res.json({ ok: true, summary });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI analysis failed';
      console.error('Gemini tender-analysis error:', msg);
      res.status(502).json({ error: `AI service error: ${msg}` });
    }
  });

  if (!IS_PROD) {
    process.env.DISABLE_HMR = 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    // Prevent @vite/client from opening an unused HMR WebSocket on port 24678
    // when HMR is disabled behind the preview proxy.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR WebSocket disabled */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          )
          .replace(
            'else throw new SendBeforeConnectError("invoke was called before connect");',
            'else return;'
          );
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api(?:\/|$)|\/api\.php$).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `NG3GRIDX server running on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'dev'})`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start NG3GRIDX server:', err);
  process.exit(1);
});
