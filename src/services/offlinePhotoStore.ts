/**
 * IndexedDB photo blob store for NG3GRIDX offline field reports.
 * Keeps heavy base64/JPEG site photos out of the ~5 MB localStorage quota
 * while leaving report metadata in localStorage for instant synchronous startup.
 */

const DB_NAME = 'ng3gridx_offline_db_v1';
const DB_VERSION = 1;
const STORE_NAME = 'photos';
export const IDB_PHOTO_PREFIX = 'idb://';

interface StoredPhotoRecord {
  key: string;
  localId: string;
  photoId: string;
  dataUrl: string;
  byteLength: number;
  updatedAt: number;
}

function makeKey(localId: string, photoId: string): string {
  return `${localId}::${photoId}`;
}

export function isIdbPointer(dataUrl: string | undefined | null): boolean {
  return typeof dataUrl === 'string' && dataUrl.startsWith(IDB_PHOTO_PREFIX);
}

export function makeIdbPointer(localId: string, photoId: string): string {
  return `${IDB_PHOTO_PREFIX}${encodeURIComponent(localId)}/${encodeURIComponent(photoId)}`;
}

export function isIndexedDbAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!isIndexedDbAvailable()) {
    return Promise.reject(new Error('IndexedDB is unavailable in this browser.'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        store.createIndex('by_localId', 'localId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('Failed to open IndexedDB offline photo store.'));
    };
  });

  return dbPromise;
}

function estimateBytes(str: string): number {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str).length;
  return str.length;
}

export async function putPhotosForItem(
  localId: string,
  photos: { id: string; dataUrl: string }[]
): Promise<void> {
  if (!isIndexedDbAvailable() || !photos.length) return;
  const db = await openDb();
  const now = Date.now();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const p of photos) {
      if (!p.dataUrl || isIdbPointer(p.dataUrl)) continue;
      const record: StoredPhotoRecord = {
        key: makeKey(localId, p.id),
        localId,
        photoId: p.id,
        dataUrl: p.dataUrl,
        byteLength: estimateBytes(p.dataUrl),
        updatedAt: now,
      };
      store.put(record);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Could not write photos to IndexedDB.'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB write aborted.'));
  });
}

export async function getPhotosForItem(localId: string): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!isIndexedDbAvailable()) return map;
  const db = await openDb();
  return new Promise<Map<string, string>>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const index = store.index('by_localId');
    const req = index.getAll(IDBKeyRange.only(localId));
    req.onsuccess = () => {
      const records = (req.result || []) as StoredPhotoRecord[];
      for (const rec of records) {
        if (rec?.photoId && rec?.dataUrl) {
          map.set(rec.photoId, rec.dataUrl);
        }
      }
      resolve(map);
    };
    req.onerror = () => reject(req.error || new Error('Could not read photos from IndexedDB.'));
  });
}

export async function deletePhotosForItem(localId: string): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const index = store.index('by_localId');
    const req = index.getAllKeys(IDBKeyRange.only(localId));
    req.onsuccess = () => {
      for (const key of req.result || []) {
        store.delete(key);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Could not delete photos from IndexedDB.'));
  });
}

export async function pruneOrphanedPhotos(activeLocalIds: Set<string>): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  const db = await openDb();
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return;
      const val = cursor.value as StoredPhotoRecord;
      if (!activeLocalIds.has(val.localId)) {
        cursor.delete();
      }
      cursor.continue();
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function getIndexedDbPhotoStats(): Promise<{ photoCount: number; totalBytes: number }> {
  if (!isIndexedDbAvailable()) return { photoCount: 0, totalBytes: 0 };
  try {
    const db = await openDb();
    return await new Promise<{ photoCount: number; totalBytes: number }>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const records = (req.result || []) as StoredPhotoRecord[];
        let totalBytes = 0;
        for (const r of records) {
          totalBytes += typeof r.byteLength === 'number' ? r.byteLength : estimateBytes(r.dataUrl || '');
        }
        resolve({ photoCount: records.length, totalBytes });
      };
      req.onerror = () => resolve({ photoCount: 0, totalBytes: 0 });
    });
  } catch {
    return { photoCount: 0, totalBytes: 0 };
  }
}

export async function getBrowserStorageQuotaEstimate(): Promise<{ usage: number; quota: number } | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
  try {
    const est = await navigator.storage.estimate();
    if (typeof est.usage === 'number' && typeof est.quota === 'number' && est.quota > 0) {
      return { usage: est.usage, quota: est.quota };
    }
    return null;
  } catch {
    return null;
  }
}
