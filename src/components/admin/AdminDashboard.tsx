import React, { useMemo } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CalendarDays,
  Check,
  Clock,
  Megaphone,
  TrendingUp,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { SchoolDataState } from '../../hooks/useSchoolData';
import { getTimeInTimezone, isDateClosedOrHoliday } from '../../lib/utils';
import { AdminTab } from './AdminLayout';
import { TableSkeleton } from '../shared/UiPrimitives';

export function AdminDashboard({
  data,
  onNavigate,
}: {
  data: SchoolDataState;
  onNavigate: (tab: AdminTab) => void;
}) {
  const nowInfo = getTimeInTimezone(data.settings.timezone);
  const todayStr = nowInfo.dateStr;

  const stats = useMemo(() => {
    const activeStudents = data.students.filter((s) => s.status === 'active');
    const activeTeachers = data.teachers.filter((t) => t.status === 'active');
    const activeClasses = data.classes.filter((c) => c.status === 'active');
    const todayRecords = data.attendance.filter((a) => a.date === todayStr);

    // Deduplicate by studentId in case multiple period sessions exist on same day for dashboard snapshot
    const latestByStudent = new Map<string, string>();
    todayRecords.forEach((r) => latestByStudent.set(r.studentId, r.status));

    let presentToday = 0;
    let absentToday = 0;
    let leaveToday = 0;
    let lateToday = 0;

    latestByStudent.forEach((st) => {
      if (st === 'present') presentToday++;
      else if (st === 'absent') absentToday++;
      else if (st === 'leave') leaveToday++;
      else if (st === 'late') lateToday++;
    });

    const markedCount = presentToday + absentToday + leaveToday + lateToday;
    const overallPercentage =
      markedCount > 0 ? (((presentToday + lateToday) / markedCount) * 100).toFixed(1) : '0.0';

    const activeHolidays = data.holidays.filter((h) => h.status === 'active');
    const upcomingHolidays = activeHolidays.filter((h) => h.date >= todayStr);

    return {
      totalStudents: activeStudents.length,
      totalTeachers: activeTeachers.length,
      totalClasses: activeClasses.length,
      presentToday,
      absentToday,
      leaveToday,
      lateToday,
      overallPercentage,
      upcomingHolidayCount: upcomingHolidays.length,
      upcomingHolidays: upcomingHolidays.slice(0, 4),
    };
  }, [data.students, data.teachers, data.classes, data.attendance, data.holidays, todayStr]);

  const classBreakdown = useMemo(() => {
    const todayRecords = data.attendance.filter((a) => a.date === todayStr);
    return data.classes.map((cls) => {
      const clsSections = data.sections.filter((s) => s.classId === cls.id);
      const clsStudents = data.students.filter((s) => s.classId === cls.id && s.status === 'active');
      const clsAtt = new Map<string, string>();
      todayRecords
        .filter((a) => a.classId === cls.id)
        .forEach((a) => clsAtt.set(a.studentId, a.status));

      let present = 0;
      let absent = 0;
      let leave = 0;
      let late = 0;
      clsAtt.forEach((st) => {
        if (st === 'present') present++;
        else if (st === 'absent') absent++;
        else if (st === 'leave') leave++;
        else if (st === 'late') late++;
      });
      const marked = present + absent + leave + late;
      const pct = marked > 0 ? ((present + late) / marked) * 100 : null;

      return {
        cls,
        sectionCount: clsSections.length,
        studentCount: clsStudents.length,
        present,
        absent,
        leave,
        late,
        pct,
      };
    });
  }, [data.classes, data.sections, data.students, data.attendance, todayStr]);

  const todayHolidayStatus = isDateClosedOrHoliday(
    todayStr,
    data.settings.weeklyClosedDays,
    data.holidays
  );

  if (data.loadingData) {
    return <TableSkeleton rows={6} />;
  }

  return (
    <div className="space-y-6">
      {/* Pending Teacher Approvals Callout */}
      {data.pendingTeachersCount > 0 && (
        <div className="bg-amber-50/95 border border-amber-200 rounded-[20px] shadow-card-blue p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-sm text-amber-950">
            <span className="font-bold">
              {data.pendingTeachersCount} pending teacher registration(s)
            </span>{' '}
            awaiting approval and class assignment.
          </div>
          <button
            type="button"
            onClick={() => onNavigate('teachers')}
            className="px-4 py-2 bg-[#0369A1] text-white text-xs font-semibold rounded-xl hover:bg-[#075985] whitespace-nowrap self-start sm:self-center cursor-pointer transition-colors"
          >
            Review Applications
          </button>
        </div>
      )}

      {/* Today's Closure / Holiday Alert */}
      {todayHolidayStatus.closed && (
        <div className="bg-gradient-to-br from-[#0B1F3A] to-[#0F3560] text-white rounded-[22px] shadow-card-blue p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CalendarDays className="w-5 h-5 text-sky-300 mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-semibold">
                School Closed Today — {todayHolidayStatus.reason}
              </div>
              <div className="text-xs text-slate-300 mt-0.5">
                Attendance marking is automatically disabled for {todayStr} and excluded from working-day calculations.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('holidays')}
            className="px-4 py-2 bg-white/15 hover:bg-white/25 text-xs font-semibold rounded-xl whitespace-nowrap self-start sm:self-center cursor-pointer transition-colors"
          >
            Manage Holidays
          </button>
        </div>
      )}

      {/* 8 KPI Statistics Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 sm:gap-4">
        <article className="metric-card bg-gradient-to-br from-white via-white to-[#F2F8FF] border border-[#D6E8FF] rounded-[22px] p-4 sm:p-5 shadow-card-blue flex flex-col justify-between min-h-[128px]">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#64748B] leading-snug">
              Total Students
            </span>
            <span className="w-8 h-8 rounded-xl bg-[#E0F2FE] border border-[#BAE6FD] flex items-center justify-center text-[#0369A1] shrink-0">
              <Users className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3">
            <div className="text-[28px] sm:text-[32px] font-extrabold font-display tracking-tight text-[#0F172A] leading-none tabular-nums">
              {stats.totalStudents}
            </div>
            <p className="text-[12px] font-medium text-[#64748B] mt-2">Active enrolled</p>
          </div>
        </article>

        <article className="metric-card bg-gradient-to-br from-white via-white to-[#F2F8FF] border border-[#D6E8FF] rounded-[22px] p-4 sm:p-5 shadow-card-blue flex flex-col justify-between min-h-[128px]">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#64748B] leading-snug">
              Total Teachers
            </span>
            <span className="w-8 h-8 rounded-xl bg-[#E0F2FE] border border-[#BAE6FD] flex items-center justify-center text-[#0369A1] shrink-0">
              <UserCheck className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3">
            <div className="text-[28px] sm:text-[32px] font-extrabold font-display tracking-tight text-[#0F172A] leading-none tabular-nums">
              {stats.totalTeachers}
            </div>
            <p className="text-[12px] font-medium text-[#64748B] mt-2">Active faculty</p>
          </div>
        </article>

        <article className="metric-card bg-gradient-to-br from-white via-white to-[#F2F8FF] border border-[#D6E8FF] rounded-[22px] p-4 sm:p-5 shadow-card-blue flex flex-col justify-between min-h-[128px]">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#64748B] leading-snug">
              Total Classes
            </span>
            <span className="w-8 h-8 rounded-xl bg-[#E0F2FE] border border-[#BAE6FD] flex items-center justify-center text-[#0369A1] shrink-0">
              <BookOpen className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3">
            <div className="text-[28px] sm:text-[32px] font-extrabold font-display tracking-tight text-[#0F172A] leading-none tabular-nums">
              {stats.totalClasses}
            </div>
            <p className="text-[12px] font-medium text-[#64748B] mt-2">
              {data.sections.length} total sections
            </p>
          </div>
        </article>

        <article className="metric-card bg-gradient-to-br from-white via-white to-[#F2F8FF] border border-[#D6E8FF] rounded-[22px] p-4 sm:p-5 shadow-card-blue flex flex-col justify-between min-h-[128px]">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#64748B] leading-snug">
              Overall Attendance
            </span>
            <span className="w-8 h-8 rounded-xl bg-[#E0F2FE] border border-[#BAE6FD] flex items-center justify-center text-[#0284C7] shrink-0">
              <TrendingUp className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3">
            <div className="text-[28px] sm:text-[32px] font-extrabold font-display tracking-tight text-[#0284C7] leading-none tabular-nums">
              {stats.overallPercentage}%
            </div>
            <p className="text-[12px] font-medium text-[#64748B] mt-2 truncate">
              Marked today ({todayStr})
            </p>
          </div>
        </article>

        <article className="metric-card bg-gradient-to-br from-white via-white to-[#F2FBF7] border border-[#D6E8FF] rounded-[22px] p-4 sm:p-5 shadow-card-blue flex flex-col justify-between min-h-[128px]">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#64748B] leading-snug">
              Present Today
            </span>
            <span className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 shrink-0">
              <Check className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3">
            <div className="text-[28px] sm:text-[32px] font-extrabold font-display tracking-tight text-emerald-600 leading-none tabular-nums">
              {stats.presentToday}
            </div>
            <p className="text-[12px] font-medium text-[#64748B] mt-2">
              {stats.lateToday > 0 ? `+ ${stats.lateToday} late` : 'On time arrivals'}
            </p>
          </div>
        </article>

        <article className="metric-card bg-gradient-to-br from-white via-white to-[#FFF5F5] border border-[#D6E8FF] rounded-[22px] p-4 sm:p-5 shadow-card-blue flex flex-col justify-between min-h-[128px]">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#64748B] leading-snug">
              Absent Today
            </span>
            <span className="w-8 h-8 rounded-xl bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-600 shrink-0">
              <X className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3">
            <div className="text-[28px] sm:text-[32px] font-extrabold font-display tracking-tight text-rose-600 leading-none tabular-nums">
              {stats.absentToday}
            </div>
            <p className="text-[12px] font-medium text-[#64748B] mt-2">Unexcused absences</p>
          </div>
        </article>

        <article className="metric-card bg-gradient-to-br from-white via-white to-[#FFF9F0] border border-[#D6E8FF] rounded-[22px] p-4 sm:p-5 shadow-card-blue flex flex-col justify-between min-h-[128px]">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#64748B] leading-snug">
              Students on Leave
            </span>
            <span className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600 shrink-0">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3">
            <div className="text-[28px] sm:text-[32px] font-extrabold font-display tracking-tight text-amber-600 leading-none tabular-nums">
              {stats.leaveToday}
            </div>
            <p className="text-[12px] font-medium text-[#64748B] mt-2">Approved leaves</p>
          </div>
        </article>

        <article className="metric-card bg-gradient-to-br from-white via-white to-[#F2F8FF] border border-[#D6E8FF] rounded-[22px] p-4 sm:p-5 shadow-card-blue flex flex-col justify-between min-h-[128px]">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#64748B] leading-snug">
              Scheduled Holidays
            </span>
            <span className="w-8 h-8 rounded-xl bg-[#E0F2FE] border border-[#BAE6FD] flex items-center justify-center text-[#0369A1] shrink-0">
              <Calendar className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3">
            <div className="text-[28px] sm:text-[32px] font-extrabold font-display tracking-tight text-[#0F172A] leading-none tabular-nums">
              {stats.upcomingHolidayCount}
            </div>
            <p className="text-[12px] font-medium text-[#64748B] mt-2">Upcoming &amp; today</p>
          </div>
        </article>
      </div>

      {/* Main Content Split: Class Summary Table + Holidays/Announcements */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Class-Wise Attendance Breakdown */}
        <div className="xl:col-span-2 bg-white border border-[#D6E8FF] rounded-[22px] shadow-card-blue overflow-hidden">
          <div className="px-5 py-4 border-b border-[#D6E8FF] flex items-center justify-between gap-4 bg-gradient-to-r from-white to-[#F4F9FF]">
            <div>
              <h2 className="text-base font-bold text-[#0F172A]">Class Attendance Summary</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Live roll-call breakdown for {todayStr}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0369A1] hover:text-[#0284C7] hover:underline whitespace-nowrap cursor-pointer"
            >
              <span>Monthly Reports</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F4F9FF] text-xs font-semibold text-[#475569] border-b border-[#D6E8FF]">
                <tr>
                  <th className="px-5 py-3">Class</th>
                  <th className="px-4 py-3 text-right">Sections</th>
                  <th className="px-4 py-3 text-right">Students</th>
                  <th className="px-4 py-3 text-right">Present</th>
                  <th className="px-4 py-3 text-right">Absent</th>
                  <th className="px-4 py-3 text-right">Leave</th>
                  <th className="px-5 py-3 text-right">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFF6FF]">
                {classBreakdown.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-8 text-center text-sm text-[#64748B]">
                      No classes configured yet. Open Manage Classes to add classes and sections.
                    </td>
                  </tr>
                ) : (
                  classBreakdown.map((row) => (
                    <tr
                      key={row.cls.id}
                      onClick={() => onNavigate('classes')}
                      className="hover:bg-[#F4F9FF]/80 cursor-pointer transition-colors"
                    >
                      <td className="px-5 py-3.5 font-semibold text-[#0F172A]">{row.cls.name}</td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-mono text-[#64748B]">
                        {row.sectionCount}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-mono text-[#0F172A]">
                        {row.studentCount}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-mono text-emerald-600 font-semibold">
                        {row.present}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-mono text-rose-600 font-semibold">
                        {row.absent}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-mono text-amber-600 font-semibold">
                        {row.leave}
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums font-mono font-bold text-[#0369A1]">
                        {row.pct === null ? '—' : `${row.pct.toFixed(1)}%`}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Column: Holidays & Announcements */}
        <div className="space-y-6">
          <div className="bg-gradient-to-br from-white via-white to-[#F4F9FF] border border-[#D6E8FF] rounded-[22px] shadow-card-blue p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-[#E0F2FE] border border-[#BAE6FD] flex items-center justify-center text-[#0369A1]">
                  <Calendar className="w-3.5 h-3.5" />
                </span>
                <h2 className="text-base font-bold text-[#0F172A]">School Holidays</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('holidays')}
                className="text-xs font-semibold text-[#0369A1] hover:text-[#0284C7] hover:underline cursor-pointer"
              >
                Manage
              </button>
            </div>
            {stats.upcomingHolidays.length === 0 ? (
              <p className="text-sm text-[#64748B]">No upcoming holidays scheduled.</p>
            ) : (
              <div className="divide-y divide-[#EFF6FF]">
                {stats.upcomingHolidays.map((h) => (
                  <div key={h.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#0F172A]">{h.title}</span>
                      <span className="text-xs font-mono tabular-nums text-[#0369A1] bg-[#EFF6FF] px-2 py-0.5 rounded-md">
                        {h.date}
                      </span>
                    </div>
                    {h.description && (
                      <p className="text-xs text-[#64748B] mt-1 line-clamp-2">{h.description}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-gradient-to-br from-white via-white to-[#F4F9FF] border border-[#D6E8FF] rounded-[22px] shadow-card-blue p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-[#E0F2FE] border border-[#BAE6FD] flex items-center justify-center text-[#0369A1]">
                  <Megaphone className="w-3.5 h-3.5" />
                </span>
                <h2 className="text-base font-bold text-[#0F172A]">Published Announcements</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('announcements')}
                className="text-xs font-semibold text-[#0369A1] hover:text-[#0284C7] hover:underline cursor-pointer"
              >
                Manage
              </button>
            </div>
            {data.announcements.filter((a) => a.status === 'published').length === 0 ? (
              <p className="text-sm text-[#64748B]">No published school announcements.</p>
            ) : (
              <div className="divide-y divide-[#EFF6FF]">
                {data.announcements
                  .filter((a) => a.status === 'published')
                  .slice(0, 4)
                  .map((a) => (
                    <div key={a.id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#0F172A]">{a.title}</span>
                        <span className="text-xs font-medium text-[#64748B] capitalize">
                          {a.priority}
                        </span>
                      </div>
                      <p className="text-xs text-[#64748B] mt-1 leading-relaxed line-clamp-2">
                        {a.message}
                      </p>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Quick Navigation Row */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Manage Custom Sections', tab: 'sections' as AdminTab },
          { label: 'Register Students', tab: 'students' as AdminTab },
          { label: 'Publish Announcement', tab: 'announcements' as AdminTab },
          { label: 'View Absence Ranking', tab: 'ranking' as AdminTab },
          { label: 'Security & Backups', tab: 'security' as AdminTab },
        ].map((item) => (
          <button
            key={item.tab}
            type="button"
            onClick={() => onNavigate(item.tab)}
            className="metric-card px-4 py-3.5 bg-gradient-to-br from-white to-[#F4F9FF] border border-[#D6E8FF] rounded-[18px] shadow-card-blue text-left flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="text-xs sm:text-sm font-semibold text-[#0F172A]">{item.label}</span>
            <span className="w-7 h-7 rounded-lg bg-[#EFF6FF] text-[#0284C7] flex items-center justify-center shrink-0">
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
