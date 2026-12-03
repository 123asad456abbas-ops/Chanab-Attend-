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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md bg-white border border-[#D6E8FF] rounded-[22px] p-6 shadow-xl"
      >
        <div className="flex items-start justify-between gap-4 mb-3">
          <h3 className="text-lg font-bold text-[#0F172A]">{title}</h3>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-sm text-slate-600 leading-relaxed mb-4">{message}</p>
        {children && <div className="mb-5">{children}</div>}
        <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#E6F0FD]">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-[#D6E8FF] rounded-xl hover:bg-[#F4F9FF] transition-colors whitespace-nowrap"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={cn(
              'px-4 py-2 text-sm font-semibold text-white rounded-xl transition-colors whitespace-nowrap disabled:opacity-60 cursor-pointer',
              variant === 'danger'
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-[#0369A1] hover:bg-[#075985]'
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
    error: 'bg-rose-50 border-rose-200 text-rose-900',
    warning: 'bg-amber-50 border-amber-200 text-amber-900',
    info: 'bg-[#EFF6FF] border-[#BAE0FF] text-[#0C4A6E]',
  }[type];

  const Icon = type === 'success' ? CheckCircle2 : type === 'info' ? Info : AlertCircle;

  return (
    <div
      role="alert"
      className={cn(
        'flex items-start justify-between gap-3 px-4 py-3 rounded-2xl border text-sm shadow-xs',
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
    absent: { label: 'Absent', color: 'text-rose-700' },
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
    <div className="bg-gradient-to-br from-white via-white to-[#F4F9FF] border border-[#D6E8FF] rounded-[22px] shadow-card-blue p-10 text-center">
      {icon && (
        <div className="w-11 h-11 rounded-xl bg-[#E0F2FE] border border-[#BAE6FD] text-[#0369A1] flex items-center justify-center mx-auto mb-3">
          {icon}
        </div>
      )}
      <h3 className="text-base font-semibold text-[#0F172A] mb-1.5">{title}</h3>
      <p className="text-sm text-[#64748B] max-w-md mx-auto mb-5">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="px-4 py-2.5 bg-[#0369A1] text-white text-sm font-semibold rounded-xl hover:bg-[#075985] transition-colors cursor-pointer"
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
  accent = 'sky',
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: React.ReactNode;
  accent?: 'sky' | 'slate' | 'emerald' | 'amber' | 'red';
}) {
  const cardGradient = {
    sky: 'from-white via-white to-[#F2F8FF]',
    slate: 'from-white via-white to-[#F2F8FF]',
    emerald: 'from-white via-white to-[#F2FBF7]',
    amber: 'from-white via-white to-[#FFF9F0]',
    red: 'from-white via-white to-[#FFF5F5]',
  }[accent];

  const iconBadge = {
    sky: 'bg-[#E0F2FE] text-[#0369A1] border border-[#BAE6FD]',
    slate: 'bg-[#E0F2FE] text-[#0369A1] border border-[#BAE6FD]',
    emerald: 'bg-emerald-50 text-emerald-600 border border-emerald-100',
    amber: 'bg-amber-50 text-amber-600 border border-amber-100',
    red: 'bg-rose-50 text-rose-600 border border-rose-100',
  }[accent];

  const valueColor = {
    sky: 'text-[#0F172A]',
    slate: 'text-[#0F172A]',
    emerald: 'text-emerald-600',
    amber: 'text-amber-600',
    red: 'text-rose-600',
  }[accent];

  return (
    <article
      className={cn(
        'metric-card bg-gradient-to-br border border-[#D6E8FF] rounded-[22px] p-4 sm:p-5 shadow-card-blue flex flex-col justify-between min-h-[126px]',
        cardGradient
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[13px] font-semibold text-[#64748B] leading-snug">
          {label}
        </span>
        {icon && (
          <span
            className={cn(
              'w-8 h-8 rounded-xl flex items-center justify-center shrink-0',
              iconBadge
            )}
          >
            {icon}
          </span>
        )}
      </div>
      <div className="mt-3">
        <div
          className={cn(
            'text-[28px] sm:text-[32px] font-extrabold font-display tracking-tight leading-none tabular-nums',
            valueColor
          )}
        >
          {value}
        </div>
        {hint && (
          <div className="text-[12px] font-medium text-[#64748B] mt-2 truncate">{hint}</div>
        )}
      </div>
    </article>
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="bg-white border border-[#D6E8FF] rounded-[22px] shadow-card-blue overflow-hidden">
      <div className="divide-y divide-[#EFF6FF]">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="px-5 py-4 flex items-center justify-between gap-4">
            <div className="h-4 bg-[#EFF6FF] rounded-lg w-1/3" />
            <div className="h-4 bg-[#EFF6FF] rounded-lg w-1/4" />
            <div className="h-4 bg-[#EFF6FF] rounded-lg w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}
