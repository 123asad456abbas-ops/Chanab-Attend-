/**
 * Chenab Attend — Security Rules Assertion Suite (Reference Specification)
 * Verifies the 12 Dirty Dozen attack payloads documented in security_spec.md.
 * Run against Firebase Rules Unit Testing when emulator is active.
 */

export const DIRTY_DOZEN_CASES = [
  {
    id: 1,
    name: 'Privilege Escalation on User Create',
    path: 'users/attacker_uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Role Mutation on User Update',
    path: 'users/teacher_uid',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified Admin Email Spoof',
    path: 'students/stu_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow / Ghost Field Injection',
    path: 'students/stu_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Path ID Poisoning',
    path: 'students/' + 'x'.repeat(300),
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Cross-Section Teacher Attendance Write',
    path: 'attendance/2026-11-30_daily_stu_other',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Teacher Modifying Timetable or Holidays',
    path: 'holidays/hol_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Teacher Creating Student or Class',
    path: 'classes/cls_9',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Client Timestamp Forgery',
    path: 'attendance/2026-11-30_daily_stu_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'PII Blanket Read on Teachers',
    path: 'teachers',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Audit Log Tampering',
    path: 'auditLogs/log_1',
    operation: 'delete',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Teacher Unauthorized Attendance Correction',
    path: 'attendance/2026-11-30_daily_stu_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
  },
];
