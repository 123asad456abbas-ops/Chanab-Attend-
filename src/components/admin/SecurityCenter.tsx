import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  DatabaseBackup as BackupIcon,
  Download,
  History,
  KeyRound,
  Lock,
  MonitorSmartphone,
  RotateCcw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Upload,
  UserCheck,
  UserX,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SchoolDataState } from '../../hooks/useSchoolData';
import {
  computeSha256Hex,
  createImmutableBackup,
  downloadBackupFile,
  restoreBackupSnapshot,
  verifyBackupIntegrity,
} from '../../lib/backupService';
import { isAppCheckEnabled } from '../../lib/firebase';
import {
  guardAndLogExport,
  revokeUserSessionByAdmin,
  setTeacherAccountStatus,
} from '../../lib/securityService';
import { cn, formatRelativeTimestamp, getTimeInTimezone, toMillis } from '../../lib/utils';
import { DatabaseBackup, SecurityEvent, Teacher, UserSession } from '../../types';
import { ConfirmDialog, EmptyState, StatusNotice } from '../shared/UiPrimitives';

type SecuritySubTab = 'events' | 'sessions' | 'backups' | 'modifications';
type EventCategoryFilter = 'all' | 'logins' | 'alerts' | 'accounts_exports';

const LOGIN_EVENT_TYPES = new Set([
  'LOGIN_SUCCESS',
  'NEW_DEVICE_LOGIN',
  'SESSION_EXPIRED',
  'SESSION_REVOKED',
  'SIGN_OUT',
]);

const ALERT_EVENT_TYPES = new Set([
  'FAILED_LOGIN_LOCKOUT',
  'UNAUTHORIZED_ACCESS_ATTEMPT',
  'MASS_EXPORT_BLOCKED',
  'PRIVILEGE_ESCALATION_BLOCKED',
  'NEW_DEVICE_LOGIN',
]);

const ACCOUNT_EXPORT_EVENT_TYPES = new Set([
  'ACCOUNT_STATUS_CHANGED',
  'DATA_EXPORT',
  'BACKUP_CREATED',
  'BACKUP_RESTORED',
  'BACKUP_VERIFIED',
  'SESSION_REVOKED',
]);

