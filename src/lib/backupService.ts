import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type WriteBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import { logAuditEvent } from './firestoreService';
import { logSecurityEvent } from './securityService';
import { BackupTriggerType, DatabaseBackup, UserRole } from '../types';
import { generateId, sanitizeField } from './utils';

export interface BackupPayload {
  version: 1;
  exportedAtIso: string;
  backupDate: string;
  schoolId: string;
  collections: {
    settings: Record<string, unknown>[];
    classes: Record<string, unknown>[];
    sections: Record<string, unknown>[];
    teachers: Record<string, unknown>[];
    teacherDirectory: Record<string, unknown>[];
    teacherInvites: Record<string, unknown>[];
    students: Record<string, unknown>[];
    timetable: Record<string, unknown>[];
    holidays: Record<string, unknown>[];
    announcements: Record<string, unknown>[];
    attendance: Record<string, unknown>[];
  };
  attendanceTruncatedCount?: number;
}

export async function computeSha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function stripFirestoreTimestamps(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'createdAt' || k === 'updatedAt') continue;
    out[k] = v;
  }
  return out;
}

export async function buildBackupPayload(backupDate: string): Promise<{
  payload: BackupPayload;
  payloadJson: string;
  checksumSha256: string;
  recordCountTotal: number;
  recordSummary: string;
}> {
  const [
    settingsSnap,
    classesSnap,
    sectionsSnap,
    teachersSnap,
    dirSnap,
    invitesSnap,
    studentsSnap,
    timetableSnap,
    holidaysSnap,
    announcementsSnap,
    attendanceSnap,
  ] = await Promise.all([
    getDocs(collection(db, 'settings')),
    getDocs(collection(db, 'classes')),
    getDocs(collection(db, 'sections')),
    getDocs(collection(db, 'teachers')),
    getDocs(collection(db, 'teacherDirectory')),
    getDocs(collection(db, 'teacherInvites')),
    getDocs(collection(db, 'students')),
    getDocs(collection(db, 'timetable')),
    getDocs(collection(db, 'holidays')),
    getDocs(collection(db, 'announcements')),
    getDocs(collection(db, 'attendance')),
  ]);

  const allAttendance = attendanceSnap.docs
    .map((d) => stripFirestoreTimestamps(d.data() as Record<string, unknown>))
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  const collections: BackupPayload['collections'] = {
    settings: settingsSnap.docs.map((d) => stripFirestoreTimestamps(d.data())),
    classes: classesSnap.docs.map((d) => stripFirestoreTimestamps(d.data())),
    sections: sectionsSnap.docs.map((d) => stripFirestoreTimestamps(d.data())),
    teachers: teachersSnap.docs.map((d) => stripFirestoreTimestamps(d.data())),
    teacherDirectory: dirSnap.docs.map((d) => stripFirestoreTimestamps(d.data())),
    teacherInvites: invitesSnap.docs.map((d) => stripFirestoreTimestamps(d.data())),
    students: studentsSnap.docs.map((d) => stripFirestoreTimestamps(d.data())),
    timetable: timetableSnap.docs.map((d) => stripFirestoreTimestamps(d.data())),
    holidays: holidaysSnap.docs.map((d) => stripFirestoreTimestamps(d.data())),
    announcements: announcementsSnap.docs.map((d) => stripFirestoreTimestamps(d.data())),
    attendance: allAttendance,
  };

  let truncated = 0;
  let payload: BackupPayload = {
    version: 1,
    exportedAtIso: new Date().toISOString(),
    backupDate,
    schoolId: 'school',
    collections,
  };
  let payloadJson = JSON.stringify(payload);

  // Respect Firestore 1 MiB document size ceiling (850 KB safe bound)
  while (payloadJson.length > 850000 && payload.collections.attendance.length > 0) {
    const dropCount = Math.max(25, Math.floor(payload.collections.attendance.length * 0.2));
    payload.collections.attendance = payload.collections.attendance.slice(
      0,
      payload.collections.attendance.length - dropCount
    );
    truncated += dropCount;
    payload.attendanceTruncatedCount = truncated;
    payloadJson = JSON.stringify(payload);
  }

  const recordCountTotal =
    collections.classes.length +
    collections.sections.length +
    collections.teachers.length +
    collections.students.length +
    collections.timetable.length +
    collections.holidays.length +
    collections.announcements.length +
    payload.collections.attendance.length;

  const summaryParts = [
    `${collections.classes.length} classes`,
    `${collections.sections.length} sections`,
    `${collections.teachers.length} teachers`,
    `${collections.students.length} students`,
    `${payload.collections.attendance.length} attendance entries`,
  ];
  if (truncated > 0) {
    summaryParts.push(`(${truncated} oldest attendance rows omitted from cloud snapshot; use JSON download for full archive)`);
  }

  const checksumSha256 = await computeSha256Hex(payloadJson);

  return {
    payload,
    payloadJson,
    checksumSha256,
    recordCountTotal,
    recordSummary: sanitizeField(summaryParts.join(', '), 390),
  };
}

