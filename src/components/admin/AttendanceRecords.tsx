import React, { useMemo, useState } from 'react';
import { Edit2, History, ClipboardList } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SchoolDataState } from '../../hooks/useSchoolData';
import { updateSingleAttendanceRecord } from '../../lib/firestoreService';
import { cn, getTimeInTimezone } from '../../lib/utils';
import { AttendanceRecord, AttendanceStatus } from '../../types';
import { AttendanceStatusLabel, StatusNotice } from '../shared/UiPrimitives';

export function AttendanceRecords({ data }: { data: SchoolDataState }) {
  const { account } = useAuth();
  const todayStr = getTimeInTimezone(data.settings.timezone).dateStr;

  const [viewMode, setViewMode] = useState<'records' | 'audit'>('records');
  const [dateFilter, setDateFilter] = useState(todayStr);
  const [classFilter, setClassFilter] = useState('all');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | AttendanceStatus>('all');
  const [search, setSearch] = useState('');

  const [editing, setEditing] = useState<AttendanceRecord | null>(null);
  const [editStatus, setEditStatus] = useState<AttendanceStatus>('present');
  const [editNotes, setEditNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.attendance.filter((r) => {
      if (dateFilter && r.date !== dateFilter) return false;
      if (classFilter !== 'all' && r.classId !== classFilter) return false;
      if (sectionFilter !== 'all' && r.sectionId !== sectionFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (q) {
        return (
          r.studentNameSnapshot.toLowerCase().includes(q) ||
          r.rollNumberSnapshot.toLowerCase().includes(q) ||
          r.markedByName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data.attendance, dateFilter, classFilter, sectionFilter, statusFilter, search]);

  const handleSaveCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !account) return;
    setBusy(true);
    try {
      await updateSingleAttendanceRecord(editing, editStatus, editNotes, {
        uid: account.uid,
        email: account.email,
        name: account.displayName,
        role: account.role,
      });
      setNotice({
        type: 'success',
        text: `Updated attendance for ${editing.studentNameSnapshot} and logged to Audit History.`,
      });
      setEditing(null);
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Update failed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Attendance Records &amp; Audit History</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Inspect saved daily attendance registers, make authorized corrections, and review change logs.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setViewMode('records')}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors',
              viewMode === 'records' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            )}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            <span>Records ({filteredRecords.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('audit')}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors',
              viewMode === 'audit' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            )}
          >
            <History className="w-3.5 h-3.5" />
            <span>Audit History ({data.auditLogs.length})</span>
          </button>
        </div>
      </div>

      {notice && (
        <StatusNotice
          type={notice.type}
          message={notice.text}
          onDismiss={() => setNotice(null)}
        />
      )}

      {viewMode === 'records' ? (
        <>
          <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <select
              value={classFilter}
              onChange={(e) => {
                setClassFilter(e.target.value);
                setSectionFilter('all');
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
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            >
              <option value="all">All Sections</option>
              {data.sections
                .filter((s) => classFilter === 'all' || s.classId === classFilter)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.className} — {s.name}
                  </option>
                ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | AttendanceStatus)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            >
              <option value="all">All Statuses</option>
              <option value="present">Present</option>
              <option value="absent">Absent</option>
              <option value="leave">Leave</option>
              <option value="late">Late</option>
            </select>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student or teacher..."
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-4 py-3">Roll No</th>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Class / Section</th>
                    <th className="px-4 py-3">Session</th>
                    <th className="px-4 py-3">Marked By</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Correction</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRecords.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-5 py-10 text-center text-slate-500">
                        No attendance records match the selected filters. Clear the date filter to view all dates.
                      </td>
                    </tr>
                  ) : (
                    filteredRecords.map((rec) => {
                      const cls = data.classes.find((c) => c.id === rec.classId)?.name || '—';
                      const sec = data.sections.find((s) => s.id === rec.sectionId)?.name || '—';
                      return (
                        <tr key={rec.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3 font-mono tabular-nums text-xs text-slate-600">
                            {rec.date}
                          </td>
                          <td className="px-4 py-3 font-mono tabular-nums font-medium text-slate-800">
                            {rec.rollNumberSnapshot}
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-900">
                            {rec.studentNameSnapshot}
                          </td>
                          <td className="px-4 py-3 text-slate-600">
                            {cls} · {sec}
                          </td>
                          <td className="px-4 py-3 text-xs font-mono text-slate-500">
                            {rec.sessionId}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">{rec.markedByName}</td>
                          <td className="px-4 py-3">
                            <AttendanceStatusLabel status={rec.status} />
                          </td>
                          <td className="px-5 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setEditing(rec);
                                setEditStatus(rec.status);
                                setEditNotes(rec.notes || '');
                              }}
                              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                              title="Edit record"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">Action</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-5 py-10 text-center text-slate-500">
                      No audit events recorded yet.
                    </td>
                  </tr>
                ) : (
                  data.auditLogs.slice(0, 100).map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-800">
                        {log.action}
                      </td>
                      <td className="px-4 py-3 text-slate-900">{log.actorName}</td>
                      <td className="px-4 py-3 text-xs capitalize text-slate-500">
                        {log.actorRole}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{log.details}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={handleSaveCorrection}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 shadow-xl space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900">Correct Attendance Record</h3>
            <div className="text-xs text-slate-500">
              {editing.studentNameSnapshot} (Roll {editing.rollNumberSnapshot}) · {editing.date}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as AttendanceStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              >
                <option value="present">Present</option>
                <option value="absent">Absent</option>
                <option value="leave">Leave</option>
                <option value="late">Late</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Correction Note (Optional)
              </label>
              <input
                type="text"
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder="Reason for correction"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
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
                {busy ? 'Saving...' : 'Save Correction'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
