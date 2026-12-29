import type { OfflineQueueItem } from '../types';
import {
  deletePhotosForItem,
  getPhotosForItem,
  isIdbPointer,
  isIndexedDbAvailable,
  makeIdbPointer,
  pruneOrphanedPhotos,
  putPhotosForItem,
} from './offlinePhotoStore';

const STORAGE_KEY = 'nxir360_offline_queue_v1';
const SIM_OFFLINE_KEY = 'nxir360_simulate_offline_v1';

/**
 * Storage budgets:
 * - IndexedDB (primary photo blob store): 50 MB conservative per-app soft budget.
 * - localStorage (fallback when IndexedDB unavailable / metadata): 5 MB cross-browser cap.
 */
export const ESTIMATED_LOCAL_STORAGE_LIMIT_BYTES = 5 * 1024 * 1024;
export const ESTIMATED_INDEXED_DB_LIMIT_BYTES = 50 * 1024 * 1024;
export const STORAGE_WARNING_THRESHOLD_RATIO = 0.72;
export const STORAGE_CRITICAL_THRESHOLD_RATIO = 0.9;

export type StoragePressureLevel = 'ok' | 'warning' | 'critical';
export type OfflineStorageBackend = 'indexeddb' | 'localstorage';

export interface OfflineStorageStats {
  backend: OfflineStorageBackend;
  queueBytes: number;
  metadataBytes: number;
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

function stripPhotosToPointers(item: OfflineQueueItem): OfflineQueueItem {
  return {
    ...item,
    photos: (item.photos || []).map((p) => ({
      ...p,
      dataUrl: makeIdbPointer(item.localId, p.id),
    })),
  };
}

function getActiveLimitBytes(useIdb: boolean): number {
  return useIdb ? ESTIMATED_INDEXED_DB_LIMIT_BYTES : ESTIMATED_LOCAL_STORAGE_LIMIT_BYTES;
}

export function getOfflineStorageStats(items?: OfflineQueueItem[]): OfflineStorageStats {
  const useIdb = isIndexedDbAvailable();
  const list = items ?? loadOfflineQueue();
  let queueBytes = 0;
  let metadataBytes = 0;
  try {
    queueBytes = measureSerializedBytes(JSON.stringify(list));
    metadataBytes = useIdb
      ? measureSerializedBytes(JSON.stringify(list.map(stripPhotosToPointers)))
      : queueBytes;
  } catch {
    queueBytes = 0;
    metadataBytes = 0;
  }

  let totalUsedBytes = queueBytes;
  if (!useIdb && typeof window !== 'undefined' && window.localStorage) {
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
      const sz = isIdbPointer(p.dataUrl) ? 0 : measureSerializedBytes(p.dataUrl || '');
      totalPhotoBytes += sz;
      if (sz > maxPhotoBytes) maxPhotoBytes = sz;
    }
  }
  const avgPhotoBytes = photoCount > 0 ? Math.round(totalPhotoBytes / photoCount) : 0;
  const limitBytes = getActiveLimitBytes(useIdb);
  const percentUsed = Math.min(100, Math.round((totalUsedBytes / limitBytes) * 100));
  const queuePercent = Math.min(100, Math.round((queueBytes / limitBytes) * 100));
  const remainingBytes = Math.max(0, limitBytes - totalUsedBytes);

  let level: StoragePressureLevel = 'ok';
  let warningMessage: string | null = null;
  const limitLabel = formatBytesCompact(limitBytes);

  if (totalUsedBytes >= limitBytes * STORAGE_CRITICAL_THRESHOLD_RATIO) {
    level = 'critical';
    warningMessage = `Device offline storage is nearly full (${formatBytesCompact(totalUsedBytes)} / ~${limitLabel}). Sync queued reports or remove old drafts before adding more photos.`;
  } else if (totalUsedBytes >= limitBytes * STORAGE_WARNING_THRESHOLD_RATIO) {
    level = 'warning';
    warningMessage = `Approaching offline storage limit (${formatBytesCompact(totalUsedBytes)} / ~${limitLabel}). Sync pending reports when online to free space.`;
  }

