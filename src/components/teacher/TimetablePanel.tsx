import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Clock, Coffee } from 'lucide-react';
import { cn, formatTime12h, LivePeriodState } from '../../lib/utils';

export function TimetablePanel({
  liveState,
  displayClock,
  timezone,
}: {
  liveState: LivePeriodState;
  displayClock: string;
  timezone: string;
}) {
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const summaryText = liveState.currentSlot
    ? `${liveState.currentSlot.name} · ${liveState.remainingMinutes}m left`
    : liveState.nextSlot
    ? `Next: ${liveState.nextSlot.name} (${formatTime12h(liveState.nextSlot.startTime)})`
    : 'Outside school hours';

  return (
    <aside className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Header / Mobile Toggle */}
      <button
        type="button"
        onClick={() => setMobileExpanded((v) => !v)}
        className="w-full lg:pointer-events-none px-5 py-4 bg-[#0B1F3A] text-white flex items-center justify-between gap-3 text-left"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span className="font-mono tabular-nums">{displayClock}</span>
          </div>
          <div className="text-sm font-bold mt-0.5 truncate">Period Timetable</div>
          <div className="lg:hidden text-xs text-slate-300 mt-0.5 truncate">{summaryText}</div>
        </div>
        <span className="lg:hidden p-1 text-slate-300 shrink-0">
          {mobileExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      {/* Panel Body (Always visible on desktop, collapsible on mobile/tablet) */}
      <div className={cn('p-5 space-y-4', mobileExpanded ? 'block' : 'hidden lg:block')}>
        {/* Current Status Card */}
        <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/70 space-y-2.5">
          {liveState.currentSlot ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500">
                  {liveState.isBreakActive ? 'Break Status' : 'Current Period'}
                </span>
                <span className="text-xs font-mono tabular-nums font-semibold text-[#0B1F3A]">
                  {liveState.remainingMinutes} min left
                </span>
              </div>
              <div className="text-base font-bold text-slate-900 flex items-center gap-2">
                {liveState.isBreakActive && <Coffee className="w-4 h-4 text-amber-700 shrink-0" />}
                <span>{liveState.currentSlot.name}</span>
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-600">
                {formatTime12h(liveState.currentSlot.startTime)} –{' '}
                {formatTime12h(liveState.currentSlot.endTime)}
              </div>
            </>
          ) : (
            <div>
              <div className="text-xs font-semibold text-slate-500">School Status</div>
              <div className="text-sm font-bold text-slate-900 mt-1">
                {liveState.schoolStatus === 'before_hours'
                  ? 'Before First Period'
                  : liveState.schoolStatus === 'after_hours'
                  ? 'School Hours Completed'
                  : 'No Timetable Configured'}
              </div>
            </div>
          )}

          <div className="pt-2.5 border-t border-slate-200 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-500">Next Period</span>
            <span className="font-semibold text-slate-800 text-right truncate">
              {liveState.nextSlot
                ? `${liveState.nextSlot.name} (${formatTime12h(liveState.nextSlot.startTime)})`
                : 'None remaining'}
            </span>
          </div>
        </div>

        {/* Full Day Schedule */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-600">Today&apos;s Schedule</span>
            <span className="text-[11px] text-slate-400">{timezone}</span>
          </div>

          {liveState.todaySlots.length === 0 ? (
            <p className="text-xs text-slate-500">No timetable slots configured by Admin.</p>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
              {liveState.todaySlots.map((slot) => {
                const isCurrent = liveState.currentSlot?.id === slot.id;
                const isBreak = slot.type === 'break' || slot.type === 'lunch';
                return (
                  <div
                    key={slot.id}
                    className={cn(
                      'px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs',
                      isCurrent
                        ? 'bg-[#0B1F3A] text-white font-semibold'
                        : isBreak
                        ? 'bg-amber-50/60 text-amber-900'
                        : 'bg-white text-slate-700'
                    )}
                  >
                    <span className="truncate">{slot.name}</span>
                    <span
                      className={cn(
                        'font-mono tabular-nums shrink-0',
                        isCurrent ? 'text-slate-200' : 'text-slate-500'
                      )}
                    >
                      {formatTime12h(slot.startTime)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
