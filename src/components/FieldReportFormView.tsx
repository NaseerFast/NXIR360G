import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Save,
  Send,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { ActivityProgressUpdate, OfflineQueueItem } from '../types';
import { compressImageFile, makeId } from '../utils/imageUtils';
import {
  checkCanSaveQueueItem,
  checkCanStoreAdditionalPhoto,
  formatBytesCompact,
  measureSerializedBytes,
  OfflineStorageQuotaError,
} from '../services/offlineQueue';
import { ConfirmDialog, PageHeader, StatusTag } from './ui/Primitives';

const WEATHER_OPTIONS = [
  'Clear / Sunny',
  'Partly Cloudy',
  'Overcast',
  'Light Rain',
  'Heavy Rain',
  'Hazy / Harmattan',
];

const SITE_CONDITIONS = ['Dry & Accessible', 'Damp / Slippery', 'Waterlogged', 'Dusty / Low Visibility', 'Traffic Restricted'];

export function FieldReportFormView() {
  const {
    profile,
    projects,
    sites,
    activities,
    selectedProjectId,
    selectedSiteId,
    editingDraftLocalId,
    offlineQueue,
    isOnline,
    simulatedOffline,
    toggleSimulatedOffline,
    saveOfflineDraftOrQueue,
    removeFromOfflineQueue,
    submitFieldReport,
    navigate,
    notify,
  } = useApp();

  const existingDraft = useMemo(
    () => (editingDraftLocalId ? offlineQueue.find((q) => q.localId === editingDraftLocalId) : undefined),
    [editingDraftLocalId, offlineQueue]
  );

  const [step, setStep] = useState(1);
  const [dirty, setDirty] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);

  const [localId] = useState(() => existingDraft?.localId || makeId('local'));
  const [clientRequestId] = useState(() => existingDraft?.clientRequestId || makeId('req'));

  const [projectId, setProjectId] = useState(
    existingDraft?.report.projectId || selectedProjectId || projects[0]?.id || ''
  );
  const projectSites = useMemo(() => sites.filter((s) => s.projectId === projectId), [sites, projectId]);
  const [siteId, setSiteId] = useState(
    existingDraft?.report.siteId || selectedSiteId || projectSites[0]?.id || ''
  );

  useEffect(() => {
    if (!projectSites.some((s) => s.id === siteId)) {
      setSiteId(projectSites[0]?.id || '');
    }
  }, [projectId, projectSites, siteId]);

  const projectActivities = useMemo(
    () => activities.filter((a) => a.projectId === projectId),
    [activities, projectId]
  );

  const [reportDate, setReportDate] = useState(
    existingDraft?.report.reportDate || new Date().toISOString().slice(0, 10)
  );
  const [weather, setWeather] = useState(existingDraft?.report.weather || WEATHER_OPTIONS[0]);
  const [siteConditions, setSiteConditions] = useState(
    existingDraft?.report.siteConditions || SITE_CONDITIONS[0]
  );
  const [activitiesCompleted, setActivitiesCompleted] = useState(
    existingDraft?.report.activitiesCompleted || ''
  );
  const [linkedActivityId, setLinkedActivityId] = useState(
    existingDraft?.report.linkedActivityId || ''
  );
  const [progressUpdates, setProgressUpdates] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    existingDraft?.report.activityProgressList?.forEach((u) => {
      init[u.activityId] = u.reportedProgress;
    });
    return init;
  });

  const [labourCount, setLabourCount] = useState(
    String(existingDraft?.report.labourCount ?? '')
  );
  const [labourBreakdown, setLabourBreakdown] = useState(
    existingDraft?.report.labourBreakdown || ''
  );
  const [equipmentUsed, setEquipmentUsed] = useState(existingDraft?.report.equipmentUsed || '');
  const [materialsUsed, setMaterialsUsed] = useState(existingDraft?.report.materialsUsed || '');

  const [delays, setDelays] = useState(existingDraft?.report.delays || '');
  const [issuesText, setIssuesText] = useState(existingDraft?.report.issuesText || '');
  const [safetyObservations, setSafetyObservations] = useState(
    existingDraft?.report.safetyObservations || ''
  );
  const [comments, setComments] = useState(existingDraft?.report.comments || '');

  const [gpsLat, setGpsLat] = useState<number | undefined>(existingDraft?.report.gpsLat);
  const [gpsLng, setGpsLng] = useState<number | undefined>(existingDraft?.report.gpsLng);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | undefined>(existingDraft?.report.gpsAccuracy);
  const [gpsStatus, setGpsStatus] = useState<string>(existingDraft?.report.gpsStatus || 'Not captured');
  const [gpsHelp, setGpsHelp] = useState<string | null>(null);
  const [capturingGps, setCapturingGps] = useState(false);

  const [photos, setPhotos] = useState<OfflineQueueItem['photos']>(existingDraft?.photos || []);
  const [photoTitle, setPhotoTitle] = useState('');
  const [photoActivityId, setPhotoActivityId] = useState('');
  const [stampWatermark, setStampWatermark] = useState(true);

  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const selectedProject = projects.find((p) => p.id === projectId);
  const selectedSite = sites.find((s) => s.id === siteId);

  const captureGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Unavailable on this device');
      setGpsHelp('Use another browser or device with location services, or submit without GPS.');
      return;
    }
    setCapturingGps(true);
    setGpsStatus('Requesting location...');
    setGpsHelp(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLat(Number(pos.coords.latitude.toFixed(6)));
        setGpsLng(Number(pos.coords.longitude.toFixed(6)));
        const acc = Math.round(pos.coords.accuracy);
        setGpsAccuracy(acc);
        setGpsStatus(`Captured (${acc}m)`);
        setGpsHelp(null);
        setCapturingGps(false);
        setDirty(true);
        notify('success', 'GPS location captured.');
      },
      (err) => {
        setGpsStatus(err.code === 1 ? 'Permission denied' : 'Signal unavailable');
        setGpsHelp(
          err.code === 1
            ? 'Allow location access in your browser or device settings, then tap Retry GPS.'
            : 'Move near a window or outdoors, wait for the device signal, then tap Retry GPS.'
        );
        setCapturingGps(false);
        notify('info', 'GPS permission unavailable. You can still submit the report without GPS.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    try {
      const act = projectActivities.find((a) => a.id === (photoActivityId || linkedActivityId));
      const now = new Date();
      const added: OfflineQueueItem['photos'] = [];
      let runningDraftBytes = measureSerializedBytes(JSON.stringify(photos));
      let quotaWarningShown: string | null = null;
      let skippedForQuota = 0;

      const captureTime = now.toTimeString().slice(0, 5);
      for (const file of files.slice(0, 4)) {
        const dataUrl = await compressImageFile(
          file,
          900,
          0.72,
          stampWatermark
            ? {
                projectLabel: selectedProject?.code || selectedProject?.name,
                siteLabel: selectedSite?.name,
                captureDate: reportDate,
                captureTime,
                gpsLat,
                gpsLng,
                gpsAccuracy,
              }
            : undefined
        );
        const check = checkCanStoreAdditionalPhoto(dataUrl, runningDraftBytes, offlineQueue);
        if (!check.ok) {
          skippedForQuota += 1;
          notify('error', check.error || 'Offline storage limit reached.');
          break;
        }
        if (check.warning) quotaWarningShown = check.warning;
        runningDraftBytes += check.photoBytes;
        added.push({
          id: makeId('photo'),
          title: photoTitle.trim() || file.name.replace(/\.[^.]+$/, ''),
          activityId: act?.id || '',
          activityName: act?.name || 'General Site Progress',
          dataUrl,
          captureDate: reportDate,
          captureTime: now.toTimeString().slice(0, 5),
          gpsLat,
          gpsLng,
          gpsAccuracy,
        });
      }
      if (added.length > 0) {
        setPhotos((prev) => [...prev, ...added].slice(0, 8));
        setPhotoTitle('');
        setDirty(true);
        notify(
          'success',
          `${added.length} photograph${added.length > 1 ? 's' : ''} attached (${formatBytesCompact(runningDraftBytes)} total draft photos).`
        );
        if (quotaWarningShown) {
          notify('info', quotaWarningShown);
        }
      } else if (skippedForQuota === 0) {
        notify('info', 'No photographs attached.');
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Could not attach photograph.');
    }
    e.target.value = '';
  };

  const buildPayload = (status: 'Draft' | 'Pending sync' | 'Submitted') => {
    const activityProgressList: ActivityProgressUpdate[] = Object.entries(progressUpdates)
      .map(([aId, val]) => {
        const act = projectActivities.find((a) => a.id === aId);
        if (!act) return null;
        return {
          activityId: aId,
          activityName: act.name,
          previousProgress: act.actualProgress,
          reportedProgress: val,
        };
      })
      .filter((x): x is ActivityProgressUpdate => Boolean(x));

    return {
      projectId,
      siteId,
      projectName: selectedProject?.name || '',
      siteName: selectedSite?.name || '',
      reporterUid: profile?.uid || '',
      reporterName: profile?.name || 'Site Engineer',
      reportDate,
      weather,
      activitiesCompleted: activitiesCompleted.trim(),
      activityProgressList,
      labourCount: Number(labourCount || 0),
      labourBreakdown: labourBreakdown.trim(),
      equipmentUsed: equipmentUsed.trim(),
      materialsUsed: materialsUsed.trim(),
      siteConditions,
      delays: delays.trim(),
      issuesText: issuesText.trim(),
      safetyObservations: safetyObservations.trim(),
      comments: comments.trim(),
      gpsLat,
      gpsLng,
      gpsAccuracy,
      gpsStatus,
      syncStatus: status === 'Submitted' ? ('Synced' as const) : ('Pending sync' as const),
      submissionStatus: status,
      reviewComments: '',
      linkedActivityId: linkedActivityId || activityProgressList[0]?.activityId || '',
      clientRequestId,
      createdAt: existingDraft?.report.createdAt || new Date().toISOString(),
      submittedAt: status === 'Submitted' ? new Date().toISOString() : undefined,
    };
  };

  const validateForSubmit = (): string | null => {
    if (!projectId) return 'Please select a project.';
    if (!siteId) return 'Please select a construction site.';
    if (!reportDate) return 'Please choose a report date.';
    if (activitiesCompleted.trim().length < 5)
      return 'Briefly describe the activities completed on site today (at least 5 characters).';
    if (Number(labourCount || 0) < 0) return 'Labour count cannot be negative.';
    return null;
  };

  const handleSaveDraft = () => {
    if (!projectId || !siteId) {
      setErrorMsg('Select a project and site before saving a draft.');
      return;
    }
    setErrorMsg(null);
    const payload = buildPayload('Draft');
    const draftItem: OfflineQueueItem = {
      localId,
      clientRequestId,
      report: payload,
      photos,
      syncState: 'Draft',
      attempts: 0,
      savedAt: new Date().toISOString(),
    };
    const quotaCheck = checkCanSaveQueueItem(draftItem, offlineQueue);
    if (!quotaCheck.ok) {
      setErrorMsg(quotaCheck.error);
      notify('error', quotaCheck.error || 'Offline storage limit reached.');
      return;
    }
    try {
      saveOfflineDraftOrQueue(draftItem);
      setDirty(false);
      notify('success', 'Draft saved locally on this device.');
      if (quotaCheck.warning) notify('info', quotaCheck.warning);
      navigate('drafts');
    } catch (err) {
      const msg =
        err instanceof OfflineStorageQuotaError
          ? err.message
          : 'Could not save draft to browser storage.';
      setErrorMsg(msg);
      notify('error', msg);
    }
  };

  const handleSubmit = async () => {
    const err = validateForSubmit();
    if (err) {
      setErrorMsg(err);
      return;
    }
    setErrorMsg(null);

    if (!isOnline) {
      const payload = buildPayload('Pending sync');
      const queuedItem: OfflineQueueItem = {
        localId,
        clientRequestId,
        report: payload,
        photos,
        syncState: 'Pending sync',
        attempts: 0,
        savedAt: new Date().toISOString(),
      };
      const quotaCheck = checkCanSaveQueueItem(queuedItem, offlineQueue);
      if (!quotaCheck.ok) {
        setErrorMsg(quotaCheck.error);
        notify('error', quotaCheck.error || 'Offline storage limit reached.');
        return;
      }
      try {
        saveOfflineDraftOrQueue(queuedItem);
        setDirty(false);
        notify('info', 'No connectivity. Report queued in Pending Synchronisation.');
        if (quotaCheck.warning) notify('info', quotaCheck.warning);
        navigate('pending-sync');
      } catch (err) {
        const msg =
          err instanceof OfflineStorageQuotaError
            ? err.message
            : 'Could not queue report in browser storage.';
        setErrorMsg(msg);
        notify('error', msg);
      }
      return;
    }

    setSubmitting(true);
    try {
      const payload = buildPayload('Submitted');
      const res = await submitFieldReport(payload, photos);
      if (existingDraft) removeFromOfflineQueue(existingDraft.localId);
      setDirty(false);
      notify(
        'success',
        res.duplicate
          ? 'This report was already submitted earlier (duplicate avoided).'
          : 'Field report submitted to Project Manager for review.'
      );
      navigate('review-queue');
    } catch (submitErr) {
      const payload = buildPayload('Pending sync');
      try {
        saveOfflineDraftOrQueue({
          localId,
          clientRequestId,
          report: payload,
          photos,
          syncState: 'Sync failed',
          attempts: 1,
          lastError: submitErr instanceof Error ? submitErr.message : 'Upload interrupted.',
          savedAt: new Date().toISOString(),
        });
        setDirty(false);
        notify('error', 'Upload failed. Saved safely in Pending Synchronisation for retry.');
        navigate('pending-sync');
      } catch (quotaErr) {
        const msg =
          quotaErr instanceof OfflineStorageQuotaError
            ? `Upload failed AND ${quotaErr.message}`
            : submitErr instanceof Error
            ? submitErr.message
            : 'Upload failed and could not be queued locally.';
        setErrorMsg(msg);
        notify('error', msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const stepLabels = ['Site & Weather', 'Progress & Crew', 'Issues & Safety', 'Photos & Submit'];
  const queuedCount = offlineQueue.filter(
    (item) => item.syncState !== 'Draft' && item.syncState !== 'Synced'
  ).length;

  return (
    <div className="max-w-3xl mx-auto space-y-5 pb-24 lg:pb-10">
      <PageHeader
        title="Daily Field Report"
        subtitle="Mobile-first site reporting with GPS tagging, evidence photos, and offline-ready sync."
        actions={
          <button
            type="button"
            onClick={() => toggleSimulatedOffline(!simulatedOffline)}
            className={`min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
              isOnline
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-amber-50 border-amber-300 text-amber-900'
            }`}
          >
            {isOnline ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
            {isOnline ? 'Online · Tap to Test Offline' : 'Offline Mode · Queuing Locally'}
          </button>
        }
      />

      <div
        className={`rounded-lg border px-3.5 py-3 flex items-start gap-3 ${
          isOnline
            ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
            : 'bg-amber-50 border-amber-300 text-amber-950'
        }`}
      >
        {isOnline ? <Wifi className="w-5 h-5 mt-0.5 shrink-0" /> : <WifiOff className="w-5 h-5 mt-0.5 shrink-0" />}
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold">
            {isOnline ? 'Connected · Live submission available' : 'Offline · This report will stay on this device'}
          </div>
          <div className="text-[11px] mt-0.5 opacity-80">
            {profile?.role ? `${profile.role} access · ` : ''}Photos, GPS and draft data remain available while completing the report.
          </div>
        </div>
        {queuedCount > 0 && (
          <button
            type="button"
            onClick={() => navigate('pending-sync')}
            className="min-h-[44px] shrink-0 px-3 text-xs font-semibold bg-white/80 border border-current/20 rounded-lg cursor-pointer"
          >
            {queuedCount} queued
          </button>
        )}
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {stepLabels.map((label, idx) => {
          const n = idx + 1;
          const active = step === n;
          const done = step > n;
          return (
            <button
              key={label}
              type="button"
              onClick={() => setStep(n)}
              className={`min-h-[44px] px-2 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                active
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : done
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-white border-slate-200 text-slate-600'
              }`}
            >
              <div className="text-[11px] font-mono tabular-nums flex items-center gap-1">
                {done ? <Check className="w-3 h-3" /> : null}
                <span>Step {n}</span>
              </div>
              <div className="text-xs font-medium truncate">{label}</div>
            </button>
          );
        })}
      </div>

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 text-red-800 rounded-lg px-4 py-3 text-sm font-medium">
          {errorMsg}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        {step === 1 && (
          <>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">Project *</label>
                <select
                  value={projectId}
                  onChange={(e) => {
                    setProjectId(e.target.value);
                    setDirty(true);
                  }}
                  className="w-full min-h-[44px] px-3 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  <option value="">Select project...</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">Site *</label>
                <select
                  value={siteId}
                  onChange={(e) => {
                    setSiteId(e.target.value);
                    setDirty(true);
                  }}
                  className="w-full min-h-[44px] px-3 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  <option value="">Select site...</option>
                  {projectSites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.lga})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">Report Date *</label>
                <input
                  type="date"
                  value={reportDate}
                  onChange={(e) => {
                    setReportDate(e.target.value);
                    setDirty(true);
                  }}
                  className="w-full min-h-[44px] px-3 text-sm bg-white border border-slate-300 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">GPS Location</label>
                <button
                  type="button"
                  onClick={captureGps}
                  disabled={capturingGps}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 text-sm font-medium bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  <Crosshair className="w-4 h-4 text-amber-700" />
                  <span>
                    {capturingGps
                      ? 'Capturing GPS...'
                      : gpsStatus === 'Permission denied' || gpsStatus === 'Signal unavailable'
                      ? 'Retry GPS'
                      : 'Capture GPS Coordinates'}
                  </span>
                </button>
                <div className="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
                  {gpsStatus}
                  {gpsLat !== undefined && gpsLng !== undefined && ` · ${gpsLat}, ${gpsLng}`}
                </div>
                {gpsHelp && (
                  <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                    {gpsHelp}
                  </div>
                )}
                <div className="mt-2 text-[11px] leading-snug text-slate-500">
                  Location is optional. It is stored with this report only and may be omitted if access is denied.
                </div>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-800 mb-2">Weather</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {WEATHER_OPTIONS.map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => {
                      setWeather(w);
                      setDirty(true);
                    }}
                    className={`min-h-[44px] px-3 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                      weather === w
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-800 mb-2">Site Conditions</label>
              <div className="flex flex-wrap gap-2">
                {SITE_CONDITIONS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      setSiteConditions(c);
                      setDirty(true);
                    }}
                    className={`min-h-[44px] px-3 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                      siteConditions === c
                        ? 'bg-amber-700 border-amber-700 text-white'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div>
              <label className="block text-sm font-medium text-slate-800 mb-1.5">
                Activities Completed Today *
              </label>
              <textarea
                rows={4}
                value={activitiesCompleted}
                onChange={(e) => {
                  setActivitiesCompleted(e.target.value);
                  setDirty(true);
                }}
                placeholder="Summarize work executed (e.g., poured 32m³ C30 concrete on Pier P12, laid 180m stone base...)"
                className="w-full p-3 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>

            {projectActivities.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium text-slate-800">
                    Update Linked Activity Progress (Optional)
                  </label>
                  <span className="text-xs text-slate-500">Sent as Pending Verification</span>
                </div>
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                  {projectActivities.map((act) => {
                    const val = progressUpdates[act.id] ?? act.actualProgress;
                    return (
                      <div key={act.id} className="p-3 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900">{act.name}</div>
                            <div className="text-xs text-slate-500">
                              {act.milestoneName} · Weight {act.weight}% · Current {act.actualProgress}%
                            </div>
                          </div>
                          <span className="text-sm font-mono font-semibold tabular-nums text-slate-900 shrink-0">
                            {val}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={val}
                          onChange={(e) => {
                            const num = Number(e.target.value);
                            setProgressUpdates((prev) => ({ ...prev, [act.id]: num }));
                            if (!linkedActivityId) setLinkedActivityId(act.id);
                            setDirty(true);
                          }}
                          className="w-full h-8 accent-amber-700 cursor-pointer"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">Total Labour On Site</label>
                <input
                  type="number"
                  min={0}
                  value={labourCount}
                  onChange={(e) => {
                    setLabourCount(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="e.g., 45"
                  className="w-full min-h-[44px] px-3 text-sm bg-white border border-slate-300 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">Labour Breakdown</label>
                <input
                  type="text"
                  value={labourBreakdown}
                  onChange={(e) => {
                    setLabourBreakdown(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="Masons, iron benders, operators..."
                  className="w-full min-h-[44px] px-3 text-sm bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">Equipment Used</label>
                <textarea
                  rows={2}
                  value={equipmentUsed}
                  onChange={(e) => {
                    setEquipmentUsed(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="Excavator, tipper trucks, concrete mixer..."
                  className="w-full p-3 text-sm bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-800 mb-1.5">Materials Delivered / Used</label>
                <textarea
                  rows={2}
                  value={materialsUsed}
                  onChange={(e) => {
                    setMaterialsUsed(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="Cement bags, rebar tonnage, asphalt..."
                  className="w-full p-3 text-sm bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <div>
              <label className="block text-sm font-medium text-slate-800 mb-1.5">Delays Encountered</label>
              <textarea
                rows={3}
                value={delays}
                onChange={(e) => {
                  setDelays(e.target.value);
                  setDirty(true);
                }}
                placeholder="Rain downtime, material delivery delay, access blockage (leave blank if none)"
                className="w-full p-3 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-800 mb-1.5">Site Issues &amp; Escalations</label>
              <textarea
                rows={3}
                value={issuesText}
                onChange={(e) => {
                  setIssuesText(e.target.value);
                  setDirty(true);
                }}
                placeholder="Describe any technical, utility, or resource issue requiring PM attention"
                className="w-full p-3 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-800 mb-1.5">Safety Observations</label>
              <textarea
                rows={3}
                value={safetyObservations}
                onChange={(e) => {
                  setSafetyObservations(e.target.value);
                  setDirty(true);
                }}
                placeholder="Toolbox talks, PPE compliance, near misses, or hazards observed"
                className="w-full p-3 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-800 mb-1.5">Additional Comments</label>
              <textarea
                rows={2}
                value={comments}
                onChange={(e) => {
                  setComments(e.target.value);
                  setDirty(true);
                }}
                placeholder="Next-day plan or notes for consultant / project manager"
                className="w-full p-3 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </>
        )}

        {step === 4 && (
          <div className="space-y-5">
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Attach Field Photographs</h3>
              <p className="text-xs text-slate-600">
                Each photograph is automatically tagged with the project, site, linked activity, capture date/time, uploader, and current GPS coordinates.
              </p>
              <p className="text-[11px] text-slate-500">
                Camera access is optional. Choose an existing image if live camera access is unavailable or you do not want to share location.
              </p>

              <div className="grid sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={photoTitle}
                  onChange={(e) => setPhotoTitle(e.target.value)}
                  placeholder="Photo caption (e.g., Pier P12 rebar inspection)"
                  className="min-h-[44px] px-3 text-sm bg-white border border-slate-300 rounded-lg"
                />
                <select
                  value={photoActivityId}
                  onChange={(e) => setPhotoActivityId(e.target.value)}
                  className="min-h-[44px] px-3 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  <option value="">General site activity</option>
                  {projectActivities.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-start gap-2.5 px-3 py-2.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={stampWatermark}
                  onChange={(e) => setStampWatermark(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-amber-700 cursor-pointer"
                />
                <span className="text-xs text-slate-800 leading-snug">
                  <span className="font-semibold">Stamp project, site, GPS &amp; timestamp on photo</span>
                  <span className="block text-[11px] text-slate-500 mt-0.5">
                    Burns tamper-evident site proof directly onto each attached image for consultant inspection &amp; claim records.
                  </span>
                </span>
              </label>

              <label className="min-h-[56px] w-full flex items-center justify-center gap-2 border-2 border-dashed border-slate-300 rounded-lg px-4 py-4 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
                <Camera className="w-5 h-5 text-amber-700" />
                <span>Take Photo or Choose Images (max 8)</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  multiple
                  onChange={handlePhotoUpload}
                  className="sr-only"
                />
              </label>

              {photos.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {photos.map((p) => (
                    <div key={p.id} className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
                      <img
                        src={p.dataUrl && !p.dataUrl.startsWith('idb://') ? p.dataUrl : undefined}
                        alt={p.title}
                        className="w-full h-28 object-cover bg-slate-200"
                      />
                      <div className="p-2 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-900 truncate">{p.title}</div>
                          <div className="text-[11px] text-slate-500 truncate">{p.activityName}</div>
                          <div className="text-[10px] font-mono text-slate-500">
                            {p.captureDate} {p.captureTime}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPhotos((prev) => prev.filter((x) => x.id !== p.id))}
                          aria-label="Remove photo"
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Summary Preview */}
            <div className="border-t border-slate-200 pt-4 space-y-2 text-xs text-slate-700">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900 text-sm">Submission Summary</span>
                <StatusTag label={isOnline ? 'Will Submit Live' : 'Pending sync'} />
              </div>
              <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1.5 pt-1">
                <div>
                  <span className="text-slate-500">Project:</span> {selectedProject?.name || 'Not selected'}
                </div>
                <div>
                  <span className="text-slate-500">Site:</span> {selectedSite?.name || 'Not selected'}
                </div>
                <div>
                  <span className="text-slate-500">Date &amp; Weather:</span> {reportDate} · {weather}
                </div>
                <div>
                  <span className="text-slate-500">Labour:</span> {labourCount || 0} workers
                </div>
                <div>
                  <span className="text-slate-500">GPS:</span> {gpsStatus}
                </div>
                <div>
                  <span className="text-slate-500">Photographs:</span> {photos.length} attached
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Action Bar */}
      <div className="fixed bottom-16 left-0 right-0 z-20 bg-white border-t border-slate-200 px-3 py-3 flex items-center gap-2 sm:static sm:border-0 sm:p-0 sm:justify-between">
        <div className="flex items-center gap-2 flex-1 sm:flex-none">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s - 1)}
              className="min-h-[44px] flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 text-sm font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              Back
            </button>
          ) : (
            <button
              type="button"
              onClick={() => (dirty ? setShowLeaveConfirm(true) : navigate('dashboard'))}
              className="min-h-[44px] flex-1 sm:flex-none inline-flex items-center justify-center px-4 text-sm font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            onClick={handleSaveDraft}
            className="min-h-[44px] flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 text-sm font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            Save Draft
          </button>
        </div>

        <div className="flex items-center gap-2 flex-1 sm:flex-none">
          {step < 4 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 text-sm font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              Next Step
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting}
              className="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 text-sm font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800 disabled:opacity-60 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {submitting
                ? 'Submitting...'
                : isOnline
                ? 'Submit Report'
                : 'Queue for Sync'}
            </button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={showLeaveConfirm}
        title="Unsaved Changes"
        message="You have unsaved changes in this daily field report. Discard them and leave?"
        confirmLabel="Discard Changes"
        destructive
        onCancel={() => setShowLeaveConfirm(false)}
        onConfirm={() => {
          setDirty(false);
          setShowLeaveConfirm(false);
          navigate('dashboard');
        }}
      />
    </div>
  );
}