export async function createImmutableBackup(params: {
  backupDate: string;
  triggerType: BackupTriggerType;
  actor: { uid: string; email: string; name: string; role: UserRole };
}): Promise<DatabaseBackup> {
  if (params.actor.role !== 'admin') {
    throw new Error('Only the sole school administrator can create database backups.');
  }

  const built = await buildBackupPayload(params.backupDate);
  const id = generateId('bak');

  const docData = {
    id,
    backupDate: params.backupDate,
    triggerType: params.triggerType,
    createdByUid: params.actor.uid,
    createdByName: sanitizeField(params.actor.name, 120),
    checksumSha256: built.checksumSha256,
    recordCountTotal: built.recordCountTotal,
    recordSummary: built.recordSummary,
    payloadJson: built.payloadJson,
    status: 'verified' as const,
    lastVerifiedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
  };

  await setDoc(doc(db, 'backups', id), docData);

  await logSecurityEvent({
    eventType: 'BACKUP_CREATED',
    severity: 'info',
    actorUid: params.actor.uid,
    actorEmail: params.actor.email,
    actorName: params.actor.name,
    actorRole: 'admin',
    targetId: id,
    targetLabel: `${params.triggerType.toUpperCase()} Backup (${params.backupDate})`,
    details: `Created immutable ${params.triggerType} backup: ${built.recordSummary}`,
  });

  await logAuditEvent({
    action: 'CREATE_BACKUP',
    entityType: 'backup',
    entityId: id,
    actorUid: params.actor.uid,
    actorName: params.actor.name,
    actorRole: 'admin',
    details: `Created ${params.triggerType} backup snapshot (${built.recordCountTotal} records)`,
  });

  return docData;
}

export async function verifyBackupIntegrity(
  backup: DatabaseBackup,
  actor: { uid: string; email: string; name: string; role: UserRole }
): Promise<{
  valid: boolean;
  checksumMatch: boolean;
  counts: Record<string, number>;
  message: string;
}> {
  const actualHash = await computeSha256Hex(backup.payloadJson);
  const checksumMatch = actualHash === backup.checksumSha256;

  let parsed: BackupPayload | null = null;
  let schemaValid = false;
  const counts: Record<string, number> = {};

  try {
    parsed = JSON.parse(backup.payloadJson) as BackupPayload;
    if (parsed && parsed.collections && typeof parsed.collections === 'object') {
      schemaValid = true;
      for (const [k, arr] of Object.entries(parsed.collections)) {
        counts[k] = Array.isArray(arr) ? arr.length : 0;
      }
    }
  } catch {
    schemaValid = false;
  }

  const valid = checksumMatch && schemaValid;
  if (valid) {
    await updateDoc(doc(db, 'backups', backup.id), {
      lastVerifiedAt: serverTimestamp(),
    });
    await logSecurityEvent({
      eventType: 'BACKUP_VERIFIED',
      severity: 'info',
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorName: actor.name,
      actorRole: 'admin',
      targetId: backup.id,
      targetLabel: backup.backupDate,
      details: `Verified backup ${backup.id} SHA-256 checksum & schema (${backup.recordCountTotal} records).`,
    });
  }

  return {
    valid,
    checksumMatch,
    counts,
    message: valid
      ? `Integrity test passed: SHA-256 checksum verified across ${backup.recordCountTotal} records.`
      : 'Integrity check failed: checksum mismatch or malformed snapshot payload.',
  };
}

