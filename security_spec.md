# Chenab Attend — Security Specification

## 1. Data Invariants
1. **Identity & Role Integrity**: No user may self-assign `role: "admin"` or elevate privileges. Only the bootstrapped administrator (`123asad456abbas@gmail.com`, verified email) or an existing active admin in `/users/{uid}` may create or update `admin` or `teacher` profiles. Teachers may only claim their own `/users/{uid}` document when a matching active `/teacherInvites/{inviteId}` exists for their verified email.
2. **Email Verification Enforcement**: All rule checks referencing `request.auth.token.email` and all standard write operations require `request.auth.token.email_verified == true`.
3. **Class & Section Scoping for Teachers**: Teachers can only read `classes`, `sections`, `students`, and `attendance` documents where their verified email is in `assignedTeacherEmails`, and may only create or update `attendance` for their assigned sections.
4. **No Shadow Fields**: Every `create` validates exact allowed and required keys via `keys().hasAll(...) && keys().hasOnly(...)`. Every `update` restricts changed keys via `incoming().diff(existing()).affectedKeys().hasOnly(...)`.
5. **Path Hardening & Size Bounds**: Every document ID path parameter is validated with `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars). Every string and array enforces explicit `.size()` limits.
6. **Temporal Integrity & Immutability**: `createdAt` must equal `request.time` on creation and remain immutable on updates; `updatedAt` must equal `request.time` on both creation and update.
7. **Audit Log Immutability**: `auditLogs` are append-only (`create` allowed for active staff with `actorUid == request.auth.uid`; `update` and `delete` strictly forbidden).

## 2. The "Dirty Dozen" Attack Payloads
1. **Privilege Escalation on User Create**: Unprivileged user writes `/users/{uid}` with `role: "admin"`. -> `PERMISSION_DENIED`.
2. **Role Mutation on User Update**: Teacher updates `/users/{uid}` changing `role` from `"teacher"` to `"admin"`. -> `PERMISSION_DENIED`.
3. **Unverified Admin Email Spoof**: User with matching admin email but `email_verified: false` attempts admin read/write. -> `PERMISSION_DENIED`.
4. **Ghost Field / Shadow Write**: Authenticated user includes `"isVerified": true` or `"extraField": 123` on student or attendance creation. -> `PERMISSION_DENIED`.
5. **Path ID Poisoning**: Attacker writes to `/students/../../etc/passwd` or 1500-char doc ID. -> `PERMISSION_DENIED`.
6. **Cross-Section Teacher Attendance Write**: Teacher A attempts to mark attendance for a student in Section B where Teacher A's email is not in `assignedTeacherEmails`. -> `PERMISSION_DENIED`.
7. **Teacher Modifying Timetable or Holidays**: Teacher attempts to create or update `/timetable/{slotId}` or `/holidays/{holidayId}`. -> `PERMISSION_DENIED`.
8. **Teacher Creating Student or Class**: Teacher attempts to write to `/students/{studentId}` or `/classes/{classId}`. -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: Authenticated user submits `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`. -> `PERMISSION_DENIED`.
10. **PII Blanket Read**: Teacher attempts to list `/users` or `/teachers` belonging to other staff members. -> `PERMISSION_DENIED`.
11. **Audit Log Tampering**: Teacher or user attempts to `update` or `delete` an existing `/auditLogs/{logId}` entry. -> `PERMISSION_DENIED`.
12. **Teacher Unauthorized Attendance Correction**: Teacher attempts to overwrite an existing attendance record when `settings/school.allowTeacherCorrection == false` (checked both in UI and rules). -> `PERMISSION_DENIED`.
