import React, { useEffect, useMemo, useState } from 'react';
import { CalendarRange, Edit3, Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Activity, ActivityVerificationStatus } from '../types';
import { EmptyState, KpiCard, Modal, PageHeader, StatusTag } from './ui/Primitives';

function parseDayMs(dateStr?: string): number | null {
  if (!dateStr) return null;
  const ms = Date.parse(dateStr.slice(0, 10));
  return Number.isFinite(ms) ? ms : null;
}

export function ProjectGanttView() {
  const {
    projects,
    activities,
    selectedProjectId: contextProjectId,
    activeRole,
    canManageProjects,
    updateActivity,
    navigate,
  } = useApp();

  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    contextProjectId && projects.some((p) => p.id === contextProjectId)
      ? contextProjectId
      : projects[0]?.id || ''
  );
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [horizonFilter, setHorizonFilter] = useState<'ALL' | 'NEXT_30' | 'QUARTER'>('ALL');
  const [editingActivity, setEditingActivity] = useState<Activity | null>(null);
  const [editActual, setEditActual] = useState('0');
  const [editPlanned, setEditPlanned] = useState('0');
  const [editStart, setEditStart] = useState('');
  const [editFinish, setEditFinish] = useState('');
  const [editStatus, setEditStatus] = useState<ActivityVerificationStatus>('Pending Verification');
  const [saving, setSaving] = useState(false);

  const canUpdateSchedule =
    canManageProjects ||
    activeRole === 'Consultant' ||
    activeRole === 'Site Engineer';

  useEffect(() => {
    if (!projects.length) return;
    if (contextProjectId && projects.some((p) => p.id === contextProjectId)) {
      setSelectedProjectId(contextProjectId);
      return;
    }
    if (!selectedProjectId || !projects.some((p) => p.id === selectedProjectId)) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projects, contextProjectId, selectedProjectId]);

  const currentProject = projects.find((p) => p.id === selectedProjectId) || projects[0];
  const activeProjectId = currentProject?.id || '';

  const projectActivities = useMemo(
    () =>
      activities
        .filter((a) => a.projectId === activeProjectId)
        .sort((a, b) => (a.plannedStart || '').localeCompare(b.plannedStart || '')),
    [activities, activeProjectId]
  );

  const filteredActivities = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const next30End = todayStart + 30 * 86400000;
    const qMonth = Math.floor(now.getMonth() / 3) * 3;
    const quarterStart = new Date(now.getFullYear(), qMonth, 1).getTime();
    const quarterEnd = new Date(now.getFullYear(), qMonth + 3, 0, 23, 59, 59).getTime();

    return projectActivities.filter((a) => {
      const actual = Math.max(0, Math.min(100, a.actualProgress));
      const planned = Math.max(0, Math.min(100, a.plannedProgress));
      const isBehind = actual < planned - 5;
      if (statusFilter === 'LAGGING' && !isBehind) return false;
      if (statusFilter === 'ON_TRACK' && isBehind) return false;
      if (
        (statusFilter === 'Verified' ||
          statusFilter === 'Pending Verification' ||
          statusFilter === 'Unverified') &&
        a.verificationStatus !== statusFilter
      ) {
        return false;
      }

      if (horizonFilter !== 'ALL') {
        const sMs = parseDayMs(a.plannedStart);
        const fMs = parseDayMs(a.plannedFinish) ?? sMs;
        const winStart = horizonFilter === 'NEXT_30' ? todayStart : quarterStart;
        const winEnd = horizonFilter === 'NEXT_30' ? next30End : quarterEnd;
        if (sMs !== null && fMs !== null) {
          if (fMs < winStart || sMs > winEnd) return false;
        }
      }

      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.milestoneName.toLowerCase().includes(q)
      );
    });
  }, [projectActivities, search, statusFilter, horizonFilter]);

  const timelineRange = useMemo(() => {
    const timestamps: number[] = [];
    const projStart = parseDayMs(currentProject?.startDate);
    const projEnd = parseDayMs(currentProject?.plannedCompletionDate);
    if (projStart) timestamps.push(projStart);
    if (projEnd) timestamps.push(projEnd);
    for (const a of projectActivities) {
      const s = parseDayMs(a.plannedStart);
      const f = parseDayMs(a.plannedFinish);
      if (s) timestamps.push(s);
      if (f) timestamps.push(f);
    }
    if (timestamps.length < 2) return null;
    const min = Math.min(...timestamps);
    const max = Math.max(...timestamps);
    const span = Math.max(1, max - min);
    const nowMs = Date.now();
    const todayPct =
      nowMs >= min && nowMs <= max ? ((nowMs - min) / span) * 100 : null;
    return { min, max, span, todayPct };
  }, [currentProject, projectActivities]);

  const handleOpenEdit = (act: Activity) => {
    setEditingActivity(act);
    setEditActual(String(act.actualProgress));
    setEditPlanned(String(act.plannedProgress));
    setEditStart((act.plannedStart || '').slice(0, 10));
    setEditFinish((act.plannedFinish || '').slice(0, 10));
    setEditStatus(act.verificationStatus);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingActivity) return;
    const nextActual = Math.max(0, Math.min(100, Number(editActual) || 0));
    const nextPlanned = Math.max(0, Math.min(100, Number(editPlanned) || 0));
    const validDates = editStart && editFinish && editFinish >= editStart;
    setSaving(true);
    try {
      if (canManageProjects) {
        await updateActivity(editingActivity.id, {
          actualProgress: nextActual,
          plannedProgress: nextPlanned,
          verificationStatus: editStatus,
          ...(validDates ? { plannedStart: editStart, plannedFinish: editFinish } : {}),
        });
      } else if (activeRole === 'Consultant') {
        await updateActivity(editingActivity.id, {
          actualProgress: nextActual,
          verificationStatus: editStatus,
        });
      } else {
        await updateActivity(editingActivity.id, {
          actualProgress: nextActual,
          verificationStatus: 'Pending Verification',
        });
      }
      setEditingActivity(null);
    } finally {
      setSaving(false);
    }
  };

  if (!projects.length) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Interactive Gantt Chart & Timeline"
          subtitle="Visualise scheduled milestone durations, planned versus actual progress, and baseline schedules."
        />
        <EmptyState
          title="No projects available"
          description="Create or select a project workspace to inspect its baseline Gantt schedule."
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Interactive Gantt Chart & Timeline"
        subtitle="Visualise scheduled milestone durations, planned versus actual progress, and baseline schedule variance."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={activeProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="h-9 px-3 text-xs font-semibold bg-white border border-slate-300 rounded-lg cursor-pointer max-w-[260px]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
            {currentProject && (
              <button
                type="button"
                onClick={() => navigate('project-details', { projectId: currentProject.id })}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <CalendarRange className="w-3.5 h-3.5" />
                Open Project
              </button>
            )}
          </div>
        }
      />

      {currentProject && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiCard label="Project Code" value={currentProject.code} subtext={currentProject.clientMda} />
          <KpiCard
            label="Scheduled Start"
            value={(currentProject.startDate || 'TBD').slice(0, 10)}
            subtext="Baseline commencement"
          />
          <KpiCard
            label="Target Completion"
            value={(currentProject.plannedCompletionDate || 'TBD').slice(0, 10)}
            subtext="Contract deadline"
          />
          <KpiCard
            label="Total Activities"
            value={projectActivities.length}
            subtext="Tracked work packages"
            tone="emerald"
          />
        </div>
      )}

      {projectActivities.length > 0 && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 bg-white border border-slate-200 rounded-lg p-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter work package or milestone name..."
              className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-500"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter activities by timeline horizon"
              value={horizonFilter}
              onChange={(e) => setHorizonFilter(e.target.value as 'ALL' | 'NEXT_30' | 'QUARTER')}
              className="h-9 px-3 text-xs font-medium bg-white border border-slate-300 rounded-lg cursor-pointer"
            >
              <option value="ALL">All Dates</option>
              <option value="NEXT_30">Next 30 Days</option>
              <option value="QUARTER">Current Quarter</option>
            </select>
            <select
              aria-label="Filter activities by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 px-3 text-xs font-medium bg-white border border-slate-300 rounded-lg cursor-pointer"
            >
              <option value="ALL">All Activities ({projectActivities.length})</option>
              <option value="LAGGING">Lagging (&gt;5% behind)</option>
              <option value="ON_TRACK">On Track</option>
              <option value="Verified">Verified</option>
              <option value="Pending Verification">Pending Verification</option>
              <option value="Unverified">Unverified</option>
            </select>
          </div>
        </div>
      )}

      {projectActivities.length === 0 ? (
        <EmptyState
          title="No scheduled activities found"
          description="Add work package activities and milestone weightings inside the project dossier to populate the Gantt timeline."
          actionLabel={currentProject ? 'Open Project Activities' : undefined}
          onAction={currentProject ? () => navigate('project-details', { projectId: currentProject.id }) : undefined}
        />
      ) : filteredActivities.length === 0 ? (
        <EmptyState
          title="No matching activities"
          description="Clear the search query or switch the status filter to inspect all project milestones."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-800 border-b border-slate-200 pb-3">
            <span>Work Package Baseline & Actual Schedule</span>
            <div className="flex flex-wrap items-center gap-4 text-[11px] font-normal text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 rounded-xs bg-slate-300 inline-block" /> Planned Window
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 rounded-xs bg-emerald-700 inline-block" /> On-Track Progress
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 rounded-xs bg-amber-600 inline-block" /> Lagging (&gt;5%)
              </span>
              {timelineRange?.todayPct !== null && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-0.5 h-3 bg-rose-600 inline-block" /> Today
                </span>
              )}
            </div>
          </div>

          {timelineRange && (
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400 px-1">
              <span>{new Date(timelineRange.min).toISOString().slice(0, 10)}</span>
              {timelineRange.todayPct !== null && (
                <span className="text-rose-700 font-semibold">
                  Today ({new Date().toISOString().slice(0, 10)})
                </span>
              )}
              <span>{new Date(timelineRange.max).toISOString().slice(0, 10)}</span>
            </div>
          )}

          <div className="space-y-3">
            {filteredActivities.map((act) => {
              const actual = Math.max(0, Math.min(100, act.actualProgress));
              const planned = Math.max(0, Math.min(100, act.plannedProgress));
              const isBehind = actual < planned - 5;

              const startMs = parseDayMs(act.plannedStart);
              const finishMs = parseDayMs(act.plannedFinish);
              let leftPct = 0;
              let widthPct = 100;
              if (timelineRange && startMs && finishMs && finishMs >= startMs) {
                leftPct = Math.max(0, Math.min(92, ((startMs - timelineRange.min) / timelineRange.span) * 100));
                widthPct = Math.max(8, Math.min(100 - leftPct, ((finishMs - startMs) / timelineRange.span) * 100));
              }

              return (
                <div key={act.id} className="space-y-2 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-slate-900">{act.name}</span>
                      <span className="text-slate-500">({act.milestoneName})</span>
                      <StatusTag label={act.verificationStatus} />
                    </div>
                    <div className="flex items-center gap-3 font-mono tabular-nums text-[11px]">
                      <span className="text-slate-500">
                        {(act.plannedStart || 'TBD').slice(0, 10)} → {(act.plannedFinish || 'TBD').slice(0, 10)}
                      </span>
                      <span className={isBehind ? 'text-amber-700 font-semibold' : 'text-emerald-800 font-semibold'}>
                        Actual: {actual}%
                      </span>
                      <span className="text-slate-600">Plan: {planned}%</span>
                      <span className="text-slate-500">Wt: {act.weight}%</span>
                      {canUpdateSchedule && (
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(act)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-sans font-semibold text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                          Update
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Timeline Gantt track */}
                  <div className="relative h-5 bg-slate-200/70 rounded-md overflow-hidden border border-slate-200">
                    <div
                      className="absolute top-0 bottom-0 bg-slate-300/80 rounded-sm overflow-hidden"
                      style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                      title={`Baseline: ${act.plannedStart} to ${act.plannedFinish}`}
                    >
                      <div
                        className={`h-full transition-all duration-300 ${isBehind ? 'bg-amber-600' : 'bg-emerald-700'}`}
                        style={{ width: `${actual}%` }}
                      />
                    </div>
                    {timelineRange?.todayPct !== null && timelineRange?.todayPct !== undefined && (
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-rose-600 pointer-events-none"
                        style={{ left: `${timelineRange.todayPct}%` }}
                        title="Today"
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <Modal
        open={Boolean(editingActivity)}
        title="Update Work Package Schedule Progress"
        subtitle={editingActivity ? `${editingActivity.milestoneName} — ${editingActivity.name}` : undefined}
        onClose={() => setEditingActivity(null)}
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Actual Progress (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                required
                value={editActual}
                onChange={(e) => setEditActual(e.target.value)}
                className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
              />
            </div>
            {canManageProjects && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Planned Progress (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  required
                  value={editPlanned}
                  onChange={(e) => setEditPlanned(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
                />
              </div>
            )}
          </div>

          {canManageProjects && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Planned Start</label>
                <input
                  type="date"
                  value={editStart}
                  onChange={(e) => setEditStart(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Planned Finish</label>
                <input
                  type="date"
                  value={editFinish}
                  min={editStart || undefined}
                  onChange={(e) => setEditFinish(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}

          {(canManageProjects || activeRole === 'Consultant') && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Verification Status</label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as ActivityVerificationStatus)}
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="Verified">Verified</option>
                <option value="Pending Verification">Pending Verification</option>
                <option value="Unverified">Unverified</option>
              </select>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setEditingActivity(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Progress'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
