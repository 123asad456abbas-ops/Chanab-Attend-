import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, Edit2, Plus, Trash2, UserCheck, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SchoolDataState } from '../../hooks/useSchoolData';
import {
  deleteClassSection,
  saveClassSection,
  saveTeacherRecord,
  transferSectionStudents,
} from '../../lib/firestoreService';
import { ClassSection } from '../../types';
import { ConfirmDialog, EmptyState, StatusNotice } from '../shared/UiPrimitives';

export function ManageSections({
  data,
  initialQuery = '',
}: {
  data: SchoolDataState;
  initialQuery?: string;
}) {
  const { account } = useAuth();
  const [search, setSearch] = useState(initialQuery);
  const [filterClassId, setFilterClassId] = useState<string>('all');

  // Create / Edit Section Modal
  const [editing, setEditing] = useState<Partial<ClassSection> | null>(null);
  // Assign Teachers Modal
  const [assignSection, setAssignSection] = useState<ClassSection | null>(null);
  const [selectedTeacherIds, setSelectedTeacherIds] = useState<string[]>([]);
  // Transfer Students Modal
  const [transferSource, setTransferSource] = useState<ClassSection | null>(null);
  const [transferTargetSectionId, setTransferTargetSectionId] = useState<string>('');
  const [transferStudentIds, setTransferStudentIds] = useState<string[]>([]);
  // Delete Confirmation
  const [deleteTarget, setDeleteTarget] = useState<ClassSection | null>(null);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const filteredSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.sections.filter((sec) => {
      if (filterClassId !== 'all' && sec.classId !== filterClassId) return false;
      if (!q) return true;
      return (
        sec.name.toLowerCase().includes(q) ||
        sec.className.toLowerCase().includes(q) ||
        (sec.roomNumber || '').toLowerCase().includes(q)
      );
    });
  }, [data.sections, filterClassId, search]);

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !account) return;
    const parent = data.classes.find((c) => c.id === editing.classId);
    if (!parent || !editing.name?.trim()) {
      setNotice({ type: 'error', text: 'Please select a class and enter a custom section name.' });
      return;
    }

    setBusy(true);
    try {
      await saveClassSection(
        {
          id: editing.id,
          classId: parent.id,
          className: parent.name,
          name: editing.name.trim(),
          roomNumber: editing.roomNumber?.trim() || '',
          status: editing.status || 'active',
        },
        { uid: account.uid, name: account.displayName, role: account.role }
      );
      setNotice({
        type: 'success',
        text: `Saved section "${editing.name.trim()}" under ${parent.name}.`,
      });
      setEditing(null);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save section.',
      });
    } finally {
      setBusy(false);
    }
  };

  const openAssignTeachers = (sec: ClassSection) => {
    const current = data.teachers
      .filter((t) => t.status === 'active' && t.assignedSectionIds.includes(sec.id))
      .map((t) => t.id);
    setSelectedTeacherIds(current);
    setAssignSection(sec);
  };

  const handleSaveTeacherAssignments = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignSection || !account) return;
    setBusy(true);
    try {
      const activeTeachers = data.teachers.filter((t) => t.status === 'active');
      const actor = { uid: account.uid, name: account.displayName, role: account.role };

      for (const teacher of activeTeachers) {
        const shouldBeAssigned = selectedTeacherIds.includes(teacher.id);
        const isCurrentlyAssigned = teacher.assignedSectionIds.includes(assignSection.id);
        if (shouldBeAssigned === isCurrentlyAssigned) continue;

        const nextSections = shouldBeAssigned
          ? Array.from(new Set([...teacher.assignedSectionIds, assignSection.id]))
          : teacher.assignedSectionIds.filter((id) => id !== assignSection.id);

        const nextClasses = Array.from(
          new Set(
            nextSections
              .map((sid) => data.sections.find((s) => s.id === sid)?.classId)
              .filter((cid): cid is string => Boolean(cid))
          )
        );

        await saveTeacherRecord(
          {
            ...teacher,
            assignedSectionIds: nextSections,
            assignedClassIds: nextClasses,
          },
          data.teachers,
          data.classes,
          data.sections,
          actor
        );
      }

      setNotice({
        type: 'success',
        text: `Updated teacher assignments for ${assignSection.className} — ${assignSection.name}.`,
      });
      setAssignSection(null);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update teacher assignments.',
      });
    } finally {
      setBusy(false);
    }
  };

  const openTransferModal = (sec: ClassSection) => {
    const secStudents = data.students.filter((s) => s.sectionId === sec.id);
    const otherSections = data.sections.filter((s) => s.id !== sec.id && s.status === 'active');
    setTransferSource(sec);
    setTransferStudentIds(secStudents.map((s) => s.id));
    setTransferTargetSectionId(otherSections[0]?.id || '');
  };

  const handleConfirmTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferSource || !transferTargetSectionId || !account) return;
    const targetSec = data.sections.find((s) => s.id === transferTargetSectionId);
    if (!targetSec) return;

    setBusy(true);
    try {
      const count = await transferSectionStudents({
        studentIds: transferStudentIds,
        toClassId: targetSec.classId,
        toSectionId: targetSec.id,
        toLabel: `${targetSec.className} — ${targetSec.name}`,
        actor: { uid: account.uid, name: account.displayName, role: account.role },
      });
      setNotice({
        type: 'success',
        text: `Transferred ${count} student(s) from ${transferSource.name} to ${targetSec.className} — ${targetSec.name}.`,
      });
      setTransferSource(null);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Student transfer failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !account) return;
    setBusy(true);
    try {
      await deleteClassSection(
        deleteTarget.id,
        `${deleteTarget.className} — ${deleteTarget.name}`,
        { uid: account.uid, name: account.displayName, role: account.role }
      );
      setNotice({
        type: 'success',
        text: `Deleted section "${deleteTarget.name}".`,
      });
      setDeleteTarget(null);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not delete section.',
      });
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const sourceStudents = useMemo(() => {
    if (!transferSource) return [];
    return data.students.filter((s) => s.sectionId === transferSource.id);
  }, [transferSource, data.students]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Custom Section Management</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Create custom sections with any name (e.g., Computer Science, Pre-Medical, Section D), assign teachers, and transfer students.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            setEditing({
              classId: data.classes[0]?.id || '',
              name: '',
              roomNumber: '',
              status: 'active',
            })
          }
          disabled={data.classes.length === 0}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-sm font-medium rounded-lg hover:bg-[#132E53] whitespace-nowrap self-start sm:self-center disabled:opacity-50"
        >
          <Plus className="w-4 h-4" />
          <span>Create Custom Section</span>
        </button>
      </div>

      {notice && (
        <StatusNotice
          type={notice.type}
          message={notice.text}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search section name, class, or room..."
          className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
        />

        <select
          value={filterClassId}
          onChange={(e) => setFilterClassId(e.target.value)}
          className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
        >
          <option value="all">All Classes ({data.classes.length})</option>
          {data.classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <div className="flex items-center justify-end text-xs text-slate-500 font-medium">
          Showing {filteredSections.length} of {data.sections.length} sections
        </div>
      </div>

      {filteredSections.length === 0 ? (
        <EmptyState
          title="No sections found"
          description="Create custom sections for your classes so students and teachers can be organized accurately."
          actionLabel="Create Custom Section"
          onAction={() =>
            setEditing({
              classId: data.classes[0]?.id || '',
              name: '',
              roomNumber: '',
              status: 'active',
            })
          }
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">Class</th>
                  <th className="px-4 py-3">Section Name</th>
                  <th className="px-4 py-3">Room</th>
                  <th className="px-4 py-3 text-right">Students</th>
                  <th className="px-4 py-3">Assigned Teachers</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSections.map((sec) => {
                  const secStudents = data.students.filter((s) => s.sectionId === sec.id);
                  const activeStudentsCount = secStudents.filter((s) => s.status === 'active').length;
                  const assignedTeachers = data.teachers.filter((t) =>
                    t.assignedSectionIds.includes(sec.id)
                  );
                  return (
                    <tr key={sec.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5 font-medium text-slate-700">{sec.className}</td>
                      <td className="px-4 py-3.5 font-bold text-slate-900">{sec.name}</td>
                      <td className="px-4 py-3.5 font-mono text-xs text-slate-600">
                        {sec.roomNumber || '—'}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono tabular-nums text-slate-900">
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3.5 h-3.5 text-slate-400" />
                          <span>{activeStudentsCount}</span>
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600 max-w-xs">
                        {assignedTeachers.length > 0
                          ? assignedTeachers.map((t) => t.name).join(', ')
                          : 'Unassigned'}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={
                            sec.status === 'active'
                              ? 'text-xs font-semibold text-emerald-700'
                              : 'text-xs font-semibold text-slate-400'
                          }
                        >
                          {sec.status === 'active' ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openAssignTeachers(sec)}
                            className="px-2.5 py-1.5 text-xs font-medium text-[#0B1F3A] border border-slate-200 rounded-md hover:bg-slate-50 inline-flex items-center gap-1"
                            title="Assign teachers to section"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span className="hidden xl:inline">Teachers</span>
                          </button>
                          {secStudents.length > 0 && (
                            <button
                              type="button"
                              onClick={() => openTransferModal(sec)}
                              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 inline-flex items-center gap-1"
                              title="Transfer students to another section"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" />
                              <span className="hidden xl:inline">Transfer</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setEditing(sec)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                            title="Edit section"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(sec)}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50"
                            title="Delete section"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Section Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={handleSaveSection}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 shadow-xl space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900">
              {editing.id ? 'Edit Custom Section' : 'Create Custom Section'}
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class *</label>
              <select
                required
                value={editing.classId || ''}
                onChange={(e) => setEditing({ ...editing, classId: e.target.value })}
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
                Custom Section Name *
              </label>
              <input
                type="text"
                required
                maxLength={60}
                value={editing.name || ''}
                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                placeholder="e.g. Computer Science, Pre-Medical, Section D"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Room Number
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={editing.roomNumber || ''}
                  onChange={(e) => setEditing({ ...editing, roomNumber: e.target.value })}
                  placeholder="e.g. Lab-2"
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={editing.status || 'active'}
                  onChange={(e) =>
                    setEditing({ ...editing, status: e.target.value as 'active' | 'inactive' })
                  }
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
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

      {/* Assign Teachers Modal */}
      {assignSection && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={handleSaveTeacherAssignments}
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 shadow-xl space-y-4"
          >
            <div>
              <h3 className="text-lg font-bold text-slate-900">Assign Teachers</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {assignSection.className} — {assignSection.name}
              </p>
            </div>
            <div className="border border-slate-200 rounded-lg max-h-64 overflow-y-auto divide-y divide-slate-100">
              {data.teachers.filter((t) => t.status === 'active').length === 0 ? (
                <div className="p-4 text-xs text-slate-500">No active teachers available.</div>
              ) : (
                data.teachers
                  .filter((t) => t.status === 'active')
                  .map((t) => {
                    const checked = selectedTeacherIds.includes(t.id);
                    return (
                      <label
                        key={t.id}
                        className="flex items-center justify-between px-4 py-2.5 text-sm cursor-pointer hover:bg-slate-50"
                      >
                        <div>
                          <div className="font-medium text-slate-900">{t.name}</div>
                          <div className="text-xs text-slate-500">
                            {t.employeeId} · {t.subject || 'Faculty'}
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedTeacherIds((prev) =>
                              prev.includes(t.id)
                                ? prev.filter((id) => id !== t.id)
                                : [...prev, t.id]
                            )
                          }
                          className="rounded border-slate-300 text-[#0B1F3A]"
                        />
                      </label>
                    );
                  })
              )}
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setAssignSection(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132E53] disabled:opacity-60"
              >
                {busy ? 'Syncing...' : 'Save Assignments'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Transfer Students Modal */}
      {transferSource && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={handleConfirmTransfer}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 shadow-xl space-y-4"
          >
            <div>
              <h3 className="text-lg font-bold text-slate-900">Transfer Students Between Sections</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Move students from {transferSource.className} — {transferSource.name}
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Destination Class &amp; Section *
              </label>
              <select
                required
                value={transferTargetSectionId}
                onChange={(e) => setTransferTargetSectionId(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
              >
                {data.sections
                  .filter((s) => s.id !== transferSource.id && s.status === 'active')
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.className} — {s.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-medium text-slate-700">
                  Select Students ({transferStudentIds.length}/{sourceStudents.length})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setTransferStudentIds(
                      transferStudentIds.length === sourceStudents.length
                        ? []
                        : sourceStudents.map((s) => s.id)
                    )
                  }
                  className="text-xs font-medium text-[#0B1F3A] hover:underline"
                >
                  {transferStudentIds.length === sourceStudents.length ? 'Deselect All' : 'Select All'}
                </button>
              </div>
              <div className="border border-slate-200 rounded-lg max-h-52 overflow-y-auto divide-y divide-slate-100">
                {sourceStudents.map((st) => (
                  <label
                    key={st.id}
                    className="flex items-center justify-between px-3.5 py-2 text-sm cursor-pointer hover:bg-slate-50"
                  >
                    <span>
                      <span className="font-mono text-xs text-slate-500 mr-2">{st.rollNumber}</span>
                      <span className="font-medium text-slate-900">{st.fullName}</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={transferStudentIds.includes(st.id)}
                      onChange={() =>
                        setTransferStudentIds((prev) =>
                          prev.includes(st.id)
                            ? prev.filter((id) => id !== st.id)
                            : [...prev, st.id]
                        )
                      }
                      className="rounded border-slate-300 text-[#0B1F3A]"
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setTransferSource(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || transferStudentIds.length === 0 || !transferTargetSectionId}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132E53] disabled:opacity-60"
              >
                {busy ? 'Transferring...' : `Transfer ${transferStudentIds.length} Student(s)`}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Section"
        message={`Delete "${deleteTarget?.className} — ${deleteTarget?.name}"? Deletion is only permitted when no students or historical attendance records belong to this section.`}
        confirmLabel="Delete Section"
        variant="danger"
        busy={busy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
