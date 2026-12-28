import React, { useState } from 'react';
import { X, AlertTriangle, Image as ImageIcon } from 'lucide-react';

export function statusColorClasses(status: string): string {
  const s = (status || '').toLowerCase();
  if (
    s.includes('healthy') ||
    s.includes('verified') ||
    s.includes('completed') ||
    s.includes('passed') ||
    s.includes('complied') ||
    s.includes('paid') ||
    s === 'approved' ||
    s === 'synced' ||
    s === 'ahead' ||
    s === 'on track' ||
    s === 'active' ||
    s === 'resolved' ||
    s === 'low'
  ) {
    return 'text-emerald-800 bg-emerald-50 border-emerald-200';
  }
  if (
    s.includes('attention') ||
    s.includes('review') ||
    s.includes('pending') ||
    s.includes('syncing') ||
    s.includes('clarification') ||
    s.includes('risk') ||
    s.includes('behind') ||
    s.includes('in progress') ||
    s.includes('partially') ||
    s === 'submitted' ||
    s === 'proposed' ||
    s === 'medium' ||
    s === 'mobilising'
  ) {
    return 'text-amber-800 bg-amber-50 border-amber-200';
  }
  if (
    s.includes('intervention') ||
    s.includes('delayed') ||
    s.includes('critical') ||
    s.includes('overdue') ||
    s.includes('rejected') ||
    s.includes('failed') ||
    s.includes('suspended') ||
    s.includes('hold') ||
    s === 'high'
  ) {
    return 'text-red-800 bg-red-50 border-red-200';
  }
  return 'text-slate-700 bg-slate-100 border-slate-200';
}

export function StatusTag({ label, className = '' }: { label: string; className?: string }) {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded border whitespace-nowrap shrink-0 ${statusColorClasses(
        label
      )} ${className}`}
    >
      {label}
    </span>
  );
}

export function KpiCard({
  label,
  value,
  subtext,
  tone = 'neutral',
  onClick,
}: {
  label: string;
  value: string | number;
  subtext?: string;
  tone?: 'neutral' | 'emerald' | 'amber' | 'red';
  onClick?: () => void;
}) {
  const valueTone =
    tone === 'emerald'
      ? 'text-emerald-800'
      : tone === 'amber'
      ? 'text-amber-800'
      : tone === 'red'
      ? 'text-red-700'
      : 'text-slate-900';
  const Wrapper: 'button' | 'div' = onClick ? 'button' : 'div';
  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`text-left bg-white border border-slate-200 rounded-lg p-3.5 sm:p-4 transition-colors min-w-0 ${
        onClick ? 'hover:border-slate-400 cursor-pointer' : ''
      }`}
    >
      <div className="text-xs font-medium text-slate-500 truncate">{label}</div>
      <div className={`text-xl sm:text-2xl font-bold font-display tabular-nums mt-1 break-words ${valueTone}`}>{value}</div>
      {subtext && <div className="text-xs text-slate-500 mt-1 leading-snug">{subtext}</div>}
    </Wrapper>
  );
}

export function ProgressBar({
  actual,
  planned,
  showLabels = false,
}: {
  actual: number;
  planned?: number;
  showLabels?: boolean;
}) {
  const a = Math.max(0, Math.min(100, actual));
  const p = planned !== undefined ? Math.max(0, Math.min(100, planned)) : undefined;
  const barColor =
    p !== undefined && a < p - 10
      ? 'bg-red-600'
      : p !== undefined && a < p - 3
      ? 'bg-amber-600'
      : 'bg-emerald-700';

  return (
    <div className="w-full">
      <div className="relative h-2 bg-slate-200 rounded overflow-hidden">
        <div className={`h-full ${barColor} transition-all duration-200`} style={{ width: `${a}%` }} />
        {p !== undefined && (
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-slate-900"
            style={{ left: `${Math.min(99, p)}%` }}
            title={`Planned: ${p}%`}
          />
        )}
      </div>
      {showLabels && (
        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 mt-1">
          <span>Actual {a}%</span>
          {p !== undefined && <span>Plan {p}%</span>}
        </div>
      )}
    </div>
  );
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  size = 'md',
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  children: React.ReactNode;
}) {
  if (!open) return null;
  const width =
    size === 'sm'
      ? 'max-w-md'
      : size === 'lg'
      ? 'max-w-3xl'
      : size === 'xl'
      ? 'max-w-5xl'
      : 'max-w-xl';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className={`bg-white border border-slate-200 rounded-xl w-full ${width} max-h-[92vh] sm:max-h-[90vh] flex flex-col overflow-hidden`}>
        <div className="flex items-start justify-between gap-3 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-semibold text-slate-900">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 sm:p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  destructive = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <Modal open={open} title={title} onClose={onCancel} size="sm">
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className={`w-5 h-5 shrink-0 mt-0.5 ${destructive ? 'text-red-600' : 'text-amber-600'}`} />
          <p className="text-sm text-slate-700 leading-relaxed">{message}</p>
        </div>
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2 text-sm font-medium text-white rounded-lg cursor-pointer ${
              destructive ? 'bg-red-700 hover:bg-red-800' : 'bg-slate-900 hover:bg-slate-800'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      <p className="text-sm text-slate-500 max-w-md mx-auto mt-1.5">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function SafeImage({
  src,
  alt,
  className = '',
}: {
  src?: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className={`bg-slate-100 border border-slate-200 flex flex-col items-center justify-center text-slate-400 p-4 ${className}`}>
        <ImageIcon className="w-7 h-7 mb-1" />
        <span className="text-xs text-center line-clamp-2">{alt}</span>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 pb-4 sm:pb-5 border-b border-slate-200">
      <div className="min-w-0">
        <h1 className="text-xl sm:text-2xl font-bold font-display text-slate-900 tracking-tight break-words">{title}</h1>
        {subtitle && <p className="text-xs sm:text-sm text-slate-600 mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}
