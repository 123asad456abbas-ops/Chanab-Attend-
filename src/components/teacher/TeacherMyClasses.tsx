import React, { useMemo, useState } from 'react';
import { BookOpen, CheckSquare, GraduationCap, Search, UserPlus } from 'lucide-react';
import { SchoolDataState } from '../../hooks/useSchoolData';
import { cn, getTimeInTimezone } from '../../lib/utils';
import { EmptyState, StatusNotice } from '../shared/UiPrimitives';
import { TeacherAddStudentModal } from './TeacherAddStudentModal';

export function TeacherMyClasses({
  data,
  onMarkAttendance,
}: {
  data: SchoolDataState;
  onMarkAttendance: (sectionId: string) => void;
}) {
  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    data.sections[0]?.id || ''
  );
  const [studentSearch, setStudentSearch] = useState('');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const nowInfo = getTimeInTimezone(data.settings.timezone);

  const activeSection = useMemo(
    () =>
      data.sections.find((s) => s.id === selectedSectionId) ||
      data.sections[0] ||
      null,
    [data.sections, selectedSectionId]
  );

  const roster = useMemo(() => {
    if (!activeSection) return [];
    const q = studentSearch.trim().toLowerCase();
    return data.students
      .filter((st) => st.sectionId === activeSection.id && st.status === 'active')
      .filter((st) =>
        q
          ? st.fullName.toLowerCase().includes(q) ||
            st.rollNumber.toLowerCase().includes(q) ||
            st.studentCode.toLowerCase().includes(q)
          : true
      )
      .sort((a, b) => a.rollNumber.localeCompare(b.rollNumber, undefined, { numeric: true }));
  }, [data.students, activeSection, studentSearch]);

  if (data.sections.length === 0) {
    return (
      <EmptyState
        icon={<BookOpen className="w-6 h-6" />}
        title="No Classes Assigned Yet"
        description="Your teacher account is active, but the administrator has not assigned any class sections to your profile yet."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">My Assigned Classes &amp; Sections</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Inspect your assigned sections, add new students to your roster, and launch attendance marking.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAddModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-sm font-semibold rounded-lg hover:bg-[#132E53] whitespace-nowrap self-start sm:self-center cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          <span>Add New Student</span>
        </button>
      </div>

      {notice && (
        <StatusNotice
          type={notice.type}
          message={notice.text}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* Section Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {data.sections.map((sec) => {
          const isSelected = activeSection?.id === sec.id;
          const totalStudents = data.students.filter(
            (s) => s.sectionId === sec.id && s.status === 'active'
          ).length;
          const markedToday = new Set(
            data.attendance
              .filter((a) => a.sectionId === sec.id && a.date === nowInfo.dateStr)
              .map((a) => a.studentId)
          ).size;

          return (
            <div
              key={sec.id}
              onClick={() => setSelectedSectionId(sec.id)}
              className={cn(
                'rounded-xl border p-5 cursor-pointer transition-colors space-y-4',
                isSelected
                  ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                  : 'bg-white text-slate-900 border-slate-200 hover:border-slate-300'
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div
                    className={cn(
                      'text-xs font-medium',
                      isSelected ? 'text-slate-300' : 'text-slate-500'
                    )}
                  >
                    {sec.className}
                  </div>
                  <div className="text-lg font-bold truncate mt-0.5">{sec.name}</div>
                  {sec.roomNumber && (
                    <div
                      className={cn(
                        'text-xs mt-0.5',
                        isSelected ? 'text-slate-300' : 'text-slate-500'
                      )}
                    >
                      Room {sec.roomNumber}
                    </div>
                  )}
                </div>
                <span
                  className={cn(
                    'text-xs font-mono tabular-nums font-bold px-2 py-1 rounded-md',
                    isSelected ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-700'
                  )}
                >
                  {totalStudents} students
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-current/10">
                <span
                  className={cn(
                    'text-xs font-mono tabular-nums',
                    isSelected ? 'text-slate-200' : 'text-slate-500'
                  )}
                >
                  Marked today: {markedToday}/{totalStudents}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onMarkAttendance(sec.id);
                  }}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer',
                    isSelected
                      ? 'bg-white text-[#0B1F3A] hover:bg-slate-100'
                      : 'bg-[#0B1F3A] text-white hover:bg-[#132E53]'
                  )}
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>Mark Attendance</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Section Student Roster */}
      {activeSection && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {activeSection.className} — {activeSection.name} Roster
              </h2>
              <p className="text-xs text-slate-500">
                {roster.length} active student(s) listed
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full sm:w-auto">
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Search name, roll no, register ID..."
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg hover:bg-[#132E53] whitespace-nowrap cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add Student</span>
              </button>
            </div>
          </div>

          {roster.length === 0 ? (
            <EmptyState
              icon={<GraduationCap className="w-6 h-6" />}
              title="No students found"
              description={
                studentSearch.trim()
                  ? 'No active students match your search in this section.'
                  : 'This section has no students yet. Add a student to start marking attendance.'
              }
              actionLabel={studentSearch.trim() ? undefined : 'Add First Student'}
              onAction={studentSearch.trim() ? undefined : () => setAddModalOpen(true)}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold text-slate-600 uppercase">
                  <tr>
                    <th className="px-4 py-3">Roll No</th>
                    <th className="px-4 py-3">Student Name</th>
                    <th className="px-4 py-3">Register ID</th>
                    <th className="px-4 py-3">Father / Guardian</th>
                    <th className="px-4 py-3">Enrollment Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {roster.map((st) => (
                    <tr key={st.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono tabular-nums font-bold text-[#0B1F3A]">
                        {st.rollNumber}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">{st.fullName}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600">
                        {st.studentCode}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{st.fatherName || '—'}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">
                        {st.enrollmentDate}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <TeacherAddStudentModal
        open={addModalOpen}
        data={data}
        defaultSectionId={activeSection?.id}
        onClose={() => setAddModalOpen(false)}
        onSuccess={(studentName, secId) => {
          setSelectedSectionId(secId);
          setNotice({
            type: 'success',
            text: `Added student "${studentName}" to the class roster.`,
          });
        }}
      />
    </div>
  );
}