export function SecurityCenter({ data }: { data: SchoolDataState }) {
  const { account, activeSessionId } = useAuth();
  const todayStr = getTimeInTimezone(data.settings.timezone).dateStr;

  const [subTab, setSubTab] = useState<SecuritySubTab>('events');
  const [eventFilter, setEventFilter] = useState<EventCategoryFilter>('all');
  const [search, setSearch] = useState('');

  const [busyId, setBusyId] = useState<string | null>(null);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(
    null
  );

  const [revokeTarget, setRevokeTarget] = useState<UserSession | null>(null);
  const [teacherToggleTarget, setTeacherToggleTarget] = useState<{
    teacher: Teacher;
    nextStatus: 'active' | 'inactive';
  } | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<DatabaseBackup | null>(null);

  const activeSessionsCount = useMemo(
    () => data.userSessions.filter((s) => s.status === 'active').length,
    [data.userSessions]
  );

  const alertEventsCount = useMemo(
    () =>
      data.securityEvents.filter(
        (e) => e.severity === 'warning' || e.severity === 'critical'
      ).length,
    [data.securityEvents]
  );

  const todayBackupExists = useMemo(
    () => data.backups.some((b) => b.backupDate === todayStr),
    [data.backups, todayStr]
  );

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.securityEvents.filter((ev) => {
      if (eventFilter === 'logins' && !LOGIN_EVENT_TYPES.has(ev.eventType)) return false;
      if (eventFilter === 'alerts' && !ALERT_EVENT_TYPES.has(ev.eventType)) return false;
      if (eventFilter === 'accounts_exports' && !ACCOUNT_EXPORT_EVENT_TYPES.has(ev.eventType)) {
        return false;
      }
      if (q) {
        return (
          ev.actorName.toLowerCase().includes(q) ||
          ev.actorEmail.toLowerCase().includes(q) ||
          ev.eventType.toLowerCase().includes(q) ||
          ev.details.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data.securityEvents, eventFilter, search]);

  const handleConfirmRevokeSession = async () => {
    if (!revokeTarget || !account) return;
    setBusyId(revokeTarget.id);
    try {
      await revokeUserSessionByAdmin(
        revokeTarget,
        { uid: account.uid, email: account.email, name: account.displayName },
        'Session revoked from Security Monitoring panel'
      );
      setNotice({
        type: 'success',
        text: `Revoked session for ${revokeTarget.userName}. Their browser will be signed out immediately.`,
      });
      setRevokeTarget(null);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to revoke session.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmTeacherToggle = async () => {
    if (!teacherToggleTarget || !account) return;
    const { teacher, nextStatus } = teacherToggleTarget;
    setBusyId(teacher.id);
    try {
      await setTeacherAccountStatus(teacher, nextStatus, {
        uid: account.uid,
        email: account.email,
        name: account.displayName,
      });
      setNotice({
        type: 'success',
        text:
          nextStatus === 'inactive'
            ? `Temporarily disabled ${teacher.name} and revoked all active sessions.`
            : `Reactivated ${teacher.name}'s teacher account.`,
      });
      setTeacherToggleTarget(null);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update teacher status.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateManualBackup = async () => {
    if (!account) return;
    setCreatingBackup(true);
    setNotice(null);
    try {
      const created = await createImmutableBackup({
        backupDate: todayStr,
        triggerType: 'manual',
        actor: {
          uid: account.uid,
          email: account.email,
          name: account.displayName,
          role: account.role,
        },
      });
      setNotice({
        type: 'success',
        text: `Immutable backup created (${created.recordCountTotal} records, SHA-256 verified).`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Backup creation failed.',
      });
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleVerifyBackup = async (backup: DatabaseBackup) => {
    if (!account) return;
    setBusyId(backup.id);
    try {
      const result = await verifyBackupIntegrity(backup, {
        uid: account.uid,
        email: account.email,
        name: account.displayName,
        role: account.role,
      });
      setNotice({
        type: result.valid ? 'success' : 'error',
        text: result.message,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Verification failed.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadBackup = (backup: DatabaseBackup) => {
    if (!account) return;
    try {
      guardAndLogExport({
        actor: {
          uid: account.uid,
          email: account.email,
          name: account.displayName,
          role: account.role,
        },
        exportType: `Database Backup JSON (${backup.backupDate})`,
        recordCount: backup.recordCountTotal,
      });
      downloadBackupFile(backup);
      setNotice({
        type: 'success',
        text: `Downloaded verified backup archive (${backup.backupDate}).`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Download blocked.',
      });
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreTarget || !account) return;
    setBusyId(restoreTarget.id);
    try {
      const res = await restoreBackupSnapshot({
        backup: restoreTarget,
        actor: {
          uid: account.uid,
          email: account.email,
          name: account.displayName,
          role: account.role,
        },
      });
      const restoredTotal = Object.values(res.restoredCounts).reduce((a, b) => a + b, 0);
      setNotice({
        type: 'success',
        text: `Recovery complete: restored ${restoredTotal} missing record(s) while preserving ${res.skippedExisting} existing live & historical records.`,
      });
      setRestoreTarget(null);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Restore failed.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleImportJsonBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setNotice({ type: 'error', text: 'Backup file exceeds 5 MB limit.' });
      return;
    }
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as {
        format?: string;
        id?: string;
        backupDate?: string;
        checksumSha256?: string;
        recordCountTotal?: number;
        payload?: unknown;
      };
      if (
        (parsed.format !== 'chanab-attend-verified-backup-v1' &&
          parsed.format !== 'chenab-attend-verified-backup-v1') ||
        !parsed.payload ||
        !parsed.checksumSha256
      ) {
        setNotice({ type: 'error', text: 'Invalid Chanab Attend backup file format.' });
        return;
      }
      const payloadJson = JSON.stringify(parsed.payload);
      const computedHash = await computeSha256Hex(payloadJson);
      if (computedHash !== parsed.checksumSha256) {
        setNotice({
          type: 'error',
          text: 'Backup file checksum verification failed. File may be corrupted or modified.',
        });
        return;
      }
      setRestoreTarget({
        id: parsed.id || `file_${Date.now()}`,
        backupDate: parsed.backupDate || todayStr,
        triggerType: 'manual',
        createdByUid: account?.uid || 'admin',
        createdByName: account?.displayName || 'Administrator',
        checksumSha256: parsed.checksumSha256,
        recordCountTotal: Number(parsed.recordCountTotal || 0),
        recordSummary: 'Imported verified JSON archive',
        payloadJson,
        status: 'verified',
      });
    } catch {
      setNotice({ type: 'error', text: 'Could not read or parse the selected JSON backup file.' });
    }
  };

  const severityBadge = (sev: SecurityEvent['severity']) => {
    if (sev === 'critical') {
      return 'bg-red-50 text-red-700 border-red-200';
    }
    if (sev === 'warning') {
      return 'bg-amber-50 text-amber-800 border-amber-200';
    }
    return 'bg-slate-100 text-slate-700 border-slate-200';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Security Monitoring &amp; Data Protection
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Monitor logins, blocked access attempts, active sessions, account controls, and immutable database backups.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCreateManualBackup}
            disabled={creatingBackup}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#0B1F3A] text-white text-sm font-semibold rounded-lg hover:bg-[#132E53] disabled:opacity-60 cursor-pointer"
          >
            <BackupIcon className="w-4 h-4" />
            <span>{creatingBackup ? 'Creating Snapshot...' : 'Create Backup Now'}</span>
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

      {/* Protection Posture KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Active Sessions</span>
            <MonitorSmartphone className="w-4 h-4 text-[#0B1F3A]" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2 font-mono tabular-nums">
            {activeSessionsCount}
          </div>
          <div className="text-xs text-slate-400 mt-1">30m idle expiry enforced</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Security Alerts</span>
            <ShieldAlert className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-amber-700 mt-2 font-mono tabular-nums">
            {alertEventsCount}
          </div>
          <div className="text-xs text-slate-400 mt-1">Warnings &amp; blocked attempts</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Immutable Backups</span>
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-2 font-mono tabular-nums">
            {data.backups.length}
          </div>
          <div className="text-xs text-slate-400 mt-1">
            {todayBackupExists ? `Today (${todayStr}) backed up` : 'Auto-backup pending'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Database Rules &amp; Check</span>
            <Lock className="w-4 h-4 text-[#0B1F3A]" />
          </div>
          <div className="text-sm font-bold text-slate-900 mt-2.5">
            Deny-by-Default Active
          </div>
          <div className="text-xs text-slate-500 mt-1">
            App Check: {isAppCheckEnabled ? 'Enabled (reCAPTCHA v3)' : 'Optional env key'}
          </div>
        </div>
      </div>

      {/* Sub-tab Navigation */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-xl w-fit">
        {[
          { id: 'events' as SecuritySubTab, label: `Security Events (${data.securityEvents.length})`, icon: Activity },
          { id: 'sessions' as SecuritySubTab, label: `Sessions & Accounts (${data.userSessions.length})`, icon: KeyRound },
          { id: 'backups' as SecuritySubTab, label: `Backups & Recovery (${data.backups.length})`, icon: BackupIcon },
          { id: 'modifications' as SecuritySubTab, label: `Data Modifications (${data.auditLogs.length})`, icon: History },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={cn(
                'inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer',
                active ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              )}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: SECURITY EVENTS & THREAT MONITORING */}
      {subTab === 'events' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'all' as EventCategoryFilter, label: 'All Events' },
                { id: 'logins' as EventCategoryFilter, label: 'Login & Devices' },
                { id: 'alerts' as EventCategoryFilter, label: 'Blocked & Suspicious' },
                { id: 'accounts_exports' as EventCategoryFilter, label: 'Exports, Accounts & Backups' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setEventFilter(f.id)}
                  className={cn(
                    'px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer transition-colors',
                    eventFilter === f.id
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by user, email, or event..."
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg sm:w-64"
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredEvents.length === 0 ? (
              <div className="p-10">
                <EmptyState
                  icon={<Shield className="w-6 h-6" />}
                  title="No security events recorded yet"
                  description="Sign-ins, new device alerts, export logs, session revocations, and blocked unauthorized attempts appear here automatically."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-3">Time</th>
                      <th className="px-4 py-3">Event Type</th>
                      <th className="px-4 py-3">Severity</th>
                      <th className="px-4 py-3">User / Actor</th>
                      <th className="px-4 py-3">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredEvents.slice(0, 120).map((ev) => (
                      <tr key={ev.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3 text-xs font-mono text-slate-500 whitespace-nowrap">
                          {formatRelativeTimestamp(ev.createdAt)}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                          {ev.eventType}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={cn(
                              'inline-flex items-center px-2 py-0.5 text-[11px] font-semibold rounded border uppercase',
                              severityBadge(ev.severity)
                            )}
                          >
                            {ev.severity}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900 text-xs">{ev.actorName}</div>
                          <div className="text-[11px] text-slate-500">
                            {ev.actorEmail} · {ev.actorRole}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 max-w-md">
                          {ev.details}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: ACTIVE SESSIONS & ACCOUNT COMPROMISE CONTROLS */}
      {subTab === 'sessions' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">Portal Sessions</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Revoking an active session signs out that browser immediately. Sessions also expire automatically after 30 minutes of inactivity.
              </p>
            </div>
            {data.userSessions.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No tracked sessions recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-3">User</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Device / Browser</th>
                      <th className="px-4 py-3">Last Active</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.userSessions.slice(0, 60).map((sess) => {
                      const isCurrent = sess.id === activeSessionId;
                      return (
                        <tr key={sess.id} className="hover:bg-slate-50/70">
                          <td className="px-5 py-3">
                            <div className="font-semibold text-slate-900 text-xs">
                              {sess.userName}{' '}
                              {isCurrent && (
                                <span className="ml-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">
                                  Current
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500">{sess.userEmail}</div>
                          </td>
                          <td className="px-4 py-3 text-xs capitalize text-slate-600">
                            {sess.userRole}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700">{sess.deviceLabel}</td>
                          <td className="px-4 py-3 text-xs font-mono text-slate-500">
                            {formatRelativeTimestamp(sess.lastActiveAt)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={cn(
                                'inline-flex px-2 py-0.5 text-[11px] font-semibold rounded capitalize border',
                                sess.status === 'active'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : sess.status === 'revoked'
                                  ? 'bg-red-50 text-red-700 border-red-200'
                                  : 'bg-slate-100 text-slate-600 border-slate-200'
                              )}
                            >
                              {sess.status}
                            </span>
                          </td>
                          <td className="px-5 py-3 text-right">
                            {sess.status === 'active' && !isCurrent ? (
                              <button
                                type="button"
                                disabled={busyId === sess.id}
                                onClick={() => setRevokeTarget(sess)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 cursor-pointer"
                              >
                                <AlertTriangle className="w-3.5 h-3.5" />
                                <span>Revoke</span>
                              </button>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Teacher Account Compromise Controls */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-slate-900">
                Teacher Account Access Control
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Temporarily disable a compromised teacher account to block sign-in and revoke active sessions without deleting their historical records.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-5 py-3">Teacher</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Employee ID</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Security Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.teachers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
                        No teacher accounts registered.
                      </td>
                    </tr>
                  ) : (
                    data.teachers.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3 font-semibold text-slate-900 text-xs">{t.name}</td>
                        <td className="px-4 py-3 text-xs text-slate-600">{t.email}</td>
                        <td className="px-4 py-3 text-xs font-mono text-slate-600">
                          {t.employeeId}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={cn(
                              'inline-flex px-2 py-0.5 text-[11px] font-semibold rounded capitalize border',
                              t.status === 'active'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : t.status === 'pending'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-red-50 text-red-700 border-red-200'
                            )}
                          >
                            {t.status}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right">
                          {t.status === 'active' ? (
                            <button
                              type="button"
                              disabled={busyId === t.id}
                              onClick={() =>
                                setTeacherToggleTarget({ teacher: t, nextStatus: 'inactive' })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 cursor-pointer"
                            >
                              <UserX className="w-3.5 h-3.5" />
                              <span>Disable Access</span>
                            </button>
                          ) : t.status === 'inactive' ? (
                            <button
                              type="button"
                              disabled={busyId === t.id}
                              onClick={() =>
                                setTeacherToggleTarget({ teacher: t, nextStatus: 'active' })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 cursor-pointer"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>Reactivate</span>
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">Pending approval</span>
                          )}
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

      {/* TAB 3: IMMUTABLE BACKUPS & DISASTER RECOVERY */}
      {subTab === 'backups' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Immutable Backup &amp; Safe Historical Recovery</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                Automated daily snapshots and manual backups are SHA-256 verified and delete-protected in Firestore rules. Restoring a backup safely recovers missing classes, students, teachers, and missing attendance entries while preserving all newer historical attendance records.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer shrink-0">
              <Upload className="w-3.5 h-3.5" />
              <span>Restore from JSON File</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleImportJsonBackupFile}
                className="hidden"
              />
            </label>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {data.backups.length === 0 ? (
              <div className="p-10">
                <EmptyState
                  icon={<BackupIcon className="w-6 h-6" />}
                  title="No database backups yet"
                  description="Click Create Backup Now above to generate an immutable SHA-256 verified snapshot of your school database."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-5 py-3">Date &amp; Trigger</th>
                      <th className="px-4 py-3">Contents</th>
                      <th className="px-4 py-3">SHA-256 Checksum</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Verification &amp; Recovery</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.backups.map((bak) => (
                      <tr key={bak.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3">
                          <div className="font-mono font-semibold text-slate-900 text-xs">
                            {bak.backupDate}
                          </div>
                          <div className="text-[11px] text-slate-500 capitalize">
                            {bak.triggerType} · {formatRelativeTimestamp(bak.createdAt)}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700 max-w-sm">
                          <div className="font-semibold text-slate-900">
                            {bak.recordCountTotal} records
                          </div>
                          <div className="text-[11px] text-slate-500">{bak.recordSummary}</div>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                          {bak.checksumSha256.slice(0, 14)}…
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={cn(
                              'inline-flex px-2 py-0.5 text-[11px] font-semibold rounded capitalize border',
                              bak.status === 'restored'
                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            )}
                          >
                            {bak.status}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === bak.id}
                              onClick={() => handleVerifyBackup(bak)}
                              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                            >
                              Test Integrity
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDownloadBackup(bak)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                            >
                              <Download className="w-3 h-3" />
                              <span>JSON</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === bak.id}
                              onClick={() => setRestoreTarget(bak)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0B1F3A] bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Restore</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: RECENT DATA MODIFICATIONS (AUDIT LOGS) */}
      {subTab === 'modifications' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-900">
              Immutable Data Modification Audit Trail
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Permanent append-only log of attendance marks, corrections, student updates, teacher permissions, and settings changes.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs font-semibold text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">When</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
                      No data modifications logged yet.
                    </td>
                  </tr>
                ) : (
                  data.auditLogs.slice(0, 120).map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3 text-xs font-mono text-slate-500 whitespace-nowrap">
                        {toMillis(log.createdAt) ? formatRelativeTimestamp(log.createdAt) : 'Recent'}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-800">
                        {log.action}
                      </td>
                      <td className="px-4 py-3 text-xs font-semibold text-slate-900">
                        {log.actorName}
                      </td>
                      <td className="px-4 py-3 text-xs capitalize text-slate-500">
                        {log.actorRole}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{log.details}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Confirmation Dialogs */}
      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Revoke User Session"
        message={
          revokeTarget
            ? `Immediately revoke the active session for ${revokeTarget.userName} (${revokeTarget.deviceLabel})? They will be signed out right away.`
            : ''
        }
        confirmLabel="Revoke Session"
        variant="danger"
        busy={Boolean(busyId)}
        onConfirm={handleConfirmRevokeSession}
        onCancel={() => setRevokeTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(teacherToggleTarget)}
        title={
          teacherToggleTarget?.nextStatus === 'inactive'
            ? 'Temporarily Disable Teacher Account'
            : 'Reactivate Teacher Account'
        }
        message={
          teacherToggleTarget?.nextStatus === 'inactive'
            ? `Disable ${teacherToggleTarget.teacher.name}'s account and revoke all active sessions? All historical attendance records remain preserved.`
            : `Restore portal access for ${teacherToggleTarget?.teacher.name}?`
        }
        confirmLabel={
          teacherToggleTarget?.nextStatus === 'inactive' ? 'Disable Account' : 'Reactivate'
        }
        variant={teacherToggleTarget?.nextStatus === 'inactive' ? 'danger' : 'primary'}
        busy={Boolean(busyId)}
        onConfirm={handleConfirmTeacherToggle}
        onCancel={() => setTeacherToggleTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(restoreTarget)}
        title="Restore Missing Records from Backup"
        message={
          restoreTarget
            ? `Verify SHA-256 checksum and restore missing records from ${restoreTarget.backupDate} (${restoreTarget.recordCountTotal} records)? Existing live and historical attendance records will NOT be overwritten.`
            : ''
        }
        confirmLabel="Verify & Restore"
        variant="primary"
        busy={Boolean(busyId)}
        onConfirm={handleConfirmRestore}
        onCancel={() => setRestoreTarget(null)}
      />
    </div>
  );
}
