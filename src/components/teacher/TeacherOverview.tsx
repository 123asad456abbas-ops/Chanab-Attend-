import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckSquare,
  Clock,
  GraduationCap,
  Megaphone,
  MessageSquare,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SchoolDataState } from '../../hooks/useSchoolData';
import { cn, formatTime12h, getLivePeriodState, getTimeInTimezone } from '../../lib/utils';
import { TeacherTab } from '../../types';
import { KpiCard } from '../shared/UiPrimitives';

export function TeacherOverview({
  data,
  onNavigate,
}: {
  data: SchoolDataState;
  onNavigate: (tab: TeacherTab, sectionId?: string) => void;
}) {
  const { account, teacherProfile } = useAuth();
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

  const activeStudents = useMemo(
    () => data.students.filter((s) => s.status === 'active'),
    [data.students]
  );

  const todayMarkedCount = useMemo(() => {
    const todayStudentIds = new Set(
      data.attendance.filter((a) => a.date === nowInfo.dateStr).map((a) => a.studentId)
    );
    return todayStudentIds.size;
  }, [data.attendance, nowInfo.dateStr]);

  const publishedAnnouncements = useMemo(
    () => data.announcements.filter((a) => a.status === 'published'),
    [data.announcements]
  );

  const readAnnouncementIds = useMemo(
    () => new Set(data.announcementReads.map((r) => r.announcementId)),
    [data.announcementReads]
  );

  const upcomingHolidays = useMemo(
    () => data.holidays.filter((h) => h.status === 'active' && h.date >= nowInfo.dateStr).slice(0, 4),
    [data.holidays, nowInfo.dateStr]
  );

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {nowInfo.displayDate} · {data.settings.academicYear}
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            Welcome back, {account?.displayName}
          </h1>
          <p className="text-sm text-slate-500">
            {teacherProfile?.employeeId ? `Employee ID: ${teacherProfile.employeeId}` : 'Faculty Member'}
            {teacherProfile?.subject ? ` · Subject: ${teacherProfile.subject}` : ''}
            {data.sections.length > 0
              ? ` · ${data.sections.length} Assigned Section(s)`
              : ' · Awaiting section assignment'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0B1F3A] text-white text-sm font-semibold rounded-lg hover:bg-[#132E53] cursor-pointer"
          >
            <CheckSquare className="w-4 h-4" />
            <span>Mark Today&apos;s Attendance</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('messages')}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-white text-slate-700 border border-slate-300 text-sm font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <MessageSquare className="w-4 h-4" />
            <span>Messages</span>
            {data.unreadMessagesCount > 0 && (
              <span className="text-xs font-mono font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">
                {data.unreadMessagesCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* KPI Summary Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          label="Assigned Sections"
          value={data.sections.length}
          hint={
            data.sections.length > 0
              ? data.sections.map((s) => `${s.className} (${s.name})`).slice(0, 2).join(', ')
              : 'No sections assigned yet'
          }
          icon={<BookOpen className="w-4 h-4" />}
        />
        <KpiCard
          label="My Active Students"
          value={activeStudents.length}
          hint={`${todayMarkedCount} marked today`}
          icon={<GraduationCap className="w-4 h-4" />}
          accent="emerald"
        />
        <KpiCard
          label="Unread Announcements"
          value={data.unreadAnnouncementsCount}
          hint={`${publishedAnnouncements.length} total announcements`}
          icon={<Megaphone className="w-4 h-4" />}
          accent={data.unreadAnnouncementsCount > 0 ? 'amber' : 'slate'}
        />
        <KpiCard
          label="Unread Messages"
          value={data.unreadMessagesCount}
          hint="Group & private chats"
          icon={<MessageSquare className="w-4 h-4" />}
          accent={data.unreadMessagesCount > 0 ? 'amber' : 'slate'}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Assigned Sections Quick Access */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Assigned Classes &amp; Sections</h2>
              <p className="text-xs text-slate-500">
                Select a section to view roster or mark daily attendance.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('classes')}
              className="text-xs font-semibold text-[#0B1F3A] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {data.sections.length === 0 ? (
            <div className="p-6 text-center border border-dashed border-slate-200 rounded-lg text-xs text-slate-500">
              No classes or sections are assigned to your profile yet. Ask your school administrator to assign sections to you.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {data.sections.map((sec) => {
                const count = activeStudents.filter((s) => s.sectionId === sec.id).length;
                const marked = new Set(
                  data.attendance
                    .filter((a) => a.sectionId === sec.id && a.date === nowInfo.dateStr)
                    .map((a) => a.studentId)
                ).size;
                return (
                  <div
                    key={sec.id}
                    className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-slate-300"
                  >
                    <div>
                      <div className="text-xs font-medium text-slate-500">{sec.className}</div>
                      <div className="text-base font-bold text-slate-900 mt-0.5">{sec.name}</div>
                      <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                        {count} students · {marked} marked today
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('attendance', sec.id)}
                      className="w-full py-2 px-3 text-xs font-semibold bg-slate-50 hover:bg-[#0B1F3A] text-slate-800 hover:text-white border border-slate-200 rounded-lg transition-colors cursor-pointer"
                    >
                      Mark Attendance
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column: Live Period + Announcements + Holidays */}
        <div className="lg:col-span-5 space-y-5">
          {/* Live Period Card */}
          <div className="bg-[#0B1F3A] text-white rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Clock className="w-3.5 h-3.5" />
                <span>Live School Schedule</span>
              </span>
              <span className="font-mono tabular-nums">{nowInfo.displayClock}</span>
            </div>
            <div className="text-lg font-bold">
              {livePeriodState.currentSlot
                ? livePeriodState.currentSlot.name
                : livePeriodState.schoolStatus === 'before_hours'
                ? 'Before First Period'
                : livePeriodState.schoolStatus === 'after_hours'
                ? 'School Hours Completed'
                : 'No Schedule Configured'}
            </div>
            <div className="text-xs text-slate-300 flex items-center justify-between gap-2">
              <span>
                {livePeriodState.currentSlot
                  ? `${formatTime12h(livePeriodState.currentSlot.startTime)} – ${formatTime12h(
                      livePeriodState.currentSlot.endTime
                    )}`
                  : livePeriodState.nextSlot
                  ? `Next: ${livePeriodState.nextSlot.name} (${formatTime12h(
                      livePeriodState.nextSlot.startTime
                    )})`
                  : 'All periods finished for today'}
              </span>
              {livePeriodState.currentSlot && (
                <span className="font-mono tabular-nums font-semibold text-white">
                  {livePeriodState.remainingMinutes}m left
                </span>
              )}
            </div>
          </div>

          {/* Recent Announcements */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Megaphone className="w-4 h-4 text-[#0B1F3A]" />
                <span>Recent Announcements</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('announcements')}
                className="text-xs font-semibold text-[#0B1F3A] hover:underline cursor-pointer"
              >
                Open All
              </button>
            </div>
            {publishedAnnouncements.length === 0 ? (
              <p className="text-xs text-slate-500">No announcements for you yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {publishedAnnouncements.slice(0, 3).map((ann) => {
                  const isRead = readAnnouncementIds.has(ann.id);
                  return (
                    <button
                      key={ann.id}
                      type="button"
                      onClick={() => onNavigate('announcements')}
                      className="w-full py-2.5 text-left hover:bg-slate-50 rounded-lg px-1.5 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            'text-xs truncate',
                            isRead ? 'font-medium text-slate-700' : 'font-bold text-slate-900'
                          )}
                        >
                          {ann.title}
                        </span>
                        {!isRead && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 shrink-0">
                            New
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">{ann.message}</div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Upcoming Holidays */}
          {upcomingHolidays.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <CalendarDays className="w-4 h-4 text-[#0B1F3A]" />
                <span>Upcoming Holidays</span>
              </div>
              <div className="divide-y divide-slate-100">
                {upcomingHolidays.map((h) => (
                  <div key={h.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-slate-800 truncate">{h.title}</span>
                    <span className="font-mono tabular-nums text-slate-500 shrink-0">{h.date}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
