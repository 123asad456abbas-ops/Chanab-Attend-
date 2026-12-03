import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, BOOTSTRAP_ADMIN_EMAIL } from './firebase';
import { logAuditEvent } from './firestoreService';
import {
  AccountStatus,
  SecurityEventType,
  SecuritySeverity,
  Teacher,
  UserRole,
  UserSession,
} from '../types';
import { generateId, normalizeEmail, sanitizeField, toSafeInviteId } from './utils';

export const SESSION_IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
export const SESSION_WARNING_WINDOW_MS = 2 * 60 * 1000; // Final 2 minutes warning

const DEVICE_ID_KEY = 'ca_device_id_v1';
const KNOWN_DEVICES_KEY = 'ca_known_uid_devices_v1';
const ACTIVE_SESSION_STORAGE_KEY = 'ca_active_session_id';
const RATE_LIMIT_KEY = 'ca_auth_rl_v1';
const EXPORT_RL_KEY = 'ca_export_rl_v1';

interface RateLimitState {
  attempts: number;
  windowStart: number;
  lockedUntil: number;
}

export function getLoginRateLimitStatus(): {
  blocked: boolean;
  remainingSeconds: number;
  attempts: number;
} {
  if (typeof window === 'undefined') {
    return { blocked: false, remainingSeconds: 0, attempts: 0 };
  }
  try {
    const raw = localStorage.getItem(RATE_LIMIT_KEY);
    if (!raw) return { blocked: false, remainingSeconds: 0, attempts: 0 };
    const parsed = JSON.parse(raw) as Partial<RateLimitState>;
    const now = Date.now();
    const lockedUntil = Number(parsed.lockedUntil || 0);
    const windowStart = Number(parsed.windowStart || 0);
    const attempts = Number(parsed.attempts || 0);

    if (now - windowStart > 15 * 60 * 1000 && lockedUntil <= now) {
      localStorage.removeItem(RATE_LIMIT_KEY);
      return { blocked: false, remainingSeconds: 0, attempts: 0 };
    }

    if (lockedUntil > now) {
      return {
        blocked: true,
        remainingSeconds: Math.ceil((lockedUntil - now) / 1000),
        attempts,
      };
    }

    return { blocked: false, remainingSeconds: 0, attempts };
  } catch {
    return { blocked: false, remainingSeconds: 0, attempts: 0 };
  }
}

export function recordFailedLoginAttempt(): {
  blocked: boolean;
  remainingSeconds: number;
  attempts: number;
  justLocked: boolean;
} {
  if (typeof window === 'undefined') {
    return { blocked: false, remainingSeconds: 0, attempts: 0, justLocked: false };
  }
  const now = Date.now();
  const prev = getLoginRateLimitStatus();
  const attempts = prev.attempts + 1;
  let lockedUntil = 0;

  if (attempts >= 8) {
    lockedUntil = now + 5 * 60 * 1000;
  } else if (attempts >= 5) {
    lockedUntil = now + 60 * 1000;
  }

  let windowStart = now;
  try {
    const raw = localStorage.getItem(RATE_LIMIT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<RateLimitState>;
      if (parsed.windowStart && now - parsed.windowStart <= 15 * 60 * 1000) {
        windowStart = parsed.windowStart;
      }
    }
  } catch {
    windowStart = now;
  }

  try {
    localStorage.setItem(
      RATE_LIMIT_KEY,
      JSON.stringify({ attempts, windowStart, lockedUntil })
    );
  } catch {
    // Ignore storage quota errors
  }

  const blocked = lockedUntil > now;
  return {
    blocked,
    remainingSeconds: blocked ? Math.ceil((lockedUntil - now) / 1000) : 0,
    attempts,
    justLocked: attempts === 5 || attempts === 8,
  };
}

export function clearFailedLoginAttempts(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(RATE_LIMIT_KEY);
  } catch {
    // Ignore
  }
}

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'dev_server_ssr';
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{6,64}$/.test(existing)) {
      return existing;
    }
    const rand = Math.random().toString(36).slice(2, 10);
    const id = `dev_${Date.now().toString(36)}_${rand}`;
    localStorage.setItem(DEVICE_ID_KEY, id);
    return id;
  } catch {
    return `dev_${Date.now().toString(36)}`;
  }
}

