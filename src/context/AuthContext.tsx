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
import { Teacher, UserAccount } from '../types';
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
  loading: boolean;
  isOffline: boolean;
  needsVerification: boolean;
  pendingApproval: boolean;
  missingTeacherProfile: boolean;
  accessDeniedReason: string | null;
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
  const [loading, setLoading] = useState(true);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [pendingApproval, setPendingApproval] = useState(false);
  const [missingTeacherProfile, setMissingTeacherProfile] = useState(false);
  const [accessDeniedReason, setAccessDeniedReason] = useState<string | null>(null);

  const isRegisteringRef = useRef(false);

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
    // 1. Direct UID lookup (works for both Email/Password and Google Auth)
    const byUidSnap = await getDocs(
      query(collection(db, 'teachers'), where('uid', '==', user.uid))
    );
    if (!byUidSnap.empty) {
      return byUidSnap.docs[0].data() as Teacher;
    }

    // 2. Direct teacherId reference on UserAccount
    if (existingAccount?.teacherId) {
      const byIdSnap = await getDoc(doc(db, 'teachers', existingAccount.teacherId));
      if (byIdSnap.exists()) {
        return byIdSnap.data() as Teacher;
      }
    }

    // 3. Verified email lookup (for Admin pre-created Google invites)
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

  const resolveUserProfile = useCallback(async (user: User | null) => {
    setAccessDeniedReason(null);
    setNeedsVerification(false);
    setPendingApproval(false);
    setMissingTeacherProfile(false);

    if (!user) {
      setFirebaseUser(null);
      setAccount(null);
      setTeacherProfile(null);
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
        setLoading(false);
        return;
      }

      // 2. Existing UserAccount document keyed by UID
      const userSnap = await getDoc(userDocRef);
      if (userSnap.exists()) {
        const existingAccount = userSnap.data() as UserAccount;

        if (existingAccount.role === 'admin') {
          setAccessDeniedReason(
            'Only the single authorized school administrator account can access the Admin Panel.'
          );
          setAccount(null);
          setTeacherProfile(null);
          setLoading(false);
          return;
        }

        // Teacher account flow
        if (existingAccount.status === 'pending') {
          const pendingTeacher = await findTeacherForUser(user, existingAccount).catch(() => null);
          setPendingApproval(true);
          setTeacherProfile(pendingTeacher);
          setAccount(null);
          setLoading(false);
          return;
        }

        if (existingAccount.status !== 'active') {
          setAccessDeniedReason(
            'Your teacher account is currently deactivated. Please contact the school administrator.'
          );
          setAccount(null);
          setTeacherProfile(null);
          setLoading(false);
          return;
        }

        // Active teacher account -> must have a valid teacher profile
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
          setAccessDeniedReason(
            'Your teacher profile is inactive or suspended. Please contact the school administrator.'
          );
          setAccount(null);
          setTeacherProfile(null);
          setLoading(false);
          return;
        }

        // Link UID once if missing (only allowed when email is verified; avoids duplicate creation)
        if (!teacherDoc.uid && user.emailVerified) {
          await updateDoc(doc(db, 'teachers', teacherDoc.id), {
            uid: user.uid,
            updatedAt: serverTimestamp(),
          });
        }

        setAccount(existingAccount);
        setTeacherProfile({ ...teacherDoc, uid: teacherDoc.uid || user.uid });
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

      // Fallback check by UID on teachers collection
      const uidTeacher = await findTeacherForUser(user).catch(() => null);
      if (uidTeacher && uidTeacher.status === 'pending') {
        setPendingApproval(true);
        setTeacherProfile(uidTeacher);
        setAccount(null);
        setLoading(false);
        return;
      }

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

      // If sole Admin or already registered/invited user signs in here, route cleanly without duplicating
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
    await firebaseSignOut(auth);
    setAccount(null);
    setTeacherProfile(null);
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
        loading,
        isOffline,
        needsVerification,
        pendingApproval,
        missingTeacherProfile,
        accessDeniedReason,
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
