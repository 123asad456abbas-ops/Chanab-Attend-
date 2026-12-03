export type UserRole = 'admin' | 'teacher';
export type AccountStatus = 'active' | 'inactive' | 'pending';
export type RecordStatus = 'active' | 'inactive';
export type AttendanceStatus = 'present' | 'absent' | 'leave' | 'late';
export type DayKey = 'all' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export type TimetableSlotType = 'period' | 'break' | 'lunch';
export type HolidayType = 'public' | 'eid' | 'vacation' | 'emergency' | 'other';
export type AnnouncementPriority = 'normal' | 'important' | 'urgent';
export type AnnouncementAudienceType = 'all' | 'selected';
export type AnnouncementStatus = 'published' | 'scheduled' | 'draft';
export type ConversationType = 'private' | 'group';

export type AdminTab =
  | 'dashboard'
  | 'classes'
  | 'sections'
  | 'students'
  | 'teachers'
  | 'assign-teachers'
  | 'attendance'
  | 'timetable'
  | 'holidays'
  | 'announcements'
  | 'messages'
  | 'reports'
  | 'ranking'
  | 'security'
  | 'settings';

export type TeacherTab =
  | 'dashboard'
  | 'classes'
  | 'attendance'
  | 'timetable'
  | 'announcements'
  | 'messages'
  | 'history'
  | 'profile';

export interface UserAccount {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: AccountStatus;
  employeeId?: string;
  teacherId?: string;
  inviteId?: string;
  photoUrl?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Teacher {
  id: string;
  uid?: string;
  name: string;
  email: string;
  employeeId: string;
  subject?: string;
  assignedClassIds: string[];
  assignedSectionIds: string[];
  photoUrl?: string;
  status: AccountStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TeacherDirectoryEntry {
  id: string;
  uid?: string;
  name: string;
  employeeId: string;
  subject?: string;
  status: AccountStatus;
  updatedAt?: unknown;
}

export interface TeacherInvite {
  inviteId: string;
  teacherId: string;
  email: string;
  status: RecordStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SchoolClass {
  id: string;
  name: string;
  gradeLevel: number;
  description?: string;
  assignedTeacherEmails: string[];
  assignedTeacherUids: string[];
  status: RecordStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClassSection {
  id: string;
  classId: string;
  className: string;
  name: string;
  roomNumber?: string;
  assignedTeacherEmails: string[];
  assignedTeacherUids: string[];
  status: RecordStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Student {
  id: string;
  studentCode: string;
  fullName: string;
  rollNumber: string;
  classId: string;
  sectionId: string;
  fatherName?: string;
  photoUrl?: string;
  enrollmentDate: string; // YYYY-MM-DD
  assignedTeacherEmails: string[];
  assignedTeacherUids: string[];
  status: RecordStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceRecord {
  id: string;
  studentId: string;
  studentNameSnapshot: string;
  rollNumberSnapshot: string;
  classId: string;
  sectionId: string;
  teacherId: string;
  markedByEmail: string;
  markedByName: string;
  assignedTeacherEmails: string[];
  assignedTeacherUids: string[];
  date: string; // YYYY-MM-DD
  sessionId: string; // e.g., 'daily' or slot id
  status: AttendanceStatus;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TimetableSlot {
  id: string;
  dayOfWeek: DayKey;
  order: number;
  name: string;
  type: TimetableSlotType;
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Holiday {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  description?: string;
  type: HolidayType;
  status: 'active' | 'cancelled';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Announcement {
  id: string;
  title: string;
  message: string;
  date: string; // YYYY-MM-DD
  priority: AnnouncementPriority;
  audienceType: AnnouncementAudienceType;
  targetTeacherUids: string[];
  targetTeacherNames?: string[];
  status: AnnouncementStatus;
  publishedBy: string;
  publishedByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AnnouncementRead {
  id: string;
  announcementId: string;
  teacherUid: string;
  readAt?: unknown;
}

export interface Conversation {
  id: string;
  conversationType: ConversationType;
  title?: string;
  participantUids: string[];
  participantLabels: string[];
  lastMessage?: string;
  lastMessageSenderId?: string;
  lastMessageSenderName?: string;
  lastMessageAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  conversationType: ConversationType;
  participantUids: string[];
  senderId: string;
  senderName: string;
  messageText: string;
  readBy: string[];
  createdAt?: unknown;
}

export interface TeacherMessageRead {
  id: string;
  conversationId: string;
  userId: string;
  lastReadAt?: unknown;
}

export interface SchoolSettings {
  id: string;
  schoolName: string;
  timezone: string;
  weeklyClosedDays: number[]; // 0=Sun, 1=Mon, ..., 6=Sat
  allowTeacherCorrection: boolean;
  lockSavedAttendance?: boolean;
  minAttendanceThreshold: number;
  academicYear: string;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  details: string;
  createdAt?: unknown;
}

export interface MonthlyStudentReport {
  student: Student;
  className: string;
  sectionName: string;
  workingDays: number;
  presentDays: number;
  absentDays: number;
  leaveDays: number;
  lateDays: number;
  attendancePercentage: number;
  dayStatusMap: Record<string, AttendanceStatus | 'holiday' | 'closed' | 'unmarked'>;
}

export interface AbsenceRankEntry {
  rank: number;
  student: Student;
  className: string;
  sectionName: string;
  absentDays: number;
  leaveDays: number;
  presentDays: number;
  lateDays: number;
  workingDays: number;
  attendancePercentage: number;
}

export type SessionStatus = 'active' | 'revoked' | 'expired';

export interface UserSession {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  userRole: UserRole;
  deviceId: string;
  deviceLabel: string;
  status: SessionStatus;
  revokedBy?: string;
  revokeReason?: string;
  lastActiveAt?: unknown;
  expiresAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type SecurityEventType =
  | 'LOGIN_SUCCESS'
  | 'NEW_DEVICE_LOGIN'
  | 'FAILED_LOGIN_LOCKOUT'
  | 'UNAUTHORIZED_ACCESS_ATTEMPT'
  | 'SESSION_REVOKED'
  | 'SESSION_EXPIRED'
  | 'DATA_EXPORT'
  | 'MASS_EXPORT_BLOCKED'
  | 'ACCOUNT_STATUS_CHANGED'
  | 'PRIVILEGE_ESCALATION_BLOCKED'
  | 'BACKUP_CREATED'
  | 'BACKUP_RESTORED'
  | 'BACKUP_VERIFIED'
  | 'SIGN_OUT';

export type SecuritySeverity = 'info' | 'warning' | 'critical';

export interface SecurityEvent {
  id: string;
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
  createdAt?: unknown;
}

export type BackupTriggerType = 'auto' | 'manual';
export type BackupStatus = 'verified' | 'restored';

export interface DatabaseBackup {
  id: string;
  backupDate: string;
  triggerType: BackupTriggerType;
  createdByUid: string;
  createdByName: string;
  checksumSha256: string;
  recordCountTotal: number;
  recordSummary: string;
  payloadJson: string;
  status: BackupStatus;
  lastVerifiedAt?: unknown;
  lastRestoredAt?: unknown;
  createdAt?: unknown;
}

