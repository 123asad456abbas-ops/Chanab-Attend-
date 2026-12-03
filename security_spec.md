# Chenab Attend — Security Specification

## 1. Data Invariants
1. **Identity & Role Integrity**: No user may self-assign `role: "admin"` or elevate privileges. Only the bootstrapped administrator (`123asad456abbas@gmail.com`, verified email) may access Admin capabilities or modify teacher profiles/permissions. Self-registering teachers are strictly locked to `role: "teacher"` and `status: "pending"`.
2. **Email Verification & Active Staff Enforcement**: Admin operations require `request.auth.token.email_verified == true`. Standard read operations across `timetable`, `holidays`, `settings`, `auditLogs`, `announcementReads`, and `teacherMessageReads` require `isActiveStaff()` / `isActiveTeacher()`.
3. **Class & Section Scoping for Teachers**: Teachers can only read `classes`, `sections`, `students`, and `attendance` documents where their UID or verified email is in `assignedTeacherUids` / `assignedTeacherEmails`, and may only create `students` or `attendance` within their assigned sections without altering section authorization lists.
4. **No Shadow Fields**: Every `create` validates exact allowed and required keys via `keys().hasAll(...) && keys().hasOnly(...)`. Every `update` restricts changed keys via `incoming().diff(existing()).affectedKeys().hasOnly(...)`.
5. **Path Hardening & Size Bounds**: Every document ID path parameter is validated with `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars) or `isValidLongId()` (max 180 chars). Every string and array enforces explicit `.size()` limits.
6. **Temporal Integrity & Immutability**: `createdAt` must equal `request.time` on creation and remain immutable on updates; `updatedAt` must equal `request.time` on both creation and update.
7. **Audit & Security Ledger Immutability**: `auditLogs` and `securityEvents` are strictly append-only (`update` and `delete` unconditionally forbidden). Only the Admin can read `securityEvents`.
8. **Session Revocation & Lifecycle Control**: `userSessions` tracks active logins. Users may update only heartbeat/expiry fields on their own active session and cannot un-revoke a `revoked` session. Only the Admin can revoke sessions (`status: "revoked"`). Session deletion is strictly forbidden.
9. **Immutable Database Backups**: `backups` can be read, created, and status-verified only by the Admin (`allow delete: if false` prevents deletion by any client).

## 2. Attack & Penetration Test Matrix (16 Verified Payloads)
1. **Privilege Escalation on User Create**: Unprivileged user writes `/users/{uid}` with `role: "admin"`. -> `PERMISSION_DENIED`.
2. **Role Mutation on User Update**: Teacher updates `/users/{uid}` changing `role` from `"teacher"` to `"admin"`. -> `PERMISSION_DENIED`.
3. **Unverified Admin Email Spoof**: User with matching admin email but `email_verified: false` attempts admin read/write. -> `PERMISSION_DENIED`.
4. **Ghost Field / Shadow Write**: Authenticated user includes `"isVerified": true` or `"extraField": 123` on student or attendance creation. -> `PERMISSION_DENIED`.
5. **Path ID Poisoning**: Attacker writes to `/students/../../etc/passwd` or 1500-char doc ID. -> `PERMISSION_DENIED`.
6. **Cross-Section Teacher Attendance Write**: Teacher A attempts to mark attendance for a student in Section B where Teacher A is not assigned. -> `PERMISSION_DENIED`.
7. **Teacher Modifying Timetable or Holidays**: Teacher attempts to create or update `/timetable/{slotId}` or `/holidays/{holidayId}`. -> `PERMISSION_DENIED`.
8. **Teacher Creating Class or Modifying Assigned Authorization**: Teacher attempts to write `/classes/{classId}` or inject unauthorized emails into `/students/{studentId}` / `/attendance/{id}`. -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: Authenticated user submits `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`. -> `PERMISSION_DENIED`.
10. **PII Blanket Read**: Teacher attempts to list `/users` or `/teachers` belonging to other staff members. -> `PERMISSION_DENIED`.
11. **Audit & Security Log Tampering**: Teacher or admin attempts to `update` or `delete` `/auditLogs/{logId}` or `/securityEvents/{eventId}`. -> `PERMISSION_DENIED`.
12. **Teacher Unauthorized Attendance Correction**: Teacher attempts to overwrite an existing attendance record when `settings/school.allowTeacherCorrection == false`. -> `PERMISSION_DENIED`.
13. **Teacher Reading Security Events**: Teacher attempts `get` or `list` on `/securityEvents`. -> `PERMISSION_DENIED`.
14. **Revoked Session Reactivation**: User whose `/userSessions/{sessionId}` was set to `status: "revoked"` by Admin attempts to update `status` back to `"active"`. -> `PERMISSION_DENIED`.
15. **Teacher Reading or Deleting Backups**: Teacher attempts `get`/`list`/`create`/`delete` on `/backups/{backupId}`, or anyone attempts `delete` on `/backups/{backupId}`. -> `PERMISSION_DENIED`.
16. **Pending/Disabled Account Reading School Schedules**: User with `status: "pending"` or `"inactive"` attempts `list` on `/timetable`, `/holidays`, `/settings`, or `/auditLogs`. -> `PERMISSION_DENIED`.
