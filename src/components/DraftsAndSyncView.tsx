import React, { useState } from 'react';
import { RefreshCw, Trash2, Wifi, WifiOff, Edit3, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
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
    navigate,
  } = useApp();
  const [confirmDropId, setConfirmDropId] = useState<string | null>(null);

  const queued = offlineQueue.filter((q) => q.syncState !== 'Draft');
  const failedCount = queued.filter((q) => q.syncState === 'Sync failed').length;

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
              disabled={!isOnline || isSyncingQueue || queued.length === 0}
              onClick={() => syncOfflineQueue()}
              className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncingQueue ? 'animate-spin' : ''}`} />
              {isSyncingQueue ? 'Syncing...' : `Sync All (${queued.length})`}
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
            Idempotent request key preserved per report
          </div>
        </div>
        <div>
          <div className="text-slate-500">Original Metadata</div>
          <div className="font-semibold text-slate-900 mt-0.5">
            Date, time, GPS &amp; submitting user retained on sync
          </div>
        </div>
      </div>

      {failedCount > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-red-900">
            <span className="font-semibold">{failedCount} upload{failedCount > 1 ? 's' : ''} need attention.</span>{' '}
            Check connectivity, then retry the report or reports below.
          </div>
          {isOnline && (
            <button
              type="button"
              onClick={() => syncOfflineQueue()}
              disabled={isSyncingQueue}
              className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 text-xs font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncingQueue ? 'animate-spin' : ''}`} />
              Retry Failed Uploads
            </button>
          )}
        </div>
      )}

      {queued.length === 0 ? (
        <EmptyState
          title="All reports are synchronised"
          description="There are no unsynchronised field reports waiting in your device queue. Toggle offline mode above or inside the Field Report form to test queued reporting."
          actionLabel="New Field Report"
          onAction={() => navigate('field-report', { draftId: null })}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
          {queued.map((item) => (
            <div key={item.localId} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-sm text-slate-900">{item.report.siteName}</span>
                  <StatusTag label={item.syncState} />
                </div>
                <div className="text-xs text-slate-500">
                  {item.report.projectName} · Report Date {item.report.reportDate} · {item.photos.length} photo(s) · Attempts: {item.attempts}
                </div>
                <div className="text-[11px] font-mono text-slate-500">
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
                  onClick={() => syncOfflineQueue(item.localId)}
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