export function downloadBackupFile(backup: DatabaseBackup): void {
  const envelope = {
    format: 'chanab-attend-verified-backup-v1',
    id: backup.id,
    backupDate: backup.backupDate,
    checksumSha256: backup.checksumSha256,
    recordCountTotal: backup.recordCountTotal,
    payload: JSON.parse(backup.payloadJson) as BackupPayload,
  };
  const blob = new Blob([JSON.stringify(envelope, null, 2)], {
    type: 'application/json;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Chanab_Attend_Backup_${backup.backupDate}_${backup.id}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function restoreBackupSnapshot(params: {
  backup: DatabaseBackup;
  actor: { uid: string; email: string; name: string; role: UserRole };
}): Promise<{ restoredCounts: Record<string, number>; skippedExisting: number }> {
  const { backup, actor } = params;
  if (actor.role !== 'admin') {
    throw new Error('Only the sole administrator can restore database backups.');
  }

  const check = await verifyBackupIntegrity(backup, actor);
  if (!check.valid) {
    throw new Error('Backup integrity check failed. Restore aborted to protect live data.');
  }

  const parsed = JSON.parse(backup.payloadJson) as BackupPayload;
  const restoredCounts: Record<string, number> = {};
  let skippedExisting = 0;

  // Non-destructive historical-preserving restore: only restores missing records so existing historical attendance & live edits are never overwritten
  const collectionOrder: (keyof BackupPayload['collections'])[] = [
    'classes',
    'sections',
    'teachers',
    'teacherDirectory',
    'students',
    'timetable',
    'holidays',
    'announcements',
    'attendance',
  ];

  const ops: ((batch: WriteBatch) => void)[] = [];

  for (const colName of collectionOrder) {
    const items = parsed.collections[colName] || [];
    restoredCounts[colName] = 0;
    for (const rawItem of items) {
      const idField = String(rawItem.id || '');
      if (!idField || !/^[a-zA-Z0-9_-]{1,128}$/.test(idField)) continue;
      const targetRef = doc(db, colName, idField);
      const snap = await getDoc(targetRef);
      if (snap.exists()) {
        skippedExisting++;
        continue;
      }

      const payload: Record<string, unknown> = { ...rawItem };
      if (colName !== 'teacherDirectory') {
        payload.createdAt = serverTimestamp();
      }
      payload.updatedAt = serverTimestamp();
      ops.push((b) => b.set(targetRef, payload));
      restoredCounts[colName]++;
    }
  }

  // Also restore teacherInvites keyed by inviteId
  const invites = parsed.collections.teacherInvites || [];
  restoredCounts.teacherInvites = 0;
  for (const rawInv of invites) {
    const inviteId = String(rawInv.inviteId || '');
    if (!inviteId || !/^[a-zA-Z0-9_-]{1,180}$/.test(inviteId)) continue;
    const invRef = doc(db, 'teacherInvites', inviteId);
    const snap = await getDoc(invRef);
    if (snap.exists()) {
      skippedExisting++;
      continue;
    }
    ops.push((b) =>
      b.set(invRef, {
        ...rawInv,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    restoredCounts.teacherInvites++;
  }

  const chunkSize = 400;
  for (let i = 0; i < ops.length; i += chunkSize) {
    const batch = writeBatch(db);
    ops.slice(i, i + chunkSize).forEach((fn) => fn(batch));
    await batch.commit();
  }

  await updateDoc(doc(db, 'backups', backup.id), {
    status: 'restored',
    lastRestoredAt: serverTimestamp(),
  });

  const totalRestored = Object.values(restoredCounts).reduce((a, b) => a + b, 0);

  await logSecurityEvent({
    eventType: 'BACKUP_RESTORED',
    severity: 'warning',
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorName: actor.name,
    actorRole: 'admin',
    targetId: backup.id,
    targetLabel: backup.backupDate,
    details: `Restored ${totalRestored} missing records from backup ${backup.id} (${skippedExisting} existing historical records preserved).`,
  });

  await logAuditEvent({
    action: 'RESTORE_BACKUP',
    entityType: 'backup',
    entityId: backup.id,
    actorUid: actor.uid,
    actorName: actor.name,
    actorRole: 'admin',
    details: `Restored ${totalRestored} missing records from backup (${backup.backupDate}) while preserving ${skippedExisting} existing records.`,
  });

  return { restoredCounts, skippedExisting };
}
