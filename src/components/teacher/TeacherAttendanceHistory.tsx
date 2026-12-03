import React, { useMemo, useState } from 'react';
import { History, Search } from 'lucide-react';
import { SchoolDataState } from '../../hooks/useSchoolData';
import { cn, getTimeInTimezone } from '../../lib/utils';
import { AttendanceStatus } from '../../types';
import { EmptyState } from '../shared/UiPrimitives';

const STATUS_BADGE: Record<AttendanceStatus, { label: string; className: string }> = {
  present: { label: 'Present', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  absent: { label: 'Absent', className: 'bg-red-50 text-red-800 border-red-200' },
  leave: { label: 'Leave', className: 'bg-amber-50 text-amber-900 border-amber-200' },
  late: { label: 'Late', className: 'bg-orange-50 text-orange-800 border-orange-200' },
};

export function TeacherAttendanceHistory({ data }: { data: SchoolDataState }) {
  const nowInfo = getTimeInTimezone(data.settings.timezone);
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | AttendanceStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const sectionMap = useMemo(() => {
    const map = new Map<string, string>();
    data.sections.forEach((s) => map.set(s.id, `${s.className} — ${s.name}`));
    return map;
  }, [data.sections]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.attendance.filter((rec) => {
      if (sectionFilter !== 'all' && rec.sectionId !== sectionFilter) return false;
      if (dateFilter && rec.date !== dateFilter) return false;
      if (statusFilter !== 'all' && rec.status !== statusFilter) return false;
      if (
        q &&
        !rec.studentNameSnapshot.toLowerCase().includes(q) &&
        !rec.rollNumberSnapshot.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data.attendance, sectionFilter, dateFilter, statusFilter, searchQuery]);

  const summary = useMemo(() => {
    let present = 0;
    let absent = 0;
    let leave = 0;
    let late = 0;
    filteredRecords.forEach((r) => {
      if (r.status === 'present') present++;
      else if (r.status === 'absent') absent++;
      else if (r.status === 'leave') leave++;
      else if (r.status === 'late') late++;
    });
    return { total: filteredRecords.length, present, absent, leave, late };
  }, [filteredRecords]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Attendance History</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Review saved attendance records across your assigned sections.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSectionFilter('all');
            setDateFilter(dateFilter ? '' : nowInfo.dateStr);
            setStatusFilter('all');
            setSearchQuery('');
          }}
          className="px-3 py-1.5 text-xs font-semibold text-[#0B1F3A] bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer self-start sm:self-auto"
        >
          {dateFilter ? 'Show All Dates' : `Filter Today (${nowInfo.dateStr})`}
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Section</label>
          <select
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
          >
            <option value="all">All Assigned Sections</option>
            {data.sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.className} — {s.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Date</label>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Status</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | AttendanceStatus)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
          >
            <option value="all">All Statuses</option>
            <option value="present">Present</option>
            <option value="absent">Absent</option>
            <option value="leave">Leave</option>
            <option value="late">Late</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Search Student</label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Name or Roll No..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
            />
          </div>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center gap-4 text-xs font-semibold">
        <span className="text-slate-700">
          Records: <span className="font-mono tabular-nums">{summary.total}</span>
        </span>
        <span className="text-emerald-700">
          Present: <span className="font-mono tabular-nums">{summary.present}</span>
        </span>
        <span className="text-red-700">
          Absent: <span className="font-mono tabular-nums">{summary.absent}</span>
        </span>
        <span className="text-amber-700">
          Leave: <span className="font-mono tabular-nums">{summary.leave}</span>
        </span>
        <span className="text-orange-700">
          Late: <span className="font-mono tabular-nums">{summary.late}</span>
        </span>
      </div>

      {/* Records Table */}
      {filteredRecords.length === 0 ? (
        <EmptyState
          icon={<History className="w-6 h-6" />}
          title="No attendance records found"
          description="Try clearing filters or mark attendance for your assigned sections."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Roll No</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Class &amp; Section</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Session</th>
                  <th className="px-4 py-3">Marked By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRecords.slice(0, 200).map((rec) => {
                  const badge = STATUS_BADGE[rec.status] || STATUS_BADGE.present;
                  return (
                    <tr key={rec.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-700">
                        {rec.date}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums font-bold text-[#0B1F3A]">
                        {rec.rollNumberSnapshot}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {rec.studentNameSnapshot}
                      </td>
                      <td className="px-4 py-3 text-slate-600 text-xs">
                        {sectionMap.get(rec.sectionId) || rec.sectionId}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            'inline-block text-xs font-semibold px-2.5 py-0.5 rounded border',
                            badge.className
                          )}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 capitalize">
                        {rec.sessionId}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{rec.markedByName}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {filteredRecords.length > 200 && (
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-xs text-slate-500">
              Showing latest 200 of {filteredRecords.length} records. Use date or section filters to narrow down.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