export function getDeviceSummary(): string {
  if (typeof navigator === 'undefined') return 'Unknown Browser';
  const ua = navigator.userAgent || '';
  let browser = 'Browser';
  if (ua.includes('Edg/')) browser = 'Edge';
  else if (ua.includes('Chrome/')) browser = 'Chrome';
  else if (ua.includes('Firefox/')) browser = 'Firefox';
  else if (ua.includes('Safari/') && !ua.includes('Chrome/')) browser = 'Safari';

  let os = 'Desktop';
  if (ua.includes('Android')) os = 'Android';
  else if (ua.includes('iPhone') || ua.includes('iPad')) os = 'iOS';
  else if (ua.includes('Windows')) os = 'Windows';
  else if (ua.includes('Mac OS')) os = 'macOS';
  else if (ua.includes('Linux')) os = 'Linux';

  const res =
    typeof window !== 'undefined' && window.screen
      ? `${window.screen.width}x${window.screen.height}`
      : '';
  return sanitizeField([browser, os, res].filter(Boolean).join(' · '), 150) || 'Web Browser';
}

export async function logSecurityEvent(params: {
  eventType: SecurityEventType;
  severity: SecuritySeverity;
  actorUid: string;
  actorEmail: string;
  actorName: string;
  actorRole: UserRole | 'guest';
  targetId?: string;
  targetLabel?: string;
  deviceLabel?: string;
  details: string;
}): Promise<void> {
  if (!params.actorUid) return;
  const id = generateId('sec');
  const payload: Record<string, unknown> = {
    id,
    eventType: params.eventType,
    severity: params.severity,
    actorUid: sanitizeField(params.actorUid, 128),
    actorEmail: sanitizeField(params.actorEmail || 'unknown', 160),
    actorName: sanitizeField(params.actorName || 'Portal User', 120),
    actorRole: params.actorRole,
    details: sanitizeField(params.details, 400) || 'Security event recorded',
    createdAt: serverTimestamp(),
  };
  if (params.targetId?.trim()) payload.targetId = sanitizeField(params.targetId, 180);
  if (params.targetLabel?.trim()) payload.targetLabel = sanitizeField(params.targetLabel, 160);
  if (params.deviceLabel?.trim()) payload.deviceLabel = sanitizeField(params.deviceLabel, 160);

  try {
    await setDoc(doc(db, 'securityEvents', id), payload);
  } catch {
    // Telemetry failures must never crash user workflows
  }
}

