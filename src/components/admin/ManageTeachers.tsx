import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SchoolDataState } from '../../hooks/useSchoolData';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  firebaseProjectInfo,
  provisionTeacherAuthAccount,
  sendTeacherSignInResetEmail,
} from '../../lib/firebase';
import {
  approveTeacherAccount,
  deleteTeacherRecord,
  saveTeacherRecord,
} from '../../lib/firestoreService';
import { normalizeEmail } from '../../lib/utils';
import { AccountStatus, Teacher } from '../../types';
import { ConfirmDialog, EmptyState, StatusNotice } from '../shared/UiPrimitives';

interface TeacherSignInShareInfo {
  name: string;
  email: string;
  employeeId: string;
  subject?: string;
  assignedSections: string[];
  temporaryPassword?: string;
  firebaseStatusType: 'success' | 'warning' | 'info';
  firebaseStatusText: string;
}

function generateTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#';
  let result = 'Chn@';
  for (let i = 0; i < 6; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function ManageTeachers({
  data,
  initialQuery = '',
}: {
  data: SchoolDataState;
  initialQuery?: string;
}) {
  const { account } = useAuth();
  const [search, setSearch] = useState(initialQuery);
  const [statusFilter, setStatusFilter] = useState<'all' | AccountStatus>('all');
  const [editing, setEditing] = useState<
    (Partial<Teacher> & { initialPassword?: string; sendSetupEmail?: boolean }) | null
  >(null);
  const [showPassword, setShowPassword] = useState(false);
  const [approvingTeacher, setApprovingTeacher] = useState<Teacher | null>(null);
  const [approveSectionIds, setApproveSectionIds] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<Teacher | null>(null);
  const [credentialsModal, setCredentialsModal] = useState<TeacherSignInShareInfo | null>(null);
  const [copiedCredentials, setCopiedCredentials] = useState(false);
  const [modalSendingReset, setModalSendingReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{
    type: 'success' | 'error' | 'info' | 'warning';
    text: string;
  } | null>(null);

  const pendingTeachers = useMemo(
    () => data.teachers.filter((t) => t.status === 'pending'),
    [data.teachers]
  );

  const filteredTeachers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.teachers.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        t.employeeId.toLowerCase().includes(q) ||
        (t.subject || '').toLowerCase().includes(q)
      );
    });
  }, [data.teachers, search, statusFilter]);

  const getSectionLabels = (sectionIds: string[]) =>
    sectionIds
      .map((sid) => {
        const sec = data.sections.find((s) => s.id === sid);
        return sec ? `${sec.className} (${sec.name})` : null;
      })
      .filter((label): label is string => Boolean(label));

  const openNewTeacher = () => {
    setShowPassword(false);
    setEditing({
      name: '',
      email: '',
      employeeId: `EMP-${String(data.teachers.length + 101)}`,
      subject: '',
      assignedClassIds: [],
      assignedSectionIds: [],
      status: 'active',
      initialPassword: generateTempPassword(),
      sendSetupEmail: true,
    });
  };

  const toggleSectionAssignment = (sectionId: string) => {
    if (!editing) return;
    const currentSections = new Set(editing.assignedSectionIds || []);
    if (currentSections.has(sectionId)) {
      currentSections.delete(sectionId);
    } else {
      currentSections.add(sectionId);
    }
    const nextSections = Array.from(currentSections);
    const nextClasses = Array.from(
      new Set(
        nextSections
          .map((sid) => data.sections.find((s) => s.id === sid)?.classId)
          .filter((cid): cid is string => Boolean(cid))
      )
    );
    setEditing({
      ...editing,
      assignedSectionIds: nextSections,
      assignedClassIds: nextClasses,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !account) return;

    const cleanName = (editing.name || '').trim();
    const email = normalizeEmail(editing.email || '');
    const cleanEmployeeId = (editing.employeeId || '').trim();
    const cleanPassword = (editing.initialPassword || '').trim();

    if (!cleanName || !email || !cleanEmployeeId) {
      setNotice({ type: 'error', text: 'Name, email, and employee ID are required.' });
      return;
    }

    if (!isValidEmailFormat(email)) {
      setNotice({ type: 'error', text: 'Please enter a valid teacher email address.' });
      return;
    }

    if (email === normalizeEmail(BOOTSTRAP_ADMIN_EMAIL)) {
      setNotice({
        type: 'error',
        text: 'This email is reserved for the sole School Administrator account.',
      });
      return;
    }

    if (!editing.id && cleanPassword && cleanPassword.length < 6) {
      setNotice({
        type: 'error',
        text: 'Initial password must be at least 6 characters (or leave blank for Google Sign-In only).',
      });
      return;
    }

    const dupEmail = data.teachers.find(
      (t) => t.id !== editing.id && normalizeEmail(t.email) === email
    );
    if (dupEmail) {
      setNotice({
        type: 'error',
        text: `A teacher account with email ${email} already exists.`,
      });
      return;
    }

    const dupEmp = data.teachers.find(
      (t) =>
        t.id !== editing.id &&
        t.employeeId.trim().toLowerCase() === cleanEmployeeId.toLowerCase()
    );
    if (dupEmp) {
      setNotice({
        type: 'error',
        text: `Employee ID ${cleanEmployeeId} is already assigned to ${dupEmp.name}.`,
      });
      return;
    }

    setBusy(true);
    let authUid = editing.uid;
    let infoNote = '';
    let firebaseStatusType: 'success' | 'warning' | 'info' = 'info';
    let firebaseStatusText =
      'Teacher profile & Google invite saved. Share sign-in details below via Gmail or Email.';
    const isNewTeacher = !editing.id;

    try {
      if (isNewTeacher && cleanPassword.length >= 6) {
        const provisioned = await provisionTeacherAuthAccount(email, cleanPassword, cleanName, {
          sendResetEmail: editing.sendSetupEmail !== false,
        });

        if (provisioned.uid) {
          authUid = provisioned.uid;
        }

        if (provisioned.created && provisioned.resetEmailSent) {
          infoNote = ` Login created and Firebase setup email sent to ${email}.`;
          firebaseStatusType = 'success';
          firebaseStatusText = `Firebase Auth account created and an automated password setup & sign-in email was sent to ${email}.`;
        } else if (provisioned.created && provisioned.verificationSent) {
          infoNote = ` Login created and verification email sent to ${email}.`;
          firebaseStatusType = 'success';
          firebaseStatusText = `Firebase Auth account created and a verification email was sent to ${email}.`;
        } else if (provisioned.emailPasswordDisabled) {
          infoNote =
            ' Profile & Google Sign-In invite saved (Email/Password auth is disabled in Firebase Console).';
          firebaseStatusType = 'warning';
          firebaseStatusText =
            'Email/Password sign-in is disabled in Firebase Console, so Firebase could not send an automated password email. Teacher can sign in with Google immediately — send full portal details via Gmail below.';
        } else if (provisioned.alreadyExists) {
          infoNote = provisioned.resetEmailSent
            ? ` Existing Auth account linked and password setup email sent to ${email}.`
            : ' Existing Auth account linked with teacher invite.';
          firebaseStatusType = provisioned.resetEmailSent ? 'success' : 'info';
          firebaseStatusText = provisioned.resetEmailSent
            ? `Linked existing Auth account and sent a Firebase password setup email to ${email}.`
            : provisioned.warning ||
              'Linked existing Auth account. Use Gmail or Email below to send their complete portal details.';
        } else if (provisioned.warning) {
          infoNote = ` ${provisioned.warning}`;
          firebaseStatusType = 'info';
          firebaseStatusText = provisioned.warning;
        }
      } else if (isNewTeacher && editing.sendSetupEmail) {
        firebaseStatusType = 'info';
        firebaseStatusText =
          'Teacher invite saved for Google Sign-In. Use "Send Full Info via Gmail" below to email their portal link and assigned classes.';
      }

      const assignedClassIds = Array.from(
        new Set(
          (editing.assignedSectionIds || [])
            .map((sid) => data.sections.find((s) => s.id === sid)?.classId)
            .filter((cid): cid is string => Boolean(cid))
        )
      );

      await saveTeacherRecord(
        {
          id: editing.id,
          uid: authUid,
          name: cleanName,
          email,
          employeeId: cleanEmployeeId,
          subject: editing.subject?.trim() || '',
          assignedClassIds,
          assignedSectionIds: editing.assignedSectionIds || [],
          status: editing.status || 'active',
        },
        data.teachers,
        data.classes,
        data.sections,
        { uid: account.uid, name: account.displayName, role: account.role }
      );

      setNotice({
        type: firebaseStatusType === 'warning' ? 'warning' : 'success',
        text: `Saved teacher ${cleanName}.${infoNote}`,
      });

      if (isNewTeacher) {
        setCopiedCredentials(false);
        setCredentialsModal({
          name: cleanName,
          email,
          employeeId: cleanEmployeeId,
          subject: editing.subject?.trim() || '',
          assignedSections: getSectionLabels(editing.assignedSectionIds || []),
          temporaryPassword: cleanPassword || undefined,
          firebaseStatusType,
          firebaseStatusText,
        });
      }

      setEditing(null);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save teacher.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approvingTeacher || !account) return;
    setBusy(true);
    try {
      await approveTeacherAccount(
        approvingTeacher,
        approveSectionIds,
        data.teachers,
        data.classes,
        data.sections,
        { uid: account.uid, name: account.displayName, role: account.role }
      );
      setNotice({
        type: 'success',
        text: `Approved ${approvingTeacher.name} (${approvingTeacher.email}). They can now access the Teacher Dashboard.`,
      });
      setCopiedCredentials(false);
      setCredentialsModal({
        name: approvingTeacher.name,
        email: normalizeEmail(approvingTeacher.email),
        employeeId: approvingTeacher.employeeId,
        subject: approvingTeacher.subject || '',
        assignedSections: getSectionLabels(approveSectionIds),
        firebaseStatusType: 'success',
        firebaseStatusText:
          'Teacher account approved and activated! Send them their confirmation and assigned classes via Gmail or Email below.',
      });
      setApprovingTeacher(null);
      setApproveSectionIds([]);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to approve teacher.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordReset = async (teacher: Teacher) => {
    setBusy(true);
    const res = await sendTeacherSignInResetEmail(teacher.email);
    setNotice({
      type: res.ok ? 'success' : res.emailPasswordDisabled ? 'warning' : 'info',
      text: res.message,
    });
    setBusy(false);
  };

  const handleOpenCredentialsModal = (teacher: Teacher) => {
    setCopiedCredentials(false);
    setCredentialsModal({
      name: teacher.name,
      email: normalizeEmail(teacher.email),
      employeeId: teacher.employeeId,
      subject: teacher.subject || '',
      assignedSections: getSectionLabels(teacher.assignedSectionIds || []),
      firebaseStatusType: 'info',
      firebaseStatusText:
        'Share complete portal access details with this teacher via Gmail, your email app, or trigger a Firebase password reset email.',
    });
  };

  const handleModalResendFirebaseEmail = async () => {
    if (!credentialsModal) return;
    setModalSendingReset(true);
    const res = await sendTeacherSignInResetEmail(credentialsModal.email);
    setCredentialsModal({
      ...credentialsModal,
      firebaseStatusType: res.ok ? 'success' : res.emailPasswordDisabled ? 'warning' : 'info',
      firebaseStatusText: res.message,
    });
    setModalSendingReset(false);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !account) return;
    setBusy(true);
    try {
      await deleteTeacherRecord(
        deleteTarget,
        data.teachers,
        data.classes,
        data.sections,
        { uid: account.uid, name: account.displayName, role: account.role }
      );
      setNotice({ type: 'success', text: `Removed teacher ${deleteTarget.name}.` });
      setDeleteTarget(null);
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Delete failed.' });
    } finally {
      setBusy(false);
    }
  };

  const portalUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const buildEmailContent = (info: TeacherSignInShareInfo) => {
    const subjectLine = `Chenab Attend - Your Teacher Portal Sign-In Details (${info.employeeId})`;
    const classesText =
      info.assignedSections.length > 0
        ? info.assignedSections.join(', ')
        : 'To be assigned by Administrator';

    const lines = [
      `Assalam-o-Alaikum ${info.name},`,
      '',
      `Your teacher account on Chenab Attend (School Attendance Portal) is ready.`,
      '',
      `PORTAL SIGN-IN DETAILS:`,
      `- Portal Link: ${portalUrl}`,
      `- Teacher Name: ${info.name}`,
      `- Employee ID: ${info.employeeId}`,
      ...(info.subject ? [`- Subject: ${info.subject}`] : []),
      `- Sign-In Email: ${info.email}`,
      ...(info.temporaryPassword
        ? [
            `- Temporary Password: ${info.temporaryPassword}`,
            `  (Please change your password or use the Firebase setup email sent to your inbox)`,
          ]
        : [
            `- Password: Use your registered password (or click "Forgot password?" on the login page to set a new one)`,
          ]),
      `- Assigned Classes & Sections: ${classesText}`,
      '',
      `HOW TO SIGN IN:`,
      `Option 1 (Google Sign-In): Open ${portalUrl}, click "Continue with Google Account", and select ${info.email}.`,
      `Option 2 (Email & Password): Open ${portalUrl}, enter ${info.email} and your password, and click "Sign In with Email".`,
      '',
      `Regards,`,
      `School Administration — Chenab Attend`,
    ];

    const bodyText = lines.join('\n');
    const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
      info.email
    )}&su=${encodeURIComponent(subjectLine)}&body=${encodeURIComponent(bodyText)}`;
    const mailtoUrl = `mailto:${encodeURIComponent(info.email)}?subject=${encodeURIComponent(
      subjectLine
    )}&body=${encodeURIComponent(bodyText)}`;

    return { subjectLine, bodyText, gmailUrl, mailtoUrl };
  };

  const handleCopyCredentials = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCredentials(true);
      setTimeout(() => setCopiedCredentials(false), 2500);
    } catch {
      setNotice({
        type: 'warning',
        text: 'Could not access clipboard automatically. Please select and copy the details manually.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Teacher Accounts &amp; Approvals</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Register teachers, auto-send sign-in details to their email, assign classes &amp; custom sections, and approve registrations.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewTeacher}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-sm font-medium rounded-lg hover:bg-[#132E53] whitespace-nowrap self-start sm:self-center cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Teacher</span>
        </button>
      </div>

      {notice && (
        <StatusNotice
          type={notice.type}
          message={notice.text}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* Pending Self-Registration Approvals */}
      {pendingTeachers.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2 text-amber-950 font-bold text-sm">
            <Clock className="w-4 h-4 text-amber-700" />
            <span>Pending Teacher Approvals ({pendingTeachers.length})</span>
          </div>
          <div className="divide-y divide-amber-200/70 bg-white border border-amber-200 rounded-lg overflow-hidden">
            {pendingTeachers.map((t) => (
              <div
                key={t.id}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-bold text-slate-900">{t.name}</div>
                  <div className="text-xs text-slate-600">
                    {t.email} · <span className="font-mono">{t.employeeId}</span>
                    {t.subject ? ` · ${t.subject}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setApprovingTeacher(t);
                      setApproveSectionIds(t.assignedSectionIds || []);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg hover:bg-[#132E53] cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Approve &amp; Assign Sections</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(t)}
                    className="px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 bg-red-50 rounded-lg hover:bg-red-100 cursor-pointer"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search teachers by name, email, employee ID, or subject..."
          className="flex-1 sm:max-w-md px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | AccountStatus)}
          className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="pending">Pending Approval</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      {filteredTeachers.length === 0 ? (
        <EmptyState
          title="No teacher accounts found"
          description="Create teacher accounts so faculty can sign in and mark attendance for their assigned classes."
          actionLabel="Create First Teacher"
          onAction={openNewTeacher}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">Employee ID</th>
                  <th className="px-4 py-3">Teacher</th>
                  <th className="px-4 py-3">Subject</th>
                  <th className="px-4 py-3">Assigned Classes</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTeachers.map((t) => {
                  const sectionLabels = getSectionLabels(t.assignedSectionIds);

                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5 font-mono tabular-nums text-slate-700 font-medium">
                        {t.employeeId}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-semibold text-slate-900">{t.name}</div>
                        <div className="text-xs text-slate-500">{t.email}</div>
                      </td>
                      <td className="px-4 py-3.5 text-slate-600">{t.subject || 'General'}</td>
                      <td className="px-4 py-3.5 text-xs text-slate-700 max-w-xs">
                        {sectionLabels.length > 0 ? sectionLabels.join(', ') : 'Unassigned'}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={
                            t.status === 'active'
                              ? 'text-xs font-semibold text-emerald-700'
                              : t.status === 'pending'
                              ? 'text-xs font-semibold text-amber-700'
                              : 'text-xs font-semibold text-slate-400'
                          }
                        >
                          {t.status === 'active'
                            ? 'Active'
                            : t.status === 'pending'
                            ? 'Pending'
                            : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          {t.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => {
                                setApprovingTeacher(t);
                                setApproveSectionIds(t.assignedSectionIds || []);
                              }}
                              className="px-2 py-1 text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded hover:bg-emerald-100 cursor-pointer"
                            >
                              Approve
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenCredentialsModal(t)}
                            className="p-1.5 text-slate-500 hover:text-[#0B1F3A] rounded-md hover:bg-slate-100 cursor-pointer"
                            title="Email sign-in info to teacher"
                          >
                            <Mail className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePasswordReset(t)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
                            title="Send Firebase password reset email"
                          >
                            <KeyRound className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditing(t)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
                            title="Edit teacher"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(t)}
                            className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 cursor-pointer"
                            title="Delete teacher"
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

      {/* Create / Edit Teacher Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-xl bg-white border border-slate-200 rounded-xl p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">
                {editing.id ? 'Edit Teacher Account' : 'Create Teacher Account'}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Teacher Name *
                </label>
                <input
                  type="text"
                  required
                  value={editing.name || ''}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="e.g. Sir Muhammad Bilal"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Employee ID *
                </label>
                <input
                  type="text"
                  required
                  value={editing.employeeId || ''}
                  onChange={(e) => setEditing({ ...editing, employeeId: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  disabled={Boolean(editing.id)}
                  value={editing.email || ''}
                  onChange={(e) => setEditing({ ...editing, email: e.target.value })}
                  placeholder="teacher@gmail.com"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A] disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Subject (Optional)
                </label>
                <input
                  type="text"
                  value={editing.subject || ''}
                  onChange={(e) => setEditing({ ...editing, subject: e.target.value })}
                  placeholder="e.g. Mathematics"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>

              {!editing.id && (
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-slate-700">
                      Initial Password (min 6 chars, or clear for Google Sign-In only)
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setShowPassword(true);
                        setEditing({ ...editing, initialPassword: generateTempPassword() });
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3A] hover:underline cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Generate Password</span>
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={editing.initialPassword || ''}
                      onChange={(e) => setEditing({ ...editing, initialPassword: e.target.value })}
                      placeholder="Leave blank for Google Sign-In only"
                      className="w-full pl-3 pr-10 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      title={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <label className="mt-2 inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editing.sendSetupEmail !== false}
                      onChange={(e) =>
                        setEditing({ ...editing, sendSetupEmail: e.target.checked })
                      }
                      className="rounded border-slate-300 text-[#0B1F3A]"
                    />
                    <span>
                      Automatically send Firebase sign-in / password setup email &amp; open full credentials email summary
                    </span>
                  </label>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={editing.status || 'active'}
                  onChange={(e) =>
                    setEditing({ ...editing, status: e.target.value as AccountStatus })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
                >
                  <option value="active">Active</option>
                  <option value="pending">Pending Approval</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Assign Classes &amp; Sections
              </label>
              <div className="border border-slate-200 rounded-lg p-3 max-h-48 overflow-y-auto space-y-2.5">
                {data.classes.map((cls) => {
                  const clsSections = data.sections.filter((s) => s.classId === cls.id);
                  if (clsSections.length === 0) return null;
                  return (
                    <div key={cls.id}>
                      <div className="text-xs font-semibold text-slate-800 mb-1">{cls.name}</div>
                      <div className="flex flex-wrap gap-2">
                        {clsSections.map((sec) => {
                          const checked = (editing.assignedSectionIds || []).includes(sec.id);
                          return (
                            <label
                              key={sec.id}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs border border-slate-200 rounded-md cursor-pointer hover:bg-slate-50"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleSectionAssignment(sec.id)}
                                className="rounded border-slate-300 text-[#0B1F3A]"
                              />
                              <span>{sec.name}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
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
                className="px-4 py-2 text-sm font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132E53] disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Saving & Sending...' : 'Save Teacher & Prepare Email'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Teacher Sign-In Information & Email Dispatch Modal */}
      {credentialsModal && (() => {
        const emailContent = buildEmailContent(credentialsModal);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
            <div className="w-full max-w-xl bg-white border border-slate-200 rounded-xl p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">
                    Teacher Sign-In Info &amp; Email Dispatch
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Send complete login credentials and portal link directly to{' '}
                    <span className="font-semibold text-slate-800">{credentialsModal.email}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCredentialsModal(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <StatusNotice
                type={credentialsModal.firebaseStatusType}
                message={credentialsModal.firebaseStatusText}
              />

              {credentialsModal.firebaseStatusType === 'warning' && (
                <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-950">
                  <span>
                    Want teachers to sign in with Email &amp; Password too? Enable{' '}
                    <span className="font-semibold">Email/Password</span> in Firebase Console:
                  </span>
                  <a
                    href={`https://console.firebase.google.com/project/${firebaseProjectInfo.projectId}/authentication/providers`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#0B1F3A] text-white font-semibold rounded-md hover:bg-[#132E53]"
                  >
                    <span>Enable Email/Password</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <span className="text-slate-500">Teacher Name:</span>{' '}
                    <span className="font-semibold text-slate-900">{credentialsModal.name}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Employee ID:</span>{' '}
                    <span className="font-mono font-semibold text-slate-900">
                      {credentialsModal.employeeId}
                    </span>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-slate-500">Sign-In Email:</span>{' '}
                    <span className="font-semibold text-slate-900">{credentialsModal.email}</span>
                  </div>
                  {credentialsModal.temporaryPassword && (
                    <div className="sm:col-span-2">
                      <span className="text-slate-500">Temporary Password:</span>{' '}
                      <span className="font-mono font-bold text-[#0B1F3A] bg-white px-2 py-0.5 border border-slate-200 rounded">
                        {credentialsModal.temporaryPassword}
                      </span>
                    </div>
                  )}
                  <div className="sm:col-span-2">
                    <span className="text-slate-500">Portal URL:</span>{' '}
                    <span className="font-mono text-slate-800 break-all">{portalUrl}</span>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-slate-500">Assigned Classes:</span>{' '}
                    <span className="font-medium text-slate-800">
                      {credentialsModal.assignedSections.length > 0
                        ? credentialsModal.assignedSections.join(', ')
                        : 'No sections assigned yet'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <a
                  href={emailContent.gmailUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0B1F3A] text-white text-xs font-semibold rounded-lg hover:bg-[#132E53]"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send Full Info via Gmail</span>
                </a>

                <a
                  href={emailContent.mailtoUrl}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Open Default Email App</span>
                </a>

                <button
                  type="button"
                  onClick={handleModalResendFirebaseEmail}
                  disabled={modalSendingReset}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>
                    {modalSendingReset ? 'Sending...' : 'Send Firebase Setup Email'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCopyCredentials(emailContent.bodyText)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  {copiedCredentials ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span className="text-emerald-700">Copied Sign-In Info!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Complete Sign-In Info</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCredentialsModal(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Approve Pending Teacher Modal */}
      {approvingTeacher && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={handleConfirmApprove}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div>
              <h3 className="text-lg font-bold text-slate-900">Approve Teacher Registration</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {approvingTeacher.name} · {approvingTeacher.email} · {approvingTeacher.employeeId}
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Assign Classes &amp; Sections (Optional — can also assign later)
              </label>
              <div className="border border-slate-200 rounded-lg p-3 max-h-56 overflow-y-auto space-y-2.5">
                {data.classes.map((cls) => {
                  const clsSections = data.sections.filter((s) => s.classId === cls.id);
                  if (clsSections.length === 0) return null;
                  return (
                    <div key={cls.id}>
                      <div className="text-xs font-semibold text-slate-800 mb-1">{cls.name}</div>
                      <div className="flex flex-wrap gap-2">
                        {clsSections.map((sec) => {
                          const checked = approveSectionIds.includes(sec.id);
                          return (
                            <label
                              key={sec.id}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs border border-slate-200 rounded-md cursor-pointer hover:bg-slate-50"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setApproveSectionIds((prev) =>
                                    prev.includes(sec.id)
                                      ? prev.filter((id) => id !== sec.id)
                                      : [...prev, sec.id]
                                  )
                                }
                                className="rounded border-slate-300 text-[#0B1F3A]"
                              />
                              <span>{sec.name}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setApprovingTeacher(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132E53] disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Approving...' : 'Approve & Activate Teacher'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Teacher Account"
        message={`Remove ${deleteTarget?.name} (${deleteTarget?.email})? They will immediately lose access to all assigned classes.`}
        confirmLabel="Remove Teacher"
        variant="danger"
        busy={busy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
