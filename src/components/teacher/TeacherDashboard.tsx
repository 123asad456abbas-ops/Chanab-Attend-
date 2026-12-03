import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  CheckCheck,
  Lock,
  Megaphone,
  RotateCcw,
  Save,
  Search,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SchoolDataState } from '../../hooks/useSchoolData';
import { saveAttendanceBatch } from '../../lib/firestoreService';
import {
  cn,
  formatTime12h,
  getLivePeriodState,
  getTimeInTimezone,
  isDateClosedOrHoliday,
} from '../../lib/utils';
import { AttendanceRecord, AttendanceStatus, Student } from '../../types';
import { ConfirmDialog, EmptyState, StatusNotice } from '../shared/UiPrimitives';
import { TeacherAddStudentModal } from './TeacherAddStudentModal';
import { TimetablePanel } from './TimetablePanel';

const STATUS_BUTTONS: {
  value: AttendanceStatus;
  label: string;
  short: string;
  activeClass: string;
  idleClass: string;
}[] = [
  {
    value: 'present',
    label: 'Present',
    short: 'P',
    activeClass: 'bg-emerald-600 text-white border-emerald-700',
    idleClass: 'bg-white text-emerald-800 border-slate-200 hover:bg-emerald-50',
  },
  {
    value: 'absent',
    label: 'Absent',
    short: 'A',
    activeClass: 'bg-red-600 text-white border-red-700',
    idleClass: 'bg-white text-red-800 border-slate-200 hover:bg-red-50',
  },
  {
    value: 'leave',
    label: 'Leave',
    short: 'L',
    activeClass: 'bg-yellow-400 text-slate-950 border-yellow-500',
    idleClass: 'bg-white text-amber-800 border-slate-200 hover:bg-yellow-50',
  },
  {
    value: 'late',
    label: 'Late',
    short: 'Lt',
    activeClass: 'bg-orange-500 text-white border-orange-600',
    idleClass: 'bg-white text-orange-800 border-slate-200 hover:bg-orange-50',
  },
];

