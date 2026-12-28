import type { OfflineQueueItem } from '../types';

const STORAGE_KEY = 'nxir360_offline_queue_v1';
const SIM_OFFLINE_KEY = 'nxir360_simulate_offline_v1';

/**
 * Conservative cross-browser localStorage quota budget (5 MB per origin).
 * Real browser limits vary between ~5 MB (UTF-16 / UTF-8 depending on engine)
 * and are shared with all other keys on the same origin.
 */
export const ESTIMATED_LOCAL_STORAGE_LIMIT_BYTES = 5 * 1024 * 1024;
export const STORAGE_WARNING_THRESHOLD_RATIO = 0.72; // ~3.6 MB
export const STORAGE_CRITICAL_THRESHOLD_RATIO = 0.9; // ~4.5 MB

export type StoragePressureLevel = 'ok' | 'warning' | 'critical';

export interface OfflineStorageStats {
  queueBytes: number;
  totalUsedBytes: number;
  limitBytes: number;
  remainingBytes: number;
  percentUsed: number;
  queuePercent: number;
  level: StoragePressureLevel;
  itemCount: number;
  photoCount: number;
  maxPhotoBytes: number;
  avgPhotoBytes: number;
  warningMessage: string | null;
}

export class OfflineStorageQuotaError extends Error {
  public readonly code = 'QUOTA_EXCEEDED';
  public readonly projectedBytes: number;
  public readonly limitBytes: number;

  constructor(message: string, projectedBytes: number, limitBytes = ESTIMATED_LOCAL_STORAGE_LIMIT_BYTES) {
    super(message);
    this.name = 'OfflineStorageQuotaError';
    this.projectedBytes = projectedBytes;
    this.limitBytes = limitBytes;
  }
}

export function isQuotaExceededError(err: unknown): boolean {
  if (err instanceof OfflineStorageQuotaError) return true;
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; code?: number; message?: string };
  return (
    e.name === 'QuotaExceededError' ||
    e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    e.code === 22 ||
    e.code === 1014 ||
    (typeof e.message === 'string' && /quota|storage.*full/i.test(e.message))
  );
}