export function getActiveSessionId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return sessionStorage.getItem(ACTIVE_SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function clearActiveSessionId(): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export async function createOrResumeUserSession(user: {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
}): Promise<{ sessionId: string; isNewDevice: boolean }> {
  const deviceId = getOrCreateDeviceId();
  const deviceLabel = getDeviceSummary();
  const storedId = getActiveSessionId();

  if (storedId) {
    try {
      const existingSnap = await getDoc(doc(db, 'userSessions', storedId));
      if (existingSnap.exists()) {
        const existingData = existingSnap.data() as UserSession;
        if (existingData.userId === user.uid && existingData.status === 'active') {
          await updateDoc(doc(db, 'userSessions', storedId), {
            lastActiveAt: serverTimestamp(),
            expiresAt: Timestamp.fromMillis(Date.now() + SESSION_IDLE_TIMEOUT_MS),
            updatedAt: serverTimestamp(),
          });
          return { sessionId: storedId, isNewDevice: false };
        }
      }
    } catch {
      // Proceed to create a clean fresh session
    }
  }

  // Detect unusual/new device by checking previous sessions in Firestore & local map
  let isNewDevice = false;
  try {
    const priorSnap = await getDocs(
      query(collection(db, 'userSessions'), where('userId', '==', user.uid))
    );
    if (!priorSnap.empty) {
      const seenDevice = priorSnap.docs.some((d) => (d.data() as UserSession).deviceId === deviceId);
      if (!seenDevice) {
        isNewDevice = true;
      }
    }
  } catch {
    // Fallback to local check if query fails
    try {
      const rawMap = localStorage.getItem(KNOWN_DEVICES_KEY);
      const map = rawMap ? (JSON.parse(rawMap) as Record<string, string[]>) : {};
      const known = map[user.uid] || [];
      if (known.length > 0 && !known.includes(deviceId)) {
        isNewDevice = true;
      }
    } catch {
      isNewDevice = false;
    }
  }

  // Record this device locally
  try {
    const rawMap = localStorage.getItem(KNOWN_DEVICES_KEY);
    const map = rawMap ? (JSON.parse(rawMap) as Record<string, string[]>) : {};
    const next = Array.from(new Set([...(map[user.uid] || []), deviceId])).slice(-10);
    map[user.uid] = next;
    localStorage.setItem(KNOWN_DEVICES_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }

  const sessionId = `sess_${user.uid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 20)}_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 6)}`.slice(0, 175);

  await setDoc(doc(db, 'userSessions', sessionId), {
    id: sessionId,
    userId: user.uid,
    userEmail: sanitizeField(normalizeEmail(user.email), 160),
    userName: sanitizeField(user.displayName, 120),
    userRole: user.role,
    deviceId,
    deviceLabel,
    status: 'active',
    lastActiveAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + SESSION_IDLE_TIMEOUT_MS),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    sessionStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, sessionId);
  } catch {
    // Ignore
  }

  if (isNewDevice) {
    await logSecurityEvent({
      eventType: 'NEW_DEVICE_LOGIN',
      severity: 'warning',
      actorUid: user.uid,
      actorEmail: normalizeEmail(user.email),
      actorName: user.displayName,
      actorRole: user.role,
      targetId: sessionId,
      targetLabel: deviceLabel,
      deviceLabel,
      details: `Sign-in detected from an unrecognized browser/device (${deviceLabel})`,
    });
  } else {
    await logSecurityEvent({
      eventType: 'LOGIN_SUCCESS',
      severity: 'info',
      actorUid: user.uid,
      actorEmail: normalizeEmail(user.email),
      actorName: user.displayName,
      actorRole: user.role,
      targetId: sessionId,
      targetLabel: deviceLabel,
      deviceLabel,
      details: `${user.role === 'admin' ? 'Administrator' : 'Teacher'} signed in (${deviceLabel})`,
    });
  }

  return { sessionId, isNewDevice };
}

export async function touchUserSession(sessionId: string): Promise<void> {
  if (!sessionId) return;
  try {
    await updateDoc(doc(db, 'userSessions', sessionId), {
      lastActiveAt: serverTimestamp(),
      expiresAt: Timestamp.fromMillis(Date.now() + SESSION_IDLE_TIMEOUT_MS),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore transient network errors; revocation listener handles revoked sessions
  }
}

export async function endUserSession(
  sessionId: string | null,
  status: 'expired',
  actor?: { uid: string; email: string; name: string; role: UserRole }
): Promise<void> {
  if (sessionId) {
    try {
      await updateDoc(doc(db, 'userSessions', sessionId), {
        status,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Ignore if already revoked or signed out
    }
  }
  clearActiveSessionId();
  if (actor) {
    await logSecurityEvent({
      eventType: 'SESSION_EXPIRED',
      severity: 'info',
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorName: actor.name,
      actorRole: actor.role,
      targetId: sessionId || undefined,
      details: 'Session automatically expired after inactivity timeout.',
    });
  }
}

export async function revokeUserSessionByAdmin(
  session: UserSession,
  admin: { uid: string; email: string; name: string },
  reason = 'Revoked by school administrator'
): Promise<void> {
  await updateDoc(doc(db, 'userSessions', session.id), {
    status: 'revoked',
    revokedBy: sanitizeField(admin.email, 160),
    revokeReason: sanitizeField(reason, 250),
    updatedAt: serverTimestamp(),
  });

  await logSecurityEvent({
    eventType: 'SESSION_REVOKED',
    severity: 'warning',
    actorUid: admin.uid,
    actorEmail: admin.email,
    actorName: admin.name,
    actorRole: 'admin',
    targetId: session.id,
    targetLabel: `${session.userName} (${session.userEmail})`,
    deviceLabel: session.deviceLabel,
    details: `Revoked session for ${session.userName} (${session.deviceLabel}): ${reason}`,
  });

  await logAuditEvent({
    action: 'REVOKE_SESSION',
    entityType: 'session',
    entityId: session.id,
    actorUid: admin.uid,
    actorName: admin.name,
    actorRole: 'admin',
    details: `Revoked active session for ${session.userName} (${session.deviceLabel})`,
  });
}

export async function setTeacherAccountStatus(
  teacher: Teacher,
  nextStatus: Extract<AccountStatus, 'active' | 'inactive'>,
  admin: { uid: string; email: string; name: string }
): Promise<void> {
  if (normalizeEmail(teacher.email) === normalizeEmail(BOOTSTRAP_ADMIN_EMAIL)) {
    throw new Error('Administrator account cannot be modified here.');
  }
  const batch = writeBatch(db);
  batch.update(doc(db, 'teachers', teacher.id), {
    status: nextStatus,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'teacherDirectory', teacher.id), {
    status: nextStatus,
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'teacherInvites', toSafeInviteId(teacher.email)), {
    status: nextStatus,
    updatedAt: serverTimestamp(),
  });
  if (teacher.uid) {
    batch.update(doc(db, 'users', teacher.uid), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();

  if (nextStatus === 'inactive' && teacher.uid) {
    try {
      const sessSnap = await getDocs(
        query(collection(db, 'userSessions'), where('userId', '==', teacher.uid))
      );
      for (const d of sessSnap.docs) {
        const s = d.data() as UserSession;
        if (s.status === 'active') {
          await updateDoc(d.ref, {
            status: 'revoked',
            revokedBy: admin.email,
            revokeReason: 'Account temporarily disabled by administrator',
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch {
      // Non-fatal if session lookup fails; users/{uid} listener still forces immediate logout
    }
  }

  await logSecurityEvent({
    eventType: 'ACCOUNT_STATUS_CHANGED',
    severity: nextStatus === 'inactive' ? 'warning' : 'info',
    actorUid: admin.uid,
    actorEmail: admin.email,
    actorName: admin.name,
    actorRole: 'admin',
    targetId: teacher.uid || teacher.id,
    targetLabel: `${teacher.name} (${teacher.email})`,
    details: `Set teacher account status to ${nextStatus.toUpperCase()} for ${teacher.name}`,
  });

  await logAuditEvent({
    action: nextStatus === 'inactive' ? 'DISABLE_TEACHER_ACCOUNT' : 'ENABLE_TEACHER_ACCOUNT',
    entityType: 'teacher',
    entityId: teacher.id,
    actorUid: admin.uid,
    actorName: admin.name,
    actorRole: 'admin',
    details: `${nextStatus === 'inactive' ? 'Temporarily disabled' : 'Reactivated'} teacher ${teacher.name}`,
  });
}

export function guardAndLogExport(params: {
  actor: { uid: string; email: string; name: string; role: UserRole } | null;
  exportType: string;
  recordCount: number;
}): void {
  const { actor, exportType, recordCount } = params;
  if (!actor || actor.role !== 'admin') {
    if (actor) {
      void logSecurityEvent({
        eventType: 'UNAUTHORIZED_ACCESS_ATTEMPT',
        severity: 'critical',
        actorUid: actor.uid,
        actorEmail: actor.email,
        actorName: actor.name,
        actorRole: actor.role,
        details: `Blocked unauthorized ${exportType} export attempt (${recordCount} records)`,
      });
    }
    throw new Error('Only the authorized school administrator can export school reports.');
  }

  // Mass export anti-theft rate throttling: max 8 bulk exports per 2-minute window
  if (typeof window !== 'undefined') {
    const now = Date.now();
    try {
      const raw = sessionStorage.getItem(EXPORT_RL_KEY);
      const timestamps = (raw ? (JSON.parse(raw) as number[]) : []).filter(
        (t) => now - t <= 2 * 60 * 1000
      );
      if (timestamps.length >= 8) {
        void logSecurityEvent({
          eventType: 'MASS_EXPORT_BLOCKED',
          severity: 'critical',
          actorUid: actor.uid,
          actorEmail: actor.email,
          actorName: actor.name,
          actorRole: 'admin',
          details: `Throttled suspicious rapid bulk export activity (${exportType}, ${recordCount} records)`,
        });
        throw new Error(
          'Export rate limit reached to protect school data. Please wait 2 minutes before exporting again.'
        );
      }
      timestamps.push(now);
      sessionStorage.setItem(EXPORT_RL_KEY, JSON.stringify(timestamps));
    } catch (err) {
      if (err instanceof Error && err.message.includes('Export rate limit')) {
        throw err;
      }
    }
  }

  void logSecurityEvent({
    eventType: 'DATA_EXPORT',
    severity: 'info',
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorName: actor.name,
    actorRole: 'admin',
    details: `Exported ${exportType} (${recordCount} records)`,
  });

  void logAuditEvent({
    action: 'DATA_EXPORT',
    entityType: 'export',
    entityId: sanitizeField(exportType, 128),
    actorUid: actor.uid,
    actorName: actor.name,
    actorRole: 'admin',
    details: `Exported ${exportType} (${recordCount} rows)`,
  });
}
