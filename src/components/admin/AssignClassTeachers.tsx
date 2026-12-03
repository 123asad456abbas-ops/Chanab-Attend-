import React, { useState } from 'react';
import { Check, Save } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SchoolDataState } from '../../hooks/useSchoolData';
import { saveTeacherRecord } from '../../lib/firestoreService';
import { cn } from '../../lib/utils';
import { EmptyState, StatusNotice } from '../shared/UiPrimitives';

export function AssignClassTeachers({ data }: { data: SchoolDataState }) {
  const { account } = useAuth();
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(data.teachers[0]?.id || '');
  const [draftSections, setDraftSections] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const activeTeacher =
    data.teachers.find((t) => t.id === selectedTeacherId) || data.teachers[0] || null;

  const currentSections =
    draftSections !== null ? draftSections : activeTeacher?.assignedSectionIds || [];

  const handleSelectTeacher = (tid: string) => {
    setSelectedTeacherId(tid);
    setDraftSections(null);
    setNotice(null);
  };

  const toggleSection = (sectionId: string) => {
    const set = new Set(currentSections);
    if (set.has(sectionId)) set.delete(sectionId);
    else set.add(sectionId);
    setDraftSections(Array.from(set));
  };

  const handleSaveAssignments = async () => {
    if (!activeTeacher || !account) return;
    setBusy(true);
    try {
      const assignedClassIds = Array.from(
        new Set(
          currentSections
            .map((sid) => data.sections.find((s) => s.id === sid)?.classId)
            .filter((cid): cid is string => Boolean(cid))
        )
      );
      await saveTeacherRecord(
        {
          ...activeTeacher,
          assignedClassIds,
          assignedSectionIds: currentSections,
        },
        data.teachers,
        data.classes,
        data.sections,
        { uid: account.uid, name: account.displayName, role: account.role }
      );
      setDraftSections(null);
      setNotice({
        type: 'success',
        text: `Updated class assignments for ${activeTeacher.name} and synced student roster permissions.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update assignments.',
      });
    } finally {
      setBusy(false);
    }
  };

  if (data.teachers.length === 0) {
    return (
      <EmptyState
        title="No teachers registered yet"
        description="Add teachers under Manage Teachers before assigning them to classes and sections."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Assign Class Teachers</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Assign one or multiple classes and sections to each teacher. Teachers only see their assigned classes.
        </p>
      </div>

      {notice && (
        <StatusNotice
          type={notice.type}
          message={notice.text}
          onDismiss={() => setNotice(null)}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Teacher Selector List */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
            Select Teacher ({data.teachers.length})
          </div>
          <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
            {data.teachers.map((t) => {
              const isSelected = activeTeacher?.id === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleSelectTeacher(t.id)}
                  className={cn(
                    'w-full px-4 py-3 text-left transition-colors flex items-center justify-between gap-3',
                    isSelected ? 'bg-[#0B1F3A] text-white' : 'hover:bg-slate-50 text-slate-900'
                  )}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{t.name}</div>
                    <div
                      className={cn(
                        'text-xs truncate',
                        isSelected ? 'text-slate-300' : 'text-slate-500'
                      )}
                    >
                      {t.employeeId} · {t.subject || 'Faculty'}
                    </div>
                  </div>
                  <span
                    className={cn(
                      'text-xs font-mono tabular-nums shrink-0',
                      isSelected ? 'text-slate-200' : 'text-slate-400'
                    )}
                  >
                    {t.assignedSectionIds.length} sec
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Class & Section Matrix */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          {activeTeacher && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{activeTeacher.name}</h2>
                  <p className="text-xs text-slate-500">
                    {activeTeacher.email} · {currentSections.length} sections assigned
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSaveAssignments}
                  disabled={busy}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#0B1F3A] text-white text-sm font-medium rounded-lg hover:bg-[#132E53] disabled:opacity-60 whitespace-nowrap"
                >
                  <Save className="w-4 h-4" />
                  <span>{busy ? 'Syncing...' : 'Save Assignments'}</span>
                </button>
              </div>

              <div className="space-y-4">
                {data.classes.map((cls) => {
                  const clsSections = data.sections.filter((s) => s.classId === cls.id);
                  return (
                    <div key={cls.id} className="border border-slate-200 rounded-lg p-4">
                      <div className="text-sm font-bold text-slate-900 mb-3">{cls.name}</div>
                      {clsSections.length === 0 ? (
                        <div className="text-xs text-slate-400">No sections in this class.</div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                          {clsSections.map((sec) => {
                            const selected = currentSections.includes(sec.id);
                            const stuCount = data.students.filter(
                              (st) => st.sectionId === sec.id && st.status === 'active'
                            ).length;
                            return (
                              <button
                                key={sec.id}
                                type="button"
                                onClick={() => toggleSection(sec.id)}
                                className={cn(
                                  'px-3.5 py-2.5 rounded-lg border text-left transition-colors flex items-center justify-between gap-2 cursor-pointer',
                                  selected
                                    ? 'bg-[#0B1F3A]/5 border-[#0B1F3A] text-[#0B1F3A]'
                                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                )}
                              >
                                <div>
                                  <div className="text-sm font-semibold">Section {sec.name}</div>
                                  <div className="text-xs text-slate-500">
                                    {stuCount} students
                                  </div>
                                </div>
                                {selected && <Check className="w-4 h-4 text-[#0B1F3A] shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
