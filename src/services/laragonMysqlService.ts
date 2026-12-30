// src/services/laragonMysqlService.ts

import type { PlatformRole, UserRole } from '../types';

export type BridgeConnectionMode = 'CONNECTED_LIVE' | 'PREVIEW_FALLBACK';

export interface MirrorErrorEntry {
  route: string;
  timestamp: string;
  message: string;
}

export interface MirrorModuleDescriptor {
  route:
    | 'tenants'
    | 'projects'
    | 'field-reports'
    | 'commercial'
    | 'audit-logs'
    | 'tenders'
    | 'compliance-docs'
    | 'site-visitors'
    | 'safety-incidents'
    | 'milestone-claims';
  label: string;
  direction: string;
}

export const SYNCED_MIRROR_MODULES: readonly MirrorModuleDescriptor[] = [
  { route: 'tenants', label: 'Tenants', direction: 'Demo seed mirror (MySQL read on email login)' },
  { route: 'projects', label: 'Projects', direction: 'Firestore → MySQL on create/update (no deletes)' },
  { route: 'field-reports', label: 'Field Reports', direction: 'Firestore → MySQL on submit/review (metadata)' },
  { route: 'commercial', label: 'Commercial (IPCs & Variations)', direction: 'Firestore → MySQL on create/update' },
  { route: 'tenders', label: 'Tenders & Awards', direction: 'Firestore → MySQL on create/update' },
  { route: 'compliance-docs', label: 'Compliance Vault', direction: 'Firestore → MySQL on create/update' },
  { route: 'site-visitors', label: 'Site Visitors', direction: 'Firestore → MySQL on check-in/out' },
  { route: 'safety-incidents', label: 'Safety Incidents', direction: 'Firestore → MySQL on report/update' },
  { route: 'milestone-claims', label: 'Milestone Claims', direction: 'Firestore → MySQL on submit/valuation' },
  { route: 'audit-logs', label: 'Audit Logs', direction: 'Firestore → MySQL append-only mirror' },
] as const;

export const FIRESTORE_ONLY_MODULES: readonly string[] = [
  'Sites',
  'Weighted Activities',
  'Evidence Photos',
  'Risks',
  'Issues',
  'Inspections',
  'Consultant Instructions',
  'Documents',
  'Users & Team Directory',
  'System Settings',
  'Project Deletions',
  'Master Admin Tenant CRUD',
] as const;

export interface BridgeStatus {
  mode: BridgeConnectionMode;
  endpointUrl: string;
  lastCheckedAt: string;
  message: string;
  primarySourceOfTruth: 'Cloud Firestore';
  mirrorDirection: 'One-way (Firestore → MySQL)';
  lastMirrorSuccessAt: string | null;
  mirrorErrorCount: number;
  lastMirrorError: string | null;
  lastMirrorErrorAt: string | null;
  recentMirrorErrors: MirrorErrorEntry[];
}

export interface TenantPayload {
  id: string;
  name: string;
  sectorType: 'GOVERNMENT' | 'PRIVATE';
  code?: string;
}

export interface ProjectPayload {
  id: string;
  title: string;
  referenceNo?: string;
  state?: string;
  lga?: string;
  status?: string;
  contractValue?: number;
  weightedProgress?: number;
  healthScore?: number;
}

export interface FieldReportPayload {
  id: string;
  clientRequestId: string;
  projectId: string;
  siteId?: string;
  submittedBy: string;
  role: string;
  weather?: string;
  latitude?: number;
  longitude?: number;
  reviewStatus?: 'Pending' | 'Verified' | 'Rejected' | 'Clarification';
  submittedAt: string;
  [key: string]: unknown;
}

export interface CommercialPayload {
  id: string;
  projectId: string;
  recordType: 'IPC' | 'VARIATION';
  referenceCode: string;
  amount: number;
  status: string;
  [key: string]: unknown;
}

export interface AuditLogPayload {
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  details?: Record<string, unknown>;
}

const STORAGE_KEYS = {
  TUNNEL_URL: 'nxir360_laragon_bridge_url',
  FALLBACK_STORE: 'nxir360_mysql_fallback_ledger',
};

