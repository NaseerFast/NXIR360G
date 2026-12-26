import type { OfflineQueueItem } from '../types';

const STORAGE_KEY = 'nxir360_offline_queue_v1';
const SIM_OFFLINE_KEY = 'nxir360_simulate_offline_v1';

export function loadOfflineQueue(): OfflineQueueItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueue(items: OfflineQueueItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch (err) {
    console.warn('Offline queue storage limit reached:', err);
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
