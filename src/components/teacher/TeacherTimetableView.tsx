import React, { useEffect, useState } from 'react';
import { Clock, Coffee } from 'lucide-react';
import { SchoolDataState } from '../../hooks/useSchoolData';
import {
  cn,
  DAY_OPTIONS,
  formatTime12h,
  getLivePeriodState,
  getTimeInTimezone,
  resolveSlotsForDay,
} from '../../lib/utils';
import { DayKey } from '../../types';
import { TimetablePanel } from './TimetablePanel';

export function TeacherTimetableView({ data }: { data: SchoolDataState }) {
  const [, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 15000);
    return () => clearInterval(id);
  }, []);

  const nowInfo = getTimeInTimezone(data.settings.timezone);
  const livePeriodState = getLivePeriodState(
    data.timetable,
    nowInfo.minutesSinceMidnight,
    nowInfo.dayKey
  );

  const [selectedDay, setSelectedDay] = useState<Exclude<DayKey, 'all'>>(nowInfo.dayKey);
  const daySlots = resolveSlotsForDay(data.timetable, selectedDay);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">School Period Timetable</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          View live active periods, breaks, and daily bell schedules ({data.settings.timezone}).
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Day Selector & Full Slot Table */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {DAY_OPTIONS.filter((d) => d.value !== 'all').map((day) => {
                const isSelected = selectedDay === day.value;
                const isToday = nowInfo.dayKey === day.value;
                return (
                  <button
                    key={day.value}
                    type="button"
                    onClick={() => setSelectedDay(day.value as Exclude<DayKey, 'all'>)}
                    className={cn(
                      'px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer',
                      isSelected
                        ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    )}
                  >
                    {day.label}
                    {isToday ? ' (Today)' : ''}
                  </button>
                );
              })}
            </div>
          </div>

          {daySlots.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No timetable periods configured for this day.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {daySlots.map((slot) => {
                const isCurrent =
                  selectedDay === nowInfo.dayKey && livePeriodState.currentSlot?.id === slot.id;
                const isBreak = slot.type === 'break' || slot.type === 'lunch';
                return (
                  <div
                    key={slot.id}
                    className={cn(
                      'px-5 py-3.5 flex items-center justify-between gap-4',
                      isCurrent
                        ? 'bg-[#0B1F3A]/5 border-l-4 border-[#0B1F3A]'
                        : isBreak
                        ? 'bg-amber-50/40'
                        : 'bg-white'
                    )}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={cn(
                          'w-8 h-8 rounded-lg flex items-center justify-center shrink-0',
                          isCurrent
                            ? 'bg-[#0B1F3A] text-white'
                            : isBreak
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-600'
                        )}
                      >
                        {isBreak ? <Coffee className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                          <span className="truncate">{slot.name}</span>
                          {isCurrent && (
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#0B1F3A] text-white">
                              Active Now
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 capitalize">{slot.type}</div>
                      </div>
                    </div>

                    <div className="text-sm font-mono tabular-nums font-semibold text-slate-700 shrink-0">
                      {formatTime12h(slot.startTime)} – {formatTime12h(slot.endTime)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Live Timetable Panel */}
        <div className="lg:col-span-4">
          <TimetablePanel
            liveState={livePeriodState}
            displayClock={nowInfo.displayClock}
            timezone={data.settings.timezone}
          />
        </div>
      </div>
    </div>
  );
}