export function TeacherDashboard({
  data,
  initialSectionId,
}: {
  data: SchoolDataState;
  initialSectionId?: string;
}) {
  const { account, teacherProfile, isOffline } = useAuth();

  // Live school clock ticking every 15 seconds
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

  const [selectedSectionId, setSelectedSectionId] = useState<string>(initialSectionId || '');
  const [selectedDate, setSelectedDate] = useState<string>(nowInfo.dateStr);
  const [sessionId, setSessionId] = useState<string>('daily');
  const [studentSearch, setStudentSearch] = useState('');

  // Draft attendance & undo stack
  const [draftStatuses, setDraftStatuses] = useState<Record<string, AttendanceStatus>>({});
  const [undoStack, setUndoStack] = useState<Record<string, AttendanceStatus>[]>([]);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [addStudentOpen, setAddStudentOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveBanner, setSaveBanner] = useState<{
    type: 'success' | 'error' | 'warning';
    text: string;
  } | null>(null);

  // Sync when navigated with a pre-selected section
  useEffect(() => {
    if (initialSectionId && data.sections.some((s) => s.id === initialSectionId)) {
      setSelectedSectionId(initialSectionId);
    }
  }, [initialSectionId, data.sections]);

  // Default to first assigned section
  useEffect(() => {
    if (data.sections.length > 0 && !data.sections.some((s) => s.id === selectedSectionId)) {
      setSelectedSectionId(data.sections[0].id);
    }
  }, [data.sections, selectedSectionId]);

  const activeSection = useMemo(
    () => data.sections.find((s) => s.id === selectedSectionId) || null,
    [data.sections, selectedSectionId]
  );

  const sectionStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return data.students
      .filter((st) => st.sectionId === selectedSectionId && st.status === 'active')
      .filter((st) =>
        q
          ? st.fullName.toLowerCase().includes(q) ||
            st.rollNumber.toLowerCase().includes(q) ||
            st.studentCode.toLowerCase().includes(q)
          : true
      )
      .sort((a, b) => a.rollNumber.localeCompare(b.rollNumber, undefined, { numeric: true }));
  }, [data.students, selectedSectionId, studentSearch]);

  const existingRecordsMap = useMemo(() => {
    const map: Record<string, AttendanceRecord> = {};
    data.attendance
      .filter(
        (a) =>
          a.sectionId === selectedSectionId &&
          a.date === selectedDate &&
          a.sessionId === sessionId
      )
      .forEach((a) => {
        map[a.studentId] = a;
      });
    return map;
  }, [data.attendance, selectedSectionId, selectedDate, sessionId]);

  const alreadySavedCount = Object.keys(existingRecordsMap).length;
  const teacherEditingEnabled = data.settings.lockSavedAttendance !== true;
  const isLockedExisting = alreadySavedCount > 0 && !teacherEditingEnabled;
  const isStudentRowLocked = (studentId: string) =>
    !teacherEditingEnabled && Boolean(existingRecordsMap[studentId]);

  const contextKey = `${selectedSectionId}::${selectedDate}::${sessionId}`;
  const lastContextKeyRef = useRef<string>('');
  const hasUnsavedRef = useRef(false);
  hasUnsavedRef.current = hasUnsavedChanges;

  // Hydrate draft statuses cleanly when switching class/date/session or when DB syncs while idle
  useEffect(() => {
    const contextChanged = lastContextKeyRef.current !== contextKey;
    if (contextChanged) {
      lastContextKeyRef.current = contextKey;
      const next: Record<string, AttendanceStatus> = {};
      Object.values(existingRecordsMap).forEach((rec) => {
        next[rec.studentId] = rec.status;
      });
      setDraftStatuses(next);
      setUndoStack([]);
      setHasUnsavedChanges(false);
      setSaveBanner(null);
    } else if (!hasUnsavedRef.current) {
      const next: Record<string, AttendanceStatus> = {};
      Object.values(existingRecordsMap).forEach((rec) => {
        next[rec.studentId] = rec.status;
      });
      setDraftStatuses(next);
    }
  }, [contextKey, existingRecordsMap]);

  const holidayCheck = isDateClosedOrHoliday(
    selectedDate,
    data.settings.weeklyClosedDays || [],
    data.holidays
  );

  const pushUndoAndSet = (updater: (prev: Record<string, AttendanceStatus>) => Record<string, AttendanceStatus>) => {
    if (holidayCheck.closed) return;
    setDraftStatuses((prev) => {
      setUndoStack((stack) => [...stack.slice(-24), prev]);
      return updater(prev);
    });
    setHasUnsavedChanges(true);
    setSaveBanner(null);
  };

  const handleSetStatus = (studentId: string, status: AttendanceStatus) => {
    if (isStudentRowLocked(studentId)) return;
    pushUndoAndSet((prev) => ({ ...prev, [studentId]: status }));
  };

  const handleMarkAll = (status: AttendanceStatus) => {
    pushUndoAndSet((prev) => {
      const next = { ...prev };
      sectionStudents.forEach((s) => {
        if (!isStudentRowLocked(s.id)) {
          next[s.id] = status;
        }
      });
      return next;
    });
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((stack) => stack.slice(0, -1));
    setDraftStatuses(previous);
    setHasUnsavedChanges(true);
  };

  const summary = useMemo(() => {
    let present = 0;
    let absent = 0;
    let leave = 0;
    let late = 0;
    let unmarked = 0;
    const allClassStudents = data.students.filter(
      (st) => st.sectionId === selectedSectionId && st.status === 'active'
    );

    allClassStudents.forEach((st) => {
      const status = draftStatuses[st.id];
      if (status === 'present') present++;
      else if (status === 'absent') absent++;
      else if (status === 'leave') leave++;
      else if (status === 'late') late++;
      else unmarked++;
    });

    return { total: allClassStudents.length, present, absent, leave, late, unmarked };
  }, [data.students, selectedSectionId, draftStatuses]);

  const handleRequestSave = () => {
    if (holidayCheck.closed) {
      setSaveBanner({
        type: 'warning',
        text: `Attendance is disabled on ${selectedDate} (${holidayCheck.reason}).`,
      });
      return;
    }
    const entries = data.students.filter(
      (st) =>
        st.sectionId === selectedSectionId &&
        st.status === 'active' &&
        draftStatuses[st.id] &&
        !isStudentRowLocked(st.id)
    );
    if (entries.length === 0) {
      setSaveBanner({
        type: 'warning',
        text: isLockedExisting
          ? 'Saved attendance for this session is locked by administrator policy.'
          : 'Please mark attendance for at least one student before saving.',
      });
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirmSave = async () => {
    if (!account || !activeSection) return;
    const allActive = data.students.filter(
      (st) => st.sectionId === selectedSectionId && st.status === 'active'
    );
    const entries: { student: Student; status: AttendanceStatus }[] = [];
    allActive.forEach((st) => {
      const status = draftStatuses[st.id];
      if (status) entries.push({ student: st, status });
    });

    setSaving(true);
    try {
      if (isOffline) {
        throw new Error('No internet connection detected.');
      }
      const res = await saveAttendanceBatch({
        entries,
        classId: activeSection.classId,
        sectionId: activeSection.id,
        date: selectedDate,
        sessionId,
        existingRecordsMap,
        actor: {
          uid: account.uid,
          email: account.email,
          name: account.displayName,
          role: account.role,
          teacherId: teacherProfile?.id,
        },
        allowCorrection: teacherEditingEnabled,
      });

      setHasUnsavedChanges(false);
      setUndoStack([]);
      setConfirmOpen(false);
      setSaveBanner({
        type: 'success',
        text:
          res.created === 0 && res.updated === 0
            ? `Attendance is already up to date for ${selectedDate}.`
            : `Attendance saved to cloud (${res.created} new, ${res.updated} updated) for ${selectedDate}.`,
      });
    } catch (err) {
      setConfirmOpen(false);
      setSaveBanner({
        type: 'error',
        text: `ATTENDANCE NOT SAVED — Changes remain unsaved locally. ${
          err instanceof Error ? err.message : 'Please check your connection and try again.'
        }`,
      });
    } finally {
      setSaving(false);
    }
  };

  const activeAnnouncements = data.announcements.filter((a) => a.status === 'published');
  const upcomingHolidays = data.holidays
    .filter((h) => h.status === 'active' && h.date >= nowInfo.dateStr)
    .slice(0, 3);

  return (
    <div className="space-y-6">
      {/* Page Intro & Live Period Summary Bar */}
      <div className="bg-gradient-to-br from-white via-white to-[#F2F8FF] border border-[#D6E8FF] rounded-[22px] shadow-card-blue p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg sm:text-xl font-bold font-display text-[#0F172A]">
            Mark Student Attendance
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B] mt-0.5">
            {nowInfo.displayDate} · Assigned Sections:{' '}
            {data.sections.length > 0
              ? data.sections.map((s) => `${s.className} (${s.name})`).join(', ')
              : 'None assigned yet'}
          </p>
        </div>
          <div className="flex flex-wrap items-center gap-4 text-xs border-t md:border-t-0 pt-3 md:pt-0 border-[#E6F0FD]">
            <div>
              <span className="text-[#64748B] block">Current Period</span>
              <span className="font-semibold text-[#0F172A]">
                {livePeriodState.currentSlot
                  ? `${livePeriodState.currentSlot.name} (${formatTime12h(
                      livePeriodState.currentSlot.startTime
                    )} – ${formatTime12h(livePeriodState.currentSlot.endTime)})`
                  : 'Outside Active Period'}
              </span>
            </div>
            <div className="pl-4 border-l border-[#D6E8FF]">
              <span className="text-[#64748B] block">Upcoming</span>
              <span className="font-semibold text-[#0F172A]">
                {livePeriodState.nextSlot ? livePeriodState.nextSlot.name : 'End of Day'}
              </span>
            </div>
          </div>
        </div>

        {/* Announcements & Holiday Banners */}
        {(activeAnnouncements.length > 0 || upcomingHolidays.length > 0) && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeAnnouncements.length > 0 && (
              <div className="bg-white border border-[#D6E8FF] rounded-[20px] shadow-card-blue p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#0369A1]">
                  <Megaphone className="w-4 h-4" />
                  <span>School Announcements</span>
                </div>
                {activeAnnouncements.slice(0, 2).map((a) => (
                  <div key={a.id} className="text-xs text-slate-700 pt-1.5 border-t border-[#EFF6FF]">
                    <span className="font-semibold text-[#0F172A]">{a.title}:</span> {a.message}
                  </div>
                ))}
              </div>
            )}

            {upcomingHolidays.length > 0 && (
              <div className="bg-white border border-[#D6E8FF] rounded-[20px] shadow-card-blue p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#0369A1]">
                  <CalendarDays className="w-4 h-4" />
                  <span>Declared Holidays</span>
                </div>
                {upcomingHolidays.map((h) => (
                  <div
                    key={h.id}
                    className="text-xs text-slate-700 pt-1.5 border-t border-[#EFF6FF] flex items-center justify-between gap-2"
                  >
                    <span className="font-semibold text-[#0F172A]">{h.title}</span>
                    <span className="font-mono tabular-nums text-[#0369A1] bg-[#EFF6FF] px-2 py-0.5 rounded-md">
                      {h.date}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Main 2-Column Workspace: Left Attendance Marking + Right Fixed Timetable */}
        <div className="flex flex-col-reverse lg:flex-row items-start gap-6">
          {/* Left Workspace */}
          <div className="flex-1 w-full min-w-0 space-y-5">
            {data.sections.length === 0 ? (
              <EmptyState
                title="No Classes Assigned Yet"
                description="Your account is verified, but the school administrator has not assigned any class sections to you yet."
              />
            ) : (
              <>
                {/* Class, Date & Session Controls */}
                <div className="bg-white border border-[#D6E8FF] rounded-[22px] shadow-card-blue p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#475569] mb-1">
                      Assigned Class &amp; Section
                    </label>
                    <select
                      value={selectedSectionId}
                      onChange={(e) => setSelectedSectionId(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-medium bg-[#F4F9FF] border border-[#D6E8FF] rounded-xl focus:outline-none focus:bg-white focus:border-[#0284C7]"
                    >
                      {data.sections.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.className} — {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#475569] mb-1">
                      Attendance Date
                    </label>
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-[#F4F9FF] border border-[#D6E8FF] rounded-xl focus:outline-none focus:bg-white focus:border-[#0284C7]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#475569] mb-1">
                      Register Session
                    </label>
                    <select
                      value={sessionId}
                      onChange={(e) => setSessionId(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-[#F4F9FF] border border-[#D6E8FF] rounded-xl focus:outline-none focus:bg-white focus:border-[#0284C7]"
                    >
                      <option value="daily">Daily Morning Register</option>
                      {livePeriodState.todaySlots
                        .filter((s) => s.type === 'period')
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({formatTime12h(s.startTime)})
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#475569] mb-1">
                      Search Student
                    </label>
                    <div className="relative">
                      <Search className="w-4 h-4 text-[#0284C7]/70 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={studentSearch}
                        onChange={(e) => setStudentSearch(e.target.value)}
                        placeholder="Name or Roll No..."
                        className="w-full pl-9 pr-3 py-2 text-sm bg-[#F4F9FF] border border-[#D6E8FF] rounded-xl focus:outline-none focus:bg-white focus:border-[#0284C7]"
                      />
                    </div>
                  </div>
                </div>

                {/* Holiday Lock Banner */}
                {holidayCheck.closed && (
                  <div className="bg-slate-900 text-white rounded-xl p-4 flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-sm font-bold">
                        Attendance Marking Disabled — {holidayCheck.reason}
                      </div>
                      <div className="text-xs text-slate-300 mt-0.5">
                        {selectedDate} is marked as a school holiday or weekly closing day. It will not be counted as an absent day or working day.
                      </div>
                    </div>
                  </div>
                )}

                {/* Existing Saved Status Notice */}
                {!holidayCheck.closed && alreadySavedCount > 0 && (
                  <div
                    className={cn(
                      'rounded-xl p-4 border flex items-start gap-3 text-sm',
                      isLockedExisting
                        ? 'bg-blue-50 border-blue-200 text-blue-950'
                        : 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                    )}
                  >
                    {isLockedExisting ? (
                      <Lock className="w-4 h-4 mt-0.5 shrink-0" />
                    ) : (
                      <CheckCheck className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                    )}
                    <div>
                      <span className="font-semibold">
                        Saved attendance loaded ({alreadySavedCount}{' '}
                        {alreadySavedCount === 1 ? 'student' : 'students'}).
                      </span>{' '}
                      {isLockedExisting
                        ? 'Editing saved entries is currently locked by administrator policy.'
                        : 'You can edit Present, Absent, Leave, or Late anytime and click Save Attendance to update (all edits are logged in Audit History).'}
                    </div>
                  </div>
                )}

                {saveBanner && (
                  <StatusNotice
                    type={saveBanner.type}
                    message={saveBanner.text}
                    onDismiss={() => setSaveBanner(null)}
                  />
                )}

                {/* Live Summary + Bulk Controls */}
                <div className="bg-white border border-[#D6E8FF] rounded-[22px] shadow-card-blue p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-4 text-xs font-medium">
                      <span className="text-[#64748B]">
                        Total: <strong className="font-mono tabular-nums text-[#0F172A]">{summary.total}</strong>
                      </span>
                      <span className="text-emerald-700">
                        Present: <strong className="font-mono tabular-nums">{summary.present}</strong>
                      </span>
                      <span className="text-rose-700">
                        Absent: <strong className="font-mono tabular-nums">{summary.absent}</strong>
                      </span>
                      <span className="text-amber-700">
                        Leave: <strong className="font-mono tabular-nums">{summary.leave}</strong>
                      </span>
                      <span className="text-orange-700">
                        Late: <strong className="font-mono tabular-nums">{summary.late}</strong>
                      </span>
                      {summary.unmarked > 0 && (
                        <span className="text-[#64748B]">
                          Unmarked: <strong className="font-mono tabular-nums">{summary.unmarked}</strong>
                        </span>
                      )}
                    </div>

                    {hasUnsavedChanges && (
                      <span className="text-xs font-semibold text-amber-700">
                        Unsaved changes pending
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-[#EFF6FF]">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={holidayCheck.closed || sectionStudents.length === 0}
                        onClick={() => handleMarkAll('present')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>Mark All Present</span>
                      </button>

                      <button
                        type="button"
                        disabled={holidayCheck.closed || sectionStudents.length === 0}
                        onClick={() => handleMarkAll('absent')}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-rose-50 text-rose-800 border border-rose-200 rounded-xl hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Mark All Absent</span>
                      </button>

                      <button
                        type="button"
                        disabled={undoStack.length === 0 || holidayCheck.closed}
                        onClick={handleUndo}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white text-slate-700 border border-[#D6E8FF] rounded-xl hover:bg-[#F4F9FF] disabled:opacity-40 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Undo Last Change</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setAddStudentOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#EFF6FF] text-[#0369A1] border border-[#CFE4FF] rounded-xl hover:bg-[#E0F2FE] cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Add Student</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={holidayCheck.closed || saving || summary.total === 0}
                      onClick={handleRequestSave}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0369A1] text-white text-sm font-semibold rounded-xl hover:bg-[#075985] disabled:opacity-50 cursor-pointer shadow-xs transition-colors"
                    >
                      <Save className="w-4 h-4" />
                      <span>
                        {saving
                          ? 'Saving...'
                          : alreadySavedCount > 0 && hasUnsavedChanges
                          ? 'Update Attendance'
                          : 'Save Attendance'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Student Attendance List — Responsive Cards on Mobile + Clean Rows on Desktop */}
                {sectionStudents.length === 0 ? (
                  <EmptyState
                    title="No students in this section"
                    description={
                      studentSearch.trim()
                        ? 'No active students match your search in this section.'
                        : 'Add a new student directly to this section to start marking attendance.'
                    }
                    actionLabel={studentSearch.trim() ? undefined : 'Add New Student'}
                    onAction={studentSearch.trim() ? undefined : () => setAddStudentOpen(true)}
                  />
                ) : (
                  <div className="space-y-3 md:space-y-0 md:bg-white md:border md:border-[#D6E8FF] md:rounded-[22px] md:shadow-card-blue md:overflow-hidden md:divide-y md:divide-[#EFF6FF]">
                    {sectionStudents.map((st) => {
                      const currentStatus = draftStatuses[st.id];
                      const isSavedInDb = Boolean(existingRecordsMap[st.id]);

                      return (
                        <div
                          key={st.id}
                          className="bg-white border border-[#D6E8FF] md:border-0 rounded-[20px] md:rounded-none shadow-card-blue md:shadow-none p-4 md:px-5 md:py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-11 h-11 md:w-10 md:h-10 rounded-xl bg-[#E0F2FE] border border-[#BAE6FD] text-[#0369A1] font-mono tabular-nums font-bold text-sm flex items-center justify-center shrink-0">
                              {st.rollNumber}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm sm:text-base font-bold text-[#0F172A] truncate">
                                {st.fullName}
                              </div>
                              <div className="text-xs text-[#64748B] flex items-center gap-2">
                                {st.fatherName && <span className="truncate">{st.fatherName}</span>}
                                {isSavedInDb && (
                                  <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                    <Check className="w-3 h-3" /> Saved
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* 4 Touch-Friendly Status Buttons */}
                          <div className="grid grid-cols-4 gap-2 w-full md:w-auto shrink-0">
                            {STATUS_BUTTONS.map((btn) => {
                              const active = currentStatus === btn.value;
                              const rowDisabled = holidayCheck.closed || isStudentRowLocked(st.id);
                              return (
                                <button
                                  key={btn.value}
                                  type="button"
                                  disabled={rowDisabled}
                                  onClick={() => handleSetStatus(st.id, btn.value)}
                                  className={cn(
                                    'min-h-[44px] px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl border transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap',
                                    active ? btn.activeClass : btn.idleClass
                                  )}
                                >
                                  {btn.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Right Fixed Timetable Panel on Desktop, Collapsible on Mobile */}
          <div className="w-full lg:w-80 lg:sticky lg:top-24 shrink-0">
            <TimetablePanel
              liveState={livePeriodState}
              displayClock={nowInfo.displayClock}
              timezone={data.settings.timezone}
            />
          </div>
        </div>

      {/* Pre-Save Confirmation Summary Modal */}
      <ConfirmDialog
        open={confirmOpen}
        title="Confirm Attendance Submission"
        message={`Save attendance for ${activeSection?.className} — ${activeSection?.name} on ${selectedDate}?`}
        confirmLabel="Confirm & Save"
        busy={saving}
        onConfirm={handleConfirmSave}
        onCancel={() => setConfirmOpen(false)}
      >
        <div className="grid grid-cols-2 gap-2.5 p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs">
          <div className="text-emerald-800 font-semibold">
            Present: <span className="font-mono tabular-nums">{summary.present}</span>
          </div>
          <div className="text-red-800 font-semibold">
            Absent: <span className="font-mono tabular-nums">{summary.absent}</span>
          </div>
          <div className="text-amber-800 font-semibold">
            Leave: <span className="font-mono tabular-nums">{summary.leave}</span>
          </div>
          <div className="text-orange-800 font-semibold">
            Late: <span className="font-mono tabular-nums">{summary.late}</span>
          </div>
          {summary.unmarked > 0 && (
            <div className="col-span-2 text-amber-700 pt-1 border-t border-slate-200">
              Note: {summary.unmarked} student(s) are still unmarked and will not be saved.
            </div>
          )}
        </div>
      </ConfirmDialog>

      <TeacherAddStudentModal
        open={addStudentOpen}
        data={data}
        defaultSectionId={selectedSectionId}
        onClose={() => setAddStudentOpen(false)}
        onSuccess={(studentName, secId) => {
          setSelectedSectionId(secId);
          setSaveBanner({
            type: 'success',
            text: `Added student "${studentName}" to the class roster. You can now mark their attendance.`,
          });
        }}
      />
    </div>
  );
}
