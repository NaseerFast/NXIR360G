import React, { useMemo, useState } from 'react';
import { RefreshCw, Trash2, Wifi, WifiOff, Edit3, Plus, HardDrive, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatBytesCompact, getOfflineStorageStats } from '../services/offlineQueue';
import { ConfirmDialog, EmptyState, PageHeader, StatusTag } from './ui/Primitives';

export function MyDraftsView() {
  const { offlineQueue, fieldReports, profile, removeFromOfflineQueue, navigate } = useApp();
  const [deleteLocalId, setDeleteLocalId] = useState<string | null>(null);

  const localDrafts = offlineQueue.filter((q) => q.syncState === 'Draft');
  const cloudDrafts = fieldReports.filter(
    (r) => r.submissionStatus === 'Draft' && (!profile || r.reporterUid === profile.uid || profile.role === 'Administrator')
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Draft Reports"
        subtitle="Incomplete site reports saved locally on this device or stored as drafts in the workspace."
        actions={
          <button
            type="button"
            onClick={() => navigate('field-report', { draftId: null })}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            New Field Report
          </button>
        }
      />

      {localDrafts.length === 0 && cloudDrafts.length === 0 ? (
        <EmptyState
          title="No draft reports"
          description="Save an in-progress field report as a draft to continue it later from this device."
          actionLabel="Start Field Report"
          onAction={() => navigate('field-report', { draftId: null })}
        />
      ) : (
        <div className="space-y-6">
          {localDrafts.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-800">Saved on this device ({localDrafts.length})</h2>
              <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
                {localDrafts.map((item) => (
                  <div key={item.localId} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-slate-900">{item.report.siteName || 'Unnamed Site'}</span>
                        <StatusTag label="Draft" />
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        {item.report.projectName} · Report Date {item.report.reportDate} · {item.photos.length} photo(s)
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => navigate('field-report', { draftId: item.localId })}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Resume
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteLocalId(item.localId)}
                        className="min-h-[40px] p-2 text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 cursor-pointer"
                        aria-label="Delete draft"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {cloudDrafts.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-slate-800">Workspace draft records ({cloudDrafts.length})</h2>
              <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
                {cloudDrafts.map((r) => (
                  <div key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-slate-900">{r.siteName}</span>
                        <StatusTag label="Draft" />
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        {r.projectName} · {r.reportDate} · {r.reporterName}
                      </div>
                      <p className="text-xs text-slate-600 mt-1 line-clamp-2">{r.activitiesCompleted}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('review-queue')}
                      className="min-h-[40px] px-3 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 cursor-pointer shrink-0"
                    >
                      Open in Queue
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteLocalId)}
        title="Delete Local Draft"
        message="Remove this unsynchronized draft and its attached photographs from this device?"
        confirmLabel="Delete Draft"
        destructive
        onCancel={() => setDeleteLocalId(null)}
        onConfirm={() => {
          if (deleteLocalId) removeFromOfflineQueue(deleteLocalId);
          setDeleteLocalId(null);
        }}
      />
    </div>
  );
}

export function PendingSyncView() {
  const {
    offlineQueue,
    isOnline,
    simulatedOffline,
    toggleSimulatedOffline,
    isSyncingQueue,
    syncOfflineQueue,
    removeFromOfflineQueue,
    clearSyncedFromOfflineQueue,
    navigate,
  } = useApp();
  const [confirmDropId, setConfirmDropId] = useState<string | null>(null);

  const nonDrafts = offlineQueue.filter((q) => q.syncState !== 'Draft');
  const retryable = nonDrafts.filter((q) => q.syncState !== 'Synced');
  const syncedItems = nonDrafts.filter((q) => q.syncState === 'Synced');
  const failedCount = retryable.filter((q) => q.syncState === 'Sync failed').length;

  const storageStats = useMemo(() => getOfflineStorageStats(offlineQueue), [offlineQueue]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pending Sync"
        subtitle="Unsynced field reports stay separate from submitted records until upload completes without duplicates."
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => toggleSimulatedOffline(!simulatedOffline)}
              className={`min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                isOnline
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-amber-50 border-amber-300 text-amber-900'
              }`}
            >
              {isOnline ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
              {isOnline ? 'Connected · Simulate Offline' : 'Offline · Go Back Online'}
            </button>
            <button
              type="button"
              disabled={!isOnline || isSyncingQueue || retryable.length === 0}
              onClick={() => void syncOfflineQueue()}
              className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncingQueue ? 'animate-spin' : ''}`} />
              {isSyncingQueue ? 'Syncing...' : `Sync All (${retryable.length})`}
            </button>
          </div>
        }
      />

      <div className="bg-white border border-slate-200 rounded-lg p-4 grid sm:grid-cols-3 gap-4 text-xs">
        <div>
          <div className="text-slate-500">Connection State</div>
          <div className="font-semibold text-slate-900 mt-0.5">
            {isOnline ? 'Online — ready to sync automatically' : 'Offline — queuing reports locally'}
          </div>
        </div>
        <div>
          <div className="text-slate-500">Duplicate Protection</div>
          <div className="font-semibold text-slate-900 mt-0.5">
            Deterministic ID &amp; clientRequestId guard
          </div>
        </div>
        <div>
          <div className="text-slate-500 inline-flex items-center gap-1">
            <HardDrive className="w-3.5 h-3.5" />
            {storageStats.backend === 'indexeddb' ? 'IndexedDB' : 'localStorage'} ({storageStats.photoCount} photo{storageStats.photoCount === 1 ? '' : 's'})
          </div>
          <div className="font-semibold text-slate-900 mt-0.5 font-mono">
            {formatBytesCompact(storageStats.totalUsedBytes)} / ~{formatBytesCompact(storageStats.limitBytes)} ({storageStats.percentUsed}%)
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {storageStats.backend === 'indexeddb'
              ? 'Photo blobs stored in IndexedDB (~50 MB cap)'
              : 'Fallback browser storage (~5 MB cap)'}
          </div>
        </div>
      </div>

      {storageStats.warningMessage && (
        <div
          role="alert"
          className={`rounded-lg border px-4 py-3 flex items-start gap-2.5 text-xs ${
            storageStats.level === 'critical'
              ? 'bg-red-50 border-red-200 text-red-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">
              {storageStats.level === 'critical' ? 'Storage nearly full: ' : 'Storage advisory: '}
            </span>
            {storageStats.warningMessage}
          </div>
        </div>
      )}

      {failedCount > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-red-900">
            <span className="font-semibold">{failedCount} upload{failedCount > 1 ? 's' : ''} need attention.</span>{' '}
            Already-synced items stay locked as Synced; only failed report(s) will be retried.
          </div>
          {isOnline && (
            <button
              type="button"
              onClick={() => void syncOfflineQueue(undefined, { retryFailedOnly: true })}
              disabled={isSyncingQueue}
              className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 text-xs font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncingQueue ? 'animate-spin' : ''}`} />
              Retry Failed Uploads
            </button>
          )}
        </div>
      )}

      {nonDrafts.length === 0 ? (
        <EmptyState
          title="All reports are synchronised"
          description="There are no unsynchronised field reports waiting in your device queue. Toggle offline mode above or inside the Field Report form to test queued reporting."
          actionLabel="New Field Report"
          onAction={() => navigate('field-report', { draftId: null })}
        />
      ) : (
        <div className="space-y-4">
          {retryable.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
              {retryable.map((item) => (
                <div key={item.localId} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-slate-900">{item.report.siteName}</span>
                      <StatusTag label={item.syncState} />
                    </div>
                    <div className="text-xs text-slate-500">
                      {item.report.projectName} · Report Date {item.report.reportDate} · {item.photos.length} photo(s)
                      {item.uploadedPhotoIds?.length ? ` (${item.uploadedPhotoIds.length} uploaded)` : ''} · Attempts: {item.attempts}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 break-all">
                      Key: {item.clientRequestId} · GPS: {item.report.gpsStatus}
                    </div>
                    {item.lastError && (
                      <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded px-2.5 py-1.5 mt-1">
                        Sync error: {item.lastError}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={!isOnline || isSyncingQueue}
                      onClick={() => void syncOfflineQueue(item.localId)}
                      className="min-h-[44px] flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 text-xs font-medium bg-amber-700 text-white rounded-lg hover:bg-amber-800 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {item.syncState === 'Sync failed' ? 'Retry' : 'Sync Now'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDropId(item.localId)}
                      className="min-h-[40px] p-2 text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 cursor-pointer"
                      aria-label="Discard queued report"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {syncedItems.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold text-emerald-800 inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Synced &amp; Locked ({syncedItems.length})
                </h2>
                <button
                  type="button"
                  onClick={clearSyncedFromOfflineQueue}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
                >
                  Clear Synced to Free Storage
                </button>
              </div>
              <div className="bg-emerald-50/40 border border-emerald-200 rounded-lg divide-y divide-emerald-200/70">
                {syncedItems.map((item) => (
                  <div key={item.localId} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-xs text-slate-900">{item.report.siteName}</span>
                        <StatusTag label="Synced" />
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5 font-mono">
                        {item.clientRequestId} · {item.photos.length} photo(s)
                        {item.syncedAt ? ` · ${item.syncedAt.slice(0, 19).replace('T', ' ')} UTC` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFromOfflineQueue(item.localId)}
                      className="text-[11px] font-medium text-slate-600 hover:text-slate-900 px-2.5 py-1 border border-slate-300 bg-white rounded-lg cursor-pointer self-start sm:self-center"
                    >
                      Dismiss
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDropId)}
        title="Discard Queued Report"
        message="This report has not yet been uploaded to the server. Discard it permanently?"
        confirmLabel="Discard"
        destructive
        onCancel={() => setConfirmDropId(null)}
        onConfirm={() => {
          if (confirmDropId) removeFromOfflineQueue(confirmDropId);
          setConfirmDropId(null);
        }}
      />
    </div>
  );
}