// Uncomment the ngrok URL below only when developing/testing against a local Laragon tunnel:
// const LOCAL_DEV_NGROK_URL = 'https://806c-105-117-23-125.ngrok-free.app/nxir360-api/api.php';
const DEFAULT_API_URL = import.meta.env.VITE_LARAGON_API_URL || '';

function normalizeEndpointUrl(raw: string): string {
  const withoutQuery = raw.trim().split('?')[0].replace(/\/+$/, '');
  if (!withoutQuery) return '';
  if (/\.php$/i.test(withoutQuery) || /\/api$/i.test(withoutQuery)) {
    return withoutQuery;
  }
  return `${withoutQuery}/nxir360-api/api.php`;
}

function isNgrokUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return (
      host.endsWith('.ngrok-free.app') ||
      host.endsWith('.ngrok-free.dev') ||
      host.endsWith('.ngrok.io') ||
      host.endsWith('.ngrok.app')
    );
  } catch {
    return false;
  }
}

export interface LaragonAuthUser {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  platformRole?: PlatformRole;
  organisation: string;
  tenantId: string;
  accountStatus: 'Active' | 'Suspended' | 'Pending';
  assignedProjectIds: string[];
  lastLoginAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface LaragonAuthResult {
  ok: boolean;
  user?: LaragonAuthUser;
  token?: string;
  error?: string;
  status?: number;
}

class LaragonMysqlService {
  // Held strictly in JS memory — never persisted in localStorage or sessionStorage
  private authToken: string | null = null;

  private currentStatus: BridgeStatus = {
    mode: 'PREVIEW_FALLBACK',
    endpointUrl: this.getEndpointUrl(),
    lastCheckedAt: new Date().toISOString(),
    message: 'Initializing MySQL bridge...',
    primarySourceOfTruth: 'Cloud Firestore',
    mirrorDirection: 'One-way (Firestore → MySQL)',
    lastMirrorSuccessAt: null,
    mirrorErrorCount: 0,
    lastMirrorError: null,
    lastMirrorErrorAt: null,
    recentMirrorErrors: [],
  };

  private emitStatus(): void {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent<BridgeStatus>('nxir360-mysql-status', {
        detail: { ...this.currentStatus, recentMirrorErrors: [...this.currentStatus.recentMirrorErrors] },
      })
    );
  }

  private recordMirrorSuccess(): void {
    this.currentStatus = {
      ...this.currentStatus,
      lastMirrorSuccessAt: new Date().toISOString(),
    };
    this.emitStatus();
  }

  private recordMirrorError(route: string, err: unknown, switchToFallback = false): void {
    const timestamp = new Date().toISOString();
    const message = err instanceof Error ? err.message : String(err || 'Unknown mirror error');
    const recent = [{ route, timestamp, message }, ...this.currentStatus.recentMirrorErrors].slice(0, 10);
    this.currentStatus = {
      ...this.currentStatus,
      mode: switchToFallback ? 'PREVIEW_FALLBACK' : this.currentStatus.mode,
      mirrorErrorCount: this.currentStatus.mirrorErrorCount + 1,
      lastMirrorError: `[${route}] ${message}`,
      lastMirrorErrorAt: timestamp,
      recentMirrorErrors: recent,
      message: switchToFallback
        ? `Preview / Offline Fallback (${message})`
        : this.currentStatus.message,
    };
    this.emitStatus();
  }

  public clearMirrorErrors(): void {
    this.currentStatus = {
      ...this.currentStatus,
      mirrorErrorCount: 0,
      lastMirrorError: null,
      lastMirrorErrorAt: null,
      recentMirrorErrors: [],
    };
    this.emitStatus();
  }

  public hasAuthToken(): boolean {
    return Boolean(this.authToken);
  }

  public clearAuthToken(): void {
    this.authToken = null;
  }

