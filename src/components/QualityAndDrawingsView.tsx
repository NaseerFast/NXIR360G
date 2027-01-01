import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Download,
  MapPin,
  Plus,
  Printer,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useTenant } from '../context/TenantContext';
import { exportToCsv } from '../utils/calculations';
import { compressImageFile } from '../utils/imageUtils';
import {
  loadEnterpriseRegisters,
  saveEnterpriseRegisters,
  type PlanPin,
  type PlanPinType,
  type RfiPriority,
  type RfiRecord,
  type RfiStatus,
  type SnagRecord,
  type SnagSeverity,
  type SnagStatus,
  type SubmittalRecord,
  type SubmittalStatus,
} from '../services/enterpriseRegistersStore';

type QualityTab = 'rfis' | 'submittals' | 'snags' | 'plans';

const PIN_STYLES: Record<PlanPinType, { bg: string; ring: string }> = {
  RFI: { bg: 'bg-sky-700', ring: 'ring-sky-300' },
  Snag: { bg: 'bg-amber-600', ring: 'ring-amber-300' },
  Inspection: { bg: 'bg-emerald-700', ring: 'ring-emerald-300' },
  Safety: { bg: 'bg-red-600', ring: 'ring-red-300' },
};

export function QualityAndDrawingsView() {
  const { projects, profile, notify } = useApp();
  const { activeTenantId } = useTenant();

  const [tab, setTab] = useState<QualityTab>('rfis');
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id || 'all');
  const [bundle, setBundle] = useState(() =>
    loadEnterpriseRegisters(activeTenantId, projects[0]?.id || 'proj-1')
  );

  // RFI Form State
  const [showRfiForm, setShowRfiForm] = useState(false);
  const [rfiSubject, setRfiSubject] = useState('');
  const [rfiDiscipline, setRfiDiscipline] = useState<RfiRecord['discipline']>('Structural');
  const [rfiQuestion, setRfiQuestion] = useState('');
  const [rfiBall, setRfiBall] = useState('Lead Consultant');
  const [rfiPriority, setRfiPriority] = useState<RfiPriority>('High');
  const [rfiDue, setRfiDue] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 5);
    return d.toISOString().slice(0, 10);
  });
  const [rfiCostImpact, setRfiCostImpact] = useState(false);
  const [rfiScheduleImpact, setRfiScheduleImpact] = useState(false);

  // Submittal Form State
  const [showSubForm, setShowSubForm] = useState(false);
  const [subTitle, setSubTitle] = useState('');
  const [subSpec, setSubSpec] = useState('03 30 00');
  const [subRev, setSubRev] = useState('Rev A');
  const [subReviewer, setSubReviewer] = useState('QA/QC Inspector');
  const [subDue, setSubDue] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().slice(0, 10);
  });

  // Snag Form State
  const [showSnagForm, setShowSnagForm] = useState(false);
  const [snagLoc, setSnagLoc] = useState('');
  const [snagDesc, setSnagDesc] = useState('');
  const [snagSev, setSnagSev] = useState<SnagSeverity>('Major');
  const [snagContractor, setSnagContractor] = useState('Main Civil Contractor');
  const [snagDue, setSnagDue] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 5);
    return d.toISOString().slice(0, 10);
  });
  const [snagPhoto, setSnagPhoto] = useState<string | undefined>(undefined);
  const snagFileRef = useRef<HTMLInputElement | null>(null);

  // Plan Pin & Markup State
  const [zoom, setZoom] = useState<number>(100);
  const [pinModeType, setPinModeType] = useState<PlanPinType>('Snag');
  const [placingPin, setPlacingPin] = useState(false);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const sheetFileRef = useRef<HTMLInputElement | null>(null);

  const persist = (next: typeof bundle) => {
    setBundle(next);
    saveEnterpriseRegisters(activeTenantId, next);
  };

  const targetProjectId =
    selectedProjectId !== 'all' ? selectedProjectId : projects[0]?.id || 'proj-1';

  const rfis = useMemo(
    () =>
      selectedProjectId === 'all'
        ? bundle.rfis
        : bundle.rfis.filter((r) => r.projectId === selectedProjectId),
    [bundle.rfis, selectedProjectId]
  );

  const submittals = useMemo(
    () =>
      selectedProjectId === 'all'
        ? bundle.submittals
        : bundle.submittals.filter((s) => s.projectId === selectedProjectId),
    [bundle.submittals, selectedProjectId]
  );

  const snags = useMemo(
    () =>
      selectedProjectId === 'all'
        ? bundle.snags
        : bundle.snags.filter((s) => s.projectId === selectedProjectId),
    [bundle.snags, selectedProjectId]
  );

  const activeSheet = bundle.planSheets[0];
  const selectedPin = activeSheet?.pins.find((p) => p.id === selectedPinId) || null;

  const isPastDue = (dateStr: string, closed: boolean) => {
    if (closed || !dateStr) return false;
    return dateStr < new Date().toISOString().slice(0, 10);
  };

  // --- RFI Handlers ---
  const handleAddRfi = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rfiSubject.trim() || !rfiQuestion.trim()) {
      notify('error', 'Enter a subject and question for the RFI.');
      return;
    }
    const nextNum = `RFI-${String(bundle.rfis.length + 1).padStart(3, '0')}`;
    const now = new Date().toISOString();
    const record: RfiRecord = {
      id: `rfi-${Date.now()}`,
      tenantId: activeTenantId,
      projectId: targetProjectId,
      number: nextNum,
      subject: rfiSubject.trim(),
      discipline: rfiDiscipline,
      question: rfiQuestion.trim(),
      ballInCourt: rfiBall.trim() || 'Lead Consultant',
      priority: rfiPriority,
      costImpact: rfiCostImpact,
      scheduleImpact: rfiScheduleImpact,
      dueDate: rfiDue,
      status: 'Open',
      createdBy: profile?.name || 'Site Engineer',
      createdAt: now.slice(0, 10),
      updatedAt: now,
    };
    persist({ ...bundle, rfis: [record, ...bundle.rfis] });
    setRfiSubject('');
    setRfiQuestion('');
    setShowRfiForm(false);
    notify('success', `Logged ${record.number}.`);
  };

  const updateRfiStatus = (id: string, status: RfiStatus) => {
    persist({
      ...bundle,
      rfis: bundle.rfis.map((r) =>
        r.id === id ? { ...r, status, updatedAt: new Date().toISOString() } : r
      ),
    });
  };

  // --- Submittal Handlers ---
  const handleAddSubmittal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subTitle.trim()) {
      notify('error', 'Enter a submittal title.');
      return;
    }
    const nextNum = `SUB-${String(bundle.submittals.length + 1).padStart(3, '0')}`;
    const now = new Date().toISOString();
    const record: SubmittalRecord = {
      id: `sub-${Date.now()}`,
      tenantId: activeTenantId,
      projectId: targetProjectId,
      number: nextNum,
      title: subTitle.trim(),
      specSection: subSpec.trim() || '01 00 00',
      revision: subRev.trim() || 'Rev A',
      submittedBy: profile?.name || 'Main Contractor',
      reviewer: subReviewer.trim() || 'QA/QC Inspector',
      dueDate: subDue,
      status: 'Pending',
      createdAt: now.slice(0, 10),
      updatedAt: now,
    };
    persist({ ...bundle, submittals: [record, ...bundle.submittals] });
    setSubTitle('');
    setShowSubForm(false);
    notify('success', `Created ${record.number}.`);
  };

  const updateSubmittalStatus = (id: string, status: SubmittalStatus) => {
    persist({
      ...bundle,
      submittals: bundle.submittals.map((s) =>
        s.id === id ? { ...s, status, updatedAt: new Date().toISOString() } : s
      ),
    });
  };

  // --- Snag Handlers ---
  const handleSnagPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 900, 0.72);
      setSnagPhoto(compressed);
      notify('success', 'Photo compressed and attached.');
    } catch {
      notify('error', 'Could not compress image.');
    }
  };

  const handleAddSnag = (e: React.FormEvent) => {
    e.preventDefault();
    if (!snagLoc.trim() || !snagDesc.trim()) {
      notify('error', 'Enter a zone/location and defect description.');
      return;
    }
    const nextNum = `SNG-${String(bundle.snags.length + 1).padStart(3, '0')}`;
    const now = new Date().toISOString();
    const record: SnagRecord = {
      id: `sng-${Date.now()}`,
      tenantId: activeTenantId,
      projectId: targetProjectId,
      number: nextNum,
      location: snagLoc.trim(),
      description: snagDesc.trim(),
      severity: snagSev,
      contractor: snagContractor.trim() || 'Contractor',
      dueDate: snagDue,
      status: 'Open',
      photoDataUrl: snagPhoto,
      createdAt: now.slice(0, 10),
      updatedAt: now,
    };
    persist({ ...bundle, snags: [record, ...bundle.snags] });
    setSnagLoc('');
    setSnagDesc('');
    setSnagPhoto(undefined);
    setShowSnagForm(false);
    notify('success', `Logged ${record.number}.`);
  };

  const updateSnagStatus = (id: string, status: SnagStatus) => {
    persist({
      ...bundle,
      snags: bundle.snags.map((s) =>
        s.id === id ? { ...s, status, updatedAt: new Date().toISOString() } : s
      ),
    });
  };

  // --- Plan Sheet Handlers ---
  const handleUploadSheet = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeSheet) return;
    try {
      const dataUrl = await compressImageFile(file, 1400, 0.8);
      const updated = {
        ...activeSheet,
        title: file.name.replace(/\.[^.]+$/, ''),
        imageDataUrl: dataUrl,
        updatedAt: new Date().toISOString(),
      };
      persist({ ...bundle, planSheets: [updated, ...bundle.planSheets.slice(1)] });
      notify('success', 'Uploaded custom plan sheet for pin markups.');
    } catch {
      notify('error', 'Upload a PNG, JPG, or WebP drawing image.');
    }
  };

  const handlePlanClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!placingPin || !activeSheet) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Number((((e.clientX - rect.left) / rect.width) * 100).toFixed(2));
    const yPct = Number((((e.clientY - rect.top) / rect.height) * 100).toFixed(2));
    const nextIdx = activeSheet.pins.length + 1;
    const newPin: PlanPin = {
      id: `pin-${Date.now()}`,
      type: pinModeType,
      label: `${pinModeType.slice(0, 3).toUpperCase()}-${String(nextIdx).padStart(2, '0')}`,
      note: `Flagged on ${activeSheet.code} (${pinModeType}) — add field instructions here.`,
      status: 'Open',
      xPct: Math.max(2, Math.min(98, xPct)),
      yPct: Math.max(2, Math.min(98, yPct)),
      createdAt: new Date().toISOString(),
    };
    const updatedSheet = {
      ...activeSheet,
      pins: [...activeSheet.pins, newPin],
      updatedAt: new Date().toISOString(),
    };
    persist({ ...bundle, planSheets: [updatedSheet, ...bundle.planSheets.slice(1)] });
    setSelectedPinId(newPin.id);
    setPlacingPin(false);
    notify('success', `Dropped ${newPin.label} on plan sheet.`);
  };

  const updateSelectedPin = (patch: Partial<PlanPin>) => {
    if (!activeSheet || !selectedPinId) return;
    const updatedSheet = {
      ...activeSheet,
      pins: activeSheet.pins.map((p) => (p.id === selectedPinId ? { ...p, ...patch } : p)),
      updatedAt: new Date().toISOString(),
    };
    persist({ ...bundle, planSheets: [updatedSheet, ...bundle.planSheets.slice(1)] });
  };

  const deleteSelectedPin = () => {
    if (!activeSheet || !selectedPinId) return;
    const updatedSheet = {
      ...activeSheet,
      pins: activeSheet.pins.filter((p) => p.id !== selectedPinId),
      updatedAt: new Date().toISOString(),
    };
    persist({ ...bundle, planSheets: [updatedSheet, ...bundle.planSheets.slice(1)] });
    setSelectedPinId(null);
  };

  const exportCurrentCsv = () => {
    if (tab === 'rfis') {
      exportToCsv(
        'ng3gridx-rfis.csv',
        ['Number', 'Subject', 'Discipline', 'BallInCourt', 'Priority', 'DueDate', 'Status', 'Question', 'Response'],
        rfis.map((r) => [
          r.number,
          r.subject,
          r.discipline,
          r.ballInCourt,
          r.priority,
          r.dueDate,
          r.status,
          r.question,
          r.response || '',
        ])
      );
    } else if (tab === 'submittals') {
      exportToCsv(
        'ng3gridx-submittals.csv',
        ['Number', 'Title', 'SpecSection', 'Revision', 'SubmittedBy', 'Reviewer', 'DueDate', 'Status', 'Remarks'],
        submittals.map((s) => [
          s.number,
          s.title,
          s.specSection,
          s.revision,
          s.submittedBy,
          s.reviewer,
          s.dueDate,
          s.status,
          s.remarks || '',
        ])
      );
    } else if (tab === 'snags') {
      exportToCsv(
        'ng3gridx-snag-list.csv',
        ['Number', 'Location', 'Description', 'Severity', 'Contractor', 'DueDate', 'Status'],
        snags.map((s) => [
          s.number,
          s.location,
          s.description,
          s.severity,
          s.contractor,
          s.dueDate,
          s.status,
        ])
      );
    }
    notify('success', 'Exported register CSV.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-950 tracking-tight">
            RFIs, Submittals, Snags &amp; Plans
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Formal request-for-information logs, material approvals, closeout snag lists, and interactive blueprint pins.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Filter by project"
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            className="h-9 px-3 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
          >
            <option value="all">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>
          {tab !== 'plans' && (
            <button
              type="button"
              onClick={exportCurrentCsv}
              className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-semibold bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          )}
        </div>
      </div>

      {/* Underline Tab Bar */}
      <div
        role="tablist"
        aria-label="Quality and drawing logs"
        className="flex items-center gap-6 border-b border-slate-200 overflow-x-auto"
      >
        {(
          [
            { id: 'rfis', label: `RFIs (${rfis.length})` },
            { id: 'submittals', label: `Submittals (${submittals.length})` },
            { id: 'snags', label: `Snagging / Punch List (${snags.length})` },
            { id: 'plans', label: `Plan Pins (${activeSheet?.pins.length || 0})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`pb-3 -mb-px text-sm font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
              tab === t.id
                ? 'border-slate-950 text-slate-950'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* --- TAB 1: RFIs --- */}
      {tab === 'rfis' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowRfiForm((v) => !v)}
              className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold bg-slate-950 hover:bg-slate-800 text-white rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Log RFI
            </button>
          </div>

          {showRfiForm && (
            <form
              onSubmit={handleAddRfi}
              className="bg-white border border-slate-300 rounded-xl p-5 grid sm:grid-cols-4 gap-3"
            >
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Subject</label>
                <input
                  required
                  value={rfiSubject}
                  onChange={(e) => setRfiSubject(e.target.value)}
                  placeholder="Clarification on pile cap reinforcement"
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Discipline</label>
                <select
                  value={rfiDiscipline}
                  onChange={(e) => setRfiDiscipline(e.target.value as RfiRecord['discipline'])}
                  className="w-full h-9 px-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {['Structural', 'Architectural', 'Civil / Roads', 'MEP', 'Geotechnical', 'Commercial'].map(
                    (d) => (
                      <option key={d} value={d}>{d}</option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Due Date</label>
                <input
                  type="date"
                  value={rfiDue}
                  onChange={(e) => setRfiDue(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Question / Clarification</label>
                <textarea
                  rows={2}
                  required
                  value={rfiQuestion}
                  onChange={(e) => setRfiQuestion(e.target.value)}
                  placeholder="Reference drawing number and describe the discrepancy..."
                  className="w-full p-2.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Ball in Court</label>
                <input
                  value={rfiBall}
                  onChange={(e) => setRfiBall(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Priority</label>
                <select
                  value={rfiPriority}
                  onChange={(e) => setRfiPriority(e.target.value as RfiPriority)}
                  className="w-full h-9 px-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Normal">Normal</option>
                </select>
              </div>
              <div className="flex items-center gap-4 pt-4 text-xs text-slate-700">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={rfiCostImpact} onChange={(e) => setRfiCostImpact(e.target.checked)} />
                  Cost impact
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={rfiScheduleImpact} onChange={(e) => setRfiScheduleImpact(e.target.checked)} />
                  Schedule
                </label>
              </div>
              <div className="flex items-end justify-end gap-2">
                <button type="button" onClick={() => setShowRfiForm(false)} className="h-9 px-3 text-xs border border-slate-300 rounded-lg cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="h-9 px-4 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg cursor-pointer">
                  Submit RFI
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[760px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-600 text-left">
                  <th className="py-3 px-3 w-24">Ref</th>
                  <th className="py-3 px-3">Subject &amp; Question</th>
                  <th className="py-3 px-3 w-28">Discipline</th>
                  <th className="py-3 px-3 w-32">Ball in Court</th>
                  <th className="py-3 px-3 w-28">Due</th>
                  <th className="py-3 px-3 w-32">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rfis.map((r) => {
                  const overdue = isPastDue(r.dueDate, r.status === 'Answered' || r.status === 'Closed');
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70 align-top">
                      <td className="py-3 px-3 font-mono font-bold text-slate-900">{r.number}</td>
                      <td className="py-3 px-3 space-y-1">
                        <div className="font-semibold text-slate-900">
                          {r.subject}
                          {(r.costImpact || r.scheduleImpact) && (
                            <span className="ml-2 text-[10px] font-semibold text-amber-800">
                              {[r.costImpact && 'Cost', r.scheduleImpact && 'Schedule'].filter(Boolean).join(' · ')}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 leading-snug">{r.question}</p>
                        {r.response && (
                          <p className="text-[11px] text-emerald-800 bg-emerald-50/70 border border-emerald-200/70 rounded px-2 py-1">
                            <strong>Response:</strong> {r.response}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-700">{r.discipline}</td>
                      <td className="py-3 px-3 text-slate-700">{r.ballInCourt}</td>
                      <td className={`py-3 px-3 font-mono tabular-nums ${overdue ? 'text-red-700 font-semibold' : 'text-slate-600'}`}>
                        {r.dueDate}
                        {overdue && <div className="text-[10px] font-sans">Overdue</div>}
                      </td>
                      <td className="py-3 px-3">
                        <select
                          aria-label={`Status for ${r.number}`}
                          value={r.status}
                          onChange={(e) => updateRfiStatus(r.id, e.target.value as RfiStatus)}
                          className="h-7 px-2 text-xs font-semibold border border-slate-300 rounded bg-white"
                        >
                          {(['Open', 'In Review', 'Answered', 'Closed'] as RfiStatus[]).map((st) => (
                            <option key={st} value={st}>{st}</option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* --- TAB 2: Submittals --- */}
      {tab === 'submittals' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowSubForm((v) => !v)}
              className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold bg-slate-950 hover:bg-slate-800 text-white rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Submittal
            </button>
          </div>

          {showSubForm && (
            <form
              onSubmit={handleAddSubmittal}
              className="bg-white border border-slate-300 rounded-xl p-5 grid sm:grid-cols-5 gap-3"
            >
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Material / Drawing Title</label>
                <input
                  required
                  value={subTitle}
                  onChange={(e) => setSubTitle(e.target.value)}
                  placeholder="Shop drawing — Roof Truss Section A"
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Spec Section</label>
                <input
                  value={subSpec}
                  onChange={(e) => setSubSpec(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Revision</label>
                <input
                  value={subRev}
                  onChange={(e) => setSubRev(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Due Date</label>
                <input
                  type="date"
                  value={subDue}
                  onChange={(e) => setSubDue(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Assigned Reviewer</label>
                <input
                  value={subReviewer}
                  onChange={(e) => setSubReviewer(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2 flex items-end justify-end gap-2">
                <button type="button" onClick={() => setShowSubForm(false)} className="h-9 px-3 text-xs border border-slate-300 rounded-lg cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="h-9 px-4 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg cursor-pointer">
                  Save Submittal
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[740px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wide text-slate-600 text-left">
                  <th className="py-3 px-3 w-24">Ref</th>
                  <th className="py-3 px-3">Title &amp; Remarks</th>
                  <th className="py-3 px-3 w-24">Spec</th>
                  <th className="py-3 px-3 w-16">Rev</th>
                  <th className="py-3 px-3 w-32">Reviewer</th>
                  <th className="py-3 px-3 w-40">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {submittals.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-3 font-mono font-bold text-slate-900">{s.number}</td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-900">{s.title}</div>
                      {s.remarks && <div className="text-[11px] text-slate-500 mt-0.5">{s.remarks}</div>}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-600">{s.specSection}</td>
                    <td className="py-3 px-3 font-mono text-slate-700">{s.revision}</td>
                    <td className="py-3 px-3 text-slate-700">{s.reviewer}</td>
                    <td className="py-3 px-3">
                      <select
                        aria-label={`Status for ${s.number}`}
                        value={s.status}
                        onChange={(e) => updateSubmittalStatus(s.id, e.target.value as SubmittalStatus)}
                        className="h-7 px-2 text-xs font-semibold border border-slate-300 rounded bg-white w-full"
                      >
                        {(
                          [
                            'Pending',
                            'Under Review',
                            'Approved',
                            'Approved as Noted',
                            'Revise & Resubmit',
                            'Rejected',
                          ] as SubmittalStatus[]
                        ).map((st) => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* --- TAB 3: Snagging / Punch List --- */}
      {tab === 'snags' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowSnagForm((v) => !v)}
              className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold bg-slate-950 hover:bg-slate-800 text-white rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Log Snag
            </button>
          </div>

          {showSnagForm && (
            <form
              onSubmit={handleAddSnag}
              className="bg-white border border-slate-300 rounded-xl p-5 grid sm:grid-cols-4 gap-3"
            >
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Zone / Location</label>
                <input
                  required
                  value={snagLoc}
                  onChange={(e) => setSnagLoc(e.target.value)}
                  placeholder="Block B, First Floor Corridor"
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Severity</label>
                <select
                  value={snagSev}
                  onChange={(e) => setSnagSev(e.target.value as SnagSeverity)}
                  className="w-full h-9 px-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Critical">Critical</option>
                  <option value="Major">Major</option>
                  <option value="Minor">Minor</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Target Close Date</label>
                <input
                  type="date"
                  value={snagDue}
                  onChange={(e) => setSnagDue(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Defect Description</label>
                <textarea
                  rows={2}
                  required
                  value={snagDesc}
                  onChange={(e) => setSnagDesc(e.target.value)}
                  placeholder="Describe the defect and required rectification..."
                  className="w-full p-2.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Responsible Contractor</label>
                <input
                  value={snagContractor}
                  onChange={(e) => setSnagContractor(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex items-end gap-2">
                <input
                  ref={snagFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleSnagPhoto(e)}
                />
                <button
                  type="button"
                  onClick={() => snagFileRef.current?.click()}
                  className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-lg cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {snagPhoto ? 'Photo Ready' : 'Attach Photo'}
                </button>
              </div>
              <div className="flex items-end justify-end gap-2">
                <button type="button" onClick={() => setShowSnagForm(false)} className="h-9 px-3 text-xs border border-slate-300 rounded-lg cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="h-9 px-4 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg cursor-pointer">
                  Save Snag
                </button>
              </div>
            </form>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            {snags.map((s) => {
              const overdue = isPastDue(s.dueDate, s.status === 'Closed');
              return (
                <div
                  key={s.id}
                  className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-xs font-mono font-bold text-slate-900">
                        {s.number}{' '}
                        <span
                          className={`ml-1.5 font-sans font-semibold ${
                            s.severity === 'Critical'
                              ? 'text-red-700'
                              : s.severity === 'Major'
                              ? 'text-amber-700'
                              : 'text-slate-500'
                          }`}
                        >
                          · {s.severity}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-slate-900 mt-0.5">{s.location}</div>
                    </div>
                    <select
                      aria-label={`Status for ${s.number}`}
                      value={s.status}
                      onChange={(e) => updateSnagStatus(s.id, e.target.value as SnagStatus)}
                      className="h-7 px-2 text-[11px] font-semibold border border-slate-300 rounded bg-white"
                    >
                      {(['Open', 'In Progress', 'Ready for Re-Inspection', 'Closed'] as SnagStatus[]).map(
                        (st) => (
                          <option key={st} value={st}>{st}</option>
                        )
                      )}
                    </select>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">{s.description}</p>

                  {s.photoDataUrl && (
                    <img
                      src={s.photoDataUrl}
                      alt={`Snag evidence for ${s.number}`}
                      className="w-full h-36 object-cover rounded-lg border border-slate-200"
                    />
                  )}

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                    <span>{s.contractor}</span>
                    <span className={`font-mono tabular-nums ${overdue ? 'text-red-700 font-semibold' : ''}`}>
                      Due {s.dueDate}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* --- TAB 4: Plan Pins & Markup --- */}
      {tab === 'plans' && activeSheet && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPlacingPin((v) => !v)}
                className={`h-8 inline-flex items-center gap-1.5 px-3 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
                  placingPin
                    ? 'bg-amber-600 text-white'
                    : 'bg-slate-950 hover:bg-slate-800 text-white'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                {placingPin ? 'Click sheet to drop pin...' : 'Drop Pin'}
              </button>

              <select
                aria-label="Pin category"
                value={pinModeType}
                onChange={(e) => setPinModeType(e.target.value as PlanPinType)}
                className="h-8 px-2.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white"
              >
                <option value="Snag">Snag Pin</option>
                <option value="RFI">RFI Pin</option>
                <option value="Inspection">Inspection Pin</option>
                <option value="Safety">Safety Pin</option>
              </select>

              <input
                ref={sheetFileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => void handleUploadSheet(e)}
              />
              <button
                type="button"
                onClick={() => sheetFileRef.current?.click()}
                className="h-8 inline-flex items-center gap-1.5 px-3 text-xs font-semibold bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 rounded-lg cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload Drawing
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(75, z - 25))}
                className="w-8 h-8 flex items-center justify-center border border-slate-300 rounded-lg bg-white hover:bg-slate-50 cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-xs font-mono font-semibold tabular-nums w-12 text-center">
                {zoom}%
              </span>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(200, z + 25))}
                className="w-8 h-8 flex items-center justify-center border border-slate-300 rounded-lg bg-white hover:bg-slate-50 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="h-8 inline-flex items-center gap-1 px-2.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white hover:bg-slate-50 cursor-pointer ml-1 no-print"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-4 items-start">
            {/* Blueprint Canvas */}
            <div className="lg:col-span-8 bg-slate-100 border border-slate-200 rounded-xl overflow-auto max-h-[600px] p-4">
              <div
                onClick={handlePlanClick}
                className={`relative mx-auto bg-white border border-slate-300 shadow-xs ${
                  placingPin ? 'cursor-crosshair' : 'cursor-default'
                }`}
                style={{ width: `${zoom}%`, minWidth: '520px' }}
              >
                <img
                  src={activeSheet.imageDataUrl}
                  alt={activeSheet.title}
                  className="w-full h-auto block select-none pointer-events-none"
                />
                {activeSheet.pins.map((pin) => {
                  const style = PIN_STYLES[pin.type];
                  const active = pin.id === selectedPinId;
                  return (
                    <button
                      key={pin.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedPinId(pin.id);
                      }}
                      title={`${pin.label} — ${pin.note}`}
                      style={{ left: `${pin.xPct}%`, top: `${pin.yPct}%` }}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 h-6 px-2 rounded-full text-[10px] font-mono font-bold text-white shadow-md cursor-pointer transition-transform ${style.bg} ${
                        active ? `ring-4 ${style.ring} scale-110 z-20` : 'hover:scale-105 z-10'
                      }`}
                    >
                      {pin.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Pin Inspector Sidebar */}
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-slate-900">
                    {activeSheet.code} · {activeSheet.revision}
                  </div>
                  <div className="text-[11px] text-slate-500">{activeSheet.title}</div>
                </div>
                <span className="text-[11px] font-mono text-slate-600">
                  {activeSheet.pins.length} pins
                </span>
              </div>

              {selectedPin ? (
                <div className="p-4 space-y-3 border-b border-slate-200 bg-amber-50/30">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-bold text-slate-900">
                      {selectedPin.label} ({selectedPin.type})
                    </span>
                    <button
                      type="button"
                      onClick={deleteSelectedPin}
                      aria-label="Remove pin"
                      className="text-slate-400 hover:text-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={selectedPin.note}
                    onChange={(e) => updateSelectedPin({ note: e.target.value })}
                    className="w-full p-2 text-xs bg-white border border-slate-300 rounded-lg"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <select
                      value={selectedPin.status}
                      onChange={(e) =>
                        updateSelectedPin({ status: e.target.value as PlanPin['status'] })
                      }
                      className="h-8 px-2 text-xs font-semibold border border-slate-300 rounded bg-white"
                    >
                      <option value="Open">Open</option>
                      <option value="In Review">In Review</option>
                      <option value="Closed">Closed</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => updateSelectedPin({ status: 'Closed' })}
                      className="h-8 inline-flex items-center gap-1 px-2.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Close
                    </button>
                  </div>
                </div>
              ) : (
                <div className="px-4 py-3 text-xs text-slate-500 border-b border-slate-100">
                  Select a pin on the plan or click &ldquo;Drop Pin&rdquo; to mark a location.
                </div>
              )}

              <div className="divide-y divide-slate-100 max-h-[300px] overflow-y-auto">
                {activeSheet.pins.map((pin) => (
                  <button
                    key={pin.id}
                    type="button"
                    onClick={() => setSelectedPinId(pin.id)}
                    className={`w-full text-left px-4 py-2.5 hover:bg-slate-50 cursor-pointer flex items-start justify-between gap-2 ${
                      pin.id === selectedPinId ? 'bg-slate-50' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-mono font-bold text-slate-900">
                        {pin.label}{' '}
                        <span className="font-sans font-normal text-slate-500">· {pin.type}</span>
                      </div>
                      <div className="text-[11px] text-slate-600 truncate mt-0.5">{pin.note}</div>
                    </div>
                    <span className="text-[10px] font-semibold text-slate-500 shrink-0">
                      {pin.status}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
