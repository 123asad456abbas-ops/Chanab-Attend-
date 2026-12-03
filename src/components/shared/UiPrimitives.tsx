import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { AttendanceStatus } from '../../types';
import { cn } from '../../lib/utils';

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'primary',
  busy = false,
  onConfirm,
  onCancel,
  children,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children?: React.ReactNode;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 mb-3">
          <h3 className="text-lg font-bold text-slate-900">{title}</h3>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-md"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-sm text-slate-600 leading-relaxed mb-4">{message}</p>
        {children && <div className="mb-5">{children}</div>}
        <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={cn(
              'px-4 py-2 text-sm font-medium text-white rounded-lg transition-colors whitespace-nowrap disabled:opacity-60',
              variant === 'danger'
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-[#0B1F3A] hover:bg-[#132E53]'
            )}
          >
            {busy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function StatusNotice({
  type,
  message,
  onDismiss,
}: {
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
  onDismiss?: () => void;
}) {
  const styles = {
    success: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    error: 'bg-red-50 border-red-200 text-red-900',
    warning: 'bg-amber-50 border-amber-200 text-amber-900',
    info: 'bg-blue-50 border-blue-200 text-blue-900',
  }[type];

  const Icon = type === 'success' ? CheckCircle2 : type === 'info' ? Info : AlertCircle;

  return (
    <div
      role="alert"
      className={cn(
        'flex items-start justify-between gap-3 px-4 py-3 rounded-lg border text-sm',
        styles
      )}
    >
      <div className="flex items-start gap-2.5">
        <Icon className="w-4 h-4 mt-0.5 shrink-0" />
        <span className="leading-snug">{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="p-0.5 opacity-70 hover:opacity-100 shrink-0"
          aria-label="Dismiss message"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function AttendanceStatusLabel({ status }: { status: AttendanceStatus }) {
  const map: Record<AttendanceStatus, { label: string; color: string }> = {
    present: { label: 'Present', color: 'text-emerald-700' },
    absent: { label: 'Absent', color: 'text-red-700' },
    leave: { label: 'Leave', color: 'text-amber-700' },
    late: { label: 'Late', color: 'text-orange-700' },
  };
  const cfg = map[status];
  return <span className={cn('text-xs font-semibold uppercase tracking-wide', cfg.color)}>{cfg.label}</span>;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
      {icon && (
        <div className="w-11 h-11 rounded-xl bg-slate-100 text-[#0B1F3A] flex items-center justify-center mx-auto mb-3">
          {icon}
        </div>
      )}
      <h3 className="text-base font-semibold text-slate-900 mb-1.5">{title}</h3>
      <p className="text-sm text-slate-500 max-w-md mx-auto mb-5">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="px-4 py-2 bg-[#0B1F3A] text-white text-sm font-medium rounded-lg hover:bg-[#132E53] transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function KpiCard({
  label,
  value,
  hint,
  icon,
  accent = 'slate',
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: React.ReactNode;
  accent?: 'slate' | 'emerald' | 'amber' | 'red';
}) {
  const accentStyles = {
    slate: 'bg-slate-100 text-[#0B1F3A]',
    emerald: 'bg-emerald-50 text-emerald-700',
    amber: 'bg-amber-50 text-amber-800',
    red: 'bg-red-50 text-red-700',
  }[accent];

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          {label}
        </span>
        {icon && (
          <span className={cn('w-8 h-8 rounded-lg flex items-center justify-center', accentStyles)}>
            {icon}
          </span>
        )}
      </div>
      <div className="text-2xl font-bold font-mono tabular-nums text-slate-900">{value}</div>
      {hint && <div className="text-xs text-slate-500 truncate">{hint}</div>}
    </div>
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="divide-y divide-slate-100">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="px-5 py-4 flex items-center justify-between gap-4">
            <div className="h-4 bg-slate-100 rounded w-1/3" />
            <div className="h-4 bg-slate-100 rounded w-1/4" />
            <div className="h-4 bg-slate-100 rounded w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}