  /**
   * Resolves the active API URL (checks runtime tunnel override first, then VITE_LARAGON_API_URL)
   */
  public getEndpointUrl(): string {
    if (typeof window !== 'undefined') {
      const savedTunnel = localStorage.getItem(STORAGE_KEYS.TUNNEL_URL);
      if (savedTunnel && savedTunnel.trim().length > 0) {
        const normalizedSaved = normalizeEndpointUrl(savedTunnel);
        const isLegacyLocalhost =
          normalizedSaved === 'http://localhost/nxir360-api/api.php';
        if (window.location.protocol === 'https:' && isLegacyLocalhost) {
          localStorage.removeItem(STORAGE_KEYS.TUNNEL_URL);
        } else {
          return normalizedSaved;
        }
      }
    }
    return normalizeEndpointUrl(DEFAULT_API_URL);
  }

  /**
   * Allows setting a live ngrok/cloudflared tunnel URL from Admin -> System Settings
   */
  public setRuntimeEndpointUrl(url: string): void {
    if (typeof window === 'undefined') return;
    const normalized = normalizeEndpointUrl(url);
    if (!normalized) {
      localStorage.removeItem(STORAGE_KEYS.TUNNEL_URL);
    } else {
      localStorage.setItem(STORAGE_KEYS.TUNNEL_URL, normalized);
    }
  }

  public getStatus(): BridgeStatus {
    return {
      ...this.currentStatus,
      recentMirrorErrors: [...this.currentStatus.recentMirrorErrors],
    };
  }

  /**
   * Detects if the app is running inside a cloud HTTPS sandbox trying to reach a local HTTP URL
   */
  private isBlockedMixedContent(targetUrl: string): boolean {
    if (typeof window === 'undefined') return false;
    const isHttpsPage = window.location.protocol === 'https:';
    const isLocalHttpTarget =
      targetUrl.startsWith('http://localhost') ||
      targetUrl.startsWith('http://127.0.0.1') ||
      targetUrl.includes('.test');
    return isHttpsPage && isLocalHttpTarget;
  }

  private buildHeaders(endpointUrl: string, tenantId?: string, includeJson = false): Record<string, string> {
    const headers: Record<string, string> = {};
    if (includeJson) {
      headers['Content-Type'] = 'application/json';
    }
    if (tenantId) {
      headers['X-Tenant-ID'] = tenantId;
    }
    if (this.authToken) {
      headers['Authorization'] = `Bearer ${this.authToken}`;
    }
    if (isNgrokUrl(endpointUrl)) {
      headers['ngrok-skip-browser-warning'] = 'true';
    }
    return headers;
  }

