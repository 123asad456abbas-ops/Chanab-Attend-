import React, { useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import { BookOpen, KeyRound, Mail, ShieldCheck, UserCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SchoolDataState } from '../../hooks/useSchoolData';
import { auth } from '../../lib/firebase';
import { StatusNotice } from '../shared/UiPrimitives';

export function TeacherProfile({ data }: { data: SchoolDataState }) {
  const { account, teacherProfile } = useAuth();
  const [sendingReset, setSendingReset] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const handleSendPasswordReset = async () => {
    if (!account?.email) return;
    setSendingReset(true);
    setNotice(null);
    try {
      await sendPasswordResetEmail(auth, account.email);
      setNotice({
        type: 'success',
        text: `Password reset email sent to ${account.email}. Check your inbox.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Unable to send password reset email. Note: Google Sign-In accounts manage passwords via Google.',
      });
    } finally {
      setSendingReset(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Faculty Profile</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Your verified Chanab Attend staff details and assigned teaching sections.
        </p>
      </div>

      {notice && (
        <StatusNotice
          type={notice.type}
          message={notice.text}
          onDismiss={() => setNotice(null)}
        />
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-5 border-b border-slate-100">
          <div className="w-14 h-14 rounded-xl bg-[#0B1F3A] text-white flex items-center justify-center shrink-0">
            <UserCircle className="w-8 h-8" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-slate-900 truncate">
              {teacherProfile?.name || account?.displayName}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
              <span className="inline-flex items-center gap-1">
                <Mail className="w-3.5 h-3.5" />
                {account?.email}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                Active Teacher Account
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-xs text-slate-500">Employee ID</div>
            <div className="font-mono font-bold text-slate-900 mt-0.5">
              {teacherProfile?.employeeId || account?.employeeId || '—'}
            </div>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-xs text-slate-500">Primary Subject</div>
            <div className="font-semibold text-slate-900 mt-0.5">
              {teacherProfile?.subject || 'General Faculty'}
            </div>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-xs text-slate-500">School</div>
            <div className="font-semibold text-slate-900 mt-0.5">{data.settings.schoolName}</div>
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <div className="text-xs text-slate-500">Academic Year</div>
            <div className="font-mono font-semibold text-slate-900 mt-0.5">
              {data.settings.academicYear}
            </div>
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            <BookOpen className="w-3.5 h-3.5" />
            <span>Assigned Sections ({data.sections.length})</span>
          </div>
          {data.sections.length === 0 ? (
            <p className="text-xs text-slate-500">
              No sections assigned yet. Contact your school administrator for assignments.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {data.sections.map((sec) => (
                <span
                  key={sec.id}
                  className="px-3 py-1.5 text-xs font-semibold bg-slate-100 text-slate-800 border border-slate-200 rounded-lg"
                >
                  {sec.className} — {sec.name}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-slate-900">Account Password</div>
            <div className="text-xs text-slate-500">
              Receive a password reset link at {account?.email}.
            </div>
          </div>
          <button
            type="button"
            disabled={sendingReset}
            onClick={handleSendPasswordReset}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer shrink-0"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{sendingReset ? 'Sending...' : 'Send Password Reset Email'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
