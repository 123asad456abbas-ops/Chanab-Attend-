import React, { useState } from 'react';
import { CalendarDays, Edit2, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SchoolDataState } from '../../hooks/useSchoolData';
import {
  deleteHoliday,
  saveHoliday,
  saveSchoolSettings,
} from '../../lib/firestoreService';
import { cn, getTimeInTimezone, WEEKDAY_NUMBERS } from '../../lib/utils';
import { Holiday, HolidayType } from '../../types';
import { ConfirmDialog, StatusNotice } from '../shared/UiPrimitives';

export function HolidayManagement({ data }: { data: SchoolDataState }) {
  const { account } = useAuth();
  const todayStr = getTimeInTimezone(data.settings.timezone).dateStr;

  const [editingHoliday, setEditingHoliday] = useState<Partial<Holiday> | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Holiday | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleToggleWeeklyClosedDay = async (dayNum: number) => {
    if (!account) return;
    const current = new Set(data.settings.weeklyClosedDays || []);
    if (current.has(dayNum)) current.delete(dayNum);
    else current.add(dayNum);

    setBusy(true);
    try {
      await saveSchoolSettings(
        {
          schoolName: data.settings.schoolName,
          timezone: data.settings.timezone,
          weeklyClosedDays: Array.from(current).sort(),
          allowTeacherCorrection: data.settings.allowTeacherCorrection,
          minAttendanceThreshold: data.settings.minAttendanceThreshold,
          academicYear: data.settings.academicYear,
        },
        { uid: account.uid, name: account.displayName, role: account.role }
      );
      setNotice({ type: 'success', text: 'Updated weekly school closing days.' });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Update failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingHoliday || !account) return;
    if (!editingHoliday.date || !editingHoliday.title?.trim()) {
      setNotice({ type: 'error', text: 'Holiday date and title are required.' });
      return;
    }
    setBusy(true);
    try {
      await saveHoliday(
        {
          id: editingHoliday.id,
          date: editingHoliday.date,
          title: editingHoliday.title.trim(),
          description: editingHoliday.description?.trim() || '',
          type: (editingHoliday.type || 'public') as HolidayType,
          status: editingHoliday.status || 'active',
        },
        { uid: account.uid, name: account.displayName, role: account.role }
      );
      setNotice({
        type: 'success',
        text: `Holiday "${editingHoliday.title}" saved for ${editingHoliday.date}.`,
      });
      setEditingHoliday(null);
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCancelOrRestoreHoliday = async (h: Holiday) => {
    if (!account) return;
    setBusy(true);
    try {
      await saveHoliday(
        {
          ...h,
          status: h.status === 'active' ? 'cancelled' : 'active',
        },
        { uid: account.uid, name: account.displayName, role: account.role }
      );
      setNotice({
        type: 'success',
        text:
          h.status === 'active'
            ? `Cancelled holiday "${h.title}".`
            : `Restored holiday "${h.title}".`,
      });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Update failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !account) return;
    setBusy(true);
    try {
      await deleteHoliday(deleteTarget, {
        uid: account.uid,
        name: account.displayName,
        role: account.role,
      });
      setNotice({ type: 'success', text: 'Holiday removed.' });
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
          <h1 className="text-xl font-bold text-slate-900">Holiday Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Declared holidays automatically lock attendance marking for that date and exclude it from working-day calculations.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            setEditingHoliday({
              date: todayStr,
              title: '',
              description: '',
              type: 'public',
              status: 'active',
            })
          }
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-sm font-medium rounded-lg hover:bg-[#132E53] whitespace-nowrap self-start sm:self-center"
        >
          <Plus className="w-4 h-4" />
          <span>Declare Holiday</span>
        </button>
      </div>

      {notice && (
        <StatusNotice
          type={notice.type}
          message={notice.text}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* Weekly Closing Days */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-sm font-bold text-slate-900 mb-1">Weekly School Closing Days</h2>
        <p className="text-xs text-slate-500 mb-4">
          Selected weekdays are treated as closed every week and excluded from monthly working days.
        </p>
        <div className="flex flex-wrap gap-2">
          {WEEKDAY_NUMBERS.map((d) => {
            const active = (data.settings.weeklyClosedDays || []).includes(d.value);
            return (
              <button
                key={d.value}
                type="button"
                disabled={busy}
                onClick={() => handleToggleWeeklyClosedDay(d.value)}
                className={cn(
                  'px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer',
                  active
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                )}
              >
                {d.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Holidays List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
          <CalendarDays className="w-4 h-4 text-[#0B1F3A]" />
          <h2 className="text-base font-bold text-slate-900">Declared School Holidays</h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3">Date</th>
                <th className="px-4 py-3">Holiday Title</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.holidays.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-slate-500">
                    No holidays declared yet.
                  </td>
                </tr>
              ) : (
                data.holidays.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono tabular-nums font-medium text-slate-800">
                      {h.date}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{h.title}</div>
                      {h.description && (
                        <div className="text-xs text-slate-500 mt-0.5">{h.description}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 capitalize text-xs text-slate-600">{h.type}</td>
                    <td className="px-4 py-3">
                      <span
                        className={
                          h.status === 'active'
                            ? 'text-xs font-semibold text-emerald-700'
                            : 'text-xs font-semibold text-slate-400'
                        }
                      >
                        {h.status === 'active' ? 'Active' : 'Cancelled'}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCancelOrRestoreHoliday(h)}
                          className="px-2 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-100"
                        >
                          {h.status === 'active' ? 'Cancel' : 'Restore'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingHoliday(h)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(h)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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

      {/* Holiday Modal */}
      {editingHoliday && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={handleSaveHoliday}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 shadow-xl space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900">
              {editingHoliday.id ? 'Edit Holiday' : 'Declare School Holiday'}
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Holiday Date *
              </label>
              <input
                type="date"
                required
                value={editingHoliday.date || todayStr}
                onChange={(e) => setEditingHoliday({ ...editingHoliday, date: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Holiday Title *
              </label>
              <input
                type="text"
                required
                value={editingHoliday.title || ''}
                onChange={(e) => setEditingHoliday({ ...editingHoliday, title: e.target.value })}
                placeholder="e.g. Eid-ul-Fitr Holiday or Emergency Closure"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={editingHoliday.type || 'public'}
                onChange={(e) =>
                  setEditingHoliday({ ...editingHoliday, type: e.target.value as HolidayType })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                <option value="public">Public Holiday</option>
                <option value="eid">Eid Holiday</option>
                <option value="vacation">Summer / Winter Vacation</option>
                <option value="emergency">Emergency School Closure</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Description (Optional)
              </label>
              <textarea
                rows={3}
                value={editingHoliday.description || ''}
                onChange={(e) =>
                  setEditingHoliday({ ...editingHoliday, description: e.target.value })
                }
                placeholder="Details displayed on teacher dashboards"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setEditingHoliday(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132E53]"
              >
                {busy ? 'Saving...' : 'Save Holiday'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Confirm Removal"
        message={`Are you sure you want to permanently remove "${deleteTarget?.title}"?`}
        confirmLabel="Remove"
        variant="danger"
        busy={busy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
