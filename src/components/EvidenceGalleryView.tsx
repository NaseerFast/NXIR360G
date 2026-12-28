import React, { useEffect, useMemo, useState } from 'react';
import { MapPin, CheckCircle2, XCircle, HelpCircle, Plus } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Evidence } from '../types';
import { compressImageFile } from '../utils/imageUtils';
import { EmptyState, Modal, PageHeader, SafeImage, StatusTag } from './ui/Primitives';

export function EvidenceGalleryView() {
  const {
    evidence,
    projects,
    sites,
    activities,
    profile,
    canReviewReports,
    updateEvidenceReview,
    createEvidenceItem,
    notify,
    auditLogs,
  } = useApp();

  const [projectFilter, setProjectFilter] = useState('ALL');
  const [activityFilter, setActivityFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [detailMode, setDetailMode] = useState<'compact' | 'details'>('details');
  const [visibleEvidenceCount, setVisibleEvidenceCount] = useState(24);
  const [activeEvidence, setActiveEvidence] = useState<Evidence | null>(null);
  const [reviewText, setReviewText] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const [showUpload, setShowUpload] = useState(false);
  const [uploadProj, setUploadProj] = useState(projects[0]?.id || '');
  const [uploadSite, setUploadSite] = useState('');
  const [uploadAct, setUploadAct] = useState('');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadPreview, setUploadPreview] = useState('');
  const [uploadBusy, setUploadBusy] = useState(false);

  const filtered = useMemo(() => {
    return evidence.filter((e) => {
      if (projectFilter !== 'ALL' && e.projectId !== projectFilter) return false;
      if (activityFilter !== 'ALL' && e.activityId !== activityFilter) return false;
      if (statusFilter !== 'ALL' && e.verificationStatus !== statusFilter) return false;
      return true;
    });
  }, [evidence, projectFilter, activityFilter, statusFilter]);

  const workflowCounts = useMemo(() => {
    const scoped = evidence.filter((e) => {
      if (projectFilter !== 'ALL' && e.projectId !== projectFilter) return false;
      if (activityFilter !== 'ALL' && e.activityId !== activityFilter) return false;
      return true;
    });
    return {
      Pending: scoped.filter((e) => e.verificationStatus === 'Pending').length,
      Verified: scoped.filter((e) => e.verificationStatus === 'Verified').length,
      'Requires clarification': scoped.filter((e) => e.verificationStatus === 'Requires clarification').length,
      Rejected: scoped.filter((e) => e.verificationStatus === 'Rejected').length,
    };
  }, [evidence, projectFilter, activityFilter]);

  useEffect(() => {
    setVisibleEvidenceCount(24);
  }, [projectFilter, activityFilter, statusFilter, detailMode]);

  const projActivities = useMemo(
    () => (projectFilter === 'ALL' ? activities : activities.filter((a) => a.projectId === projectFilter)),
    [activities, projectFilter]
  );

  const openLightbox = (ev: Evidence) => {
    setActiveEvidence(ev);
    setReviewText(ev.reviewComments || '');
    setReviewError(null);
  };

  const applyEvidenceReview = async (status: Evidence['verificationStatus']) => {
    if (!activeEvidence) return;
    if (
      (status === 'Rejected' || status === 'Requires clarification') &&
      reviewText.trim().length < 3
    ) {
      setReviewError(
        status === 'Rejected'
          ? 'Add a short rejection reason before completing this action.'
          : 'Add a clarification request before notifying the uploader.'
      );
      return;
    }
    setReviewError(null);
    setReviewBusy(true);
    try {
      await updateEvidenceReview(activeEvidence.id, status, reviewText.trim());
      setActiveEvidence({
        ...activeEvidence,
        verificationStatus: status,
        reviewComments: reviewText.trim(),
      });
    } finally {
      setReviewBusy(false);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadProj || !uploadPreview || !uploadTitle.trim()) {
      notify('error', 'Select a project, title, and photograph.');
      return;
    }
    setUploadBusy(true);
    try {
      const site = sites.find((s) => s.id === uploadSite) || sites.find((s) => s.projectId === uploadProj);
      const act = activities.find((a) => a.id === uploadAct);
      const now = new Date();
      await createEvidenceItem({
        projectId: uploadProj,
        siteId: site?.id || '',
        reportId: '',
        activityId: act?.id || '',
        activityName: act?.name || 'General Site Progress',
        title: uploadTitle.trim(),
        imageUrl: uploadPreview,
        gpsLat: site?.latitude,
        gpsLng: site?.longitude,
        captureDate: now.toISOString().slice(0, 10),
        captureTime: now.toTimeString().slice(0, 5),
        uploaderUid: profile?.uid || '',
        uploaderName: profile?.name || 'User',
        verificationStatus: 'Pending',
        reviewComments: '',
        createdAt: now.toISOString(),
      });
      setShowUpload(false);
      setUploadTitle('');
      setUploadPreview('');
    } finally {
      setUploadBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Evidence Gallery"
        subtitle="Trace every photograph to its project, site, weighted activity, GPS coordinates, timestamp, and uploading user."
        actions={
          <button
            type="button"
            onClick={() => {
              setUploadProj(projects[0]?.id || '');
              setShowUpload(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Upload Evidence
          </button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <select value={projectFilter} onChange={(e) => { setProjectFilter(e.target.value); setActivityFilter('ALL'); }} className="h-10 px-3 text-xs bg-white border border-slate-300 rounded-lg">
          <option value="ALL">All Projects</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name.slice(0, 32)}</option>)}
        </select>
        <select value={activityFilter} onChange={(e) => setActivityFilter(e.target.value)} className="h-10 px-3 text-xs bg-white border border-slate-300 rounded-lg">
          <option value="ALL">All Activities</option>
          {projActivities.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-10 px-3 text-xs bg-white border border-slate-300 rounded-lg">
          <option value="ALL">All Verification States</option>
          {['Pending', 'Verified', 'Requires clarification', 'Rejected'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <div className="ml-auto inline-flex items-center p-1 bg-slate-100 border border-slate-200 rounded-lg">
          {(['compact', 'details'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setDetailMode(mode)}
              className={`min-h-[32px] px-2.5 text-[11px] font-semibold rounded-md cursor-pointer ${
                detailMode === mode ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}
              aria-pressed={detailMode === mode}
            >
              {mode === 'compact' ? 'Compact' : 'Details'}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {([
          ['Pending', 'Awaiting review', 'bg-amber-50 border-amber-200 text-amber-900'],
          ['Verified', 'Approved', 'bg-emerald-50 border-emerald-200 text-emerald-900'],
          ['Requires clarification', 'Needs correction', 'bg-sky-50 border-sky-200 text-sky-900'],
          ['Rejected', 'Not accepted', 'bg-red-50 border-red-200 text-red-900'],
        ] as const).map(([status, label, style]) => (
          <button
            key={status}
            type="button"
            onClick={() => setStatusFilter(statusFilter === status ? 'ALL' : status)}
            className={`min-h-[64px] text-left px-3 py-2 rounded-lg border ${style} cursor-pointer ${
              statusFilter === status ? 'ring-2 ring-slate-900 ring-offset-1' : ''
            }`}
          >
            <div className="text-lg font-bold font-display tabular-nums">
              {workflowCounts[status]}
            </div>
            <div className="text-[11px] font-semibold">{label}</div>
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="No photographs match" description="Upload evidence or clear filters to inspect site photographs." />
      ) : (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.slice(0, visibleEvidenceCount).map((ev) => {
            const proj = projects.find((p) => p.id === ev.projectId);
            const site = sites.find((s) => s.id === ev.siteId);
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => openLightbox(ev)}
                className="text-left bg-white border border-slate-200 rounded-xl overflow-hidden hover:border-slate-400 transition-colors cursor-pointer"
              >
                <SafeImage src={ev.imageUrl} alt={ev.title} className={`w-full object-cover ${detailMode === 'compact' ? 'h-32 sm:h-36' : 'h-48'}`} />
                <div className={`space-y-1.5 text-xs ${detailMode === 'compact' ? 'p-3' : 'p-4'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-slate-900 leading-snug">{ev.title}</span>
                    <StatusTag label={ev.verificationStatus} />
                  </div>
                  <div className="text-slate-600">{proj?.code} · {site?.name}</div>
                  <div className={`text-[11px] font-semibold ${
                    ev.verificationStatus === 'Verified'
                      ? 'text-emerald-700'
                      : ev.verificationStatus === 'Rejected'
                      ? 'text-red-700'
                      : ev.verificationStatus === 'Requires clarification'
                      ? 'text-sky-700'
                      : 'text-amber-800'
                  }`}>
                    {ev.verificationStatus === 'Pending'
                      ? 'Next: Reviewer decision'
                      : ev.verificationStatus === 'Verified'
                      ? 'Complete: Approved evidence'
                      : ev.verificationStatus === 'Rejected'
                      ? 'Next: Replace or re-upload'
                      : 'Next: Address reviewer comment'}
                  </div>
                  {detailMode === 'details' && (
                    <>
                      <div className="text-slate-500 truncate">Activity: {ev.activityName}</div>
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 pt-1">
                        <span>{ev.captureDate} {ev.captureTime}</span>
                        <span className="inline-flex items-center gap-0.5">
                          <MapPin className="w-3 h-3 text-amber-700" />
                          {ev.gpsLat !== undefined ? `${ev.gpsLat.toFixed(3)}, ${ev.gpsLng?.toFixed(3)}` : 'No GPS'}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </button>
            );
          })}
          </div>
          {visibleEvidenceCount < filtered.length && (
            <button
              type="button"
              onClick={() => setVisibleEvidenceCount((count) => count + 24)}
              className="min-h-[44px] w-full sm:w-auto mx-auto block px-4 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Load 24 more ({filtered.length - visibleEvidenceCount} remaining)
            </button>
          )}
        </>
      )}

      {/* Lightbox Modal */}
      <Modal
        open={Boolean(activeEvidence)}
        title={activeEvidence?.title || 'Evidence'}
        subtitle={
          activeEvidence
            ? `${projects.find((p) => p.id === activeEvidence.projectId)?.name || ''} · ${sites.find((s) => s.id === activeEvidence.siteId)?.name || ''}`
            : undefined
        }
        onClose={() => setActiveEvidence(null)}
        size="lg"
      >
        {activeEvidence && (
          <div className="space-y-4">
            <SafeImage src={activeEvidence.imageUrl} alt={activeEvidence.title} className="w-full max-h-[380px] object-cover rounded-lg border border-slate-200" />
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] text-slate-500">Workflow status</div>
                <div className="mt-0.5 font-semibold text-sm text-slate-900">{activeEvidence.verificationStatus}</div>
              </div>
              <StatusTag
                label={
                  activeEvidence.verificationStatus === 'Pending'
                    ? 'Next: Decide'
                    : activeEvidence.verificationStatus === 'Verified'
                    ? 'Approved'
                    : activeEvidence.verificationStatus === 'Rejected'
                    ? 'Replace / re-upload'
                    : 'Clarification needed'
                }
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div><span className="text-slate-500">Activity:</span> {activeEvidence.activityName}</div>
              <div><span className="text-slate-500">Uploader:</span> {activeEvidence.uploaderName}</div>
              <div className="font-mono"><span className="text-slate-500 font-sans">Captured:</span> {activeEvidence.captureDate} {activeEvidence.captureTime}</div>
              <div className="font-mono"><span className="text-slate-500 font-sans">GPS:</span> {activeEvidence.gpsLat !== undefined ? `${activeEvidence.gpsLat}, ${activeEvidence.gpsLng}` : 'Unavailable'}</div>
            </div>

            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800">
                Audit history
              </div>
              <div className="divide-y divide-slate-100 max-h-36 overflow-y-auto">
                {auditLogs
                  .filter((log) => log.recordType === 'Evidence' && log.recordId === activeEvidence.id)
                  .slice(0, 20)
                  .map((log) => (
                    <div key={log.id} className="px-3.5 py-2.5 text-xs">
                      <div className="font-medium text-slate-800">{log.action}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        {log.userName} · {new Date(log.timestamp).toLocaleString()}
                      </div>
                    </div>
                  ))}
                {auditLogs.filter((log) => log.recordType === 'Evidence' && log.recordId === activeEvidence.id).length === 0 && (
                  <div className="px-3.5 py-4 text-xs text-slate-500">No recorded review activity for this evidence.</div>
                )}
              </div>
            </div>

            {canReviewReports ? (
              <div className="space-y-3 border-t border-slate-200 pt-3">
                <textarea
                  rows={2}
                  value={reviewText}
                  onChange={(e) => setReviewText(e.target.value)}
                  placeholder="Required for clarification or rejection..."
                  className="w-full p-2.5 text-xs border border-slate-300 rounded-lg"
                />
                {reviewError && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
                    {reviewError}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={reviewBusy}
                    onClick={() => void applyEvidenceReview('Verified')}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg disabled:opacity-60 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> {reviewBusy ? 'Saving...' : 'Approve Evidence'}
                  </button>
                  <button
                    type="button"
                    disabled={reviewBusy}
                    onClick={() => void applyEvidenceReview('Requires clarification')}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-sky-900 bg-sky-50 border border-sky-300 rounded-lg disabled:opacity-60 cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5" /> Request Clarification
                  </button>
                  <button
                    type="button"
                    disabled={reviewBusy}
                    onClick={() => void applyEvidenceReview('Rejected')}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-800 bg-red-50 border border-red-200 rounded-lg disabled:opacity-60 cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Reject
                  </button>
                </div>
              </div>
            ) : (
              activeEvidence.reviewComments && (
                <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-3">
                  <strong>Review Comment:</strong> {activeEvidence.reviewComments}
                </div>
              )
            )}
          </div>
        )}
      </Modal>

      <Modal open={showUpload} title="Upload Site Evidence" onClose={() => setShowUpload(false)}>
        <form onSubmit={handleUploadSubmit} className="space-y-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700">
            <span className="font-semibold text-slate-900">Next step:</span> Upload evidence, then a reviewer will approve, request clarification, or reject it.
            <div className="mt-1 text-[11px] text-slate-500">Camera and location access are optional; you can choose an existing photograph instead.</div>
          </div>
          <select value={uploadProj} onChange={(e) => setUploadProj(e.target.value)} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg">
            {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
          </select>
          <select value={uploadSite} onChange={(e) => setUploadSite(e.target.value)} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg">
            <option value="">Default site for project</option>
            {sites.filter((s) => s.projectId === uploadProj).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <select value={uploadAct} onChange={(e) => setUploadAct(e.target.value)} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg">
            <option value="">General site progress</option>
            {activities.filter((a) => a.projectId === uploadProj).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
          <input required placeholder="Evidence caption *" value={uploadTitle} onChange={(e) => setUploadTitle(e.target.value)} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
          <input
            type="file"
            accept="image/*"
            capture="environment"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setUploadBusy(true);
              try {
                const url = await compressImageFile(file, 900, 0.72);
                setUploadPreview(url);
              } catch (err) {
                notify('error', err instanceof Error ? err.message : 'Could not prepare photograph.');
              } finally {
                setUploadBusy(false);
              }
            }}
            className="w-full min-h-[44px] text-xs file:min-h-[44px] file:px-3 file:mr-3 file:border-0 file:rounded-lg file:bg-slate-100 file:text-slate-800"
          />
          {uploadPreview && <img src={uploadPreview} alt="Preview" className="w-full h-40 object-cover rounded-lg border border-slate-200" />}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowUpload(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" disabled={uploadBusy || !uploadPreview || !uploadTitle.trim()} className="min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg disabled:opacity-50 cursor-pointer">
              {uploadBusy ? 'Preparing...' : 'Upload Evidence'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
