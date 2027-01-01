import type { PageRoute, TenantSector } from '../types';
import {
  sanitizeRefSlug,
  type DemoSoftGateAction,
  type DemoTrackId,
} from './demoSandboxService';

export interface DemoTelemetryPayload {
  event_type: 'heartbeat' | 'pagehide' | 'pilot_request';
  demo_session_id: string;
  visitor_kind: 'site' | 'demo';
  visitor_name?: string;
  visitor_email?: string;
  visitor_organisation?: string;
  ref_slug: string | null;
  sector: TenantSector;
  tracks_visited: DemoTrackId[];
  routes_visited: string[];
  active_seconds: number;
  reset_count: number;
  soft_gate_triggers: DemoSoftGateAction[];
  pilot_request?: {
    action: DemoSoftGateAction;
    work_email: string;
    organisation: string;
    note?: string;
  };
}

const TELEMETRY_ENDPOINT = '/api/demo/telemetry';
const HEARTBEAT_INTERVAL_MS = 30_000;
const SESSION_ID_KEY = 'ng3gridx_demo_telemetry_sid_v1';

function generateTelemetrySessionId(): string {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `sbx_${hex}`;
}

function getOrCreateSessionId(): string {
  if (typeof window === 'undefined') return generateTelemetrySessionId();
  try {
    const existing = window.sessionStorage.getItem(SESSION_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) return existing;
    const created = generateTelemetrySessionId();
    window.sessionStorage.setItem(SESSION_ID_KEY, created);
    return created;
  } catch {
    return generateTelemetrySessionId();
  }
}

class DemoTelemetryTracker {
  private running = false;
  private sessionId = '';
  private visitorKind: 'site' | 'demo' = 'demo';
  private visitorName = '';
  private visitorEmail = '';
  private visitorOrganisation = '';
  private refSlug: string | null = null;
  private sector: TenantSector = 'GOVERNMENT';
  private tracksVisited = new Set<DemoTrackId>();
  private routesVisited = new Set<string>();
  private softGateTriggers: DemoSoftGateAction[] = [];
  private resetCount = 0;
  private activeSeconds = 0;
  private tickTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private isVisible = true;
  private lastFlushedSeconds = -1;

  private onVisibilityChange = () => {
    if (typeof document === 'undefined') return;
    this.isVisible = document.visibilityState !== 'hidden';
  };

  private onPageHide = () => {
    this.flush('pagehide', true);
  };

  public start(opts: {
    trackId: DemoTrackId;
    sector: TenantSector;
    route: PageRoute | string;
    refSlug?: string | null;
    visitorKind?: 'site' | 'demo';
    visitorName?: string;
    visitorEmail?: string;
    visitorOrganisation?: string;
  }): void {
    if (typeof window === 'undefined') return;
    if (this.running) {
      this.updateContext(opts);
      return;
    }

    this.running = true;
    this.sessionId = getOrCreateSessionId();
    this.visitorKind = opts.visitorKind || 'demo';
    this.visitorName = (opts.visitorName || '').trim().slice(0, 120);
    this.visitorEmail = (opts.visitorEmail || '').trim().toLowerCase().slice(0, 200);
    this.visitorOrganisation = (opts.visitorOrganisation || '').trim().slice(0, 160);
    this.refSlug = sanitizeRefSlug(opts.refSlug);
    this.sector = opts.sector;
    this.tracksVisited = new Set(this.visitorKind === 'demo' ? [opts.trackId] : []);
    this.routesVisited = new Set([opts.route]);
    this.softGateTriggers = [];
    this.resetCount = 0;
    this.activeSeconds = 0;
    this.lastFlushedSeconds = -1;
    this.isVisible = typeof document !== 'undefined' ? document.visibilityState !== 'hidden' : true;

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
    if (typeof window.addEventListener === 'function') {
      window.addEventListener('pagehide', this.onPageHide);
    }

    this.tickTimer = window.setInterval(() => {
      if (this.running && this.isVisible) {
        this.activeSeconds += 1;
      }
    }, 1000);

    this.heartbeatTimer = window.setInterval(() => {
      if (this.running && this.isVisible) {
        this.flush('heartbeat', false);
      }
    }, HEARTBEAT_INTERVAL_MS);

    // Send an initial heartbeat once session starts
    this.flush('heartbeat', false);
  }

