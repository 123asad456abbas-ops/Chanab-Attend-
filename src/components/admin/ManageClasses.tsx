import React, { useMemo, useState } from 'react';
import { Edit2, Plus, Trash2, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SchoolDataState } from '../../hooks/useSchoolData';
import {
  deleteClassAndSections,
  deleteClassSection,
  saveClassSection,
  saveSchoolClass,
} from '../../lib/firestoreService';
import { getTimeInTimezone } from '../../lib/utils';
import { ClassSection, SchoolClass } from '../../types';
import { ConfirmDialog, StatusNotice } from '../shared/UiPrimitives';

export function ManageClasses({
  data,
  initialQuery = '',
}: {
  data: SchoolDataState;
  initialQuery?: string;
}) {
  const { account } = useAuth();
  const [search, setSearch] = useState(initialQuery);
  const [selectedSection, setSelectedSection] = useState<ClassSection | null>(null);

  // Class modal state
  const [editingClass, setEditingClass] = useState<Partial<SchoolClass> | null>(null);
  // Section modal state
  const [editingSection, setEditingSection] = useState<Partial<ClassSection> | null>(null);
  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'class' | 'section';
    id: string;
    label: string;
  } | null>(null);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const todayStr = getTimeInTimezone(data.settings.timezone).dateStr;

  const filteredClasses = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return data.classes;
    return data.classes.filter((c) => c.name.toLowerCase().includes(q));
  }, [data.classes, search]);

  const handleSaveClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClass || !account) return;
    if (!editingClass.name?.trim()) {
      setNotice({ type: 'error', text: 'Class name is required.' });
      return;
    }
    setBusy(true);
    try {
      await saveSchoolClass(
        {
          id: editingClass.id,
          name: editingClass.name.trim(),
          gradeLevel: Number(editingClass.gradeLevel || 9),
          description: editingClass.description || '',
          status: editingClass.status || 'active',
        },
        { uid: account.uid, name: account.displayName, role: account.role }
      );
      setNotice({ type: 'success', text: `Saved class "${editingClass.name}".` });
      setEditingClass(null);
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Failed to save class.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSection || !account) return;
    const parent = data.classes.find((c) => c.id === editingSection.classId);
    if (!parent || !editingSection.name?.trim()) {
      setNotice({ type: 'error', text: 'Select a class and enter a section name.' });
      return;
    }
    setBusy(true);
    try {
      await saveClassSection(
        {
          id: editingSection.id,
          classId: parent.id,
          className: parent.name,
          name: editingSection.name.trim(),
          roomNumber: editingSection.roomNumber || '',
          status: editingSection.status || 'active',
        },
        { uid: account.uid, name: account.displayName, role: account.role }
      );
      setNotice({
        type: 'success',
        text: `Saved section ${parent.name} - ${editingSection.name.trim()}.`,
      });
      setEditingSection(null);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save section.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !account) return;
    setBusy(true);
    try {
      const actor = { uid: account.uid, name: account.displayName, role: account.role };
      if (deleteTarget.type === 'class') {
        await deleteClassAndSections(deleteTarget.id, deleteTarget.label, actor);
      } else {
        await deleteClassSection(deleteTarget.id, deleteTarget.label, actor);
      }
      setNotice({ type: 'success', text: `Deleted ${deleteTarget.label}.` });
      setDeleteTarget(null);
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Failed to delete.' });
    } finally {
      setBusy(false);
    }
  };

  const sectionStudents = useMemo(() => {
    if (!selectedSection) return [];
    return data.students.filter((s) => s.sectionId === selectedSection.id);
  }, [selectedSection, data.students]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Classes &amp; Sections</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Configure grade levels (9th – 12th Class), sections (A, B, C), and inspect class rosters.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() =>
              setEditingSection({
                classId: data.classes[0]?.id || '',
                name: '',
                roomNumber: '',
                status: 'active',
              })
            }
            disabled={data.classes.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-white border border-slate-300 text-slate-800 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>Add Section</span>
          </button>
          <button
            type="button"
            onClick={() =>
              setEditingClass({ name: '', gradeLevel: 9, description: '', status: 'active' })
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-sm font-medium rounded-lg hover:bg-[#132E53] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Class</span>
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

      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter classes by name..."
          className="w-full sm:max-w-xs px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
        />
      </div>

      {/* Classes List */}
      <div className="space-y-4">
        {filteredClasses.map((cls) => {
          const clsSections = data.sections.filter((s) => s.classId === cls.id);
          const clsStudents = data.students.filter(
            (s) => s.classId === cls.id && s.status === 'active'
          );
          const todayClsRecords = data.attendance.filter(
            (a) => a.classId === cls.id && a.date === todayStr
          );
          const presentCount = todayClsRecords.filter(
            (r) => r.status === 'present' || r.status === 'late'
          ).length;
          const pct =
            todayClsRecords.length > 0
              ? `${((presentCount / todayClsRecords.length) * 100).toFixed(1)}%`
              : '—';

          return (
            <div key={cls.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-3">
                    <h2 className="text-lg font-bold text-slate-900">{cls.name}</h2>
                    <span className="text-xs text-slate-500">
                      Grade {cls.gradeLevel} · {clsStudents.length} Students · Today {pct}
                    </span>
                  </div>
                  {cls.description && (
                    <p className="text-xs text-slate-500 mt-0.5">{cls.description}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setEditingSection({
                        classId: cls.id,
                        name: '',
                        roomNumber: '',
                        status: 'active',
                      })
                    }
                    className="px-3 py-1.5 text-xs font-medium text-[#0B1F3A] border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                  >
                    + Section
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingClass(cls)}
                    className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
                    aria-label={`Edit ${cls.name}`}
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDeleteTarget({ type: 'class', id: cls.id, label: cls.name })
                    }
                    className="p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50"
                    aria-label={`Delete ${cls.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Sections Grid */}
              <div className="p-5">
                {clsSections.length === 0 ? (
                  <div className="text-sm text-slate-500">
                    No sections added yet for {cls.name}.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {clsSections.map((sec) => {
                      const secStudents = data.students.filter(
                        (s) => s.sectionId === sec.id && s.status === 'active'
                      );
                      const assignedTeachers = data.teachers.filter((t) =>
                        t.assignedSectionIds.includes(sec.id)
                      );
                      return (
                        <div
                          key={sec.id}
                          className="border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-3 bg-slate-50/40"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <div className="font-bold text-slate-900">
                                Section {sec.name}
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setEditingSection(sec)}
                                  className="p-1 text-slate-400 hover:text-slate-800"
                                  aria-label={`Edit Section ${sec.name}`}
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteTarget({
                                      type: 'section',
                                      id: sec.id,
                                      label: `${cls.name} - Section ${sec.name}`,
                                    })
                                  }
                                  className="p-1 text-slate-400 hover:text-red-600"
                                  aria-label={`Delete Section ${sec.name}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            <div className="text-xs text-slate-500 mt-1">
                              {secStudents.length} active students
                              {sec.roomNumber ? ` · Room ${sec.roomNumber}` : ''}
                            </div>
                            <div className="text-xs text-slate-600 mt-2">
                              Teachers:{' '}
                              {assignedTeachers.length > 0
                                ? assignedTeachers.map((t) => t.name).join(', ')
                                : 'Unassigned'}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setSelectedSection(sec)}
                            className="w-full py-1.5 px-3 text-xs font-medium text-[#0B1F3A] bg-white border border-slate-200 rounded-md hover:bg-slate-50 flex items-center justify-center gap-1.5"
                          >
                            <Users className="w-3.5 h-3.5" />
                            <span>View Section Roster</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Section Roster Modal */}
      {selectedSection && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {selectedSection.className} — Section {selectedSection.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {sectionStudents.length} registered students
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSection(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Close
              </button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-3">Roll No</th>
                    <th className="px-5 py-3">Student Name</th>
                    <th className="px-5 py-3">Father Name</th>
                    <th className="px-5 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sectionStudents.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-5 py-8 text-center text-slate-500">
                        No students registered in this section yet.
                      </td>
                    </tr>
                  ) : (
                    sectionStudents.map((st) => (
                      <tr key={st.id}>
                        <td className="px-5 py-3 font-mono tabular-nums text-slate-700">
                          {st.rollNumber}
                        </td>
                        <td className="px-5 py-3 font-medium text-slate-900">{st.fullName}</td>
                        <td className="px-5 py-3 text-slate-600">{st.fatherName || '—'}</td>
                        <td className="px-5 py-3 text-xs font-medium capitalize text-slate-700">
                          {st.status}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Class Editor Modal */}
      {editingClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={handleSaveClass}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 shadow-xl space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900">
              {editingClass.id ? 'Edit Class' : 'Add New Class'}
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class Name</label>
              <input
                type="text"
                required
                value={editingClass.name || ''}
                onChange={(e) => setEditingClass({ ...editingClass, name: e.target.value })}
                placeholder="e.g. 9th Class"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Grade Level</label>
              <input
                type="number"
                min={1}
                max={16}
                required
                value={editingClass.gradeLevel ?? 9}
                onChange={(e) =>
                  setEditingClass({ ...editingClass, gradeLevel: Number(e.target.value) })
                }
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
              <input
                type="text"
                value={editingClass.description || ''}
                onChange={(e) =>
                  setEditingClass({ ...editingClass, description: e.target.value })
                }
                placeholder="Optional academic description"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
              />
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setEditingClass(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132E53] disabled:opacity-60"
              >
                {busy ? 'Saving...' : 'Save Class'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Section Editor Modal */}
      {editingSection && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={handleSaveSection}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 shadow-xl space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900">
              {editingSection.id ? 'Edit Section' : 'Add Section'}
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class</label>
              <select
                required
                value={editingSection.classId || ''}
                onChange={(e) =>
                  setEditingSection({ ...editingSection, classId: e.target.value })
                }
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
              >
                {data.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Section Name
              </label>
              <input
                type="text"
                required
                value={editingSection.name || ''}
                onChange={(e) => setEditingSection({ ...editingSection, name: e.target.value })}
                placeholder="e.g. A, B, C"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Room Number (Optional)
              </label>
              <input
                type="text"
                value={editingSection.roomNumber || ''}
                onChange={(e) =>
                  setEditingSection({ ...editingSection, roomNumber: e.target.value })
                }
                placeholder="e.g. 204"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
              />
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setEditingSection(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132E53] disabled:opacity-60"
              >
                {busy ? 'Saving...' : 'Save Section'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Confirm Deletion"
        message={`Are you sure you want to delete "${deleteTarget?.label}"? This action cannot be undone.`}
        confirmLabel="Delete"
        variant="danger"
        busy={busy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
