import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { createImmutableBackup } from '../lib/backupService';
import {
  Announcement,
  AnnouncementRead,
  AttendanceRecord,
  AuditLog,
  ClassSection,
  Conversation,
  DatabaseBackup,
  Holiday,
  SchoolClass,
  SchoolSettings,
  SecurityEvent,
  Student,
  Teacher,
  TeacherDirectoryEntry,
  TeacherMessageRead,
  TimetableSlot,
  UserSession,
} from '../types';
import { getTimeInTimezone, normalizeEmail, toMillis } from '../lib/utils';

export interface SchoolDataState {
  classes: SchoolClass[];
  sections: ClassSection[];
  students: Student[];
  teachers: Teacher[];
  teacherDirectory: TeacherDirectoryEntry[];
  attendance: AttendanceRecord[];
  timetable: TimetableSlot[];
  holidays: Holiday[];
  announcements: Announcement[];
  announcementReads: AnnouncementRead[];
  conversations: Conversation[];
  messageReads: TeacherMessageRead[];
  auditLogs: AuditLog[];
  userSessions: UserSession[];
  securityEvents: SecurityEvent[];
  backups: DatabaseBackup[];
  settings: SchoolSettings;
  unreadAnnouncementsCount: number;
  unreadMessagesCount: number;
  pendingTeachersCount: number;
  securityAlertsCount: number;
  loadingData: boolean;
}

const DEFAULT_SETTINGS: SchoolSettings = {
  id: 'school',
  schoolName: 'Chenab Attend',
  timezone: 'Asia/Karachi',
  weeklyClosedDays: [0],
  allowTeacherCorrection: true,
  lockSavedAttendance: false,
  minAttendanceThreshold: 75,
  academicYear: '2026-2027',
};

