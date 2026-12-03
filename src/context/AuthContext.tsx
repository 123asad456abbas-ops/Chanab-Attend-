import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  BOOTSTRAP_ADMIN_EMAIL,
  testConnection,
} from '../lib/firebase';
import { ensureSchoolDefaults } from '../lib/firestoreService';
import {
  SESSION_IDLE_TIMEOUT_MS,
  SESSION_WARNING_WINDOW_MS,
  clearActiveSessionId,
  clearFailedLoginAttempts,
  createOrResumeUserSession,
  endUserSession,
  getDeviceSummary,
  logSecurityEvent,
  touchUserSession,
} from '../lib/securityService';
import { Teacher, UserAccount, UserSession } from '../types';
import { generateId, normalizeEmail, sanitizeField } from '../lib/utils';

export interface TeacherRegistrationInput {
  name: string;
  email: string;
  employeeId: string;
  password: string;
  subject?: string;
}

export interface GoogleTeacherRegistrationInput {
  name?: string;
  employeeId: string;
  subject?: string;
}

interface AuthContextValue {
  firebaseUser: User | null;
  account: UserAccount | null;
  teacherProfile: Teacher | null;
  activeSessionId: string | null;
  sessionWarningSeconds: number | null;
  loading: boolean;
  isOffline: boolean;
  needsVerification: boolean;
  pendingApproval: boolean;
  missingTeacherProfile: boolean;
  accessDeniedReason: string | null;
  keepSessionAlive: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerTeacher: (input: TeacherRegistrationInput) => Promise<void>;
  registerTeacherWithGoogle: (input: GoogleTeacherRegistrationInput) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthState: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [account, setAccount] = useState<UserAccount | null>(null);
  const [teacherProfile, setTeacherProfile] = useState<Teacher | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [sessionWarningSeconds, setSessionWarningSeconds] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [pendingApproval, setPendingApproval] = useState(false);
  const [missingTeacherProfile, setMissingTeacherProfile] = useState(false);
  const [accessDeniedReason, setAccessDeniedReason] = useState<string | null>(null);

  const isRegisteringRef = useRef(false);
  const lastActivityRef = useRef<number>(Date.now());
  const lastTouchWriteRef = useRef<number>(0);

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    testConnection().then((res) => {
      if (res.offline) setIsOffline(true);
    });
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const findTeacherForUser = async (
    user: User,
    existingAccount?: UserAccount
  ): Promise<Teacher | null> => {
    const byUidSnap = await getDocs(
      query(collection(db, 'teachers'), where('uid', '==', user.uid))
    );
    if (!byUidSnap.empty) {
      return byUidSnap.docs[0].data() as Teacher;
    }

    if (existingAccount?.teacherId) {
      const byIdSnap = await getDoc(doc(db, 'teachers', existingAccount.teacherId));
      if (byIdSnap.exists()) {
        return byIdSnap.data() as Teacher;
      }
    }

    if (user.email && user.emailVerified) {
      const normEmail = normalizeEmail(user.email);
      const byEmailSnap = await getDocs(
        query(collection(db, 'teachers'), where('email', '==', normEmail))
      );
      if (!byEmailSnap.empty) {
        return byEmailSnap.docs[0].data() as Teacher;
      }
    }

    return null;
  };

  const startActiveSession = async (resolved: UserAccount) => {
    try {
      const { sessionId } = await createOrResumeUserSession({
        uid: resolved.uid,
        email: resolved.email,
        displayName: resolved.displayName,
        role: resolved.role,
      });
      setActiveSessionId(sessionId);
      lastActivityRef.current = Date.now();
      lastTouchWriteRef.current = Date.now();
      clearFailedLoginAttempts();
    } catch {
      // Non-fatal if offline; standard auth remains protected by Firestore rules
    }
  };

