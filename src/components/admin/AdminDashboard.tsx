import React, { useMemo } from 'react';
import { ArrowRight, CalendarDays, Megaphone } from 'lucide-react';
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
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-sm text-amber-950">
            <span className="font-bold">
              {data.pendingTeachersCount} pending teacher registration(s)
            </span>{' '}
            awaiting approval and class assignment.
          </div>
          <button
            type="button"
            onClick={() => onNavigate('teachers')}
            className="px-3.5 py-2 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg hover:bg-[#132E53] whitespace-nowrap self-start sm:self-center"
          >
            Review Applications
          </button>
        </div>
      )}

      {/* Today's Closure / Holiday Alert */}
      {todayHolidayStatus.closed && (
        <div className="bg-slate-900 text-white rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CalendarDays className="w-5 h-5 text-slate-300 mt-0.5 shrink-0" />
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
            className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-xs font-medium rounded-lg whitespace-nowrap self-start sm:self-center"
          >
            Manage Holidays
          </button>
        </div>
      )}

      {/* 8 KPI Statistics Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Total Students</div>
          <div className="text-2xl sm:text-3xl font-bold text-slate-900 mt-2 tabular-nums font-mono">
            {stats.totalStudents}
          </div>
          <div className="text-xs text-slate-400 mt-1">Active enrolled</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Total Teachers</div>
          <div className="text-2xl sm:text-3xl font-bold text-slate-900 mt-2 tabular-nums font-mono">
            {stats.totalTeachers}
          </div>
          <div className="text-xs text-slate-400 mt-1">Active faculty</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Total Classes</div>
          <div className="text-2xl sm:text-3xl font-bold text-slate-900 mt-2 tabular-nums font-mono">
            {stats.totalClasses}
          </div>
          <div className="text-xs text-slate-400 mt-1">{data.sections.length} total sections</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Overall Attendance</div>
          <div className="text-2xl sm:text-3xl font-bold text-[#0B1F3A] mt-2 tabular-nums font-mono">
            {stats.overallPercentage}%
          </div>
          <div className="text-xs text-slate-400 mt-1">Marked today ({todayStr})</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Present Today</div>
          <div className="text-2xl sm:text-3xl font-bold text-emerald-700 mt-2 tabular-nums font-mono">
            {stats.presentToday}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {stats.lateToday > 0 ? `+ ${stats.lateToday} late` : 'On time arrivals'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Absent Today</div>
          <div className="text-2xl sm:text-3xl font-bold text-red-700 mt-2 tabular-nums font-mono">
            {stats.absentToday}
          </div>
          <div className="text-xs text-slate-400 mt-1">Unexcused absences</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Students on Leave</div>
          <div className="text-2xl sm:text-3xl font-bold text-amber-700 mt-2 tabular-nums font-mono">
            {stats.leaveToday}
          </div>
          <div className="text-xs text-slate-400 mt-1">Approved leaves</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Scheduled Holidays</div>
          <div className="text-2xl sm:text-3xl font-bold text-slate-900 mt-2 tabular-nums font-mono">
            {stats.upcomingHolidayCount}
          </div>
          <div className="text-xs text-slate-400 mt-1">Upcoming &amp; today</div>
        </div>
      </div>

      {/* Main Content Split: Class Summary Table + Holidays/Announcements */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Class-Wise Attendance Breakdown */}
        <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Class Attendance Summary</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Live roll-call breakdown for {todayStr}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B1F3A] hover:underline whitespace-nowrap"
            >
              <span>Monthly Reports</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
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
              <tbody className="divide-y divide-slate-100">
                {classBreakdown.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-8 text-center text-sm text-slate-500">
                      No classes configured yet. Open Manage Classes to add classes and sections.
                    </td>
                  </tr>
                ) : (
                  classBreakdown.map((row) => (
                    <tr
                      key={row.cls.id}
                      onClick={() => onNavigate('classes')}
                      className="hover:bg-slate-50/80 cursor-pointer transition-colors"
                    >
                      <td className="px-5 py-3.5 font-semibold text-slate-900">{row.cls.name}</td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-mono text-slate-600">
                        {row.sectionCount}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-mono text-slate-900">
                        {row.studentCount}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-mono text-emerald-700 font-medium">
                        {row.present}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-mono text-red-700 font-medium">
                        {row.absent}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums font-mono text-amber-700 font-medium">
                        {row.leave}
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums font-mono font-semibold text-slate-900">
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
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-slate-900">School Holidays</h2>
              <button
                type="button"
                onClick={() => onNavigate('holidays')}
                className="text-xs font-semibold text-[#0B1F3A] hover:underline"
              >
                Manage
              </button>
            </div>
            {stats.upcomingHolidays.length === 0 ? (
              <p className="text-sm text-slate-500">No upcoming holidays scheduled.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {stats.upcomingHolidays.map((h) => (
                  <div key={h.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">{h.title}</span>
                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        {h.date}
                      </span>
                    </div>
                    {h.description && (
                      <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{h.description}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[#0B1F3A]" />
                <h2 className="text-base font-bold text-slate-900">Published Announcements</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('announcements')}
                className="text-xs font-semibold text-[#0B1F3A] hover:underline"
              >
                Manage
              </button>
            </div>
            {data.announcements.filter((a) => a.status === 'published').length === 0 ? (
              <p className="text-sm text-slate-500">No published school announcements.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.announcements
                  .filter((a) => a.status === 'published')
                  .slice(0, 4)
                  .map((a) => (
                    <div key={a.id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">{a.title}</span>
                        <span className="text-xs font-medium text-slate-500 capitalize">
                          {a.priority}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed line-clamp-2">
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
            className="px-4 py-3 bg-white border border-slate-200 rounded-xl text-left hover:border-[#0B1F3A] transition-colors flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="text-sm font-medium text-slate-800">{item.label}</span>
            <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        ))}
      </div>
    </div>
  );
}