export function useSchoolData(): SchoolDataState {
  const { account, firebaseUser, loading: authLoading } = useAuth();
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [sections, setSections] = useState<ClassSection[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [teacherDirectory, setTeacherDirectory] = useState<TeacherDirectoryEntry[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [timetable, setTimetable] = useState<TimetableSlot[]>([]);
  const [holidays, setHolidays] = useState<Holiday[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [announcementReads, setAnnouncementReads] = useState<AnnouncementRead[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messageReads, setMessageReads] = useState<TeacherMessageRead[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [userSessions, setUserSessions] = useState<UserSession[]>([]);
  const [securityEvents, setSecurityEvents] = useState<SecurityEvent[]>([]);
  const [backups, setBackups] = useState<DatabaseBackup[]>([]);
  const [backupsLoaded, setBackupsLoaded] = useState(false);
  const [settings, setSettings] = useState<SchoolSettings>(DEFAULT_SETTINGS);
  const [loadingData, setLoadingData] = useState(true);

  useEffect(() => {
    if (authLoading || !account) {
      setLoadingData(false);
      return;
    }

    setLoadingData(true);
    const isAdmin = account.role === 'admin';
    const uid = account.uid;
    const email = normalizeEmail(account.email);
    const emailVerified = Boolean(firebaseUser?.emailVerified);
    const unsubs: Unsubscribe[] = [];
    let pendingInitial = 7;

    const markLoaded = () => {
      pendingInitial = Math.max(0, pendingInitial - 1);
      if (pendingInitial === 0) {
        setLoadingData(false);
      }
    };

    // Helper for merging dual teacher queries (UID + verified Email fallback)
    const mergeMaps = <T extends { id: string }>(
      mapA: Map<string, T>,
      mapB: Map<string, T>
    ): T[] => {
      const combined = new Map<string, T>(mapA);
      mapB.forEach((v, k) => combined.set(k, v));
      return Array.from(combined.values());
    };

    // 1. Settings
    unsubs.push(
      onSnapshot(
        doc(db, 'settings', 'school'),
        (snap) => {
          if (snap.exists()) {
            setSettings(snap.data() as SchoolSettings);
          }
          markLoaded();
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'settings/school')
      )
    );

    // 2. Classes
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          collection(db, 'classes'),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as SchoolClass);
            list.sort((a, b) => a.gradeLevel - b.gradeLevel || a.name.localeCompare(b.name));
            setClasses(list);
            markLoaded();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'classes')
        )
      );
    } else {
      let byUid = new Map<string, SchoolClass>();
      let byEmail = new Map<string, SchoolClass>();
      const updateCls = () => {
        const list = mergeMaps(byUid, byEmail);
        list.sort((a, b) => a.gradeLevel - b.gradeLevel || a.name.localeCompare(b.name));
        setClasses(list);
      };
      unsubs.push(
        onSnapshot(
          query(collection(db, 'classes'), where('assignedTeacherUids', 'array-contains', uid)),
          (snap) => {
            byUid = new Map(snap.docs.map((d) => [d.id, d.data() as SchoolClass]));
            updateCls();
            markLoaded();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'classes')
        )
      );
      if (emailVerified) {
        unsubs.push(
          onSnapshot(
            query(
              collection(db, 'classes'),
              where('assignedTeacherEmails', 'array-contains', email)
            ),
            (snap) => {
              byEmail = new Map(snap.docs.map((d) => [d.id, d.data() as SchoolClass]));
              updateCls();
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'classes')
          )
        );
      }
    }

    // 3. Sections
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          collection(db, 'sections'),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as ClassSection);
            list.sort((a, b) => a.className.localeCompare(b.className) || a.name.localeCompare(b.name));
            setSections(list);
            markLoaded();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'sections')
        )
      );
    } else {
      let byUid = new Map<string, ClassSection>();
      let byEmail = new Map<string, ClassSection>();
      const updateSecs = () => {
        const list = mergeMaps(byUid, byEmail);
        list.sort((a, b) => a.className.localeCompare(b.className) || a.name.localeCompare(b.name));
        setSections(list);
      };
      unsubs.push(
        onSnapshot(
          query(collection(db, 'sections'), where('assignedTeacherUids', 'array-contains', uid)),
          (snap) => {
            byUid = new Map(snap.docs.map((d) => [d.id, d.data() as ClassSection]));
            updateSecs();
            markLoaded();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'sections')
        )
      );
      if (emailVerified) {
        unsubs.push(
          onSnapshot(
            query(
              collection(db, 'sections'),
              where('assignedTeacherEmails', 'array-contains', email)
            ),
            (snap) => {
              byEmail = new Map(snap.docs.map((d) => [d.id, d.data() as ClassSection]));
              updateSecs();
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'sections')
          )
        );
      }
    }

    // 4. Students
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          collection(db, 'students'),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as Student);
            list.sort((a, b) =>
              a.rollNumber.localeCompare(b.rollNumber, undefined, { numeric: true })
            );
            setStudents(list);
            markLoaded();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'students')
        )
      );
    } else {
      let byUid = new Map<string, Student>();
      let byEmail = new Map<string, Student>();
      const updateStus = () => {
        const list = mergeMaps(byUid, byEmail);
        list.sort((a, b) =>
          a.rollNumber.localeCompare(b.rollNumber, undefined, { numeric: true })
        );
        setStudents(list);
      };
      unsubs.push(
        onSnapshot(
          query(collection(db, 'students'), where('assignedTeacherUids', 'array-contains', uid)),
          (snap) => {
            byUid = new Map(snap.docs.map((d) => [d.id, d.data() as Student]));
            updateStus();
            markLoaded();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'students')
        )
      );
      if (emailVerified) {
        unsubs.push(
          onSnapshot(
            query(
              collection(db, 'students'),
              where('assignedTeacherEmails', 'array-contains', email)
            ),
            (snap) => {
              byEmail = new Map(snap.docs.map((d) => [d.id, d.data() as Student]));
              updateStus();
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'students')
          )
        );
      }
    }

    // 5. Attendance
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          collection(db, 'attendance'),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as AttendanceRecord);
            list.sort((a, b) => b.date.localeCompare(a.date));
            setAttendance(list);
            markLoaded();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'attendance')
        )
      );
    } else {
      let byUid = new Map<string, AttendanceRecord>();
      let byEmail = new Map<string, AttendanceRecord>();
      const updateAtt = () => {
        const list = mergeMaps(byUid, byEmail);
        list.sort((a, b) => b.date.localeCompare(a.date));
        setAttendance(list);
      };
      unsubs.push(
        onSnapshot(
          query(collection(db, 'attendance'), where('assignedTeacherUids', 'array-contains', uid)),
          (snap) => {
            byUid = new Map(snap.docs.map((d) => [d.id, d.data() as AttendanceRecord]));
            updateAtt();
            markLoaded();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'attendance')
        )
      );
      if (emailVerified) {
        unsubs.push(
          onSnapshot(
            query(
              collection(db, 'attendance'),
              where('assignedTeacherEmails', 'array-contains', email)
            ),
            (snap) => {
              byEmail = new Map(snap.docs.map((d) => [d.id, d.data() as AttendanceRecord]));
              updateAtt();
            },
            (err) => handleFirestoreError(err, OperationType.LIST, 'attendance')
          )
        );
      }
    }

    // 6. Timetable
    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'timetable'),
          where('dayOfWeek', 'in', ['all', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])
        ),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as TimetableSlot);
          list.sort((a, b) => a.order - b.order);
          setTimetable(list);
          markLoaded();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'timetable')
      )
    );

    // 7. Holidays
    unsubs.push(
      onSnapshot(
        query(collection(db, 'holidays'), where('status', 'in', ['active', 'cancelled'])),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as Holiday);
          list.sort((a, b) => b.date.localeCompare(a.date));
          setHolidays(list);
          markLoaded();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'holidays')
      )
    );

    // 8. Announcements (Admin sees all; Teacher merges audienceType=='all' and targetTeacherUids)
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          collection(db, 'announcements'),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as Announcement);
            list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
            setAnnouncements(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'announcements')
        )
      );
    } else {
      let allAudience = new Map<string, Announcement>();
      let targetedAudience = new Map<string, Announcement>();
      const updateAnn = () => {
        const list = mergeMaps(allAudience, targetedAudience);
        list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        setAnnouncements(list);
      };
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'announcements'),
            where('status', '==', 'published'),
            where('audienceType', '==', 'all')
          ),
          (snap) => {
            allAudience = new Map(snap.docs.map((d) => [d.id, d.data() as Announcement]));
            updateAnn();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'announcements')
        )
      );
      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'announcements'),
            where('status', '==', 'published'),
            where('targetTeacherUids', 'array-contains', uid)
          ),
          (snap) => {
            targetedAudience = new Map(snap.docs.map((d) => [d.id, d.data() as Announcement]));
            updateAnn();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'announcements')
        )
      );
    }

    // 9. Announcement Reads
    const readsQuery = isAdmin
      ? collection(db, 'announcementReads')
      : query(collection(db, 'announcementReads'), where('teacherUid', '==', uid));
    unsubs.push(
      onSnapshot(
        readsQuery,
        (snap) => {
          setAnnouncementReads(snap.docs.map((d) => d.data() as AnnouncementRead));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'announcementReads')
      )
    );

    // 10. Teachers (Admin sees all; Teacher sees own record by UID)
    const teachersQuery = isAdmin
      ? collection(db, 'teachers')
      : query(collection(db, 'teachers'), where('uid', '==', uid));
    unsubs.push(
      onSnapshot(
        teachersQuery,
        (snap) => {
          const list = snap.docs.map((d) => d.data() as Teacher);
          list.sort((a, b) => a.name.localeCompare(b.name));
          setTeachers(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'teachers')
      )
    );

    // 11. Teacher Directory (Active faculty list without PII for teacher-to-teacher messaging)
    const dirQuery = isAdmin
      ? collection(db, 'teacherDirectory')
      : query(collection(db, 'teacherDirectory'), where('status', '==', 'active'));
    unsubs.push(
      onSnapshot(
        dirQuery,
        (snap) => {
          const list = snap.docs.map((d) => d.data() as TeacherDirectoryEntry);
          list.sort((a, b) => a.name.localeCompare(b.name));
          setTeacherDirectory(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'teacherDirectory')
      )
    );

    // 12. Conversations (Admin only sees Teachers Group Chat; Teachers see Group + own Private chats)
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'conversations'), where('conversationType', '==', 'group')),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as Conversation);
            list.sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
            setConversations(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'conversations')
        )
      );
    } else {
      let groupConvs = new Map<string, Conversation>();
      let privateConvs = new Map<string, Conversation>();
      const updateConvs = () => {
        const list = mergeMaps(groupConvs, privateConvs);
        list.sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
        setConversations(list);
      };
      unsubs.push(
        onSnapshot(
          query(collection(db, 'conversations'), where('conversationType', '==', 'group')),
          (snap) => {
            groupConvs = new Map(snap.docs.map((d) => [d.id, d.data() as Conversation]));
            updateConvs();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'conversations')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'conversations'), where('participantUids', 'array-contains', uid)),
          (snap) => {
            privateConvs = new Map(snap.docs.map((d) => [d.id, d.data() as Conversation]));
            updateConvs();
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'conversations')
        )
      );

      // 13. Teacher Message Reads
      unsubs.push(
        onSnapshot(
          query(collection(db, 'teacherMessageReads'), where('userId', '==', uid)),
          (snap) => {
            setMessageReads(snap.docs.map((d) => d.data() as TeacherMessageRead));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'teacherMessageReads')
        )
      );
    }

    // 14. Audit Logs
    const auditQuery = isAdmin
      ? collection(db, 'auditLogs')
      : query(collection(db, 'auditLogs'), where('actorUid', '==', uid));
    unsubs.push(
      onSnapshot(
        auditQuery,
        (snap) => {
          const list = snap.docs.map((d) => d.data() as AuditLog);
          list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
          setAuditLogs(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'auditLogs')
      )
    );

    // 15. Admin-Only Security Monitoring & Immutable Backups
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          collection(db, 'userSessions'),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as UserSession);
            list.sort((a, b) => toMillis(b.lastActiveAt) - toMillis(a.lastActiveAt));
            setUserSessions(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'userSessions')
        )
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'securityEvents'),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as SecurityEvent);
            list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
            setSecurityEvents(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'securityEvents')
        )
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'backups'),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as DatabaseBackup);
            list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
            setBackups(list);
            setBackupsLoaded(true);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'backups')
        )
      );
    } else {
      setUserSessions([]);
      setSecurityEvents([]);
      setBackups([]);
      setBackupsLoaded(false);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [account, firebaseUser?.emailVerified, authLoading]);

  // Automated daily immutable backup snapshot for Administrator
  useEffect(() => {
    if (!account || account.role !== 'admin' || loadingData || !backupsLoaded) return;
    const todayStr = getTimeInTimezone(settings.timezone).dateStr;
    const lockKey = `ca_auto_backup_${todayStr}`;
    try {
      if (sessionStorage.getItem(lockKey) === 'done') return;
    } catch {
      // Proceed checking Firestore array
    }
    const alreadyExistsToday = backups.some((b) => b.backupDate === todayStr);
    if (alreadyExistsToday) {
      try {
        sessionStorage.setItem(lockKey, 'done');
      } catch {
        // Ignore
      }
      return;
    }

    try {
      sessionStorage.setItem(lockKey, 'done');
    } catch {
      // Ignore
    }
    void createImmutableBackup({
      backupDate: todayStr,
      triggerType: 'auto',
      actor: {
        uid: account.uid,
        email: account.email,
        name: account.displayName,
        role: account.role,
      },
    }).catch(() => {
      try {
        sessionStorage.removeItem(lockKey);
      } catch {
        // Ignore
      }
    });
  }, [account, loadingData, backupsLoaded, backups, settings.timezone]);

  const unreadAnnouncementsCount = useMemo(() => {
    if (!account || account.role !== 'teacher') return 0;
    const readSet = new Set(announcementReads.map((r) => r.announcementId));
    return announcements.filter((a) => a.status === 'published' && !readSet.has(a.id)).length;
  }, [account, announcements, announcementReads]);

  const unreadMessagesCount = useMemo(() => {
    if (!account || account.role !== 'teacher') return 0;
    const readMap = new Map(messageReads.map((r) => [r.conversationId, toMillis(r.lastReadAt)]));
    let unread = 0;
    for (const conv of conversations) {
      if (!conv.lastMessageAt || conv.lastMessageSenderId === account.uid) continue;
      const msgTime = toMillis(conv.lastMessageAt);
      const lastRead = readMap.get(conv.id) || 0;
      if (msgTime > lastRead) unread++;
    }
    return unread;
  }, [account, conversations, messageReads]);

  const pendingTeachersCount = useMemo(
    () => teachers.filter((t) => t.status === 'pending').length,
    [teachers]
  );

  const securityAlertsCount = useMemo(() => {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    return securityEvents.filter(
      (ev) =>
        (ev.severity === 'warning' || ev.severity === 'critical') &&
        toMillis(ev.createdAt) >= cutoff
    ).length;
  }, [securityEvents]);

  return {
    classes,
    sections,
    students,
    teachers,
    teacherDirectory,
    attendance,
    timetable,
    holidays,
    announcements,
    announcementReads,
    conversations,
    messageReads,
    auditLogs,
    userSessions,
    securityEvents,
    backups,
    settings,
    unreadAnnouncementsCount,
    unreadMessagesCount,
    pendingTeachersCount,
    securityAlertsCount,
    loadingData,
  };
}
