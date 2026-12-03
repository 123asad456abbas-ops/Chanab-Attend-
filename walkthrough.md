# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Over-Permissive Database Reads | `firestore.rules` | 715 | Any authenticated Google account (including pending or unapproved users) could list school `timetable`, `holidays`, `settings`, `announcementReads`, `teacherMessageReads`, and `auditLogs` collections. | Medium | Fixed | Restricted `get` and `list` access to `isActiveStaff()` (`isAdmin()` or `isActiveTeacher()`) and scoped read-receipts and audit logs to the sole admin or owning active teacher. |
| Teacher Access-List Injection | `firestore.rules` | 646 | Active teachers creating student or attendance documents only needed to include themselves in `assignedTeacherEmails`, leaving room to attach arbitrary extra emails or UIDs. | High | Fixed | Enforced exact equality against the parent section's `assignedTeacherEmails` and `assignedTeacherUids` arrays on teacher writes. |
| Missing Session, Audit & Backup Immutability | `firestore.rules` | 931 | No server-side rules existed for revoking active sessions, restricting security alert reads, or preventing deletion/tampering of backup snapshots. | High | Fixed | Added deny-by-default rules for `userSessions` (self-reactivation blocked; admin-only revocation), `securityEvents` (admin-only reads; no updates/deletes), and `backups` (admin-only; `allow delete: if false`; checksum and payload locked on update). |
| SVG Script Injection & Unverified Storage Reads | `storage.rules` | 9 | Storage rules allowed `image/*` uploads (including SVG files capable of carrying inline JavaScript) and did not enforce email verification or safe filenames on reads. | Medium | Needs Follow-Up | Restricted uploads to raster formats (`image/(jpeg\|jpg\|png\|webp)`), enforced `email_verified == true`, and validated filenames (`^[a-zA-Z0-9_.-]+$`). Requires deploying `storage.rules` in Firebase Console/CLI if Cloud Storage is enabled. |
| Spreadsheet Formula Injection | `src/lib/exportUtils.ts` | 6 | Exported CSV cells containing leading `=`, `+`, `-`, `@`, tab, or carriage-return characters were written verbatim and could execute formulas when opened in Excel or Google Sheets. | Medium | Fixed | Added `sanitizeCsvCell` to prefix dangerous leading characters with a single quote (`'`) alongside RFC-4180 quoting. |
| Unsafe Spreadsheet Import Parsing | `src/lib/exportUtils.ts` | 137 | Uploaded Excel/CSV files had no size limit, file-extension check, formula-evaluation guard, row cap, or prototype-key filtering. | High | Fixed | Added a 2 MB file size ceiling, `.csv`/`.xlsx`/`.xls` extension allowlist, `cellFormula: false` / `cellHTML: false`, 2,000-row cap, null-prototype dictionary (`Object.create(null)`), and `__proto__`/`constructor`/`prototype` key stripping. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Sole Admin & Role Enforcement | `firestore.rules` | Enforces single bootstrapped verified administrator (`123asad456abbas@gmail.com`) via `isBootstrappedAdmin()`, blocks self-registration from assigning `admin` or `active` status, and locks role fields on updates. |
| Anti-Theft Export Guard | `src/lib/securityService.ts` | `guardAndLogExport` requires verified admin role, blocks >8 bulk exports in a 2-minute window, and records `DATA_EXPORT` and `MASS_EXPORT_BLOCKED` alerts. |
| Session Lifecycle & Idle Expiry | `src/context/AuthContext.tsx` | Tracks sessions in `userSessions`, auto-expires idle sessions after 30 minutes (with a 2-minute warning banner), and listens in real time for admin revocation or teacher account disablement to force immediate sign-out. |
| Brute-Force Login Rate Limit | `src/lib/securityService.ts` | Enforces progressive cooldowns on repeated failed sign-in attempts (60s after 5 failures, 5m after 8+ failures) alongside Firebase Auth's built-in server throttling. |
| Cryptographic Backup Integrity | `src/lib/backupService.ts` | Computes SHA-256 digests (`crypto.subtle.digest`) for every automatic/manual snapshot, verifies checksums before restoring, and performs non-destructive recovery that preserves historical attendance records. |
| Bundle Secret & DOM Sink Hygiene | `src/lib/firebase.ts` | Production bundle inspection (`dist/assets/*.js`) confirmed zero private keys, service account credentials, or Admin SDK packages in client code, and source scan confirmed zero unsafe HTML injection sinks (`dangerouslySetInnerHTML`, `eval`, `innerHTML`). |
| HTTP Security Headers | `vercel.json` | Enforces `Strict-Transport-Security`, `Content-Security-Policy` (`object-src 'none'`, `frame-ancestors 'self'`), `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`. |

---

## PoC Verification

### Unauthorized Schedule & Audit Enumeration by Unapproved Accounts

#### Summary
| Field | Value |
|---|---|
| Issue Type | Over-Permissive Database Access |
| Impact | Medium |
| Affected File | `firestore.rules:714-716`, `firestore.rules:916-918` |
| Test Scenario | A newly self-registered `pending` teacher (`role: 'teacher'`, `status: 'pending'`) issues a Firestore `list` query on `timetable`, `holidays`, `settings`, or `auditLogs`. |

