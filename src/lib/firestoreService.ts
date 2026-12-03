import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  writeBatch,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  type WriteBatch,
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  storage,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  AccountStatus,
  Announcement,
  AnnouncementAudienceType,
  AnnouncementPriority,
  AnnouncementStatus,
  AttendanceRecord,
  AttendanceStatus,
  ClassSection,
  Conversation,
  Holiday,
  SchoolClass,
  SchoolSettings,
  Student,
  Teacher,
  TimetableSlot,
  UserRole,
} from '../types';
import {
  generateId,
  makeAnnouncementReadId,
  makeAttendanceId,
  makeMessageReadId,
  makePrivateConversationId,
  normalizeEmail,
  sanitizeField,
  toSafeInviteId,
} from './utils';

const DEFAULT_CLASSES = [
  { id: 'cls_9', name: '9th Class', gradeLevel: 9, description: 'Secondary Grade 9' },
  { id: 'cls_10', name: '10th Class', gradeLevel: 10, description: 'Secondary Grade 10' },
  { id: 'cls_11', name: '11th Class', gradeLevel: 11, description: 'Higher Secondary Grade 11' },
  { id: 'cls_12', name: '12th Class', gradeLevel: 12, description: 'Higher Secondary Grade 12' },
];

const DEFAULT_TIMETABLE: Omit<TimetableSlot, 'createdAt' | 'updatedAt'>[] = [
  { id: 'slot_p1', dayOfWeek: 'all', order: 1, name: 'Period 1', type: 'period', startTime: '08:00', endTime: '08:40' },
  { id: 'slot_p2', dayOfWeek: 'all', order: 2, name: 'Period 2', type: 'period', startTime: '08:40', endTime: '09:20' },
  { id: 'slot_p3', dayOfWeek: 'all', order: 3, name: 'Period 3', type: 'period', startTime: '09:20', endTime: '10:00' },
  { id: 'slot_brk', dayOfWeek: 'all', order: 4, name: 'Morning Break', type: 'break', startTime: '10:00', endTime: '10:20' },
  { id: 'slot_p4', dayOfWeek: 'all', order: 5, name: 'Period 4', type: 'period', startTime: '10:20', endTime: '11:00' },
  { id: 'slot_p5', dayOfWeek: 'all', order: 6, name: 'Period 5', type: 'period', startTime: '11:00', endTime: '11:40' },
  { id: 'slot_p6', dayOfWeek: 'all', order: 7, name: 'Period 6', type: 'period', startTime: '11:40', endTime: '12:20' },
];

export async function logAuditEvent(params: {
  action: string;
  entityType: string;
  entityId: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  details: string;
}): Promise<void> {
  const id = generateId('log');
  const payload = {
    id,
    action: sanitizeField(params.action, 80),
    entityType: sanitizeField(params.entityType, 40),
    entityId: sanitizeField(params.entityId, 128),
    actorUid: sanitizeField(params.actorUid, 128),
    actorName: sanitizeField(params.actorName, 120),
    actorRole: params.actorRole,
    details: sanitizeField(params.details, 400),
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'auditLogs', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `auditLogs/${id}`);
  }
}

