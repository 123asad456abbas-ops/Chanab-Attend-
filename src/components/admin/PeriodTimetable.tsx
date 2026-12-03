import React, { useMemo, useState } from 'react';
import { Clock, Edit2, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SchoolDataState } from '../../hooks/useSchoolData';
import { deleteTimetableSlot, saveTimetableSlot } from '../../lib/firestoreService';
import {
  cn,
  DAY_OPTIONS,
  formatTime12h,
  getLivePeriodState,
  getTimeInTimezone,
  timeToMinutes,
} from '../../lib/utils';
import { DayKey, TimetableSlot, TimetableSlotType } from '../../types';
import { ConfirmDialog, StatusNotice } from '../shared/UiPrimitives';

export function PeriodTimetable({ data }: { data: SchoolDataState }) {
  const { account } = useAuth();
  const [selectedDay, setSelectedDay] = useState<DayKey>('all');
  const [editing, setEditing] = useState<Partial<TimetableSlot> | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TimetableSlot | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const nowInfo = getTimeInTimezone(data.settings.timezone);
  const liveState = getLivePeriodState(
    data.timetable,
    nowInfo.minutesSinceMidnight,
    nowInfo.dayKey
  );

  const daySlots = useMemo(() => {
    return data.timetable
      .filter((s) => s.dayOfWeek === selectedDay)
      .sort((a, b) => a.order - b.order || timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
  }, [data.timetable, selectedDay]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !account) return;
    if (!editing.name?.trim() || !editing.startTime || !editing.endTime) {
      setNotice({ type: 'error', text: 'Period name, start time, and end time are required.' });
      return;
    }
    if (timeToMinutes(editing.endTime) <= timeToMinutes(editing.startTime)) {
      setNotice({ type: 'error', text: 'End time must be later than start time.' });
      return;
    }

    setBusy(true);
    try {
      await saveTimetableSlot(
        {
          id: editing.id,
          dayOfWeek: (editing.dayOfWeek || selectedDay) as DayKey,
          order: Number(editing.order ?? daySlots.length + 1),
          name: editing.name.trim(),
          type: (editing.type || 'period') as TimetableSlotType,
          startTime: editing.startTime,
          endTime: editing.endTime,
        },
        { uid: account.uid, name: account.displayName, role: account.role }
      );
      setNotice({ type: 'success', text: `Saved timetable slot "${editing.name}".` });
      setEditing(null);
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !account) return;
    setBusy(true);
    try {
      await deleteTimetableSlot(deleteTarget, {
        uid: account.uid,
        name: account.displayName,
        role: account.role,
      });
      setNotice({ type: 'success', text: `Deleted slot "${deleteTarget.name}".` });
      setDeleteTarget(null);
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Delete failed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Period Timetable Configuration</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Configure daily periods, breaks, and lunch schedules. Teachers automatically see the active period based on the school clock.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            setEditing({
              dayOfWeek: selectedDay,
              order: daySlots.length + 1,
              name: `Period ${daySlots.filter((s) => s.type === 'period').length + 1}`,
              type: 'period',
              startTime: '08:00',
              endTime: '08:40',
            })
          }
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-sm font-medium rounded-lg hover:bg-[#132E53] whitespace-nowrap self-start sm:self-center"
        >
          <Plus className="w-4 h-4" />
          <span>Add Slot</span>
        </button>
      </div>

      {notice && (
        <StatusNotice
          type={notice.type}
          message={notice.text}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* Live School Clock Preview */}
      <div className="bg-[#0B1F3A] text-white rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <Clock className="w-5 h-5 text-slate-300 shrink-0" />
          <div>
            <div className="text-xs text-slate-300">
              School Clock ({data.settings.timezone}) · {nowInfo.displayClock}
            </div>
            <div className="text-base font-bold mt-0.5">
              {liveState.currentSlot
                ? `Current: ${liveState.currentSlot.name} (${formatTime12h(
                    liveState.currentSlot.startTime
                  )} – ${formatTime12h(liveState.currentSlot.endTime)})`
                : 'No period currently in session'}
            </div>
          </div>
        </div>
        <div className="text-xs text-slate-200 font-mono tabular-nums">
          {liveState.currentSlot
            ? `${liveState.remainingMinutes} min remaining`
            : liveState.nextSlot
            ? `Next: ${liveState.nextSlot.name} at ${formatTime12h(liveState.nextSlot.startTime)}`
            : 'End of school schedule'}
        </div>
      </div>

      {/* Day Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 bg-slate-200/70 rounded-lg">
        {DAY_OPTIONS.map((d) => (
          <button
            key={d.value}
            type="button"
            onClick={() => setSelectedDay(d.value)}
            className={cn(
              'px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap',
              selectedDay === d.value
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            )}
          >
            {d.label}
          </button>
        ))}
      </div>

      {/* Slots Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3">Order</th>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Start Time</th>
                <th className="px-4 py-3">End Time</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {daySlots.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                    {selectedDay === 'all'
                      ? 'No default slots configured. Click Add Slot to create periods.'
                      : 'No custom override for this weekday. Teachers fall back to "All School Days" automatically.'}
                  </td>
                </tr>
              ) : (
                daySlots.map((slot) => (
                  <tr key={slot.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono tabular-nums text-slate-500">
                      #{slot.order}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{slot.name}</td>
                    <td className="px-4 py-3 capitalize text-xs font-medium text-slate-600">
                      {slot.type}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                      {formatTime12h(slot.startTime)}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                      {formatTime12h(slot.endTime)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setEditing(slot)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(slot)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 shadow-xl space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900">
              {editing.id ? 'Edit Timetable Slot' : 'Add Timetable Slot'}
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Slot Name *
                </label>
                <input
                  type="text"
                  required
                  value={editing.name || ''}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="e.g. Period 1 or Lunch Break"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Day Schedule</label>
                <select
                  value={editing.dayOfWeek || selectedDay}
                  onChange={(e) => setEditing({ ...editing, dayOfWeek: e.target.value as DayKey })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  {DAY_OPTIONS.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Slot Type</label>
                <select
                  value={editing.type || 'period'}
                  onChange={(e) =>
                    setEditing({ ...editing, type: e.target.value as TimetableSlotType })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                >
                  <option value="period">Period</option>
                  <option value="break">Break</option>
                  <option value="lunch">Lunch Break</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Start Time</label>
                <input
                  type="time"
                  required
                  value={editing.startTime || '08:00'}
                  onChange={(e) => setEditing({ ...editing, startTime: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">End Time</label>
                <input
                  type="time"
                  required
                  value={editing.endTime || '08:40'}
                  onChange={(e) => setEditing({ ...editing, endTime: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Display Order
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={editing.order ?? 1}
                  onChange={(e) => setEditing({ ...editing, order: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132E53]"
              >
                {busy ? 'Saving...' : 'Save Slot'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Timetable Slot"
        message={`Remove "${deleteTarget?.name}" from the timetable?`}
        confirmLabel="Delete"
        variant="danger"
        busy={busy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
