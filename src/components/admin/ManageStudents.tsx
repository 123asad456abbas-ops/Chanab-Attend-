import React, { useMemo, useState } from 'react';
import { Download, Edit2, Plus, Trash2, Upload, UserCheck, UserX } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SchoolDataState } from '../../hooks/useSchoolData';
import {
  bulkImportStudents,
  deleteStudentRecord,
  saveStudent,
  uploadProfilePhoto,
} from '../../lib/firestoreService';
import { downloadCSV, parseStudentImportFile, ParsedImportStudent } from '../../lib/exportUtils';
import { getTimeInTimezone } from '../../lib/utils';
import { Student } from '../../types';
import { ConfirmDialog, EmptyState, StatusNotice } from '../shared/UiPrimitives';

export function ManageStudents({
  data,
  initialQuery = '',
}: {
  data: SchoolDataState;
  initialQuery?: string;
}) {
  const { account } = useAuth();
  const todayStr = getTimeInTimezone(data.settings.timezone).dateStr;

  const [search, setSearch] = useState(initialQuery);
  const [filterClassId, setFilterClassId] = useState('all');
  const [filterSectionId, setFilterSectionId] = useState('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'inactive'>('all');

  const [editing, setEditing] = useState<Partial<Student> | null>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [importRows, setImportRows] = useState<ParsedImportStudent[] | null>(null);
  const [importFallbackClass, setImportFallbackClass] = useState(data.classes[0]?.id || '');
  const [importFallbackSection, setImportFallbackSection] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(
    null
  );

  const filteredSectionsForFilter = useMemo(
    () =>
      filterClassId === 'all'
        ? data.sections
        : data.sections.filter((s) => s.classId === filterClassId),
    [data.sections, filterClassId]
  );

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.students.filter((st) => {
      if (filterClassId !== 'all' && st.classId !== filterClassId) return false;
      if (filterSectionId !== 'all' && st.sectionId !== filterSectionId) return false;
      if (filterStatus !== 'all' && st.status !== filterStatus) return false;
      if (q) {
        return (
          st.fullName.toLowerCase().includes(q) ||
          st.rollNumber.toLowerCase().includes(q) ||
          st.studentCode.toLowerCase().includes(q) ||
          (st.fatherName || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data.students, filterClassId, filterSectionId, filterStatus, search]);

  const openNewStudent = () => {
    const firstClass = data.classes[0]?.id || '';
    const firstSection = data.sections.find((s) => s.classId === firstClass)?.id || '';
    setPhotoFile(null);
    setEditing({
      studentCode: `STD-${Date.now().toString().slice(-6)}`,
      fullName: '',
      rollNumber: '',
      classId: firstClass,
      sectionId: firstSection,
      fatherName: '',
      enrollmentDate: todayStr,
      status: 'active',
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !account) return;
    if (!editing.fullName?.trim() || !editing.rollNumber?.trim() || !editing.classId || !editing.sectionId) {
      setNotice({ type: 'error', text: 'Full name, roll number, class, and section are required.' });
      return;
    }

    setBusy(true);
    try {
      let photoUrl = editing.photoUrl || '';
      if (photoFile) {
        try {
          photoUrl = await uploadProfilePhoto(
            photoFile,
            'students',
            editing.id || `stu_${Date.now()}`
          );
        } catch {
          // Proceed cleanly if storage bucket is not enabled yet
        }
      }

      await saveStudent(
        {
          id: editing.id,
          studentCode: editing.studentCode || `STD-${Date.now().toString().slice(-6)}`,
          fullName: editing.fullName.trim(),
          rollNumber: editing.rollNumber.trim(),
          classId: editing.classId,
          sectionId: editing.sectionId,
          fatherName: editing.fatherName?.trim() || '',
          photoUrl,
          enrollmentDate: editing.enrollmentDate || todayStr,
          status: editing.status || 'active',
        },
        data.students,
        { uid: account.uid, name: account.displayName, role: account.role }
      );
      setNotice({
        type: 'success',
        text: `Student "${editing.fullName.trim()}" permanently saved to Firestore.`,
      });
      setEditing(null);
      setPhotoFile(null);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save student.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleStatus = async (st: Student) => {
    if (!account) return;
    setBusy(true);
    try {
      const nextStatus = st.status === 'active' ? 'inactive' : 'active';
      await saveStudent(
        {
          ...st,
          status: nextStatus,
        },
        data.students,
        { uid: account.uid, name: account.displayName, role: account.role }
      );
      setNotice({
        type: 'success',
        text: `${st.fullName} marked as ${nextStatus}.`,
      });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Update failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parseStudentImportFile(
        file,
        data.classes,
        data.sections,
        todayStr,
        importFallbackClass,
        importFallbackSection
      );
      setImportRows(parsed);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not parse Excel/CSV file.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmImport = async () => {
    if (!importRows || !account) return;
    const valid = importRows.filter((r) => !r.error);
    if (valid.length === 0) {
      setNotice({ type: 'error', text: 'No valid student rows to import.' });
      return;
    }
    setBusy(true);
    try {
      const result = await bulkImportStudents(
        valid,
        data.students,
        { uid: account.uid, name: account.displayName, role: account.role }
      );
      setNotice({
        type: 'success',
        text: `Imported ${result.imported} students (${result.skippedDuplicates} skipped due to duplicate roll numbers).`,
      });
      setImportRows(null);
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Bulk import failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadTemplate = () => {
    downloadCSV(
      'Chenab_Attend_Student_Import_Template.csv',
      ['Full Name', 'Roll Number', 'Class', 'Section', 'Father Name', 'Student ID', 'Enrollment Date'],
      [
        ['Muhammad Ali', '101', '9th Class', 'A', 'Ahmed Khan', 'STD-901', todayStr],
        ['Ayesha Tariq', '102', '9th Class', 'A', 'Tariq Mahmood', 'STD-902', todayStr],
      ]
    );
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !account) return;
    setBusy(true);
    try {
      await deleteStudentRecord(deleteTarget, {
        uid: account.uid,
        name: account.displayName,
        role: account.role,
      });
      setNotice({ type: 'success', text: `Removed student ${deleteTarget.fullName}.` });
      setDeleteTarget(null);
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Delete failed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Student Directory</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Register students once in Firestore. Teachers load class lists automatically for daily attendance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>CSV Template</span>
          </button>

          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 text-slate-800 text-sm font-medium rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap">
            <Upload className="w-4 h-4" />
            <span>Import CSV / Excel</span>
            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={openNewStudent}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-sm font-medium rounded-lg hover:bg-[#132E53] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Student</span>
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

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, roll no, code..."
          className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
        />

        <select
          value={filterClassId}
          onChange={(e) => {
            setFilterClassId(e.target.value);
            setFilterSectionId('all');
          }}
          className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
        >
          <option value="all">All Classes</option>
          {data.classes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={filterSectionId}
          onChange={(e) => setFilterSectionId(e.target.value)}
          className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
        >
          <option value="all">All Sections</option>
          {filteredSectionsForFilter.map((s) => (
            <option key={s.id} value={s.id}>
              {s.className} — Section {s.name}
            </option>
          ))}
        </select>

        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value as 'all' | 'active' | 'inactive')}
          className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active Only</option>
          <option value="inactive">Inactive Only</option>
        </select>
      </div>

      {/* Students Table */}
      {filteredStudents.length === 0 ? (
        <EmptyState
          title="No students found"
          description="Register students individually or import a class roster using CSV or Excel."
          actionLabel="Add First Student"
          onAction={openNewStudent}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">Roll No</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Class / Section</th>
                  <th className="px-4 py-3">Father Name</th>
                  <th className="px-4 py-3">Enrolled</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((st) => {
                  const clsName = data.classes.find((c) => c.id === st.classId)?.name || '—';
                  const secName = data.sections.find((s) => s.id === st.sectionId)?.name || '—';
                  return (
                    <tr key={st.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 font-mono tabular-nums font-semibold text-slate-900">
                        {st.rollNumber}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {st.photoUrl ? (
                            <img
                              src={st.photoUrl}
                              alt={st.fullName}
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center text-xs font-bold shrink-0">
                              {st.fullName.charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <div className="font-semibold text-slate-900">{st.fullName}</div>
                            <div className="text-xs font-mono text-slate-400">{st.studentCode}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {clsName} · Section {secName}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{st.fatherName || '—'}</td>
                      <td className="px-4 py-3 font-mono tabular-nums text-xs text-slate-500">
                        {st.enrollmentDate}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={
                            st.status === 'active'
                              ? 'text-xs font-semibold text-emerald-700'
                              : 'text-xs font-semibold text-slate-400'
                          }
                        >
                          {st.status === 'active' ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setPhotoFile(null);
                              setEditing(st);
                            }}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                            title="Edit or transfer student"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(st)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
                            title={st.status === 'active' ? 'Deactivate' : 'Activate'}
                          >
                            {st.status === 'active' ? (
                              <UserX className="w-4 h-4" />
                            ) : (
                              <UserCheck className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(st)}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50"
                            title="Delete student"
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

      {/* Add / Edit / Transfer Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-lg font-bold text-slate-900">
              {editing.id ? 'Edit / Transfer Student' : 'Register New Student'}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={editing.fullName || ''}
                  onChange={(e) => setEditing({ ...editing, fullName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Roll Number *</label>
                <input
                  type="text"
                  required
                  value={editing.rollNumber || ''}
                  onChange={(e) => setEditing({ ...editing, rollNumber: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Class *</label>
                <select
                  required
                  value={editing.classId || ''}
                  onChange={(e) => {
                    const clsId = e.target.value;
                    const firstSec = data.sections.find((s) => s.classId === clsId)?.id || '';
                    setEditing({ ...editing, classId: clsId, sectionId: firstSec });
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
                >
                  {data.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Section *</label>
                <select
                  required
                  value={editing.sectionId || ''}
                  onChange={(e) => setEditing({ ...editing, sectionId: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
                >
                  {data.sections
                    .filter((s) => s.classId === editing.classId)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        Section {s.name}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Father Name (Optional)
                </label>
                <input
                  type="text"
                  value={editing.fatherName || ''}
                  onChange={(e) => setEditing({ ...editing, fatherName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Student ID</label>
                <input
                  type="text"
                  required
                  value={editing.studentCode || ''}
                  onChange={(e) => setEditing({ ...editing, studentCode: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Enrollment Date
                </label>
                <input
                  type="date"
                  required
                  value={editing.enrollmentDate || todayStr}
                  onChange={(e) => setEditing({ ...editing, enrollmentDate: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={editing.status || 'active'}
                  onChange={(e) =>
                    setEditing({ ...editing, status: e.target.value as 'active' | 'inactive' })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Profile Photo (Optional)
              </label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                className="text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-slate-300 file:text-xs file:font-medium file:bg-slate-50 hover:file:bg-slate-100"
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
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
                {busy ? 'Saving...' : 'Save Student'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk Import Preview Modal */}
      {importRows && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Preview Student Import</h3>
                <p className="text-xs text-slate-500">
                  {importRows.filter((r) => !r.error).length} valid rows ·{' '}
                  {importRows.filter((r) => Boolean(r.error)).length} rows with errors
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={importFallbackClass}
                  onChange={(e) => setImportFallbackClass(e.target.value)}
                  className="text-xs border border-slate-300 rounded-md px-2 py-1"
                >
                  <option value="">Default Class (if blank)</option>
                  {data.classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={importFallbackSection}
                  onChange={(e) => setImportFallbackSection(e.target.value)}
                  className="text-xs border border-slate-300 rounded-md px-2 py-1"
                >
                  <option value="">Default Section</option>
                  {data.sections
                    .filter((s) => s.classId === importFallbackClass)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        Section {s.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <tr>
                    <th className="px-4 py-2.5">Roll No</th>
                    <th className="px-4 py-2.5">Full Name</th>
                    <th className="px-4 py-2.5">Class</th>
                    <th className="px-4 py-2.5">Section</th>
                    <th className="px-4 py-2.5">Father Name</th>
                    <th className="px-4 py-2.5">Validation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {importRows.map((row, idx) => (
                    <tr key={idx} className={row.error ? 'bg-red-50/50' : ''}>
                      <td className="px-4 py-2 font-mono">{row.rollNumber || '—'}</td>
                      <td className="px-4 py-2 font-medium text-slate-900">
                        {row.fullName || '—'}
                      </td>
                      <td className="px-4 py-2">{row.classLabel}</td>
                      <td className="px-4 py-2">{row.sectionLabel}</td>
                      <td className="px-4 py-2">{row.fatherName || '—'}</td>
                      <td className="px-4 py-2">
                        {row.error ? (
                          <span className="text-red-700 font-medium">{row.error}</span>
                        ) : (
                          <span className="text-emerald-700 font-medium">Ready</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setImportRows(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={busy}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132E53] disabled:opacity-60"
              >
                {busy ? 'Importing...' : 'Confirm Import'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Student Record"
        message={`Permanently delete ${deleteTarget?.fullName} (Roll ${deleteTarget?.rollNumber})?`}
        confirmLabel="Delete Student"
        variant="danger"
        busy={busy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
