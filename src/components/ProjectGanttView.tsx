import React, { useEffect, useMemo, useState } from 'react';
import { CalendarRange } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { EmptyState, KpiCard, PageHeader, StatusTag } from './ui/Primitives';

function parseDayMs(dateStr?: string): number | null {
  if (!dateStr) return null;
  const ms = Date.parse(dateStr.slice(0, 10));
  return Number.isFinite(ms) ? ms : null;
}

export function ProjectGanttView() {
  const { projects, activities, navigate } = useApp();
  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id || '');

  useEffect(() => {
    if (!projects.length) return;
    if (!selectedProjectId || !projects.some((p) => p.id === selectedProjectId)) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projects, selectedProjectId]);

  const currentProject = projects.find((p) => p.id === selectedProjectId) || projects[0];
  const activeProjectId = currentProject?.id || '';

  const projectActivities = useMemo(
    () =>
      activities
        .filter((a) => a.projectId === activeProjectId)
        .sort((a, b) => (a.plannedStart || '').localeCompare(b.plannedStart || '')),
    [activities, activeProjectId]
  );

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
    return { min, max, span };
  }, [currentProject, projectActivities]);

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
          <div className="flex items-center gap-2">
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

      {projectActivities.length === 0 ? (
        <EmptyState
          title="No scheduled activities found"
          description="Add work package activities and milestone weightings inside the project dossier to populate the Gantt timeline."
          actionLabel={currentProject ? 'Open Project Activities' : undefined}
          onAction={currentProject ? () => navigate('project-details', { projectId: currentProject.id }) : undefined}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-800 border-b border-slate-200 pb-3">
            <span>Work Package Baseline & Actual Schedule</span>
            <div className="flex items-center gap-4 text-[11px] font-normal text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 rounded-xs bg-slate-300 inline-block" /> Planned Window
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 rounded-xs bg-emerald-700 inline-block" /> On-Track Progress
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-2 rounded-xs bg-amber-600 inline-block" /> Lagging (&gt;5%)
              </span>
            </div>
          </div>

          {timelineRange && (
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 px-1">
              <span>{new Date(timelineRange.min).toISOString().slice(0, 10)}</span>
              <span>{new Date(timelineRange.max).toISOString().slice(0, 10)}</span>
            </div>
          )}

          <div className="space-y-3">
            {projectActivities.map((act) => {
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
                    <div className="flex items-center gap-3 font-mono text-[11px]">
                      <span className="text-slate-500">
                        {(act.plannedStart || 'TBD').slice(0, 10)} → {(act.plannedFinish || 'TBD').slice(0, 10)}
                      </span>
                      <span className={isBehind ? 'text-amber-700 font-semibold' : 'text-emerald-800 font-semibold'}>
                        Actual: {actual}%
                      </span>
                      <span className="text-slate-600">Plan: {planned}%</span>
                      <span className="text-slate-500">Wt: {act.weight}%</span>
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
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
