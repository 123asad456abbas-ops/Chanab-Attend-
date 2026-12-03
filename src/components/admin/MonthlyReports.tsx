import React, { useMemo, useState } from 'react';
import { Calendar, Download, FileText } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SchoolDataState } from '../../hooks/useSchoolData';
import { downloadCSV, exportMonthlyReportPDF } from '../../lib/exportUtils';
import { guardAndLogExport } from '../../lib/securityService';
import {
  cn,
  getMonthDates,
  getTimeInTimezone,
  getWorkingDaysInMonth,
  isDateClosedOrHoliday,
} from '../../lib/utils';
import { AttendanceStatus, MonthlyStudentReport } from '../../types';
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

export function MonthlyReports({ data }: { data: SchoolDataState }) {
  const { account } = useAuth();
  const nowInfo = getTimeInTimezone(data.settings.timezone);
  const [curY, curM] = nowInfo.dateStr.split('-').map((n) => parseInt(n, 10));

  const [year, setYear] = useState(curY);
  const [month, setMonth] = useState(curM);
  const [classId, setClassId] = useState('all');
  const [sectionId, setSectionId] = useState('all');
  const [studentId, setStudentId] = useState('all');
  const [calendarStudentId, setCalendarStudentId] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;
  const allMonthDates = useMemo(() => getMonthDates(year, month), [year, month]);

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

  const filteredStudents = useMemo(() => {
    return data.students.filter((st) => {
      if (st.status !== 'active') return false;
      if (classId !== 'all' && st.classId !== classId) return false;
      if (sectionId !== 'all' && st.sectionId !== sectionId) return false;
      if (studentId !== 'all' && st.id !== studentId) return false;
      return true;
    });
  }, [data.students, classId, sectionId, studentId]);

  const reports: MonthlyStudentReport[] = useMemo(() => {
    const workingSet = new Set(workingDays);
    const monthAttendance = data.attendance.filter((a) => a.date.startsWith(monthPrefix));

    return filteredStudents.map((st) => {
      const clsName = data.classes.find((c) => c.id === st.classId)?.name || '—';
      const secName = data.sections.find((s) => s.id === st.sectionId)?.name || '—';

      const stRecords = monthAttendance.filter((a) => a.studentId === st.id);
      const byDate = new Map<string, AttendanceStatus>();
      stRecords.forEach((r) => byDate.set(r.date, r.status));

      let presentDays = 0;
      let absentDays = 0;
      let leaveDays = 0;
      let lateDays = 0;

      const dayStatusMap: Record<string, AttendanceStatus | 'holiday' | 'closed' | 'unmarked'> = {};

      for (const d of allMonthDates) {
        const closedInfo = isDateClosedOrHoliday(
          d,
          data.settings.weeklyClosedDays || [],
          data.holidays
        );
        if (closedInfo.closed) {
          dayStatusMap[d] = closedInfo.type === 'holiday' ? 'holiday' : 'closed';
          continue;
        }
        const status = byDate.get(d);
        if (status) {
          dayStatusMap[d] = status;
          if (workingSet.has(d)) {
            if (status === 'present') presentDays++;
            else if (status === 'absent') absentDays++;
            else if (status === 'leave') leaveDays++;
            else if (status === 'late') lateDays++;
          }
        } else {
          dayStatusMap[d] = 'unmarked';
        }
      }

      const denom = workingDays.length;
      const attendancePercentage =
        denom > 0 ? ((presentDays + lateDays) / denom) * 100 : 0;

      return {
        student: st,
        className: clsName,
        sectionName: secName,
        workingDays: denom,
        presentDays,
        absentDays,
        leaveDays,
        lateDays,
        attendancePercentage,
        dayStatusMap,
      };
    });
  }, [
    filteredStudents,
    workingDays,
    data.attendance,
    data.classes,
    data.sections,
    data.settings.weeklyClosedDays,
    data.holidays,
    monthPrefix,
    allMonthDates,
  ]);

  const calendarReport = useMemo(() => {
    if (studentId !== 'all') {
      return reports.find((r) => r.student.id === studentId) || null;
    }
    if (calendarStudentId) {
      return reports.find((r) => r.student.id === calendarStudentId) || reports[0] || null;
    }
    return reports[0] || null;
  }, [reports, studentId, calendarStudentId]);

  const handleExportCSV = () => {
    setExportError(null);
    try {
      guardAndLogExport({
        actor: account
          ? { uid: account.uid, email: account.email, name: account.displayName, role: account.role }
          : null,
        exportType: `Monthly Attendance CSV (${MONTHS[month - 1]} ${year})`,
        recordCount: reports.length,
      });
      downloadCSV(
        `Chenab_Attend_Monthly_${MONTHS[month - 1]}_${year}.csv`,
        [
          'Roll Number',
          'Student Name',
          'Class',
          'Section',
          'Working Days',
          'Present Days',
          'Absent Days',
          'Leave Days',
          'Late Days',
          'Attendance %',
        ],
        reports.map((r) => [
          r.student.rollNumber,
          r.student.fullName,
          r.className,
          r.sectionName,
          r.workingDays,
          r.presentDays,
          r.absentDays,
          r.leaveDays,
          r.lateDays,
          `${r.attendancePercentage.toFixed(1)}%`,
        ])
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export blocked by security policy.');
    }
  };

  const handleExportPDF = () => {
    setExportError(null);
    try {
      guardAndLogExport({
        actor: account
          ? { uid: account.uid, email: account.email, name: account.displayName, role: account.role }
          : null,
        exportType: `Monthly Attendance PDF (${MONTHS[month - 1]} ${year})`,
        recordCount: reports.length,
      });
      exportMonthlyReportPDF({
        schoolName: data.settings.schoolName,
        monthLabel: MONTHS[month - 1],
        year,
        className:
          classId === 'all'
            ? 'All Classes'
            : data.classes.find((c) => c.id === classId)?.name || 'All',
        sectionName:
          sectionId === 'all'
            ? 'All Sections'
            : data.sections.find((s) => s.id === sectionId)?.name || 'All',
        workingDays: workingDays.length,
        reports,
      });
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export blocked by security policy.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Monthly Attendance Reports</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Working days automatically exclude declared holidays and weekly school closing days.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={reports.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 text-slate-800 text-sm font-medium rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportPDF}
            disabled={reports.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-sm font-medium rounded-lg hover:bg-[#132E53] disabled:opacity-50 whitespace-nowrap"
          >
            <FileText className="w-4 h-4" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {exportError && (
        <StatusNotice
          type="error"
          message={exportError}
          onDismiss={() => setExportError(null)}
        />
      )}

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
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
            setStudentId('all');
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
          onChange={(e) => {
            setSectionId(e.target.value);
            setStudentId('all');
          }}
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

        <select
          value={studentId}
          onChange={(e) => setStudentId(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
        >
          <option value="all">All Students</option>
          {data.students
            .filter(
              (st) =>
                st.status === 'active' &&
                (classId === 'all' || st.classId === classId) &&
                (sectionId === 'all' || st.sectionId === sectionId)
            )
            .map((st) => (
              <option key={st.id} value={st.id}>
                {st.rollNumber} — {st.fullName}
              </option>
            ))}
        </select>
      </div>

      {/* Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 text-sm">
        <div>
          <span className="text-slate-500">Reporting Period:</span>{' '}
          <span className="font-bold text-slate-900">
            {MONTHS[month - 1]} {year}
          </span>
        </div>
        <div>
          <span className="text-slate-500">Total School Working Days:</span>{' '}
          <span className="font-mono tabular-nums font-bold text-[#0B1F3A]">
            {workingDays.length}
          </span>
        </div>
        <div>
          <span className="text-slate-500">Minimum Policy Threshold:</span>{' '}
          <span className="font-mono tabular-nums font-semibold text-slate-900">
            {data.settings.minAttendanceThreshold}%
          </span>
        </div>
      </div>

      {/* Student-wise Attendance Calendar */}
      {calendarReport && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Calendar className="w-4 h-4 text-[#0B1F3A]" />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Attendance Calendar — {calendarReport.student.fullName}
                </h2>
                <p className="text-xs text-slate-500">
                  Roll {calendarReport.student.rollNumber} · {calendarReport.className} Section{' '}
                  {calendarReport.sectionName} · {calendarReport.attendancePercentage.toFixed(1)}%
                </p>
              </div>
            </div>

            {/* Color Legend */}
            <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-700">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-emerald-500 inline-block" /> Present
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-red-500 inline-block" /> Absent
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-yellow-400 inline-block" /> Leave
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-orange-500 inline-block" /> Late
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-slate-300 inline-block" /> Holiday / Closed
              </span>
            </div>
          </div>

          <div className="grid grid-cols-7 sm:grid-cols-10 md:grid-cols-16 gap-1.5">
            {allMonthDates.map((d) => {
              const dayNum = d.slice(-2);
              const state = calendarReport.dayStatusMap[d];
              const colorClass = {
                present: 'bg-emerald-500 text-white border-emerald-600',
                absent: 'bg-red-500 text-white border-red-600',
                leave: 'bg-yellow-400 text-slate-950 border-yellow-500',
                late: 'bg-orange-500 text-white border-orange-600',
                holiday: 'bg-slate-200 text-slate-600 border-slate-300',
                closed: 'bg-slate-200 text-slate-600 border-slate-300',
                unmarked: 'bg-white text-slate-500 border-slate-200',
              }[state];

              return (
                <div
                  key={d}
                  title={`${d}: ${state}`}
                  className={cn(
                    'border rounded-md py-2 px-1 text-center font-mono tabular-nums text-xs font-semibold',
                    colorClass
                  )}
                >
                  {dayNum}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Report Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-5 py-3">Roll No</th>
                <th className="px-4 py-3">Student Name</th>
                <th className="px-4 py-3">Class / Section</th>
                <th className="px-4 py-3 text-right">Working</th>
                <th className="px-4 py-3 text-right">Present</th>
                <th className="px-4 py-3 text-right">Absent</th>
                <th className="px-4 py-3 text-right">Leave</th>
                <th className="px-4 py-3 text-right">Late</th>
                <th className="px-5 py-3 text-right">Attendance %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reports.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-5 py-10 text-center text-slate-500">
                    No active students match the selected filters.
                  </td>
                </tr>
              ) : (
                reports.map((r) => {
                  const belowThreshold =
                    r.workingDays > 0 &&
                    r.attendancePercentage < data.settings.minAttendanceThreshold;
                  return (
                    <tr
                      key={r.student.id}
                      onClick={() => setCalendarStudentId(r.student.id)}
                      className={cn(
                        'hover:bg-slate-50 cursor-pointer transition-colors',
                        calendarReport?.student.id === r.student.id ? 'bg-blue-50/40' : ''
                      )}
                    >
                      <td className="px-5 py-3 font-mono tabular-nums font-medium text-slate-800">
                        {r.student.rollNumber}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {r.student.fullName}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {r.className} · {r.sectionName}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600">
                        {r.workingDays}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 font-semibold">
                        {r.presentDays}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-red-700 font-semibold">
                        {r.absentDays}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-amber-700 font-semibold">
                        {r.leaveDays}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-orange-700 font-semibold">
                        {r.lateDays}
                      </td>
                      <td
                        className={cn(
                          'px-5 py-3 text-right font-mono tabular-nums font-bold',
                          belowThreshold ? 'text-red-700' : 'text-slate-900'
                        )}
                      >
                        {r.attendancePercentage.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