  public updateContext(opts: {
    trackId?: DemoTrackId;
    sector?: TenantSector;
    route?: PageRoute | string;
    refSlug?: string | null;
    visitorKind?: 'site' | 'demo';
    visitorName?: string;
    visitorEmail?: string;
    visitorOrganisation?: string;
  }): void {
    if (!this.running) return;
    if (opts.visitorKind === 'demo') this.visitorKind = 'demo';
    if (opts.visitorName) this.visitorName = opts.visitorName.trim().slice(0, 120);
    if (opts.visitorEmail) this.visitorEmail = opts.visitorEmail.trim().toLowerCase().slice(0, 200);
    if (opts.visitorOrganisation) this.visitorOrganisation = opts.visitorOrganisation.trim().slice(0, 160);
    if (opts.trackId && this.visitorKind === 'demo') this.tracksVisited.add(opts.trackId);
    if (opts.route) this.routesVisited.add(opts.route);
    if (opts.sector) this.sector = opts.sector;
    if (opts.refSlug !== undefined) {
      const clean = sanitizeRefSlug(opts.refSlug);
      if (clean) this.refSlug = clean;
    }
  }

  public recordReset(): void {
    if (!this.running) return;
    this.resetCount = Math.min(500, this.resetCount + 1);
    this.flush('heartbeat', false);
  }

  public recordSoftGate(action: DemoSoftGateAction): void {
    if (!this.running) return;
    if (this.softGateTriggers.length < 50) {
      this.softGateTriggers.push(action);
    }
    this.flush('heartbeat', false);
  }

  public async submitPilotRequest(payload: {
    action: DemoSoftGateAction;
    workEmail: string;
    organisation: string;
    note?: string;
  }): Promise<boolean> {
    if (!this.sessionId) {
      this.sessionId = getOrCreateSessionId();
    }
    const body: DemoTelemetryPayload = {
      ...this.buildSnapshot('pilot_request'),
      pilot_request: {
        action: payload.action,
        work_email: payload.workEmail.trim().toLowerCase().slice(0, 200),
        organisation: payload.organisation.trim().slice(0, 160),
        ...(payload.note?.trim() ? { note: payload.note.trim().slice(0, 600) } : {}),
      },
    };
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return false;
      }
      const resp = await fetch(TELEMETRY_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        keepalive: true,
      });
      return resp.ok;
    } catch {
      return false;
    }
  }

  public stop(): void {
    if (!this.running) return;
    this.flush('pagehide', true);
    this.running = false;
    if (this.tickTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (this.heartbeatTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('pagehide', this.onPageHide);
    }
  }

  public stopIfSiteOnly(): void {
    if (this.running && this.visitorKind === 'site') {
      this.stop();
    }
  }

  public getSessionId(): string {
    return this.sessionId || getOrCreateSessionId();
  }

  private buildSnapshot(eventType: 'heartbeat' | 'pagehide' | 'pilot_request'): DemoTelemetryPayload {
    return {
      event_type: eventType,
      demo_session_id: this.sessionId || getOrCreateSessionId(),
      visitor_kind: this.visitorKind,
      ...(this.visitorName ? { visitor_name: this.visitorName } : {}),
      ...(this.visitorEmail ? { visitor_email: this.visitorEmail } : {}),
      ...(this.visitorOrganisation ? { visitor_organisation: this.visitorOrganisation } : {}),
      ref_slug: this.refSlug,
      sector: this.sector,
      tracks_visited: Array.from(this.tracksVisited).slice(0, 8),
      routes_visited: Array.from(this.routesVisited).slice(0, 40),
      active_seconds: Math.max(0, Math.min(86_400, Math.round(this.activeSeconds))),
      reset_count: this.resetCount,
      soft_gate_triggers: this.softGateTriggers.slice(0, 50),
    };
  }

  private flush(eventType: 'heartbeat' | 'pagehide', preferBeacon: boolean): void {
    if (typeof window === 'undefined') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (eventType === 'heartbeat' && this.activeSeconds === this.lastFlushedSeconds) {
      return;
    }
    this.lastFlushedSeconds = this.activeSeconds;
    const serialized = JSON.stringify(this.buildSnapshot(eventType));

    try {
      if (
        preferBeacon &&
        typeof navigator !== 'undefined' &&
        typeof navigator.sendBeacon === 'function'
      ) {
        const blob = new Blob([serialized], { type: 'application/json' });
        const sent = navigator.sendBeacon(TELEMETRY_ENDPOINT, blob);
        if (sent) return;
      }
      void fetch(TELEMETRY_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: serialized,
        keepalive: true,
      }).catch(() => {
        // Graceful silent fallback when offline or server unavailable
      });
    } catch {
      // Never disrupt demo UX
    }
  }
}

export const demoTelemetry = new DemoTelemetryTracker();
