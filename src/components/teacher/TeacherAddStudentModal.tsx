import React, { useEffect, useState } from 'react';
import { UserPlus, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SchoolDataState } from '../../hooks/useSchoolData';
import { saveStudent } from '../../lib/firestoreService';
import { getTimeInTimezone } from '../../lib/utils';
import { StatusNotice } from '../shared/UiPrimitives';

export function TeacherAddStudentModal({
  open,
  data,
  defaultSectionId,
  onClose,
  onSuccess,
}: {
  open: boolean;
  data: SchoolDataState;
  defaultSectionId?: string;
  onClose: () => void;
  onSuccess: (studentName: string, sectionId: string) => void;
}) {
  const { account } = useAuth();
  const todayStr = getTimeInTimezone(data.settings.timezone).dateStr;

  const [sectionId, setSectionId] = useState(defaultSectionId || data.sections[0]?.id || '');
  const [fullName, setFullName] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [registerId, setRegisterId] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [enrollmentDate, setEnrollmentDate] = useState(todayStr);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const initialSec =
      (defaultSectionId && data.sections.some((s) => s.id === defaultSectionId)
        ? defaultSectionId
        : data.sections[0]?.id) || '';
    setSectionId(initialSec);
    setFullName('');
    setRollNumber('');
    setRegisterId(`REG-${Date.now().toString().slice(-5)}`);
    setFatherName('');
    setEnrollmentDate(todayStr);
    setErrorMsg(null);
  }, [open, defaultSectionId, data.sections, todayStr]);

  if (!open) return null;

  const selectedSection = data.sections.find((s) => s.id === sectionId) || null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!account || !selectedSection) {
      setErrorMsg('Please select an assigned class section.');
      return;
    }

    const cleanName = fullName.trim();
    const cleanRoll = rollNumber.trim();
    const cleanRegisterId = registerId.trim();

    if (!cleanName || !cleanRoll || !cleanRegisterId) {
      setErrorMsg('Student Name, Roll Number, and Register ID are required.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      await saveStudent(
        {
          studentCode: cleanRegisterId,
          fullName: cleanName,
          rollNumber: cleanRoll,
          classId: selectedSection.classId,
          sectionId: selectedSection.id,
          fatherName: fatherName.trim(),
          enrollmentDate: enrollmentDate || todayStr,
          status: 'active',
        },
        data.students,
        {
          uid: account.uid,
          name: account.displayName,
          role: account.role,
        }
      );
      onSuccess(cleanName, selectedSection.id);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to register student.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-slate-900">Add New Student to Class</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Register a student directly into your assigned class section.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {errorMsg && (
          <StatusNotice
            type="error"
            message={errorMsg}
            onDismiss={() => setErrorMsg(null)}
          />
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Assigned Class &amp; Section *
            </label>
            <select
              required
              value={sectionId}
              onChange={(e) => setSectionId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
            >
              {data.sections.map((sec) => (
                <option key={sec.id} value={sec.id}>
                  {sec.className} — {sec.name}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Student Full Name *
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Hamza Raza"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Roll Number *
            </label>
            <input
              type="text"
              required
              value={rollNumber}
              onChange={(e) => setRollNumber(e.target.value)}
              placeholder="e.g. 104"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Register ID *
            </label>
            <input
              type="text"
              required
              value={registerId}
              onChange={(e) => setRegisterId(e.target.value)}
              placeholder="e.g. REG-2026-01"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Father / Guardian Name (Optional)
            </label>
            <input
              type="text"
              value={fatherName}
              onChange={(e) => setFatherName(e.target.value)}
              placeholder="e.g. Raza Ahmed"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Enrollment Date
            </label>
            <input
              type="date"
              required
              value={enrollmentDate}
              onChange={(e) => setEnrollmentDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || data.sections.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132E53] disabled:opacity-60 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>{saving ? 'Adding...' : 'Add Student'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
