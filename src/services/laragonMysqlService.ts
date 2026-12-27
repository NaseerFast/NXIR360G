// src/services/laragonMysqlService.ts

export type BridgeConnectionMode = 'CONNECTED_LIVE' | 'PREVIEW_FALLBACK';

export interface BridgeStatus {
  mode: BridgeConnectionMode;
  endpointUrl: string;
  lastCheckedAt: string;
  message: string;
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

const DEFAULT_API_URL =
  import.meta.env.VITE_LARAGON_API_URL ||
  'https://806c-105-117-23-125.ngrok-free.app/nxir360-api/api.php';

function normalizeEndpointUrl(raw: string): string {
  const withoutQuery = raw.trim().split('?')[0].replace(/\/+$/, '');
  if (!withoutQuery) return '';
  if (/\.php$/i.test(withoutQuery)) {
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
  role: 'Administrator' | 'Executive' | 'Project Manager' | 'Site Engineer' | 'Consultant' | 'Finance';
  platformRole?: 'None' | 'Master Admin' | 'Platform Operations' | 'Platform Support' | 'Platform Billing' | 'Platform Auditor';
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
  };

  public hasAuthToken(): boolean {
    return Boolean(this.authToken);
  }

  public clearAuthToken(): void {
    this.authToken = null;
  }

  /**
   * Resolves the active API URL (checks runtime tunnel override first, then .env, then default ngrok URL)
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
    return this.currentStatus;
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
  }): Promise<LaragonAuthResult> {
    const result = await this.authRequest('auth/register', {
      method: 'POST',
      tenantId: payload.tenantId,
      body: {
        name: payload.name.trim(),
        email: payload.email.trim().toLowerCase(),
        password: payload.password,
        organisation: payload.organisation?.trim() || 'NXIR360 Infrastructure Ltd',
        tenantId: payload.tenantId || 'tenant-gov-ng',
      },
    });
    if (result.ok && result.token) {
      this.authToken = result.token;
      this.currentStatus = {
        mode: 'CONNECTED_LIVE',
        endpointUrl: this.getEndpointUrl(),
        lastCheckedAt: new Date().toISOString(),
        message: 'Connected to Laragon MySQL',
      };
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
        mode: 'CONNECTED_LIVE',
        endpointUrl: this.getEndpointUrl(),
        lastCheckedAt: new Date().toISOString(),
        message: 'Connected to Laragon MySQL',
      };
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

    if (this.isBlockedMixedContent(endpointUrl)) {
      this.currentStatus = {
        mode: 'PREVIEW_FALLBACK',
        endpointUrl,
        lastCheckedAt: now,
        message: 'Cloud Preview Mode (Provide an HTTPS tunnel URL to reach local Laragon)',
      };
      return this.currentStatus;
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
          mode: 'PREVIEW_FALLBACK',
          endpointUrl,
          lastCheckedAt: now,
          message: 'Blocked by ngrok browser warning — ensure api.php allows ngrok-skip-browser-warning header',
        };
        return this.currentStatus;
      }

      const json = JSON.parse(text);

      if (json?.ok) {
        this.currentStatus = {
          mode: 'CONNECTED_LIVE',
          endpointUrl,
          lastCheckedAt: now,
          message: 'Connected to Laragon MySQL',
        };
        return this.currentStatus;
      }
      throw new Error('Invalid health payload');
    } catch {
      clearTimeout(timeoutId);
      const isNgrok = isNgrokUrl(endpointUrl);
      this.currentStatus = {
        mode: 'PREVIEW_FALLBACK',
        endpointUrl,
        lastCheckedAt: now,
        message: isNgrok
          ? 'Simulated Local Ledger (ngrok unreachable or CORS header missing ngrok-skip-browser-warning)'
          : 'Simulated Local Ledger (Laragon unreachable)',
      };
      return this.currentStatus;
    }
  }

  /**
   * Internal request wrapper with automatic localStorage fallback
   */
  private async request<T>(
    route: string,
    options: {
      method?: 'GET' | 'POST';
      tenantId?: string;
      body?: unknown;
    } = {}
  ): Promise<{ ok: boolean; data?: T; source: 'MYSQL_LIVE' | 'LOCAL_FALLBACK' }> {
    const { method = 'GET', tenantId, body } = options;
    const endpointUrl = this.getEndpointUrl();

    if (this.currentStatus.mode === 'CONNECTED_LIVE' && !this.isBlockedMixedContent(endpointUrl)) {
      try {
        const headers = this.buildHeaders(endpointUrl, tenantId, true);

        const res = await fetch(`${endpointUrl}?route=${encodeURIComponent(route)}`, {
          method,
          headers,
          body: body ? JSON.stringify(body) : undefined,
        });

        const json = await res.json();
        if (res.ok && json.ok) {
          return { ok: true, data: json.data as T, source: 'MYSQL_LIVE' };
        }
      } catch {
        // Drop to fallback if connection drops mid-session
        this.currentStatus.mode = 'PREVIEW_FALLBACK';
      }
    }

    // Fallback ledger stored safely in localStorage per tenant & route
    return this.handleFallbackStorage<T>(route, method, tenantId || 'global', body);
  }

  private handleFallbackStorage<T>(
    route: string,
    method: 'GET' | 'POST',
    tenantId: string,
    body?: unknown
  ): { ok: boolean; data?: T; source: 'LOCAL_FALLBACK' } {
    if (typeof window === 'undefined') return { ok: true, source: 'LOCAL_FALLBACK' };

    const raw = localStorage.getItem(STORAGE_KEYS.FALLBACK_STORE);
    const store: Record<string, Record<string, unknown[]>> = raw ? JSON.parse(raw) : {};
    store[tenantId] = store[tenantId] || {};
    store[tenantId][route] = store[tenantId][route] || [];

    if (method === 'GET') {
      return {
        ok: true,
        data: store[tenantId][route] as T,
        source: 'LOCAL_FALLBACK',
      };
    }

    if (method === 'POST' && body && typeof body === 'object') {
      const record = body as { id?: string; syncedAt?: string };
      const list = store[tenantId][route] as Array<{ id?: string; syncedAt?: string }>;
      const existingIdx = record.id ? list.findIndex((item) => item.id === record.id) : -1;

      if (existingIdx >= 0) {
        list[existingIdx] = { ...list[existingIdx], ...record };
      } else {
        list.unshift({ ...record, syncedAt: new Date().toISOString() });
      }
      localStorage.setItem(STORAGE_KEYS.FALLBACK_STORE, JSON.stringify(store));
    }

    return { ok: true, source: 'LOCAL_FALLBACK' };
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
}

export const laragonMysqlService = new LaragonMysqlService();