export async function ensureSchoolDefaults(): Promise<void> {
  try {
    const settingsRef = doc(db, 'settings', 'school');
    const settingsSnap = await getDoc(settingsRef);
    const batch = writeBatch(db);
    let hasWrites = false;

    if (!settingsSnap.exists()) {
      batch.set(settingsRef, {
        id: 'school',
        schoolName: 'Chenab Attend',
        timezone: 'Asia/Karachi',
        weeklyClosedDays: [0],
        allowTeacherCorrection: true,
        lockSavedAttendance: false,
        minAttendanceThreshold: 75,
        academicYear: '2026-2027',
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    } else if (
      !('lockSavedAttendance' in settingsSnap.data()) &&
      settingsSnap.data()?.allowTeacherCorrection === false
    ) {
      batch.update(settingsRef, {
        allowTeacherCorrection: true,
        lockSavedAttendance: false,
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    const classesSnap = await getDocs(collection(db, 'classes'));
    if (classesSnap.empty) {
      for (const cls of DEFAULT_CLASSES) {
        batch.set(doc(db, 'classes', cls.id), {
          id: cls.id,
          name: cls.name,
          gradeLevel: cls.gradeLevel,
          description: cls.description,
          assignedTeacherEmails: [],
          assignedTeacherUids: [],
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      hasWrites = true;
    }

    const timetableSnap = await getDocs(
      query(
        collection(db, 'timetable'),
        where('dayOfWeek', 'in', ['all', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])
      )
    );
    if (timetableSnap.empty) {
      for (const slot of DEFAULT_TIMETABLE) {
        batch.set(doc(db, 'timetable', slot.id), {
          ...slot,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      hasWrites = true;
    }

    if (hasWrites) {
      await batch.commit();
    }

    if (classesSnap.empty) {
      const secBatch = writeBatch(db);
      for (const cls of DEFAULT_CLASSES) {
        const secId = `${cls.id}_sec_a`;
        secBatch.set(doc(db, 'sections', secId), {
          id: secId,
          classId: cls.id,
          className: cls.name,
          name: 'A',
          roomNumber: `${cls.gradeLevel}01`,
          assignedTeacherEmails: [],
          assignedTeacherUids: [],
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await secBatch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/school');
  }
}

export async function uploadProfilePhoto(
  file: File,
  folder: 'students' | 'teachers',
  entityId: string
): Promise<string> {
  const safeExt = file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'jpg';
  const storageRef = ref(storage, `chenab-attend/${folder}/${entityId}_${Date.now()}.${safeExt}`);
  await uploadBytes(storageRef, file);
  return await getDownloadURL(storageRef);
}

// =========================================================================
// Classes & Custom Sections
// =========================================================================
export async function saveSchoolClass(
  data: {
    id?: string;
    name: string;
    gradeLevel: number;
    description?: string;
    status: 'active' | 'inactive';
  },
  actor: { uid: string; name: string; role: UserRole }
): Promise<string> {
  const isNew = !data.id;
  const id = data.id || generateId('cls');
  const path = `classes/${id}`;
  try {
    if (isNew) {
      const payload: Record<string, unknown> = {
        id,
        name: sanitizeField(data.name, 80),
        gradeLevel: Number(data.gradeLevel),
        assignedTeacherEmails: [],
        assignedTeacherUids: [],
        status: data.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (data.description?.trim()) {
        payload.description = sanitizeField(data.description, 300);
      }
      await setDoc(doc(db, 'classes', id), payload);
    } else {
      const updatePayload: Record<string, unknown> = {
        name: sanitizeField(data.name, 80),
        gradeLevel: Number(data.gradeLevel),
        description: sanitizeField(data.description || '', 300),
        status: data.status,
        updatedAt: serverTimestamp(),
      };
      await updateDoc(doc(db, 'classes', id), updatePayload);
      const secSnap = await getDocs(query(collection(db, 'sections'), where('classId', '==', id)));
      if (!secSnap.empty) {
        const batch = writeBatch(db);
        secSnap.docs.forEach((d) => {
          batch.update(d.ref, {
            className: sanitizeField(data.name, 80),
            updatedAt: serverTimestamp(),
          });
        });
        await batch.commit();
      }
    }
    await logAuditEvent({
      action: isNew ? 'CREATE_CLASS' : 'UPDATE_CLASS',
      entityType: 'class',
      entityId: id,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `${isNew ? 'Created' : 'Updated'} class ${data.name}`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function saveClassSection(
  data: {
    id?: string;
    classId: string;
    className: string;
    name: string;
    roomNumber?: string;
    status: 'active' | 'inactive';
  },
  actor: { uid: string; name: string; role: UserRole }
): Promise<string> {
  const cleanName = sanitizeField(data.name, 60);
  if (!cleanName) {
    throw new Error('Section name is required.');
  }

  // Prevent duplicate section names within the same class
  const existingInClass = await getDocs(
    query(collection(db, 'sections'), where('classId', '==', data.classId))
  );
  const dup = existingInClass.docs.find((d) => {
    const sec = d.data() as ClassSection;
    return sec.id !== data.id && sec.name.trim().toLowerCase() === cleanName.toLowerCase();
  });
  if (dup) {
    throw new Error(`Section "${cleanName}" already exists in ${data.className}.`);
  }

  const isNew = !data.id;
  const id = data.id || generateId('sec');
  const path = `sections/${id}`;
  try {
    if (isNew) {
      const payload: Record<string, unknown> = {
        id,
        classId: data.classId,
        className: sanitizeField(data.className, 80),
        name: cleanName,
        assignedTeacherEmails: [],
        assignedTeacherUids: [],
        status: data.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (data.roomNumber?.trim()) {
        payload.roomNumber = sanitizeField(data.roomNumber, 40);
      }
      await setDoc(doc(db, 'sections', id), payload);
    } else {
      await updateDoc(doc(db, 'sections', id), {
        classId: data.classId,
        className: sanitizeField(data.className, 80),
        name: cleanName,
        roomNumber: sanitizeField(data.roomNumber || '', 40),
        status: data.status,
        updatedAt: serverTimestamp(),
      });
    }
    await logAuditEvent({
      action: isNew ? 'CREATE_SECTION' : 'UPDATE_SECTION',
      entityType: 'section',
      entityId: id,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `${isNew ? 'Created' : 'Updated'} section ${data.className} - ${cleanName}`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteClassAndSections(
  classId: string,
  className: string,
  actor: { uid: string; name: string; role: UserRole }
): Promise<void> {
  try {
    const stuSnap = await getDocs(query(collection(db, 'students'), where('classId', '==', classId)));
    if (!stuSnap.empty) {
      throw new Error(
        `Cannot delete "${className}" because ${stuSnap.size} student(s) are currently enrolled. Transfer or remove students first.`
      );
    }
    const secSnap = await getDocs(query(collection(db, 'sections'), where('classId', '==', classId)));
    const batch = writeBatch(db);
    secSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'classes', classId));
    await batch.commit();
    await logAuditEvent({
      action: 'DELETE_CLASS',
      entityType: 'class',
      entityId: classId,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `Removed class ${className} and ${secSnap.size} sections`,
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Cannot delete')) throw error;
    handleFirestoreError(error, OperationType.DELETE, `classes/${classId}`);
  }
}

export async function deleteClassSection(
  sectionId: string,
  label: string,
  actor: { uid: string; name: string; role: UserRole }
): Promise<void> {
  try {
    const stuSnap = await getDocs(
      query(collection(db, 'students'), where('sectionId', '==', sectionId))
    );
    if (!stuSnap.empty) {
      throw new Error(
        `Cannot delete "${label}" because ${stuSnap.size} student(s) are assigned to it. Transfer students to another section first.`
      );
    }
    const attSnap = await getDocs(
      query(collection(db, 'attendance'), where('sectionId', '==', sectionId))
    );
    if (!attSnap.empty) {
      throw new Error(
        `Cannot delete "${label}" because historical attendance records exist (${attSnap.size} entries). Set the section status to Inactive instead to preserve records.`
      );
    }

    await deleteDoc(doc(db, 'sections', sectionId));
    await logAuditEvent({
      action: 'DELETE_SECTION',
      entityType: 'section',
      entityId: sectionId,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `Removed section ${label}`,
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Cannot delete')) throw error;
    handleFirestoreError(error, OperationType.DELETE, `sections/${sectionId}`);
  }
}

// =========================================================================
// Students & Section Transfer
// =========================================================================
async function getSectionAssignedAuth(
  sectionId: string
): Promise<{ emails: string[]; uids: string[] }> {
  const secSnap = await getDoc(doc(db, 'sections', sectionId));
  if (!secSnap.exists()) return { emails: [], uids: [] };
  const data = secSnap.data() as ClassSection;
  return {
    emails: Array.isArray(data.assignedTeacherEmails)
      ? data.assignedTeacherEmails.slice(0, 20)
      : [],
    uids: Array.isArray(data.assignedTeacherUids) ? data.assignedTeacherUids.slice(0, 20) : [],
  };
}

export async function transferSectionStudents(params: {
  studentIds: string[];
  toClassId: string;
  toSectionId: string;
  toLabel: string;
  actor: { uid: string; name: string; role: UserRole };
}): Promise<number> {
  const { studentIds, toClassId, toSectionId, toLabel, actor } = params;
  if (studentIds.length === 0) return 0;

  const { emails, uids } = await getSectionAssignedAuth(toSectionId);
  try {
    const ops: ((batch: WriteBatch) => void)[] = studentIds.map((sid) => (batch) => {
      batch.update(doc(db, 'students', sid), {
        classId: toClassId,
        sectionId: toSectionId,
        assignedTeacherEmails: emails,
        assignedTeacherUids: uids,
        updatedAt: serverTimestamp(),
      });
    });
    await commitBatchedOperations(ops);
    await logAuditEvent({
      action: 'TRANSFER_STUDENTS',
      entityType: 'section',
      entityId: toSectionId,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `Transferred ${studentIds.length} student(s) to ${toLabel}`,
    });
    return studentIds.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `sections/${toSectionId}`);
  }
}

export async function saveStudent(
  data: {
    id?: string;
    studentCode: string;
    fullName: string;
    rollNumber: string;
    classId: string;
    sectionId: string;
    fatherName?: string;
    photoUrl?: string;
    enrollmentDate: string;
    status: 'active' | 'inactive';
  },
  existingStudents: Student[],
  actor: { uid: string; name: string; role: UserRole }
): Promise<string> {
  const normalizedRoll = data.rollNumber.trim().toLowerCase();
  const duplicate = existingStudents.find(
    (s) =>
      s.id !== data.id &&
      s.classId === data.classId &&
      s.sectionId === data.sectionId &&
      s.rollNumber.trim().toLowerCase() === normalizedRoll
  );
  if (duplicate) {
    throw new Error(
      `Roll number "${data.rollNumber}" is already assigned to ${duplicate.fullName} in this class and section.`
    );
  }

  const cleanCode = sanitizeField(
    data.studentCode || `STD-${Date.now().toString().slice(-6)}`,
    40
  );
  const dupCode = existingStudents.find(
    (s) =>
      s.id !== data.id &&
      s.studentCode.trim().toLowerCase() === cleanCode.toLowerCase()
  );
  if (dupCode) {
    throw new Error(
      `Register ID "${cleanCode}" is already assigned to ${dupCode.fullName} (Roll ${dupCode.rollNumber}).`
    );
  }

  const isNew = !data.id;
  const id = data.id || generateId('stu');
  const assignedAuth = await getSectionAssignedAuth(data.sectionId);
  const teacherUids =
    actor.role === 'teacher' && !assignedAuth.uids.includes(actor.uid)
      ? [actor.uid, ...assignedAuth.uids].slice(0, 20)
      : assignedAuth.uids;

  try {
    if (isNew) {
      const payload: Record<string, unknown> = {
        id,
        studentCode: cleanCode,
        fullName: sanitizeField(data.fullName, 120),
        rollNumber: sanitizeField(data.rollNumber, 40),
        classId: data.classId,
        sectionId: data.sectionId,
        enrollmentDate: data.enrollmentDate,
        assignedTeacherEmails: assignedAuth.emails,
        assignedTeacherUids: teacherUids,
        status: data.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (data.fatherName?.trim()) {
        payload.fatherName = sanitizeField(data.fatherName, 120);
      }
      if (data.photoUrl?.trim()) {
        payload.photoUrl = sanitizeField(data.photoUrl, 500);
      }
      await setDoc(doc(db, 'students', id), payload);
    } else {
      const updatePayload: Record<string, unknown> = {
        studentCode: sanitizeField(data.studentCode, 40),
        fullName: sanitizeField(data.fullName, 120),
        rollNumber: sanitizeField(data.rollNumber, 40),
        classId: data.classId,
        sectionId: data.sectionId,
        fatherName: sanitizeField(data.fatherName || '', 120),
        enrollmentDate: data.enrollmentDate,
        assignedTeacherEmails: assignedAuth.emails,
        assignedTeacherUids: assignedAuth.uids,
        status: data.status,
        updatedAt: serverTimestamp(),
      };
      if (data.photoUrl?.trim()) {
        updatePayload.photoUrl = sanitizeField(data.photoUrl, 500);
      }
      await updateDoc(doc(db, 'students', id), updatePayload);
    }

    await logAuditEvent({
      action: isNew ? 'CREATE_STUDENT' : 'UPDATE_STUDENT',
      entityType: 'student',
      entityId: id,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `${isNew ? 'Registered' : 'Updated'} student ${data.fullName} (Roll ${data.rollNumber})`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(
      error,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      `students/${id}`
    );
  }
}

export async function bulkImportStudents(
  rows: {
    fullName: string;
    rollNumber: string;
    classId: string;
    sectionId: string;
    fatherName?: string;
    studentCode?: string;
    enrollmentDate: string;
  }[],
  existingStudents: Student[],
  actor: { uid: string; name: string; role: UserRole }
): Promise<{ imported: number; skippedDuplicates: number }> {
  const seenKeys = new Set(
    existingStudents.map(
      (s) => `${s.classId}::${s.sectionId}::${s.rollNumber.trim().toLowerCase()}`
    )
  );

  const sectionAuthCache = new Map<string, { emails: string[]; uids: string[] }>();
  const validRows: typeof rows = [];
  let skippedDuplicates = 0;

  for (const row of rows) {
    const key = `${row.classId}::${row.sectionId}::${row.rollNumber.trim().toLowerCase()}`;
    if (!row.fullName.trim() || !row.rollNumber.trim() || seenKeys.has(key)) {
      skippedDuplicates++;
      continue;
    }
    seenKeys.add(key);
    validRows.push(row);
  }

  try {
    const chunkSize = 400;
    for (let i = 0; i < validRows.length; i += chunkSize) {
      const chunk = validRows.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const row of chunk) {
        if (!sectionAuthCache.has(row.sectionId)) {
          sectionAuthCache.set(row.sectionId, await getSectionAssignedAuth(row.sectionId));
        }
        const auth = sectionAuthCache.get(row.sectionId) || { emails: [], uids: [] };
        const id = generateId('stu');
        const payload: Record<string, unknown> = {
          id,
          studentCode: sanitizeField(
            row.studentCode || `STD-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
            40
          ),
          fullName: sanitizeField(row.fullName, 120),
          rollNumber: sanitizeField(row.rollNumber, 40),
          classId: row.classId,
          sectionId: row.sectionId,
          enrollmentDate: row.enrollmentDate,
          assignedTeacherEmails: auth.emails,
          assignedTeacherUids: auth.uids,
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (row.fatherName?.trim()) {
          payload.fatherName = sanitizeField(row.fatherName, 120);
        }
        batch.set(doc(db, 'students', id), payload);
      }
      await batch.commit();
    }

    if (validRows.length > 0) {
      await logAuditEvent({
        action: 'BULK_IMPORT_STUDENTS',
        entityType: 'student',
        entityId: 'bulk',
        actorUid: actor.uid,
        actorName: actor.name,
        actorRole: actor.role,
        details: `Imported ${validRows.length} students (${skippedDuplicates} skipped as duplicates)`,
      });
    }

    return { imported: validRows.length, skippedDuplicates };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'students');
  }
}

export async function deleteStudentRecord(
  student: Student,
  actor: { uid: string; name: string; role: UserRole }
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'students', student.id));
    await logAuditEvent({
      action: 'DELETE_STUDENT',
      entityType: 'student',
      entityId: student.id,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `Removed student ${student.fullName} (Roll ${student.rollNumber})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `students/${student.id}`);
  }
}

// =========================================================================
// Teachers & Assignment Synchronization
// =========================================================================
async function commitBatchedOperations(
  operations: ((batch: WriteBatch) => void)[]
): Promise<void> {
  const chunkSize = 400;
  for (let i = 0; i < operations.length; i += chunkSize) {
    const batch = writeBatch(db);
    operations.slice(i, i + chunkSize).forEach((op) => op(batch));
    await batch.commit();
  }
}

export async function syncAllClassTeacherPermissions(
  allTeachers: Teacher[],
  allClasses: SchoolClass[],
  allSections: ClassSection[]
): Promise<void> {
  const activeTeachers = allTeachers.filter((t) => t.status === 'active');

  const sectionEmails = new Map<string, Set<string>>();
  const sectionUids = new Map<string, Set<string>>();
  const classEmails = new Map<string, Set<string>>();
  const classUids = new Map<string, Set<string>>();

  allSections.forEach((s) => {
    sectionEmails.set(s.id, new Set());
    sectionUids.set(s.id, new Set());
  });
  allClasses.forEach((c) => {
    classEmails.set(c.id, new Set());
    classUids.set(c.id, new Set());
  });

  for (const t of activeTeachers) {
    const email = normalizeEmail(t.email);
    const uid = t.uid?.trim() || '';
    for (const secId of t.assignedSectionIds) {
      if (!sectionEmails.has(secId)) sectionEmails.set(secId, new Set());
      if (!sectionUids.has(secId)) sectionUids.set(secId, new Set());
      sectionEmails.get(secId)!.add(email);
      if (uid) sectionUids.get(secId)!.add(uid);

      const sec = allSections.find((s) => s.id === secId);
      if (sec) {
        if (!classEmails.has(sec.classId)) classEmails.set(sec.classId, new Set());
        if (!classUids.has(sec.classId)) classUids.set(sec.classId, new Set());
        classEmails.get(sec.classId)!.add(email);
        if (uid) classUids.get(sec.classId)!.add(uid);
      }
    }
    for (const clsId of t.assignedClassIds) {
      if (!classEmails.has(clsId)) classEmails.set(clsId, new Set());
      if (!classUids.has(clsId)) classUids.set(clsId, new Set());
      classEmails.get(clsId)!.add(email);
      if (uid) classUids.get(clsId)!.add(uid);
    }
  }

  const ops: ((batch: WriteBatch) => void)[] = [];

  for (const cls of allClasses) {
    const emails = Array.from(classEmails.get(cls.id) || []).slice(0, 20);
    const uids = Array.from(classUids.get(cls.id) || []).slice(0, 20);
    ops.push((b) =>
      b.update(doc(db, 'classes', cls.id), {
        assignedTeacherEmails: emails,
        assignedTeacherUids: uids,
        updatedAt: serverTimestamp(),
      })
    );
  }

  for (const sec of allSections) {
    const emails = Array.from(sectionEmails.get(sec.id) || []).slice(0, 20);
    const uids = Array.from(sectionUids.get(sec.id) || []).slice(0, 20);
    ops.push((b) =>
      b.update(doc(db, 'sections', sec.id), {
        assignedTeacherEmails: emails,
        assignedTeacherUids: uids,
        updatedAt: serverTimestamp(),
      })
    );
  }

  const studentsSnap = await getDocs(collection(db, 'students'));
  studentsSnap.docs.forEach((d) => {
    const st = d.data() as Student;
    const emails = Array.from(sectionEmails.get(st.sectionId) || []).slice(0, 20);
    const uids = Array.from(sectionUids.get(st.sectionId) || []).slice(0, 20);
    ops.push((b) =>
      b.update(d.ref, {
        assignedTeacherEmails: emails,
        assignedTeacherUids: uids,
        updatedAt: serverTimestamp(),
      })
    );
  });

  const attendanceSnap = await getDocs(collection(db, 'attendance'));
  attendanceSnap.docs.forEach((d) => {
    const att = d.data() as AttendanceRecord;
    const emails = Array.from(sectionEmails.get(att.sectionId) || []).slice(0, 20);
    const uids = Array.from(sectionUids.get(att.sectionId) || []).slice(0, 20);
    ops.push((b) =>
      b.update(d.ref, {
        assignedTeacherEmails: emails,
        assignedTeacherUids: uids,
        updatedAt: serverTimestamp(),
      })
    );
  });

  if (ops.length > 0) {
    await commitBatchedOperations(ops);
  }
}

export async function saveTeacherRecord(
  data: {
    id?: string;
    uid?: string;
    name: string;
    email: string;
    employeeId: string;
    subject?: string;
    assignedClassIds: string[];
    assignedSectionIds: string[];
    status: AccountStatus;
  },
  allTeachers: Teacher[],
  allClasses: SchoolClass[],
  allSections: ClassSection[],
  actor: { uid: string; name: string; role: UserRole }
): Promise<string> {
  const normEmail = normalizeEmail(data.email);
  if (normEmail === normalizeEmail(BOOTSTRAP_ADMIN_EMAIL)) {
    throw new Error(
      'This email belongs to the sole School Administrator account and cannot be registered as a teacher.'
    );
  }

  const cleanClassIds = Array.from(new Set(data.assignedClassIds.filter(Boolean))).slice(0, 20);
  const cleanSectionIds = Array.from(new Set(data.assignedSectionIds.filter(Boolean))).slice(0, 40);
  const isNew = !data.id;
  const id = data.id || generateId('tch');
  const inviteId = toSafeInviteId(normEmail);

  try {
    const batch = writeBatch(db);
    if (isNew) {
      const payload: Record<string, unknown> = {
        id,
        name: sanitizeField(data.name, 120),
        email: sanitizeField(normEmail, 160),
        employeeId: sanitizeField(data.employeeId, 40),
        assignedClassIds: cleanClassIds,
        assignedSectionIds: cleanSectionIds,
        status: data.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (data.uid?.trim()) payload.uid = sanitizeField(data.uid, 128);
      if (data.subject?.trim()) payload.subject = sanitizeField(data.subject, 100);
      batch.set(doc(db, 'teachers', id), payload);
    } else {
      const updatePayload: Record<string, unknown> = {
        name: sanitizeField(data.name, 120),
        email: sanitizeField(normEmail, 160),
        employeeId: sanitizeField(data.employeeId, 40),
        subject: sanitizeField(data.subject || '', 100),
        assignedClassIds: cleanClassIds,
        assignedSectionIds: cleanSectionIds,
        status: data.status,
        updatedAt: serverTimestamp(),
      };
      if (data.uid?.trim()) updatePayload.uid = sanitizeField(data.uid, 128);
      batch.update(doc(db, 'teachers', id), updatePayload);
    }

    // Sync non-PII teacherDirectory entry for messaging
    const dirPayload: Record<string, unknown> = {
      id,
      name: sanitizeField(data.name, 120),
      employeeId: sanitizeField(data.employeeId, 40),
      subject: sanitizeField(data.subject || '', 100),
      status: data.status,
      updatedAt: serverTimestamp(),
    };
    if (data.uid?.trim()) dirPayload.uid = sanitizeField(data.uid, 128);
    batch.set(doc(db, 'teacherDirectory', id), dirPayload, { merge: true });

    // Create/Update deterministic TeacherInvite (only active or inactive per rules)
    const inviteStatus: 'active' | 'inactive' =
      data.status === 'active' ? 'active' : 'inactive';
    const inviteSnap = await getDoc(doc(db, 'teacherInvites', inviteId));
    if (!inviteSnap.exists()) {
      batch.set(doc(db, 'teacherInvites', inviteId), {
        inviteId,
        teacherId: id,
        email: normEmail,
        status: inviteStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(doc(db, 'teacherInvites', inviteId), {
        teacherId: id,
        email: normEmail,
        status: inviteStatus,
        updatedAt: serverTimestamp(),
      });
    }

    // Also create/update linked UserAccount immediately when uid exists
    if (data.uid?.trim()) {
      const cleanUid = sanitizeField(data.uid, 128);
      const userRef = doc(db, 'users', cleanUid);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        if (userSnap.data()?.role === 'teacher') {
          batch.update(userRef, {
            displayName: sanitizeField(data.name, 120),
            employeeId: sanitizeField(data.employeeId, 40),
            teacherId: id,
            status: data.status,
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        batch.set(userRef, {
          uid: cleanUid,
          email: sanitizeField(normEmail, 160),
          displayName: sanitizeField(data.name, 120),
          role: 'teacher',
          status: data.status,
          employeeId: sanitizeField(data.employeeId, 40),
          teacherId: id,
          inviteId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();

    const updatedTeacher: Teacher = {
      id,
      uid: data.uid,
      name: data.name,
      email: normEmail,
      employeeId: data.employeeId,
      subject: data.subject,
      assignedClassIds: data.assignedClassIds,
      assignedSectionIds: data.assignedSectionIds,
      status: data.status,
    };
    const mergedTeachers = isNew
      ? [...allTeachers, updatedTeacher]
      : allTeachers.map((t) => (t.id === id ? updatedTeacher : t));

    await syncAllClassTeacherPermissions(mergedTeachers, allClasses, allSections);

    await logAuditEvent({
      action: isNew ? 'CREATE_TEACHER' : 'UPDATE_TEACHER',
      entityType: 'teacher',
      entityId: id,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `${isNew ? 'Created' : 'Updated'} teacher ${data.name} (${normEmail})`,
    });

    return id;
  } catch (error) {
    handleFirestoreError(
      error,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      `teachers/${id}`
    );
  }
}

export async function approveTeacherAccount(
  teacher: Teacher,
  assignSectionIds: string[],
  allTeachers: Teacher[],
  allClasses: SchoolClass[],
  allSections: ClassSection[],
  actor: { uid: string; name: string; role: UserRole }
): Promise<void> {
  const assignedClassIds = Array.from(
    new Set(
      assignSectionIds
        .map((sid) => allSections.find((s) => s.id === sid)?.classId)
        .filter((cid): cid is string => Boolean(cid))
    )
  );

  await saveTeacherRecord(
    {
      id: teacher.id,
      uid: teacher.uid,
      name: teacher.name,
      email: teacher.email,
      employeeId: teacher.employeeId,
      subject: teacher.subject || '',
      assignedClassIds,
      assignedSectionIds: assignSectionIds,
      status: 'active',
    },
    allTeachers,
    allClasses,
    allSections,
    actor
  );

  await logAuditEvent({
    action: 'APPROVE_TEACHER',
    entityType: 'teacher',
    entityId: teacher.id,
    actorUid: actor.uid,
    actorName: actor.name,
    actorRole: actor.role,
    details: `Approved teacher registration for ${teacher.name} (${teacher.email})`,
  });
}

export async function deleteTeacherRecord(
  teacher: Teacher,
  allTeachers: Teacher[],
  allClasses: SchoolClass[],
  allSections: ClassSection[],
  actor: { uid: string; name: string; role: UserRole }
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'teachers', teacher.id));
    batch.delete(doc(db, 'teacherDirectory', teacher.id));
    batch.delete(doc(db, 'teacherInvites', toSafeInviteId(teacher.email)));
    if (teacher.uid) {
      batch.delete(doc(db, 'users', teacher.uid));
    }
    await batch.commit();

    const remaining = allTeachers.filter((t) => t.id !== teacher.id);
    await syncAllClassTeacherPermissions(remaining, allClasses, allSections);

    await logAuditEvent({
      action: 'DELETE_TEACHER',
      entityType: 'teacher',
      entityId: teacher.id,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `Removed teacher ${teacher.name} (${teacher.email})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `teachers/${teacher.id}`);
  }
}

// =========================================================================
// Attendance
// =========================================================================
export async function saveAttendanceBatch(params: {
  entries: {
    student: Student;
    status: AttendanceStatus;
    notes?: string;
  }[];
  classId: string;
  sectionId: string;
  date: string;
  sessionId: string;
  existingRecordsMap: Record<string, AttendanceRecord>;
  actor: {
    uid: string;
    email: string;
    name: string;
    role: UserRole;
    teacherId?: string;
  };
  allowCorrection: boolean;
}): Promise<{ created: number; updated: number }> {
  const {
    entries,
    classId,
    sectionId,
    date,
    sessionId,
    existingRecordsMap,
    actor,
    allowCorrection,
  } = params;
  const assignedAuth = await getSectionAssignedAuth(sectionId);
  const actorEmail = normalizeEmail(actor.email);

  const ops: ((batch: WriteBatch) => void)[] = [];
  let created = 0;
  let updated = 0;
  const changedSummaries: string[] = [];

  for (const item of entries) {
    const recordId = makeAttendanceId(date, sessionId, item.student.id);
    const existing = existingRecordsMap[item.student.id];

    if (!existing) {
      created++;
      const payload: Record<string, unknown> = {
        id: recordId,
        studentId: item.student.id,
        studentNameSnapshot: sanitizeField(item.student.fullName, 120),
        rollNumberSnapshot: sanitizeField(item.student.rollNumber, 40),
        classId,
        sectionId,
        teacherId: sanitizeField(actor.teacherId || actor.uid, 128),
        markedByEmail: sanitizeField(actorEmail, 160),
        markedByName: sanitizeField(actor.name, 120),
        assignedTeacherEmails: assignedAuth.emails,
        assignedTeacherUids: assignedAuth.uids,
        date,
        sessionId,
        status: item.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (item.notes?.trim()) {
        payload.notes = sanitizeField(item.notes, 250);
      }
      ops.push((b) => b.set(doc(db, 'attendance', recordId), payload));
    } else if (existing.status !== item.status || (item.notes || '') !== (existing.notes || '')) {
      if (actor.role !== 'admin' && !allowCorrection) {
        throw new Error(
          'Attendance is already saved and teacher corrections are disabled by the school administrator.'
        );
      }
      updated++;
      changedSummaries.push(`${item.student.fullName}: ${existing.status} -> ${item.status}`);
      ops.push((b) =>
        b.update(doc(db, 'attendance', existing.id), {
          status: item.status,
          notes: sanitizeField(item.notes || '', 250),
          teacherId: sanitizeField(actor.teacherId || actor.uid, 128),
          markedByEmail: sanitizeField(actorEmail, 160),
          markedByName: sanitizeField(actor.name, 120),
          updatedAt: serverTimestamp(),
        })
      );
    }
  }

  try {
    if (ops.length > 0) {
      await commitBatchedOperations(ops);
      await logAuditEvent({
        action: updated > 0 ? 'ATTENDANCE_CORRECTION' : 'MARK_ATTENDANCE',
        entityType: 'attendance',
        entityId: `${date}_${sectionId}_${sessionId}`,
        actorUid: actor.uid,
        actorName: actor.name,
        actorRole: actor.role,
        details:
          updated > 0
            ? `Saved ${created} new and corrected ${updated} records (${changedSummaries.slice(0, 4).join('; ')})`
            : `Marked attendance for ${created} students on ${date} (${sessionId})`,
      });
    }
    return { created, updated };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'attendance');
  }
}

export async function updateSingleAttendanceRecord(
  record: AttendanceRecord,
  newStatus: AttendanceStatus,
  notes: string,
  actor: { uid: string; email: string; name: string; role: UserRole }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'attendance', record.id), {
      status: newStatus,
      notes: sanitizeField(notes, 250),
      markedByEmail: normalizeEmail(actor.email),
      markedByName: sanitizeField(actor.name, 120),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      action: 'ADMIN_ATTENDANCE_EDIT',
      entityType: 'attendance',
      entityId: record.id,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `Updated ${record.studentNameSnapshot} (${record.date}): ${record.status} -> ${newStatus}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `attendance/${record.id}`);
  }
}

// =========================================================================
// Timetable, Holidays, Announcements, Settings
// =========================================================================
export async function saveTimetableSlot(
  data: Omit<TimetableSlot, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  actor: { uid: string; name: string; role: UserRole }
): Promise<string> {
  const isNew = !data.id;
  const id = data.id || generateId('slot');
  try {
    if (isNew) {
      await setDoc(doc(db, 'timetable', id), {
        id,
        dayOfWeek: data.dayOfWeek,
        order: Number(data.order),
        name: sanitizeField(data.name, 80),
        type: data.type,
        startTime: data.startTime,
        endTime: data.endTime,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'timetable', id), {
        dayOfWeek: data.dayOfWeek,
        order: Number(data.order),
        name: sanitizeField(data.name, 80),
        type: data.type,
        startTime: data.startTime,
        endTime: data.endTime,
        updatedAt: serverTimestamp(),
      });
    }
    await logAuditEvent({
      action: isNew ? 'CREATE_TIMETABLE_SLOT' : 'UPDATE_TIMETABLE_SLOT',
      entityType: 'timetable',
      entityId: id,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `${isNew ? 'Added' : 'Updated'} ${data.name} (${data.startTime} - ${data.endTime})`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(
      error,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      `timetable/${id}`
    );
  }
}

export async function deleteTimetableSlot(
  slot: TimetableSlot,
  actor: { uid: string; name: string; role: UserRole }
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'timetable', slot.id));
    await logAuditEvent({
      action: 'DELETE_TIMETABLE_SLOT',
      entityType: 'timetable',
      entityId: slot.id,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `Removed timetable slot ${slot.name}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `timetable/${slot.id}`);
  }
}

export async function saveHoliday(
  data: Omit<Holiday, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  actor: { uid: string; name: string; role: UserRole }
): Promise<string> {
  const isNew = !data.id;
  const id = data.id || generateId('hol');
  try {
    if (isNew) {
      const payload: Record<string, unknown> = {
        id,
        date: data.date,
        title: sanitizeField(data.title, 120),
        type: data.type,
        status: data.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (data.description?.trim()) {
        payload.description = sanitizeField(data.description, 400);
      }
      await setDoc(doc(db, 'holidays', id), payload);
    } else {
      await updateDoc(doc(db, 'holidays', id), {
        date: data.date,
        title: sanitizeField(data.title, 120),
        description: sanitizeField(data.description || '', 400),
        type: data.type,
        status: data.status,
        updatedAt: serverTimestamp(),
      });
    }
    await logAuditEvent({
      action: isNew ? 'DECLARE_HOLIDAY' : 'UPDATE_HOLIDAY',
      entityType: 'holiday',
      entityId: id,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `${data.status === 'cancelled' ? 'Cancelled' : 'Scheduled'} holiday "${data.title}" on ${data.date}`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(
      error,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      `holidays/${id}`
    );
  }
}

export async function deleteHoliday(
  holiday: Holiday,
  actor: { uid: string; name: string; role: UserRole }
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'holidays', holiday.id));
    await logAuditEvent({
      action: 'DELETE_HOLIDAY',
      entityType: 'holiday',
      entityId: holiday.id,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `Deleted holiday ${holiday.title} (${holiday.date})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `holidays/${holiday.id}`);
  }
}

// =========================================================================
// Announcements & Teacher Read Tracking
// =========================================================================
export async function saveAnnouncement(
  data: {
    id?: string;
    title: string;
    message: string;
    date: string;
    priority: AnnouncementPriority;
    audienceType: AnnouncementAudienceType;
    targetTeacherUids: string[];
    targetTeacherNames?: string[];
    status: AnnouncementStatus;
  },
  actor: { uid: string; name: string; role: UserRole }
): Promise<string> {
  const isNew = !data.id;
  const id = data.id || generateId('ann');
  try {
    const cleanTargetUids =
      data.audienceType === 'all' ? [] : data.targetTeacherUids.slice(0, 50);
    const cleanTargetNames =
      data.audienceType === 'all' ? [] : (data.targetTeacherNames || []).slice(0, 50);

    if (isNew) {
      await setDoc(doc(db, 'announcements', id), {
        id,
        title: sanitizeField(data.title, 140),
        message: sanitizeField(data.message, 1500),
        date: data.date,
        priority: data.priority,
        audienceType: data.audienceType,
        targetTeacherUids: cleanTargetUids,
        targetTeacherNames: cleanTargetNames,
        status: data.status,
        publishedBy: sanitizeField(actor.name, 120),
        publishedByUid: sanitizeField(actor.uid, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'announcements', id), {
        title: sanitizeField(data.title, 140),
        message: sanitizeField(data.message, 1500),
        date: data.date,
        priority: data.priority,
        audienceType: data.audienceType,
        targetTeacherUids: cleanTargetUids,
        targetTeacherNames: cleanTargetNames,
        status: data.status,
        updatedAt: serverTimestamp(),
      });
    }
    await logAuditEvent({
      action: isNew ? 'CREATE_ANNOUNCEMENT' : 'UPDATE_ANNOUNCEMENT',
      entityType: 'announcement',
      entityId: id,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `${data.status.toUpperCase()} announcement "${data.title}" (${data.audienceType})`,
    });
    return id;
  } catch (error) {
    handleFirestoreError(
      error,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      `announcements/${id}`
    );
  }
}

export async function deleteAnnouncement(
  id: string,
  actor?: { uid: string; name: string; role: UserRole }
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'announcements', id));
    if (actor) {
      await logAuditEvent({
        action: 'DELETE_ANNOUNCEMENT',
        entityType: 'announcement',
        entityId: id,
        actorUid: actor.uid,
        actorName: actor.name,
        actorRole: actor.role,
        details: `Deleted announcement ${id}`,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `announcements/${id}`);
  }
}

export async function markAnnouncementRead(
  announcementId: string,
  teacherUid: string
): Promise<void> {
  const id = makeAnnouncementReadId(announcementId, teacherUid);
  try {
    await setDoc(doc(db, 'announcementReads', id), {
      id,
      announcementId,
      teacherUid,
      readAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `announcementReads/${id}`);
  }
}

export async function markAllAnnouncementsRead(
  announcementIds: string[],
  teacherUid: string
): Promise<void> {
  if (announcementIds.length === 0) return;
  try {
    const ops: ((batch: WriteBatch) => void)[] = announcementIds.map((annId) => (batch) => {
      const id = makeAnnouncementReadId(annId, teacherUid);
      batch.set(doc(db, 'announcementReads', id), {
        id,
        announcementId: annId,
        teacherUid,
        readAt: serverTimestamp(),
      });
    });
    await commitBatchedOperations(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'announcementReads');
  }
}

// =========================================================================
// Teacher-Only Messaging System
// =========================================================================
export const GROUP_TEACHERS_CONVERSATION_ID = 'group_teachers';

export async function ensureGroupConversation(): Promise<Conversation> {
  const refDoc = doc(db, 'conversations', GROUP_TEACHERS_CONVERSATION_ID);
  try {
    const snap = await getDoc(refDoc);
    if (snap.exists()) {
      return snap.data() as Conversation;
    }
    const payload = {
      id: GROUP_TEACHERS_CONVERSATION_ID,
      conversationType: 'group' as const,
      title: 'Teachers Group Chat',
      participantUids: [] as string[],
      participantLabels: ['All Active Faculty'],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(refDoc, payload);
    return payload;
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `conversations/${GROUP_TEACHERS_CONVERSATION_ID}`
    );
  }
}

export async function getOrCreatePrivateConversation(
  me: { uid: string; name: string },
  other: { uid: string; name: string }
): Promise<Conversation> {
  const id = makePrivateConversationId(me.uid, other.uid);
  const refDoc = doc(db, 'conversations', id);
  try {
    const snap = await getDoc(refDoc);
    if (snap.exists()) {
      return snap.data() as Conversation;
    }
    const pairs = [
      { uid: me.uid, name: sanitizeField(me.name, 120) },
      { uid: other.uid, name: sanitizeField(other.name, 120) },
    ].sort((a, b) => a.uid.localeCompare(b.uid));

    const payload = {
      id,
      conversationType: 'private' as const,
      title: `${pairs[0].name} & ${pairs[1].name}`.slice(0, 120),
      participantUids: pairs.map((p) => p.uid),
      participantLabels: pairs.map((p) => p.name),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(refDoc, payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `conversations/${id}`);
  }
}

export async function sendChatMessage(params: {
  conversation: Conversation;
  sender: { uid: string; name: string; role: UserRole };
  messageText: string;
}): Promise<string> {
  const cleanText = sanitizeField(params.messageText, 2000);
  if (!cleanText) {
    throw new Error('Message cannot be empty.');
  }
  const msgId = generateId('msg');
  const convRef = doc(db, 'conversations', params.conversation.id);
  const msgRef = doc(db, 'messages', msgId);

  try {
    const convSnap = await getDoc(convRef);
    const batch = writeBatch(db);
    const preview = sanitizeField(cleanText, 500);
    const senderName = sanitizeField(params.sender.name, 120);

    if (!convSnap.exists()) {
      batch.set(convRef, {
        id: params.conversation.id,
        conversationType: params.conversation.conversationType,
        title: params.conversation.title || 'Teachers Group Chat',
        participantUids: params.conversation.participantUids || [],
        participantLabels: params.conversation.participantLabels || ['All Active Faculty'],
        lastMessage: preview,
        lastMessageSenderId: params.sender.uid,
        lastMessageSenderName: senderName,
        lastMessageAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(convRef, {
        lastMessage: preview,
        lastMessageSenderId: params.sender.uid,
        lastMessageSenderName: senderName,
        lastMessageAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(msgRef, {
      id: msgId,
      conversationId: params.conversation.id,
      conversationType: params.conversation.conversationType,
      participantUids: params.conversation.participantUids || [],
      senderId: params.sender.uid,
      senderName,
      messageText: cleanText,
      readBy: [params.sender.uid],
      createdAt: serverTimestamp(),
    });

    if (params.sender.role === 'teacher') {
      const readId = makeMessageReadId(params.conversation.id, params.sender.uid);
      batch.set(doc(db, 'teacherMessageReads', readId), {
        id: readId,
        conversationId: params.conversation.id,
        userId: params.sender.uid,
        lastReadAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return msgId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `messages/${msgId}`);
  }
}

export async function markConversationRead(conversationId: string, userId: string): Promise<void> {
  const id = makeMessageReadId(conversationId, userId);
  try {
    await setDoc(doc(db, 'teacherMessageReads', id), {
      id,
      conversationId,
      userId,
      lastReadAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `teacherMessageReads/${id}`);
  }
}

export async function deleteGroupMessage(
  messageId: string,
  actor: { uid: string; name: string; role: UserRole }
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'messages', messageId));
    await logAuditEvent({
      action: 'DELETE_CHAT_MESSAGE',
      entityType: 'message',
      entityId: messageId,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `Moderated/deleted message ${messageId}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `messages/${messageId}`);
  }
}

export async function saveSchoolSettings(
  settings: Omit<SchoolSettings, 'id' | 'updatedAt'>,
  actor: { uid: string; name: string; role: UserRole }
): Promise<void> {
  try {
    await setDoc(doc(db, 'settings', 'school'), {
      id: 'school',
      schoolName: sanitizeField(settings.schoolName, 120),
      timezone: sanitizeField(settings.timezone, 80),
      weeklyClosedDays: settings.weeklyClosedDays.slice(0, 7),
      allowTeacherCorrection: settings.allowTeacherCorrection,
      lockSavedAttendance: Boolean(settings.lockSavedAttendance),
      minAttendanceThreshold: Number(settings.minAttendanceThreshold),
      academicYear: sanitizeField(settings.academicYear, 30),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      action: 'UPDATE_SETTINGS',
      entityType: 'settings',
      entityId: 'school',
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      details: `Updated school settings (Timezone: ${settings.timezone}, Threshold: ${settings.minAttendanceThreshold}%)`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/school');
  }
}