#### How It Was Fixed
Read (`get` and `list`) rules for `timetable`, `holidays`, `settings`, `announcementReads`, `teacherMessageReads`, and `auditLogs` were tightened from `isSignedIn()` to `isActiveStaff()` (`isAdmin()` or `isActiveTeacher()`), requiring an existing `users/{uid}` document with `status == 'active'`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Pending teacher sends `getDocs(collection(db, 'timetable'))` or `getDocs(collection(db, 'auditLogs'))` | Request arrives at Firestore security rules |
| 2 | Rules evaluate `isBootstrappedAdmin() \|\| (isActiveTeacher() && ...)` at `firestore.rules:716` / `918` | `isBootstrappedAdmin()` is false; `isActiveTeacher()` reads `users/{uid}.status` (`'pending' != 'active'`) and returns `false` |
| 3 | Final result | **Handled Safely (`PERMISSION_DENIED`)** |

#### Conclusion
**Fix Verified** - Pending, disabled, and unapproved authenticated users can no longer enumerate school schedules, settings, or audit trails.

---

### Revoked Session Self-Reactivation & Backup Deletion

#### Summary
| Field | Value |
|---|---|
| Issue Type | Broken Session Revocation & Backup Tampering |
| Impact | High |
| Affected File | `firestore.rules:952-972`, `firestore.rules:1013-1025`, `src/context/AuthContext.tsx:496-521` |
| Test Scenario | A compromised teacher whose session was set to `status: 'revoked'` tries to write `status: 'active'` back to `userSessions/{sessionId}`, or attempts `deleteDoc(doc(db, 'backups', 'bak_1'))`. |

#### How It Was Fixed
`userSessions` update rules restrict non-admin updates strictly to documents where `existing().status == 'active'`, while `backups` enforces `allow delete: if false` and locks `payloadJson` and `checksumSha256` against modification. On the client, `AuthContext` subscribes to `userSessions/{activeSessionId}` and immediately calls `firebaseSignOut(auth)` if `status === 'revoked'`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Admin revokes session via `revokeUserSessionByAdmin` (`src/lib/securityService.ts:395`) | Session document transitions to `status: 'revoked'` |
| 2 | Teacher client receives `onSnapshot` update at `src/context/AuthContext.tsx:503` | Client clears session storage and invokes `firebaseSignOut(auth)` |
| 3 | Compromised client replays `updateDoc` setting `status: 'active'` (`firestore.rules:966`) or `deleteDoc` on `backups/bak_1` (`firestore.rules:1025`) | `existing().status == 'active'` evaluates `false`; `allow delete: if false` rejects deletion |
| 4 | Final result | **Handled Safely (`PERMISSION_DENIED`)** |

#### Conclusion
**Fix Verified** - Revoked sessions cannot be reactivated by the client and database backups cannot be tampered with or deleted.

---

### Spreadsheet Formula Injection & Prototype Key Pollution

#### Summary
| Field | Value |
|---|---|
| Issue Type | CSV Formula Injection & Malicious File Import |
| Impact | High |
| Affected File | `src/lib/exportUtils.ts:6-18`, `src/lib/exportUtils.ts:137-170` |
| Test Scenario | A student record contains `=CMD\|'/C calc'!A0` in a name/roll field during CSV export, or an imported Excel/CSV file injects a `__proto__` header column and oversized payload. |

#### How It Was Fixed
`sanitizeCsvCell` prepends `'` before any cell starting with `=`, `+`, `-`, `@`, `\t`, or `\r` before quoting, and `parseStudentImportFile` enforces a 2 MB limit, allowlisted extensions, disabled formula/HTML parsing, 2,000-row slicing, `Object.create(null)`, and explicit filtering of `__proto__`, `constructor`, and `prototype`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Payload `=CMD\|'/C calc'!A0` enters `downloadCSV` -> `sanitizeCsvCell` (`src/lib/exportUtils.ts:8`) | Regex `/^[=+\-@\t\r]/` matches; transformed to `'=CMD\|'/C calc'!A0` |
| 2 | Malicious spreadsheet enters `parseStudentImportFile` (`src/lib/exportUtils.ts:145-169`) | Size >2 MB or non-`.csv`/`.xlsx`/`.xls` throws error; `XLSX.read` runs with `cellFormula: false, cellHTML: false`; `__proto__` header is skipped at line 166 |
| 3 | Final result | **Handled Safely** |

#### Conclusion
**Fix Verified** - Exported CSV reports neutralize spreadsheet formulas and imported spreadsheets are confined against oversized files, formula parsing, and prototype key tampering.

---

### Stored SVG XSS & Unverified Storage Access

#### Summary
| Field | Value |
|---|---|
| Issue Type | Arbitrary Image Upload & Unverified File Read |
| Impact | Medium |
| Affected File | `storage.rules:8-20` |
| Test Scenario | An upload targets `/chenab-attend/students/avatar.svg` with `contentType: 'image/svg+xml'` containing embedded `<script>` tags, or a path traversal filename `../evil.png`. |

#### How It Was Fixed
`storage.rules` now restricts uploads exclusively to raster image types (`image/(jpeg|jpg|png|webp)`), limits size to 5 MB, enforces `request.auth.token.email_verified == true`, and checks both reads and writes against `fileName.matches('^[a-zA-Z0-9_.-]+$')`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Upload request targets `/chenab-attend/students/avatar.svg` (`image/svg+xml`) | Enters `match /chenab-attend/{folder}/{fileName}` at `storage.rules:8` |
| 2 | Rule evaluates `request.resource.contentType.matches('image/(jpeg\|jpg\|png\|webp)')` (`storage.rules:19`) | `image/svg+xml` fails regex match |
| 3 | Final result | **Handled Safely (`PERMISSION_DENIED`)** |

#### Conclusion
**Fix Verified** - Active SVG payloads and unsafe filenames are blocked by Firebase Storage rules (requires deploying `storage.rules` via Firebase CLI/Console if Storage is enabled).
