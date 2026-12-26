import React from 'react';
import { ArrowLeft, Camera, MapPin } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { EmptyState, PageHeader, ProgressBar, SafeImage, StatusTag } from './ui/Primitives';

export function SiteDetailsView() {
  const { selectedSiteId, selectedProjectId, sites, projects, activities, fieldReports, evidence, navigate } = useApp();

  const site = sites.find((s) => s.id === selectedSiteId) || sites.find((s) => s.projectId === selectedProjectId) || sites[0];
  const project = site ? projects.find((p) => p.id === site.projectId) : undefined;

  if (!site || !project) {
    return (
      <EmptyState
        title="Site not found"
        description="Return to the projects portfolio to select an active construction site."
        actionLabel="View Projects"
        onAction={() => navigate('projects')}
      />
    );
  }

  const sActivities = activities.filter((a) => a.siteId === site.id);
  const sReports = fieldReports.filter((r) => r.siteId === site.id);
  const sEvidence = evidence.filter((e) => e.siteId === site.id);

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => navigate('project-details', { projectId: project.id })}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to {project.code}
      </button>

      <PageHeader
        title={site.name}
        subtitle={`${project.name} · ${site.address || site.lga}, ${site.state}`}
        actions={
          <button
            type="button"
            onClick={() => navigate('field-report', { projectId: project.id, siteId: site.id, draftId: null })}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-amber-700 rounded-lg hover:bg-amber-800 cursor-pointer"
          >
            <Camera className="w-4 h-4" />
            Submit Daily Report
          </button>
        }
      />

      <div className="grid sm:grid-cols-3 gap-4 bg-white border border-slate-200 rounded-xl p-4 text-xs">
        <div>
          <div className="text-slate-500">Site Status</div>
          <div className="mt-1"><StatusTag label={site.siteStatus} /></div>
        </div>
        <div>
          <div className="text-slate-500">GPS Coordinates</div>
          <div className="font-mono font-medium text-slate-900 mt-1 flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-amber-700" />
            {site.latitude}, {site.longitude}
          </div>
        </div>
        <div>
          <div className="text-slate-500">Last Field Report</div>
          <div className="font-mono font-medium text-slate-900 mt-1">{site.lastReportDate || 'No reports yet'}</div>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Site Activities ({sActivities.length})</h3>
          {sActivities.length === 0 ? (
            <p className="text-xs text-slate-500">No activities linked directly to this site.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {sActivities.map((a) => (
                <div key={a.id} className="py-3 space-y-1.5">
                  <div className="flex items-start justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900">{a.name}</span>
                    <StatusTag label={a.verificationStatus} />
                  </div>
                  <ProgressBar actual={a.actualProgress} planned={a.plannedProgress} showLabels />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Recent Field Reports ({sReports.length})</h3>
          {sReports.length === 0 ? (
            <p className="text-xs text-slate-500">No field reports logged yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {sReports.map((r) => (
                <div key={r.id} className="py-3 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-slate-900">{r.reportDate} · {r.reporterName}</span>
                    <StatusTag label={r.submissionStatus} />
                  </div>
                  <p className="text-slate-600 line-clamp-2">{r.activitiesCompleted}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-slate-900">Site Evidence Gallery ({sEvidence.length})</h3>
        {sEvidence.length === 0 ? (
          <EmptyState title="No photographs yet" description="Photographs captured in field reports for this site appear here." />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {sEvidence.map((ev) => (
              <div key={ev.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <SafeImage src={ev.imageUrl} alt={ev.title} className="w-full h-44 object-cover" />
                <div className="p-3 text-xs space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-slate-900">{ev.title}</span>
                    <StatusTag label={ev.verificationStatus} />
                  </div>
                  <div className="text-slate-500">{ev.activityName}</div>
                  <div className="font-mono text-[11px] text-slate-500">{ev.captureDate} {ev.captureTime}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
