import React, { useMemo, useState } from 'react';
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
  } = useApp();

  const [projectFilter, setProjectFilter] = useState('ALL');
  const [activityFilter, setActivityFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [activeEvidence, setActiveEvidence] = useState<Evidence | null>(null);
  const [reviewText, setReviewText] = useState('');

  const [showUpload, setShowUpload] = useState(false);
  const [uploadProj, setUploadProj] = useState(projects[0]?.id || '');
  const [uploadSite, setUploadSite] = useState('');
  const [uploadAct, setUploadAct] = useState('');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadPreview, setUploadPreview] = useState('');

  const filtered = useMemo(() => {
    return evidence.filter((e) => {
      if (projectFilter !== 'ALL' && e.projectId !== projectFilter) return false;
      if (activityFilter !== 'ALL' && e.activityId !== activityFilter) return false;
      if (statusFilter !== 'ALL' && e.verificationStatus !== statusFilter) return false;
      return true;
    });
  }, [evidence, projectFilter, activityFilter, statusFilter]);

  const projActivities = useMemo(
    () => (projectFilter === 'ALL' ? activities : activities.filter((a) => a.projectId === projectFilter)),
    [activities, projectFilter]
  );

  const openLightbox = (ev: Evidence) => {
    setActiveEvidence(ev);
    setReviewText(ev.reviewComments || '');
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadProj || !uploadPreview || !uploadTitle.trim()) {
      notify('error', 'Select a project, title, and photograph.');
      return;
    }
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
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="No photographs match" description="Upload evidence or clear filters to inspect site photographs." />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((ev) => {
            const proj = projects.find((p) => p.id === ev.projectId);
            const site = sites.find((s) => s.id === ev.siteId);
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() => openLightbox(ev)}
                className="text-left bg-white border border-slate-200 rounded-xl overflow-hidden hover:border-slate-400 transition-colors cursor-pointer"
              >
                <SafeImage src={ev.imageUrl} alt={ev.title} className="w-full h-48 object-cover" />
                <div className="p-4 space-y-1.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-slate-900 leading-snug">{ev.title}</span>
                    <StatusTag label={ev.verificationStatus} />
                  </div>
                  <div className="text-slate-600">{proj?.code} · {site?.name}</div>
                  <div className="text-slate-500 truncate">Activity: {ev.activityName}</div>
                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 pt-1">
                    <span>{ev.captureDate} {ev.captureTime}</span>
                    <span className="inline-flex items-center gap-0.5">
                      <MapPin className="w-3 h-3 text-amber-700" />
                      {ev.gpsLat !== undefined ? `${ev.gpsLat.toFixed(3)}, ${ev.gpsLng?.toFixed(3)}` : 'No GPS'}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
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
            <div className="grid sm:grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div><span className="text-slate-500">Activity:</span> {activeEvidence.activityName}</div>
              <div><span className="text-slate-500">Uploader:</span> {activeEvidence.uploaderName}</div>
              <div className="font-mono"><span className="text-slate-500 font-sans">Captured:</span> {activeEvidence.captureDate} {activeEvidence.captureTime}</div>
              <div className="font-mono"><span className="text-slate-500 font-sans">GPS:</span> {activeEvidence.gpsLat !== undefined ? `${activeEvidence.gpsLat}, ${activeEvidence.gpsLng}` : 'Unavailable'}</div>
            </div>

            {canReviewReports ? (
              <div className="space-y-3 border-t border-slate-200 pt-3">
                <textarea
                  rows={2}
                  value={reviewText}
                  onChange={(e) => setReviewText(e.target.value)}
                  placeholder="Review comments..."
                  className="w-full p-2.5 text-xs border border-slate-300 rounded-lg"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await updateEvidenceReview(activeEvidence.id, 'Verified', reviewText);
                      setActiveEvidence({ ...activeEvidence, verificationStatus: 'Verified', reviewComments: reviewText });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Verify
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await updateEvidenceReview(activeEvidence.id, 'Requires clarification', reviewText);
                      setActiveEvidence({ ...activeEvidence, verificationStatus: 'Requires clarification', reviewComments: reviewText });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5" /> Request Clarification
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await updateEvidenceReview(activeEvidence.id, 'Rejected', reviewText);
                      setActiveEvidence({ ...activeEvidence, verificationStatus: 'Rejected', reviewComments: reviewText });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-800 bg-red-50 border border-red-200 rounded-lg cursor-pointer"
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
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const url = await compressImageFile(file, 900, 0.72);
              setUploadPreview(url);
            }}
            className="w-full text-xs"
          />
          {uploadPreview && <img src={uploadPreview} alt="Preview" className="w-full h-40 object-cover rounded-lg border border-slate-200" />}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowUpload(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg cursor-pointer">Upload</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
