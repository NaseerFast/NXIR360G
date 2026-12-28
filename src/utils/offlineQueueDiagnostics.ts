import type { OfflineQueueItem } from '../types';
import {
  ESTIMATED_LOCAL_STORAGE_LIMIT_BYTES,
  formatBytesCompact,
  measureSerializedBytes,
} from '../services/offlineQueue';
import { makeId } from './imageUtils';

export interface StressTestReport {
  ok: boolean;
  reportsSimulated: number;
  photosPerReport: number;
  totalPhotos: number;
  perPhotoBytes: number;
  serializedPayloadBytes: number;
  formattedPayloadSize: string;
  localStorageLimitBytes: number;
  exceeds5MbLocalStorage: boolean;
  percentOf5Mb: number;
  firstPass: {
    syncedCount: number;
    failedCount: number;
    failedRequestIds: string[];
  };
  retryPass: {
    attemptedCount: number;
    syncedCount: number;
    failedCount: number;
    skippedAlreadySynced: number;
  };
  uniqueServerReports: number;
  uniqueServerPhotos: number;
  duplicateReportWritesPrevented: number;
  duplicatePhotoWritesPrevented: number;
  notes: string[];
}

function makeSyntheticCompressedJpegDataUrl(targetChars: number): string {
  // Simulates a JPEG base64 data URL close to compressImageFile's output budget
  const prefix = 'data:image/jpeg;base64,';
  const needed = Math.max(0, targetChars - prefix.length);
  const block = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/wAALCA';
  let out = prefix;
  while (out.length < prefix.length + needed) {
    out += block;
  }
  return out.slice(0, targetChars);
}

/**
 * Lightweight dev-only diagnostic simulating:
 * - 4 offline reports × 5 compressed photos (20 photos total)
 * - Serialized UTF-8 size measurement vs. browser ~5 MB localStorage budget
 * - Partial network failure (report #2 fails after 2 of 5 photos upload)
 * - Retry recovery with clientRequestId & deterministic photo ID deduplication
 *
 * Uses purely in-memory state — never writes to Firestore or mutates real user drafts.
 */