  private async authRequest(
    route: string,
    options: { method: 'GET' | 'POST'; tenantId?: string; body?: unknown }
  ): Promise<LaragonAuthResult> {
    const endpointUrl = this.getEndpointUrl();

    if (!endpointUrl) {
      return {
        ok: false,
        error:
          'No external SQL API URL is configured yet. Use "Continue with Google" for instant login/account creation, or click "Set API URL" below to connect your Node.js / Laragon backend.',
      };
    }

    if (this.isBlockedMixedContent(endpointUrl)) {
      return {
        ok: false,
        error:
          'This HTTPS preview cannot reach a local http:// Laragon URL directly. Configure an HTTPS tunnel URL (ngrok/cloudflared) in Admin & System Settings or VITE_LARAGON_API_URL.',
      };
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    try {
      const res = await fetch(`${endpointUrl}?route=${encodeURIComponent(route)}`, {
        method: options.method,
        headers: this.buildHeaders(endpointUrl, options.tenantId, options.method === 'POST'),
        body: options.body ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      const text = await res.text();
      if (text.includes('ERR_NGROK_6024')) {
        return {
          ok: false,
          status: res.status,
          error:
            'Blocked by ngrok browser warning. Add "ngrok-skip-browser-warning" to Access-Control-Allow-Headers in your local api.php.',
        };
      }

      let json: { ok?: boolean; data?: { user?: LaragonAuthUser; token?: string }; user?: LaragonAuthUser; token?: string; error?: string } | null = null;
      try {
        json = JSON.parse(text);
      } catch {
        return {
          ok: false,
          status: res.status,
          error: `Laragon API returned an unexpected non-JSON response (HTTP ${res.status}).`,
        };
      }

      if (res.status === 404 || json?.error?.toLowerCase() === 'unknown route') {
        return {
          ok: false,
          status: 404,
          error:
            'Your Laragon api.php does not have the auth routes yet (404 Unknown route). Add laragon-setup/auth_routes.php and run laragon-setup/auth_schema.sql in MySQL.',
        };
      }

      if (!res.ok || !json?.ok) {
        return {
          ok: false,
          status: res.status,
          error: json?.error || `Authentication failed (HTTP ${res.status}).`,
        };
      }

      const payload = json.data ?? json;
      return {
        ok: true,
        user: payload.user,
        token: payload.token,
        status: res.status,
      };
    } catch (err) {
      clearTimeout(timeoutId);
      const isAbort = err instanceof Error && err.name === 'AbortError';
      if (isAbort) {
        return {
          ok: false,
          error: 'Timed out while reaching your Laragon API. Check that Laragon and your tunnel are running.',
        };
      }
      return {
        ok: false,
        error: isNgrokUrl(endpointUrl)
          ? 'Could not reach Laragon via ngrok. Ensure ngrok is running and api.php allows "ngrok-skip-browser-warning" in Access-Control-Allow-Headers.'
          : 'Could not reach your Laragon API server. Verify the URL and CORS headers.',
      };
    }
  }

  public async registerWithLaragon(payload: {
    name: string;
    email: string;
    password: string;
    organisation?: string;
    tenantId?: string;
    role?: 'Site Engineer' | 'Subcontractor';
  }): Promise<LaragonAuthResult> {
    const result = await this.authRequest('auth/register', {
      method: 'POST',
      tenantId: payload.tenantId,
      body: {
        name: payload.name.trim(),
        email: payload.email.trim().toLowerCase(),
        password: payload.password,
        organisation: payload.organisation?.trim() || 'NG3GRIDX Infrastructure Ltd',
        tenantId: payload.tenantId || 'tenant-gov-ng',
        ...(payload.role ? { role: payload.role } : {}),
      },
    });
    if (result.ok && result.token) {
      this.authToken = result.token;
      this.currentStatus = {
        ...this.currentStatus,
        mode: 'CONNECTED_LIVE',
        endpointUrl: this.getEndpointUrl(),
        lastCheckedAt: new Date().toISOString(),
        message: 'Connected to Laragon MySQL',
      };
      this.emitStatus();
    }
    return result;
  }

  public async loginWithLaragon(payload: {
    email: string;
    password: string;
  }): Promise<LaragonAuthResult> {
    const result = await this.authRequest('auth/login', {
      method: 'POST',
      body: {
        email: payload.email.trim().toLowerCase(),
        password: payload.password,
      },
    });
    if (result.ok && result.token) {
      this.authToken = result.token;
      this.currentStatus = {
        ...this.currentStatus,
        mode: 'CONNECTED_LIVE',
        endpointUrl: this.getEndpointUrl(),
        lastCheckedAt: new Date().toISOString(),
        message: 'Connected to Laragon MySQL',
      };
      this.emitStatus();
    }
    return result;
  }

  public async getLaragonCurrentUser(): Promise<LaragonAuthResult> {
    if (!this.authToken) {
      return { ok: false, error: 'No active Laragon session token.' };
    }
    return this.authRequest('auth/me', { method: 'GET' });
  }

  public async logoutLaragon(): Promise<void> {
    if (this.authToken) {
      try {
        await this.authRequest('auth/logout', { method: 'POST' });
      } catch {
        // always clear in-memory token
      }
    }
    this.authToken = null;
  }

  /**
   * Pings `api.php?route=health` to decide Live vs. Preview Fallback mode
   */
  public async checkHealth(): Promise<BridgeStatus> {
    const endpointUrl = this.getEndpointUrl();
    const now = new Date().toISOString();

    if (!endpointUrl) {
      this.currentStatus = {
        ...this.currentStatus,
        mode: 'PREVIEW_FALLBACK',
        endpointUrl: '',
        lastCheckedAt: now,
        message: 'Preview / Offline Fallback (no external SQL bridge configured — running on Cloud Firestore)',
      };
      this.emitStatus();
      return this.getStatus();
    }

    if (this.isBlockedMixedContent(endpointUrl)) {
      this.currentStatus = {
        ...this.currentStatus,
        mode: 'PREVIEW_FALLBACK',
        endpointUrl,
        lastCheckedAt: now,
        message: 'Preview / Offline Fallback (HTTPS sandbox cannot reach local http:// Laragon URL)',
      };
      this.emitStatus();
      return this.getStatus();
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4500);

    try {
      const res = await fetch(`${endpointUrl}?route=health`, {
        method: 'GET',
        headers: this.buildHeaders(endpointUrl),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (text.includes('ERR_NGROK_6024')) {
        this.currentStatus = {
          ...this.currentStatus,
          mode: 'PREVIEW_FALLBACK',
          endpointUrl,
          lastCheckedAt: now,
          message: 'Blocked by ngrok browser warning — ensure api.php allows ngrok-skip-browser-warning header',
        };
        this.emitStatus();
        return this.getStatus();
      }

      const json = JSON.parse(text);

      if (json?.ok) {
        this.currentStatus = {
          ...this.currentStatus,
          mode: 'CONNECTED_LIVE',
          endpointUrl,
          lastCheckedAt: now,
          message: 'Connected to Laragon MySQL',
        };
        this.emitStatus();
        return this.getStatus();
      }
      throw new Error('Invalid health payload');
    } catch {
      clearTimeout(timeoutId);
      const isNgrok = isNgrokUrl(endpointUrl);
      this.currentStatus = {
        ...this.currentStatus,
        mode: 'PREVIEW_FALLBACK',
        endpointUrl,
        lastCheckedAt: now,
        message: isNgrok
          ? 'Preview / Offline Fallback (ngrok unreachable or CORS header missing)'
          : 'Preview / Offline Fallback (Laragon MySQL unreachable)',
      };
      this.emitStatus();
      return this.getStatus();
    }
  }

  /**
   * Internal request wrapper with automatic non-blocking fallback.
   * Never throws for mirror operations so failed MySQL calls cannot block or corrupt primary Firestore writes.
   */
  private async request<T>(
    route: string,
    options: {
      method?: 'GET' | 'POST';
      tenantId?: string;
      body?: unknown;
    } = {}
  ): Promise<{ ok: boolean; data?: T; source: 'MYSQL_LIVE' | 'LOCAL_FALLBACK'; error?: string }> {
    const { method = 'GET', tenantId, body } = options;
    const endpointUrl = this.getEndpointUrl();

    if (endpointUrl && this.currentStatus.mode === 'CONNECTED_LIVE' && !this.isBlockedMixedContent(endpointUrl)) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6000);
      try {
        const headers = this.buildHeaders(endpointUrl, tenantId, method === 'POST');
        const res = await fetch(`${endpointUrl}?route=${encodeURIComponent(route)}`, {
          method,
          headers,
          body: body ? JSON.stringify(body) : undefined,
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        const json = await res.json();
        if (res.ok && json?.ok) {
          if (method === 'POST') {
            this.recordMirrorSuccess();
          }
          return { ok: true, data: json.data as T, source: 'MYSQL_LIVE' };
        }
        const errMsg = json?.error || `HTTP ${res.status}`;
        this.recordMirrorError(route, errMsg, false);
      } catch (err) {
        clearTimeout(timeoutId);
        // Drop to fallback without throwing so primary Firestore writes are never blocked
        this.recordMirrorError(route, err, true);
      }
    }

    return this.handleFallbackStorage<T>(route, method, tenantId || 'global', body);
  }

  private handleFallbackStorage<T>(
    route: string,
    method: 'GET' | 'POST',
    tenantId: string,
    body?: unknown
  ): { ok: boolean; data?: T; source: 'LOCAL_FALLBACK'; error?: string } {
    if (typeof window === 'undefined') return { ok: true, source: 'LOCAL_FALLBACK' };

    try {
      const raw = localStorage.getItem(STORAGE_KEYS.FALLBACK_STORE);
      const store: Record<string, Record<string, unknown[]>> = raw ? JSON.parse(raw) : {};
      store[tenantId] = store[tenantId] || {};
      store[tenantId][route] = Array.isArray(store[tenantId][route]) ? store[tenantId][route] : [];

      if (method === 'GET') {
        return {
          ok: true,
          data: store[tenantId][route] as T,
          source: 'LOCAL_FALLBACK',
        };
      }

      if (method === 'POST' && body && typeof body === 'object') {
        const record = body as { id?: string; clientRequestId?: string; syncedAt?: string };
        const list = store[tenantId][route] as Array<{ id?: string; clientRequestId?: string; syncedAt?: string }>;
        const existingIdx = list.findIndex(
          (item) =>
            (record.id && item.id === record.id) ||
            (record.clientRequestId && item.clientRequestId === record.clientRequestId)
        );

        if (existingIdx >= 0) {
          list[existingIdx] = { ...list[existingIdx], ...record };
        } else {
          list.unshift({ ...record, syncedAt: new Date().toISOString() });
        }
        // Keep fallback ledger bounded to avoid crowding out offline photo drafts
        if (list.length > 100) {
          list.length = 100;
        }
        localStorage.setItem(STORAGE_KEYS.FALLBACK_STORE, JSON.stringify(store));
      }

      return { ok: true, source: 'LOCAL_FALLBACK' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Fallback ledger write skipped';
      // Log silently without throwing into primary Firestore write paths
      console.warn(`[NG3GRIDX MySQL Bridge] Fallback skipped for ${route}:`, msg);
      return { ok: false, source: 'LOCAL_FALLBACK', error: msg };
    }
  }

  // --- Domain Methods matching api.php routes ---

  public async syncTenant(tenant: TenantPayload) {
    return this.request('tenants', { method: 'POST', body: tenant });
  }

  public async getTenants() {
    return this.request<TenantPayload[]>('tenants', { method: 'GET' });
  }

  public async syncProject(tenantId: string, project: ProjectPayload) {
    return this.request('projects', { method: 'POST', tenantId, body: project });
  }

  public async getProjects(tenantId: string) {
    return this.request<ProjectPayload[]>('projects', { method: 'GET', tenantId });
  }

  public async syncFieldReport(tenantId: string, report: FieldReportPayload) {
    return this.request('field-reports', { method: 'POST', tenantId, body: report });
  }

  public async getFieldReports(tenantId: string) {
    return this.request<FieldReportPayload[]>('field-reports', { method: 'GET', tenantId });
  }

  public async syncCommercialRecord(tenantId: string, record: CommercialPayload) {
    return this.request('commercial', { method: 'POST', tenantId, body: record });
  }

  public async getCommercialRecords(tenantId: string) {
    return this.request<CommercialPayload[]>('commercial', { method: 'GET', tenantId });
  }

  public async logAuditEvent(tenantId: string, log: AuditLogPayload) {
    return this.request('audit-logs', { method: 'POST', tenantId, body: log });
  }

  public async getAuditLogs(tenantId: string) {
    return this.request<AuditLogPayload[]>('audit-logs', { method: 'GET', tenantId });
  }

  public async syncTender(tenantId: string, tender: Record<string, unknown>) {
    return this.request('tenders', { method: 'POST', tenantId, body: tender });
  }

  public async syncComplianceDoc(tenantId: string, docItem: Record<string, unknown>) {
    return this.request('compliance-docs', { method: 'POST', tenantId, body: docItem });
  }

  public async syncSiteVisitor(tenantId: string, visitor: Record<string, unknown>) {
    return this.request('site-visitors', { method: 'POST', tenantId, body: visitor });
  }

  public async syncSafetyIncident(tenantId: string, incident: Record<string, unknown>) {
    return this.request('safety-incidents', { method: 'POST', tenantId, body: incident });
  }

  public async syncMilestoneClaim(tenantId: string, claim: Record<string, unknown>) {
    return this.request('milestone-claims', { method: 'POST', tenantId, body: claim });
  }
}

export const laragonMysqlService = new LaragonMysqlService();