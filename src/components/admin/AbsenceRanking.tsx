import React, { useMemo, useState } from 'react';
import { Award, Download } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SchoolDataState } from '../../hooks/useSchoolData';
import { exportAbsenceRankingCSV } from '../../lib/exportUtils';
import { guardAndLogExport } from '../../lib/securityService';
import { cn, getTimeInTimezone, getWorkingDaysInMonth } from '../../lib/utils';
import { AbsenceRankEntry } from '../../types';
import { StatusNotice } from '../shared/UiPrimitives';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function AbsenceRanking({ data }: { data: SchoolDataState }) {
  const { account } = useAuth();
  const nowInfo = getTimeInTimezone(data.settings.timezone);
  const [curY, curM] = nowInfo.dateStr.split('-').map((n) => parseInt(n, 10));

  const [year, setYear] = useState(curY);
  const [month, setMonth] = useState(curM);
  const [classId, setClassId] = useState('all');
  const [sectionId, setSectionId] = useState('all');
  const [exportError, setExportError] = useState<string | null>(null);

  const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;

  const workingDays = useMemo(() => {
    const maxCap = year === curY && month === curM ? nowInfo.dateStr : undefined;
    return getWorkingDaysInMonth(
      year,
      month,
      data.settings.weeklyClosedDays || [],
      data.holidays,
      maxCap
    );
  }, [year, month, curY, curM, nowInfo.dateStr, data.settings.weeklyClosedDays, data.holidays]);

  const rankings: AbsenceRankEntry[] = useMemo(() => {
    const workingSet = new Set(workingDays);
    const monthAttendance = data.attendance.filter((a) => a.date.startsWith(monthPrefix));

    const students = data.students.filter((st) => {
      if (st.status !== 'active') return false;
      if (classId !== 'all' && st.classId !== classId) return false;
      if (sectionId !== 'all' && st.sectionId !== sectionId) return false;
      return true;
    });

    const computed = students.map((st) => {
      const clsName = data.classes.find((c) => c.id === st.classId)?.name || '—';
      const secName = data.sections.find((s) => s.id === st.sectionId)?.name || '—';

      const byDate = new Map<string, string>();
      monthAttendance
        .filter((a) => a.studentId === st.id)
        .forEach((a) => byDate.set(a.date, a.status));

      let absentDays = 0;
      let leaveDays = 0;
      let presentDays = 0;
      let lateDays = 0;

      workingSet.forEach((d) => {
        const status = byDate.get(d);
        if (status === 'absent') absentDays++;
        else if (status === 'leave') leaveDays++;
        else if (status === 'present') presentDays++;
        else if (status === 'late') lateDays++;
      });

      const denom = workingDays.length;
      const attendancePercentage =
        denom > 0 ? ((presentDays + lateDays) / denom) * 100 : 0;

      return {
        rank: 0,
        student: st,
        className: clsName,
        sectionName: secName,
        absentDays,
        leaveDays,
        presentDays,
        lateDays,
        workingDays: denom,
        attendancePercentage,
      };
    });

    // Sort strictly by unauthorized Absent Days descending (never mixing Leave with Absent)
    computed.sort((a, b) => {
      if (b.absentDays !== a.absentDays) return b.absentDays - a.absentDays;
      return a.attendancePercentage - b.attendancePercentage;
    });

    return computed.map((item, idx) => ({ ...item, rank: idx + 1 }));
  }, [data.students, data.attendance, data.classes, data.sections, workingDays, monthPrefix, classId, sectionId]);

  const handleExport = () => {
    setExportError(null);
    try {
      guardAndLogExport({
        actor: account
          ? { uid: account.uid, email: account.email, name: account.displayName, role: account.role }
          : null,
        exportType: `Absence Ranking CSV (${MONTHS[month - 1]} ${year})`,
        recordCount: rankings.length,
      });
      exportAbsenceRankingCSV(MONTHS[month - 1], year, rankings);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export blocked by security policy.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Top Absent Students Ranking</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Automatically sorted by unauthorized absent days descending. Approved leave days are tracked separately and never mixed with absences.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          disabled={rankings.length === 0}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-sm font-medium rounded-lg hover:bg-[#132E53] disabled:opacity-50 whitespace-nowrap self-start sm:self-center"
        >
          <Download className="w-4 h-4" />
          <span>Export Ranking CSV</span>
        </button>
      </div>

      {exportError && (
        <StatusNotice
          type="error"
          message={exportError}
          onDismiss={() => setExportError(null)}
        />
      )}

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <select
          value={month}
          onChange={(e) => setMonth(Number(e.target.value))}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
        >
          {MONTHS.map((m, idx) => (
            <option key={m} value={idx + 1}>
              {m}
            </option>
          ))}
        </select>

        <select
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
        >
          {[curY - 1, curY, curY + 1].map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>

        <select
          value={classId}
          onChange={(e) => {
            setClassId(e.target.value);
            setSectionId('all');
          }}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
        >
          <option value="all">All Classes</option>
          {data.classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={sectionId}
          onChange={(e) => setSectionId(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
        >
          <option value="all">All Sections</option>
          {data.sections
            .filter((s) => classId === 'all' || s.classId === classId)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.className} — Section {s.name}
              </option>
            ))}
        </select>
      </div>

      {/* Top 3 Highlight Strip */}
      {rankings.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {rankings.slice(0, 3).map((entry) => (
            <div key={entry.student.id} className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#0B1F3A]">
                  Rank {entry.rank}
                </span>
                <Award
                  className={cn(
                    'w-4 h-4',
                    entry.rank === 1 ? 'text-red-600' : 'text-slate-400'
                  )}
                />
              </div>
              <div className="text-base font-bold text-slate-900">{entry.student.fullName}</div>
              <div className="text-xs text-slate-500 mt-0.5">
                Roll {entry.student.rollNumber} · {entry.className} ({entry.sectionName})
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="font-semibold text-red-700 font-mono tabular-nums">
                  {entry.absentDays} Absent Days
                </span>
                <span className="text-slate-500 font-mono tabular-nums">
                  {entry.leaveDays} Leave · {entry.attendancePercentage.toFixed(1)}%
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Full Ranking Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3">Rank</th>
                <th className="px-4 py-3">Roll No</th>
                <th className="px-4 py-3">Student Name</th>
                <th className="px-4 py-3">Class / Section</th>
                <th className="px-4 py-3 text-right">Total Absent Days</th>
                <th className="px-4 py-3 text-right">Total Leave Days</th>
                <th className="px-5 py-3 text-right">Attendance %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rankings.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-500">
                    No active students found for the selected filter.
                  </td>
                </tr>
              ) : (
                rankings.map((entry) => (
                  <tr key={entry.student.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono tabular-nums font-bold text-slate-900">
                      Rank {entry.rank}
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-700">
                      {entry.student.rollNumber}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {entry.student.fullName}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {entry.className} · {entry.sectionName}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-red-700">
                      {entry.absentDays}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-700 font-medium">
                      {entry.leaveDays}
                    </td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {entry.attendancePercentage.toFixed(1)}%
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