export async function runOfflineQueueStressTest(
  approxCharsPerPhoto = 220_000
): Promise<StressTestReport> {
  if (!import.meta.env.DEV) {
    throw new Error('Offline stress diagnostic is restricted to DEV mode.');
  }

  const reportsSimulated = 4;
  const photosPerReport = 5;
  const sampleUrl = makeSyntheticCompressedJpegDataUrl(approxCharsPerPhoto);
  const perPhotoBytes = measureSerializedBytes(sampleUrl);

  const queue: OfflineQueueItem[] = Array.from({ length: reportsSimulated }, (_, rIdx) => {
    const reqId = makeId(`stress-req-${rIdx + 1}`);
    return {
      localId: `stress-local-${rIdx + 1}`,
      clientRequestId: reqId,
      report: {
        projectId: 'diag-proj',
        siteId: `diag-site-${rIdx + 1}`,
        projectName: 'Diagnostic Infrastructure Corridor',
        siteName: `Test Site ${rIdx + 1}`,
        reporterUid: 'diag-user',
        reporterName: 'QA Stress Runner',
        reportDate: new Date().toISOString().slice(0, 10),
        weather: 'Clear / Sunny',
        activitiesCompleted: `Simulated batch report #${rIdx + 1} with ${photosPerReport} photos.`,
        labourCount: 18,
        equipmentUsed: 'Excavator, Tipper Truck',
        materialsUsed: 'Granite chippings, Cement',
        siteConditions: 'Good',
        delays: '',
        issuesText: '',
        safetyObservations: 'All crew wearing PPE',
        comments: '',
        gpsLat: 9.082 + rIdx * 0.01,
        gpsLng: 7.495 + rIdx * 0.01,
        gpsAccuracy: 5,
        gpsStatus: 'Captured (±5m)',
        syncStatus: 'Pending sync',
        submissionStatus: 'Pending sync',
        reviewComments: '',
        createdAt: new Date().toISOString(),
      },
      photos: Array.from({ length: photosPerReport }, (_, pIdx) => ({
        id: `photo-${rIdx + 1}-${pIdx + 1}`,
        title: `Stress Photo ${rIdx + 1}.${pIdx + 1}`,
        activityId: 'diag-act-1',
        activityName: 'Earthworks',
        dataUrl: sampleUrl,
        captureDate: new Date().toISOString().slice(0, 10),
        captureTime: '10:30',
        gpsLat: 9.082 + rIdx * 0.01,
        gpsLng: 7.495 + rIdx * 0.01,
      })),
      syncState: 'Pending sync',
      attempts: 0,
      savedAt: new Date().toISOString(),
    };
  });

  const serializedPayloadBytes = measureSerializedBytes(JSON.stringify(queue));
  const exceeds5MbLocalStorage = serializedPayloadBytes > ESTIMATED_LOCAL_STORAGE_LIMIT_BYTES;
  const percentOf5Mb = Math.round((serializedPayloadBytes / ESTIMATED_LOCAL_STORAGE_LIMIT_BYTES) * 100);

  // Simulated idempotent backend store (mimics Firestore deterministic IDs)
  const serverReports = new Map<string, string>();
  const serverPhotos = new Set<string>();
  let duplicateReportWritesPrevented = 0;
  let duplicatePhotoWritesPrevented = 0;

  let failReport2MidUpload = true;

  const uploadOne = (item: OfflineQueueItem): { ok: boolean; error?: string } => {
    const detReportId = `rep_${item.clientRequestId}`;
    if (serverReports.has(detReportId)) {
      duplicateReportWritesPrevented += 1;
    } else {
      serverReports.set(detReportId, item.clientRequestId);
    }
    item.serverReportId = detReportId;
    item.uploadedPhotoIds = item.uploadedPhotoIds || [];

    for (let i = 0; i < item.photos.length; i += 1) {
      const p = item.photos[i];
      if (item.uploadedPhotoIds.includes(p.id)) continue;

      if (failReport2MidUpload && item.localId === 'stress-local-2' && i === 2) {
        failReport2MidUpload = false;
        return { ok: false, error: 'Simulated mid-batch network drop on photo 3 of 5' };
      }

      const detEvId = `ev_${detReportId}_${p.id}`;
      if (serverPhotos.has(detEvId)) {
        duplicatePhotoWritesPrevented += 1;
      } else {
        serverPhotos.add(detEvId);
      }
      item.uploadedPhotoIds.push(p.id);
    }
    return { ok: true };
  };

  // Pass 1: Sync all pending reports
  let firstSynced = 0;
  let firstFailed = 0;
  const failedRequestIds: string[] = [];

  for (const item of queue) {
    item.attempts += 1;
    const res = uploadOne(item);
    if (res.ok) {
      item.syncState = 'Synced';
      item.syncedAt = new Date().toISOString();
      item.lastError = undefined;
      firstSynced += 1;
    } else {
      item.syncState = 'Sync failed';
      item.lastError = res.error;
      firstFailed += 1;
      failedRequestIds.push(item.clientRequestId);
    }
  }

  // Pass 2: Retry ONLY failed uploads (already-synced items must be skipped)
  let retryAttempted = 0;
  let retrySynced = 0;
  let retryFailed = 0;
  let skippedAlreadySynced = 0;

  for (const item of queue) {
    if (item.syncState === 'Synced') {
      skippedAlreadySynced += 1;
      continue;
    }
    if (item.syncState !== 'Sync failed') continue;
    retryAttempted += 1;
    item.attempts += 1;
    const res = uploadOne(item);
    if (res.ok) {
      item.syncState = 'Synced';
      item.syncedAt = new Date().toISOString();
      item.lastError = undefined;
      retrySynced += 1;
    } else {
      item.syncState = 'Sync failed';
      item.lastError = res.error;
      retryFailed += 1;
    }
  }

  const totalPhotos = reportsSimulated * photosPerReport;
  const ok =
    firstSynced === 3 &&
    firstFailed === 1 &&
    retryAttempted === 1 &&
    retrySynced === 1 &&
    retryFailed === 0 &&
    skippedAlreadySynced === 3 &&
    serverReports.size === reportsSimulated &&
    serverPhotos.size === totalPhotos &&
    duplicateReportWritesPrevented === 1; // report #2 resumed cleanly via deterministic ID

  const notes: string[] = [
    exceeds5MbLocalStorage
      ? `At ${formatBytesCompact(perPhotoBytes)}/photo, 20 photos (${formatBytesCompact(serializedPayloadBytes)}) exceed the ~5 MB localStorage budget. IndexedDB migration is recommended for heavy offline photo queues.`
      : `At ${formatBytesCompact(perPhotoBytes)}/photo, 20 photos (${formatBytesCompact(serializedPayloadBytes)}) occupy ${percentOf5Mb}% of the ~5 MB localStorage budget.`,
    `Report #2 dropped on photo 3 of 5 in Pass 1; Pass 2 resumed only missing photos 3–5 while keeping reports #1, #3, #4 locked as Synced.`,
  ];

  const report: StressTestReport = {
    ok,
    reportsSimulated,
    photosPerReport,
    totalPhotos,
    perPhotoBytes,
    serializedPayloadBytes,
    formattedPayloadSize: formatBytesCompact(serializedPayloadBytes),
    localStorageLimitBytes: ESTIMATED_LOCAL_STORAGE_LIMIT_BYTES,
    exceeds5MbLocalStorage,
    percentOf5Mb,
    firstPass: {
      syncedCount: firstSynced,
      failedCount: firstFailed,
      failedRequestIds,
    },
    retryPass: {
      attemptedCount: retryAttempted,
      syncedCount: retrySynced,
      failedCount: retryFailed,
      skippedAlreadySynced,
    },
    uniqueServerReports: serverReports.size,
    uniqueServerPhotos: serverPhotos.size,
    duplicateReportWritesPrevented,
    duplicatePhotoWritesPrevented,
    notes,
  };

  console.info('[NG3GRIDX Offline Queue Stress Test]', report);
  return report;
}

declare global {
  interface Window {
    __NXIR360_RUN_OFFLINE_STRESS_TEST__?: (approxCharsPerPhoto?: number) => Promise<StressTestReport>;
  }
}

export function registerOfflineDiagnosticsInDev(): void {
  if (import.meta.env.DEV && typeof window !== 'undefined') {
    window.__NXIR360_RUN_OFFLINE_STRESS_TEST__ = runOfflineQueueStressTest;
  }
}