  const resolveUserProfile = useCallback(async (user: User | null) => {
    setAccessDeniedReason(null);
    setNeedsVerification(false);
    setPendingApproval(false);
    setMissingTeacherProfile(false);

    if (!user) {
      setFirebaseUser(null);
      setAccount(null);
      setTeacherProfile(null);
      setActiveSessionId(null);
      setSessionWarningSeconds(null);
      setLoading(false);
      return;
    }

    setFirebaseUser(user);
    const email = user.email ? normalizeEmail(user.email) : '';
    const userDocRef = doc(db, 'users', user.uid);

    try {
      // 1. Sole Bootstrapped School Administrator (Default Google Account with verified email)
      if (email && email === normalizeEmail(BOOTSTRAP_ADMIN_EMAIL)) {
        if (!user.emailVerified) {
          setNeedsVerification(true);
          setAccount(null);
          setTeacherProfile(null);
          setLoading(false);
          return;
        }
        const userSnap = await getDoc(userDocRef);
        let resolvedAccount: UserAccount;
        if (!userSnap.exists()) {
          const newAdmin: UserAccount = {
            uid: user.uid,
            email,
            displayName: (user.displayName || 'School Administrator').slice(0, 120),
            role: 'admin',
            status: 'active',
            photoUrl: (user.photoURL || '').slice(0, 500),
          };
          await setDoc(userDocRef, {
            ...newAdmin,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          resolvedAccount = newAdmin;
        } else {
          const existing = userSnap.data() as UserAccount;
          if (existing.role !== 'admin' || existing.status !== 'active') {
            await updateDoc(userDocRef, {
              role: 'admin',
              status: 'active',
              updatedAt: serverTimestamp(),
            });
          }
          resolvedAccount = { ...existing, role: 'admin', status: 'active' };
        }
        await ensureSchoolDefaults();
        setAccount(resolvedAccount);
        setTeacherProfile(null);
        await startActiveSession(resolvedAccount);
        setLoading(false);
        return;
      }

      // 2. Existing UserAccount document keyed by UID
      const userSnap = await getDoc(userDocRef);
      if (userSnap.exists()) {
        const existingAccount = userSnap.data() as UserAccount;

        if (existingAccount.role === 'admin') {
          await logSecurityEvent({
            eventType: 'PRIVILEGE_ESCALATION_BLOCKED',
            severity: 'critical',
            actorUid: user.uid,
            actorEmail: email || 'unknown',
            actorName: existingAccount.displayName || 'Unauthorized Account',
            actorRole: 'guest',
            deviceLabel: getDeviceSummary(),
            details: `Blocked non-bootstrapped admin role entry for ${email}`,
          });
          setAccessDeniedReason(
            'Only the single authorized school administrator account can access the Admin Panel.'
          );
          setAccount(null);
          setTeacherProfile(null);
          setLoading(false);
          return;
        }

        if (existingAccount.status === 'pending') {
          const pendingTeacher = await findTeacherForUser(user, existingAccount).catch(() => null);
          setPendingApproval(true);
          setTeacherProfile(pendingTeacher);
          setAccount(null);
          setLoading(false);
          return;
        }

        if (existingAccount.status !== 'active') {
          await logSecurityEvent({
            eventType: 'UNAUTHORIZED_ACCESS_ATTEMPT',
            severity: 'warning',
            actorUid: user.uid,
            actorEmail: email || existingAccount.email,
            actorName: existingAccount.displayName,
            actorRole: 'teacher',
            deviceLabel: getDeviceSummary(),
            details: `Disabled/inactive teacher attempted sign-in (${email})`,
          });
          setAccessDeniedReason(
            'Your teacher account is currently deactivated. Please contact the school administrator.'
          );
          setAccount(null);
          setTeacherProfile(null);
          setLoading(false);
          return;
        }

        const teacherDoc = await findTeacherForUser(user, existingAccount);
        if (!teacherDoc) {
          setMissingTeacherProfile(true);
          setAccessDeniedReason(
            'Your login succeeded, but your teacher profile record is missing in the school database. Please contact the school administrator to restore or link your teacher profile.'
          );
          setAccount(null);
          setTeacherProfile(null);
          setLoading(false);
          return;
        }

        if (teacherDoc.status === 'pending') {
          setPendingApproval(true);
          setTeacherProfile(teacherDoc);
          setAccount(null);
          setLoading(false);
          return;
        }

        if (teacherDoc.status !== 'active') {
          await logSecurityEvent({
            eventType: 'UNAUTHORIZED_ACCESS_ATTEMPT',
            severity: 'warning',
            actorUid: user.uid,
            actorEmail: email || existingAccount.email,
            actorName: existingAccount.displayName,
            actorRole: 'teacher',
            deviceLabel: getDeviceSummary(),
            details: `Inactive teacher profile attempted sign-in (${email})`,
          });
          setAccessDeniedReason(
            'Your teacher profile is inactive or suspended. Please contact the school administrator.'
          );
          setAccount(null);
          setTeacherProfile(null);
          setLoading(false);
          return;
        }

        if (!teacherDoc.uid && user.emailVerified) {
          await updateDoc(doc(db, 'teachers', teacherDoc.id), {
            uid: user.uid,
            updatedAt: serverTimestamp(),
          });
        }

        setAccount(existingAccount);
        setTeacherProfile({ ...teacherDoc, uid: teacherDoc.uid || user.uid });
        await startActiveSession(existingAccount);
        setLoading(false);
        return;
      }

      // 3. No users/{uid} yet: check verified Google Invite OR UID-matched teacher profile
      if (email && user.emailVerified) {
        const inviteQuerySnap = await getDocs(
          query(collection(db, 'teacherInvites'), where('email', '==', email))
        );

        if (!inviteQuerySnap.empty) {
          const inviteData = inviteQuerySnap.docs[0].data();
          const inviteId = inviteData.inviteId as string;
          const inviteStatus = inviteData.status;
          const teacherId = inviteData.teacherId as string;
          const teacherRef = doc(db, 'teachers', teacherId);
          const teacherSnap = await getDoc(teacherRef);

          if (teacherSnap.exists()) {
            const teacherData = teacherSnap.data() as Teacher;
            if (teacherData.status === 'pending') {
              setPendingApproval(true);
              setTeacherProfile(teacherData);
              setAccount(null);
              setLoading(false);
              return;
            }
            if (inviteStatus === 'active' && teacherData.status === 'active') {
              const newTeacherUser: UserAccount = {
                uid: user.uid,
                email,
                displayName: (teacherData.name || user.displayName || 'Teacher').slice(0, 120),
                role: 'teacher',
                status: 'active',
                employeeId: teacherData.employeeId,
                teacherId: teacherData.id,
                inviteId,
                photoUrl: (user.photoURL || '').slice(0, 500),
              };

              await setDoc(userDocRef, {
                ...newTeacherUser,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });

              if (!teacherData.uid) {
                await updateDoc(teacherRef, {
                  uid: user.uid,
                  updatedAt: serverTimestamp(),
                });
              }

              setAccount(newTeacherUser);
              setTeacherProfile({ ...teacherData, uid: user.uid });
              await startActiveSession(newTeacherUser);
              setLoading(false);
              return;
            }
          }

          setAccessDeniedReason(
            'Your teacher invitation is inactive. Please contact the school administrator.'
          );
          setAccount(null);
          setTeacherProfile(null);
          setLoading(false);
          return;
        }
      }

      const uidTeacher = await findTeacherForUser(user).catch(() => null);
      if (uidTeacher && uidTeacher.status === 'pending') {
        setPendingApproval(true);
        setTeacherProfile(uidTeacher);
        setAccount(null);
        setLoading(false);
        return;
      }

      await logSecurityEvent({
        eventType: 'UNAUTHORIZED_ACCESS_ATTEMPT',
        severity: 'warning',
        actorUid: user.uid,
        actorEmail: email || 'unknown',
        actorName: user.displayName || 'Unregistered User',
        actorRole: 'guest',
        deviceLabel: getDeviceSummary(),
        details: `Unregistered account attempted portal sign-in (${email || user.uid})`,
      });

      setAccessDeniedReason(
        `No authorized teacher or administrator account was found for ${email || 'this account'}. Ask your school administrator to approve or register your teacher profile, or register using the Teacher Register tab.`
      );
      setAccount(null);
      setTeacherProfile(null);
      setLoading(false);
    } catch (error) {
      console.error('Auth profile resolution error:', error);
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to load your school profile. Please try again.';
      setAccessDeniedReason(
        message.includes('Missing or insufficient permissions')
          ? 'Your account could not access the school portal permissions yet. Please sign out and retry, or contact the school administrator to verify your account status.'
          : message
      );
      setAccount(null);
      setTeacherProfile(null);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (isRegisteringRef.current) return;
      resolveUserProfile(user);
    });
    return () => unsubscribe();
  }, [resolveUserProfile]);

  // Live session revocation & account disablement enforcement
  useEffect(() => {
    if (!account) return;
    const unsubs: (() => void)[] = [];

    if (account.role === 'teacher') {
      unsubs.push(
        onSnapshot(
          doc(db, 'users', account.uid),
          async (snap) => {
            if (!snap.exists()) {
              clearActiveSessionId();
              await firebaseSignOut(auth).catch(() => {});
              setAccount(null);
              setTeacherProfile(null);
              setActiveSessionId(null);
              setAccessDeniedReason('Your school portal access was removed by the administrator.');
              return;
            }
            const latest = snap.data() as UserAccount;
            if (latest.status !== 'active' || latest.role !== 'teacher') {
              clearActiveSessionId();
              await firebaseSignOut(auth).catch(() => {});
              setAccount(null);
              setTeacherProfile(null);
              setActiveSessionId(null);
              setAccessDeniedReason(
                'Your account was temporarily disabled by the school administrator.'
              );
            }
          },
          () => {
            // Ignore transient listener errors when offline
          }
        )
      );
    }

    if (activeSessionId) {
      unsubs.push(
        onSnapshot(
          doc(db, 'userSessions', activeSessionId),
          async (snap) => {
            if (!snap.exists()) return;
            const sess = snap.data() as UserSession;
            if (sess.status === 'revoked') {
              clearActiveSessionId();
              await firebaseSignOut(auth).catch(() => {});
              setAccount(null);
              setTeacherProfile(null);
              setActiveSessionId(null);
              setSessionWarningSeconds(null);
              setAccessDeniedReason(
                sess.revokeReason ||
                  'Your active session was revoked by the school administrator. Please sign in again.'
              );
            }
          },
          () => {
            // Ignore transient listener errors
          }
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [account, activeSessionId]);

  const keepSessionAlive = useCallback(() => {
    lastActivityRef.current = Date.now();
    setSessionWarningSeconds(null);
    if (activeSessionId && Date.now() - lastTouchWriteRef.current > 60_000) {
      lastTouchWriteRef.current = Date.now();
      void touchUserSession(activeSessionId);
    }
  }, [activeSessionId]);

  // Idle inactivity auto-expiry monitor (30 minutes idle timeout, zero interruptions while active)
  useEffect(() => {
    if (!account) {
      setSessionWarningSeconds(null);
      return;
    }

    const markActive = () => {
      const now = Date.now();
      lastActivityRef.current = now;
      setSessionWarningSeconds(null);
      if (activeSessionId && now - lastTouchWriteRef.current > 120_000) {
        lastTouchWriteRef.current = now;
        void touchUserSession(activeSessionId);
      }
    };

    const events = ['mousedown', 'keydown', 'scroll', 'touchstart'] as const;
    events.forEach((ev) => window.addEventListener(ev, markActive, { passive: true }));

    const interval = setInterval(async () => {
      const idleMs = Date.now() - lastActivityRef.current;
      const remainingMs = SESSION_IDLE_TIMEOUT_MS - idleMs;

      if (remainingMs <= 0) {
        clearInterval(interval);
        const sid = activeSessionId;
        const actor = {
          uid: account.uid,
          email: account.email,
          name: account.displayName,
          role: account.role,
        };
        await endUserSession(sid, 'expired', actor);
        await firebaseSignOut(auth).catch(() => {});
        setAccount(null);
        setTeacherProfile(null);
        setActiveSessionId(null);
        setSessionWarningSeconds(null);
        setAccessDeniedReason(
          'Your session automatically expired after 30 minutes of inactivity for account security. Please sign in again.'
        );
      } else if (remainingMs <= SESSION_WARNING_WINDOW_MS) {
        setSessionWarningSeconds(Math.ceil(remainingMs / 1000));
      } else {
        setSessionWarningSeconds(null);
      }
    }, 10000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, markActive));
      clearInterval(interval);
    };
  }, [account, activeSessionId]);

  const signInWithGoogle = async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await signInWithPopup(auth, provider);
  };

  const signInWithEmail = async (email: string, password: string) => {
    const cred = await signInWithEmailAndPassword(auth, normalizeEmail(email), password);
    await resolveUserProfile(cred.user);
  };

  const registerTeacher = async (input: TeacherRegistrationInput) => {
    const normEmail = normalizeEmail(input.email);
    const cleanName = sanitizeField(input.name, 120);
    const cleanEmpId = sanitizeField(input.employeeId, 40);
    const cleanSubject = sanitizeField(input.subject || '', 100);

    if (!cleanName || !normEmail || !cleanEmpId) {
      throw new Error('Name, email, and employee ID are required.');
    }
    if (input.password.length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }

    isRegisteringRef.current = true;
    try {
      const cred = await createUserWithEmailAndPassword(auth, normEmail, input.password);
      await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
      sendEmailVerification(cred.user).catch(() => {});

      const uid = cred.user.uid;
      const teacherId = generateId('tch');
      const batch = writeBatch(db);

      batch.set(doc(db, 'users', uid), {
        uid,
        email: normEmail,
        displayName: cleanName,
        role: 'teacher',
        status: 'pending',
        employeeId: cleanEmpId,
        teacherId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const teacherPayload: Record<string, unknown> = {
        id: teacherId,
        uid,
        name: cleanName,
        email: normEmail,
        employeeId: cleanEmpId,
        assignedClassIds: [],
        assignedSectionIds: [],
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanSubject) {
        teacherPayload.subject = cleanSubject;
      }
      batch.set(doc(db, 'teachers', teacherId), teacherPayload);

      const dirPayload: Record<string, unknown> = {
        id: teacherId,
        uid,
        name: cleanName,
        employeeId: cleanEmpId,
        status: 'pending',
        updatedAt: serverTimestamp(),
      };
      if (cleanSubject) {
        dirPayload.subject = cleanSubject;
      }
      batch.set(doc(db, 'teacherDirectory', teacherId), dirPayload);

      await batch.commit();
      isRegisteringRef.current = false;
      await resolveUserProfile(cred.user);
    } catch (err) {
      isRegisteringRef.current = false;
      throw err;
    }
  };

  const registerTeacherWithGoogle = async (input: GoogleTeacherRegistrationInput) => {
    const cleanEmpId = sanitizeField(input.employeeId, 40);
    const cleanSubject = sanitizeField(input.subject || '', 100);
    if (!cleanEmpId) {
      throw new Error('Employee ID is required for teacher registration.');
    }

    isRegisteringRef.current = true;
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider);
      const user = cred.user;
      const normEmail = user.email ? normalizeEmail(user.email) : '';

      if (!normEmail) {
        isRegisteringRef.current = false;
        throw new Error('Google account did not return an email address.');
      }

      if (normEmail === normalizeEmail(BOOTSTRAP_ADMIN_EMAIL)) {
        isRegisteringRef.current = false;
        await resolveUserProfile(user);
        return;
      }

      const existingUserSnap = await getDoc(doc(db, 'users', user.uid));
      if (existingUserSnap.exists()) {
        isRegisteringRef.current = false;
        await resolveUserProfile(user);
        return;
      }

      if (user.emailVerified) {
        const inviteSnap = await getDocs(
          query(collection(db, 'teacherInvites'), where('email', '==', normEmail))
        );
        if (!inviteSnap.empty) {
          isRegisteringRef.current = false;
          await resolveUserProfile(user);
          return;
        }
      }

      const existingTeacher = await findTeacherForUser(user).catch(() => null);
      if (existingTeacher) {
        isRegisteringRef.current = false;
        await resolveUserProfile(user);
        return;
      }

      const cleanName = sanitizeField(
        input.name?.trim() || user.displayName || 'Teacher',
        120
      );
      const teacherId = generateId('tch');
      const batch = writeBatch(db);

      const userPayload: Record<string, unknown> = {
        uid: user.uid,
        email: normEmail,
        displayName: cleanName,
        role: 'teacher',
        status: 'pending',
        employeeId: cleanEmpId,
        teacherId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (user.photoURL) {
        userPayload.photoUrl = user.photoURL.slice(0, 500);
      }
      batch.set(doc(db, 'users', user.uid), userPayload);

      const teacherPayload: Record<string, unknown> = {
        id: teacherId,
        uid: user.uid,
        name: cleanName,
        email: normEmail,
        employeeId: cleanEmpId,
        assignedClassIds: [],
        assignedSectionIds: [],
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (cleanSubject) {
        teacherPayload.subject = cleanSubject;
      }
      if (user.photoURL) {
        teacherPayload.photoUrl = user.photoURL.slice(0, 500);
      }
      batch.set(doc(db, 'teachers', teacherId), teacherPayload);

      const dirPayload: Record<string, unknown> = {
        id: teacherId,
        uid: user.uid,
        name: cleanName,
        employeeId: cleanEmpId,
        status: 'pending',
        updatedAt: serverTimestamp(),
      };
      if (cleanSubject) {
        dirPayload.subject = cleanSubject;
      }
      batch.set(doc(db, 'teacherDirectory', teacherId), dirPayload);

      await batch.commit();
      isRegisteringRef.current = false;
      await resolveUserProfile(user);
    } catch (err) {
      isRegisteringRef.current = false;
      throw err;
    }
  };

  const requestPasswordReset = async (email: string) => {
    await sendPasswordResetEmail(auth, normalizeEmail(email));
  };

  const resendVerificationEmail = async () => {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const refreshAuthState = async () => {
    if (auth.currentUser) {
      setLoading(true);
      await auth.currentUser.reload();
      await resolveUserProfile(auth.currentUser);
    }
  };

  const signOut = async () => {
    if (account) {
      await logSecurityEvent({
        eventType: 'SIGN_OUT',
        severity: 'info',
        actorUid: account.uid,
        actorEmail: account.email,
        actorName: account.displayName,
        actorRole: account.role,
        targetId: activeSessionId || undefined,
        details: `${account.displayName} signed out securely.`,
      });
      if (activeSessionId) {
        await updateDoc(doc(db, 'userSessions', activeSessionId), {
          status: 'expired',
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    }
    clearActiveSessionId();
    await firebaseSignOut(auth);
    setAccount(null);
    setTeacherProfile(null);
    setActiveSessionId(null);
    setSessionWarningSeconds(null);
    setAccessDeniedReason(null);
    setNeedsVerification(false);
    setPendingApproval(false);
    setMissingTeacherProfile(false);
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        account,
        teacherProfile,
        activeSessionId,
        sessionWarningSeconds,
        loading,
        isOffline,
        needsVerification,
        pendingApproval,
        missingTeacherProfile,
        accessDeniedReason,
        keepSessionAlive,
        signInWithGoogle,
        signInWithEmail,
        registerTeacher,
        registerTeacherWithGoogle,
        requestPasswordReset,
        resendVerificationEmail,
        refreshAuthState,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