  return {
    backend: useIdb ? 'indexeddb' : 'localstorage',
    queueBytes,
    metadataBytes,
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

  if (projectedTotalBytes > stats.limitBytes * 0.96) {
    return {
      ok: false,
      projectedQueueBytes,
      projectedTotalBytes,
      level: 'critical',
      warning: stats.warningMessage,
      error: `Offline storage limit reached (~${formatBytesCompact(projectedTotalBytes)} exceeds safe ${formatBytesCompact(stats.limitBytes)} cap). Submit queued reports while online, clear synced items, or attach fewer photos.`,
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
  currentDraftBytes = 0,
  existingQueueItems?: OfflineQueueItem[]
): {
  ok: boolean;
  photoBytes: number;
  projectedTotalBytes: number;
  level: StoragePressureLevel;
  warning: string | null;
  error: string | null;
} {
  const useIdb = isIndexedDbAvailable();
  const limitBytes = getActiveLimitBytes(useIdb);
  const photoBytes = measureSerializedBytes(dataUrl);
  const baseUsed = useIdb
    ? getOfflineStorageStats(existingQueueItems).totalUsedBytes
    : estimateTotalLocalStorageBytes();
  const projectedTotalBytes = baseUsed + currentDraftBytes + photoBytes;
  const ratio = projectedTotalBytes / limitBytes;

  if (projectedTotalBytes > limitBytes * 0.96) {
    return {
      ok: false,
      photoBytes,
      projectedTotalBytes,
      level: 'critical',
      warning: null,
      error: `Cannot attach photo (${formatBytesCompact(photoBytes)}): offline storage is nearly full (${formatBytesCompact(projectedTotalBytes)} / ~${formatBytesCompact(limitBytes)}). Sync pending reports or delete old drafts first.`,
    };
  }

  if (ratio >= STORAGE_WARNING_THRESHOLD_RATIO) {
    return {
      ok: true,
      photoBytes,
      projectedTotalBytes,
      level: ratio >= STORAGE_CRITICAL_THRESHOLD_RATIO ? 'critical' : 'warning',
      warning: `Offline storage at ${Math.min(100, Math.round(ratio * 100))}% (${formatBytesCompact(projectedTotalBytes)} / ~${formatBytesCompact(limitBytes)}). Consider syncing queued reports soon.`,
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
 * Hydrates photo blobs from IndexedDB into in-memory queue items and transparently
 * migrates any legacy inline base64 photos out of localStorage into IndexedDB.
 */
export async function hydrateOfflineQueueFromIndexedDb(): Promise<OfflineQueueItem[]> {
  const items = loadOfflineQueue();
  if (!isIndexedDbAvailable() || !items.length) return items;

  let needsMetadataRewrite = false;
  const hydrated: OfflineQueueItem[] = [];

  for (const item of items) {
    const photos = item.photos || [];
    const hasInlineLegacy = photos.some((p) => p.dataUrl && !isIdbPointer(p.dataUrl));
    if (hasInlineLegacy) {
      try {
        await putPhotosForItem(item.localId, photos);
        needsMetadataRewrite = true;
      } catch {
        // Keep inline copy if IndexedDB write fails
      }
    }

    const hasPointers = photos.some((p) => isIdbPointer(p.dataUrl));
    if (hasPointers) {
      try {
        const storedMap = await getPhotosForItem(item.localId);
        hydrated.push({
          ...item,
          photos: photos.map((p) => ({
            ...p,
            dataUrl: isIdbPointer(p.dataUrl) ? storedMap.get(p.id) || '' : p.dataUrl,
          })),
        });
      } catch {
        hydrated.push(item);
      }
    } else {
      hydrated.push(item);
    }
  }

  if (needsMetadataRewrite) {
    try {
      saveOfflineQueueMetadataOnly(hydrated);
    } catch {
      // ignore metadata rewrite errors
    }
  }

  void pruneOrphanedPhotos(new Set(hydrated.map((x) => x.localId)));
  return hydrated;
}

function saveOfflineQueueMetadataOnly(items: OfflineQueueItem[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const lightweight = items.map(stripPhotosToPointers);
  const serialized = JSON.stringify(lightweight);
  const projectedBytes = measureSerializedBytes(serialized);
  try {
    window.localStorage.setItem(STORAGE_KEY, serialized);
  } catch (err) {
    if (isQuotaExceededError(err)) {
      throw new OfflineStorageQuotaError(
        `Browser offline metadata quota exceeded (${formatBytesCompact(projectedBytes)}). Sync pending reports or remove old drafts to free space.`,
        projectedBytes
      );
    }
    throw err;
  }
}

/**
 * Persists the offline queue: when IndexedDB is available, photo blobs are written
 * asynchronously to IndexedDB while localStorage stores only compact metadata pointers.
 */
export function saveOfflineQueue(items: OfflineQueueItem[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  if (isIndexedDbAvailable()) {
    for (const item of items) {
      const inlinePhotos = (item.photos || []).filter((p) => p.dataUrl && !isIdbPointer(p.dataUrl));
      if (inlinePhotos.length) {
        void putPhotosForItem(item.localId, inlinePhotos).catch((err) => {
          console.warn('IndexedDB photo persist failed:', err);
        });
      }
    }
    saveOfflineQueueMetadataOnly(items);
    return;
  }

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

/**
 * Upserts a queue item while preserving hydrated photo dataUrls in the returned array.
 * Only localStorage metadata holds idb:// pointers; IndexedDB stores full photo blobs.
 */
export function upsertQueueItem(item: OfflineQueueItem, currentItems?: OfflineQueueItem[]): OfflineQueueItem[] {
  const existing = currentItems ?? loadOfflineQueue();
  const idx = existing.findIndex(
    (x) => x.localId === item.localId || x.clientRequestId === item.clientRequestId
  );
  const next = [...existing];
  if (idx >= 0) next[idx] = item;
  else next.unshift(item);
  saveOfflineQueue(next);
  return next;
}

export function removeQueueItem(localId: string, currentItems?: OfflineQueueItem[]): OfflineQueueItem[] {
  const next = (currentItems ?? loadOfflineQueue()).filter((x) => x.localId !== localId);
  saveOfflineQueue(next);
  void deletePhotosForItem(localId).catch(() => {});
  return next;
}

export function clearSyncedQueueItems(currentItems?: OfflineQueueItem[]): OfflineQueueItem[] {
  const source = currentItems ?? loadOfflineQueue();
  const removed = source.filter((x) => x.syncState === 'Synced');
  const next = source.filter((x) => x.syncState !== 'Synced');
  saveOfflineQueue(next);
  for (const r of removed) {
    void deletePhotosForItem(r.localId).catch(() => {});
  }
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
