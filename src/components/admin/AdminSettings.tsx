import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SchoolDataState } from '../../hooks/useSchoolData';
import { firebaseProjectInfo } from '../../lib/firebase';
import { saveSchoolSettings } from '../../lib/firestoreService';
import { cn, COMMON_TIMEZONES, WEEKDAY_NUMBERS } from '../../lib/utils';
import { StatusNotice } from '../shared/UiPrimitives';

export function AdminSettings({ data }: { data: SchoolDataState }) {
  const { account } = useAuth();
  const [schoolName, setSchoolName] = useState(data.settings.schoolName);
  const [timezone, setTimezone] = useState(data.settings.timezone);
  const [academicYear, setAcademicYear] = useState(data.settings.academicYear);
  const [minThreshold, setMinThreshold] = useState(data.settings.minAttendanceThreshold);
  const [allowCorrection, setAllowCorrection] = useState(
    data.settings.lockSavedAttendance !== true
  );
  const [weeklyClosedDays, setWeeklyClosedDays] = useState<number[]>(
    data.settings.weeklyClosedDays || [0]
  );

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setSchoolName(data.settings.schoolName);
    setTimezone(data.settings.timezone);
    setAcademicYear(data.settings.academicYear);
    setMinThreshold(data.settings.minAttendanceThreshold);
    setAllowCorrection(data.settings.lockSavedAttendance !== true);
    setWeeklyClosedDays(data.settings.weeklyClosedDays || [0]);
  }, [data.settings]);

  const toggleDay = (day: number) => {
    const set = new Set(weeklyClosedDays);
    if (set.has(day)) set.delete(day);
    else set.add(day);
    setWeeklyClosedDays(Array.from(set).sort());
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!account) return;
    setBusy(true);
    try {
      await saveSchoolSettings(
        {
          schoolName: schoolName.trim() || 'Chanab Attend',
          timezone,
          academicYear: academicYear.trim() || '2026-2027',
          minAttendanceThreshold: Number(minThreshold),
          allowTeacherCorrection: allowCorrection,
          lockSavedAttendance: !allowCorrection,
          weeklyClosedDays,
        },
        { uid: account.uid, name: account.displayName, role: account.role }
      );
      setNotice({ type: 'success', text: 'School configuration saved to Cloud Firestore.' });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900">School Policy &amp; System Settings</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Configure school timezone, attendance policies, teacher correction rules, and weekly closing days.
        </p>
      </div>

      {notice && (
        <StatusNotice
          type={notice.type}
          message={notice.text}
          onDismiss={() => setNotice(null)}
        />
      )}

      <form
        onSubmit={handleSave}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Institution Name
            </label>
            <input
              type="text"
              required
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Academic Year</label>
            <input
              type="text"
              required
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              School Timezone
            </label>
            <select
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            >
              {COMMON_TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Minimum Attendance Threshold (%)
            </label>
            <input
              type="number"
              min={0}
              max={100}
              required
              value={minThreshold}
              onChange={(e) => setMinThreshold(Number(e.target.value))}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-2">
            Weekly Closing Days
          </label>
          <div className="flex flex-wrap gap-2">
            {WEEKDAY_NUMBERS.map((d) => {
              const active = weeklyClosedDays.includes(d.value);
              return (
                <button
                  key={d.value}
                  type="button"
                  onClick={() => toggleDay(d.value)}
                  className={cn(
                    'px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors',
                    active
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  )}
                >
                  {d.short}
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={allowCorrection}
              onChange={(e) => setAllowCorrection(e.target.checked)}
              className="mt-1 rounded border-slate-300 text-[#0B1F3A]"
            />
            <div>
              <div className="text-sm font-semibold text-slate-900">
                Allow Teachers to Correct Already-Saved Attendance
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                When disabled, teachers can mark attendance once per session and only administrators can edit saved entries. All edits are permanently recorded in Audit History.
              </div>
            </div>
          </label>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0B1F3A] text-white text-sm font-semibold rounded-lg hover:bg-[#132E53] disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            <span>{busy ? 'Saving...' : 'Save Settings'}</span>
          </button>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl p-5 text-xs text-slate-600 space-y-1.5">
        <div className="font-bold text-slate-900 text-sm mb-2">
          Single Administrator &amp; Cloud Database
        </div>
        <div>
          Authorized Sole Administrator:{' '}
          <span className="font-mono font-semibold text-slate-900">
            {account?.email}
          </span>{' '}
          <span className="text-emerald-700 font-semibold">(Locked to 1 Admin)</span>
        </div>
        <div>
          Firebase Project ID: <span className="font-mono text-slate-900">{firebaseProjectInfo.projectId}</span>
        </div>
        <div>
          Firestore Database ID: <span className="font-mono text-slate-900">{firebaseProjectInfo.databaseId}</span>
        </div>
      </div>
    </div>
  );
}