export function measureSerializedBytes(value: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(value).length;
  }
  return value.length;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${Math.round(bytes)} B`;
}

export function estimateTotalLocalStorageBytes(): number {
  if (typeof window === 'undefined' || !window.localStorage) return 0;
  try {
    let total = 0;
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      const v = window.localStorage.getItem(k) || '';
      total += measureSerializedBytes(k) + measureSerializedBytes(v);
    }
    return total;
  } catch {
    return 0;
  }
}

export function estimateQueueItemBytes(item: OfflineQueueItem): number {
  try {
    return measureSerializedBytes(JSON.stringify(item));
  } catch {
    return 0;
  }
}

export function getOfflineStorageStats(items?: OfflineQueueItem[]): OfflineStorageStats {
  const list = items ?? loadOfflineQueue();
  let queueBytes = 0;
  try {
    queueBytes = measureSerializedBytes(JSON.stringify(list));
  } catch {
    queueBytes = 0;
  }

  let totalUsedBytes = queueBytes;
  if (typeof window !== 'undefined' && window.localStorage) {
    const rawTotal = estimateTotalLocalStorageBytes();
    const rawQueue = window.localStorage.getItem(STORAGE_KEY) || '';
    const otherBytes = Math.max(0, rawTotal - measureSerializedBytes(rawQueue) - measureSerializedBytes(STORAGE_KEY));
    totalUsedBytes = otherBytes + queueBytes + measureSerializedBytes(STORAGE_KEY);
  }

  let photoCount = 0;
  let totalPhotoBytes = 0;
  let maxPhotoBytes = 0;
  for (const item of list) {
    for (const p of item.photos || []) {
      photoCount += 1;
      const sz = measureSerializedBytes(p.dataUrl || '');
      totalPhotoBytes += sz;
      if (sz > maxPhotoBytes) maxPhotoBytes = sz;
    }
  }
  const avgPhotoBytes = photoCount > 0 ? Math.round(totalPhotoBytes / photoCount) : 0;
  const limitBytes = ESTIMATED_LOCAL_STORAGE_LIMIT_BYTES;
  const percentUsed = Math.min(100, Math.round((totalUsedBytes / limitBytes) * 100));
  const queuePercent = Math.min(100, Math.round((queueBytes / limitBytes) * 100));
  const remainingBytes = Math.max(0, limitBytes - totalUsedBytes);

  let level: StoragePressureLevel = 'ok';
  let warningMessage: string | null = null;

  if (totalUsedBytes >= limitBytes * STORAGE_CRITICAL_THRESHOLD_RATIO) {
    level = 'critical';
    warningMessage = `Device offline storage is nearly full (${formatBytesCompact(totalUsedBytes)} / ~5.00 MB). Sync queued reports or remove old drafts before adding more photos.`;
  } else if (totalUsedBytes >= limitBytes * STORAGE_WARNING_THRESHOLD_RATIO) {
    level = 'warning';
    warningMessage = `Approaching browser localStorage limit (${formatBytesCompact(totalUsedBytes)} / ~5.00 MB). Sync pending reports when online to free space.`;
  }

  return {
    queueBytes,
    totalUsedBytes,
    limitBytes,
    remainingBytes,
    percentUsed,
    queuePercent,
    level,
    itemCount: list.length,
    photoCount,
    maxPhotoBytes,
    avgPhotoBytes,
    warningMessage,
  };
}

export function checkCanSaveQueueItem(
  candidate: OfflineQueueItem,
  existingItems?: OfflineQueueItem[]
): {
  ok: boolean;
  projectedQueueBytes: number;
  projectedTotalBytes: number;
  level: StoragePressureLevel;
  warning: string | null;
  error: string | null;
} {
  const existing = existingItems ?? loadOfflineQueue();
  const idx = existing.findIndex(
    (x) => x.localId === candidate.localId || x.clientRequestId === candidate.clientRequestId
  );
  const projected = [...existing];
  if (idx >= 0) projected[idx] = candidate;
  else projected.unshift(candidate);

  const stats = getOfflineStorageStats(projected);
  const projectedQueueBytes = stats.queueBytes;
  const projectedTotalBytes = stats.totalUsedBytes;

  if (projectedTotalBytes > ESTIMATED_LOCAL_STORAGE_LIMIT_BYTES * 0.96) {
    return {
      ok: false,
      projectedQueueBytes,
      projectedTotalBytes,
      level: 'critical',
      warning: stats.warningMessage,
      error: `Offline storage limit reached (~${formatBytesCompact(projectedTotalBytes)} exceeds safe 5 MB browser localStorage cap). Submit queued reports while online, clear synced items, or attach fewer photos.`,
    };
  }

  return {
    ok: true,
    projectedQueueBytes,
    projectedTotalBytes,
    level: stats.level,
    warning: stats.warningMessage,
    error: null,
  };
}

export function checkCanStoreAdditionalPhoto(
  dataUrl: string,
  currentDraftBytes = 0
): {
  ok: boolean;
  photoBytes: number;
  projectedTotalBytes: number;
  level: StoragePressureLevel;
  warning: string | null;
  error: string | null;
} {
  const photoBytes = measureSerializedBytes(dataUrl);
  const totalUsed = estimateTotalLocalStorageBytes();
  const projectedTotalBytes = totalUsed + currentDraftBytes + photoBytes;
  const ratio = projectedTotalBytes / ESTIMATED_LOCAL_STORAGE_LIMIT_BYTES;

  if (projectedTotalBytes > ESTIMATED_LOCAL_STORAGE_LIMIT_BYTES * 0.96) {
    return {
      ok: false,
      photoBytes,
      projectedTotalBytes,
      level: 'critical',
      warning: null,
      error: `Cannot attach photo (${formatBytesCompact(photoBytes)}): browser offline storage is nearly full (${formatBytesCompact(projectedTotalBytes)} / ~5.00 MB). Sync pending reports or delete old drafts first.`,
    };
  }

  if (ratio >= STORAGE_WARNING_THRESHOLD_RATIO) {
    return {
      ok: true,
      photoBytes,
      projectedTotalBytes,
      level: ratio >= STORAGE_CRITICAL_THRESHOLD_RATIO ? 'critical' : 'warning',
      warning: `Offline storage at ${Math.min(100, Math.round(ratio * 100))}% (${formatBytesCompact(projectedTotalBytes)} / ~5.00 MB). Consider syncing queued reports soon.`,
      error: null,
    };
  }

  return {
    ok: true,
    photoBytes,
    projectedTotalBytes,
    level: 'ok',
    warning: null,
    error: null,
  };
}

export function loadOfflineQueue(): OfflineQueueItem[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Persists the offline queue to localStorage with explicit QuotaExceededError handling.
 * Throws OfflineStorageQuotaError instead of silently dropping records.
 */
export function saveOfflineQueue(items: OfflineQueueItem[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const serialized = JSON.stringify(items);
  const projectedBytes = measureSerializedBytes(serialized);
  try {
    window.localStorage.setItem(STORAGE_KEY, serialized);
  } catch (err) {
    if (isQuotaExceededError(err)) {
      throw new OfflineStorageQuotaError(
        `Browser offline storage quota exceeded while saving ${formatBytesCompact(projectedBytes)} of queued reports. Sync pending reports or remove old drafts to free space.`,
        projectedBytes
      );
    }
    throw err;
  }
}

export function upsertQueueItem(item: OfflineQueueItem): OfflineQueueItem[] {
  const existing = loadOfflineQueue();
  const idx = existing.findIndex(
    (x) => x.localId === item.localId || x.clientRequestId === item.clientRequestId
  );
  const next = [...existing];
  if (idx >= 0) next[idx] = item;
  else next.unshift(item);
  saveOfflineQueue(next);
  return next;
}

export function removeQueueItem(localId: string): OfflineQueueItem[] {
  const next = loadOfflineQueue().filter((x) => x.localId !== localId);
  saveOfflineQueue(next);
  return next;
}

export function clearSyncedQueueItems(): OfflineQueueItem[] {
  const next = loadOfflineQueue().filter((x) => x.syncState !== 'Synced');
  saveOfflineQueue(next);
  return next;
}

export function getSimulatedOffline(): boolean {
  try {
    return localStorage.getItem(SIM_OFFLINE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setSimulatedOffline(val: boolean): void {
  try {
    localStorage.setItem(SIM_OFFLINE_KEY, val ? 'true' : 'false');
  } catch {
    // ignore storage restrictions
  }
}
