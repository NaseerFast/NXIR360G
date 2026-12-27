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

const DEFAULT_LOCAL_URL =
  import.meta.env.VITE_LARAGON_API_URL || 'http://localhost/nxir360-api/api.php';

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

class LaragonMysqlService {
  private currentStatus: BridgeStatus = {
    mode: 'PREVIEW_FALLBACK',
    endpointUrl: this.getEndpointUrl(),
    lastCheckedAt: new Date().toISOString(),
    message: 'Initializing MySQL bridge...',
  };

  /**
   * Resolves the active API URL (checks runtime tunnel override first, then .env, then localhost)
   */
  public getEndpointUrl(): string {
    if (typeof window !== 'undefined') {
      const savedTunnel = localStorage.getItem(STORAGE_KEYS.TUNNEL_URL);
      if (savedTunnel && savedTunnel.trim().length > 0) {
        return normalizeEndpointUrl(savedTunnel);
      }
    }
    return normalizeEndpointUrl(DEFAULT_LOCAL_URL);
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
    if (isNgrokUrl(endpointUrl)) {
      headers['ngrok-skip-browser-warning'] = 'true';
    }
    return headers;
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