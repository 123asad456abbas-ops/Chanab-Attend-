import { initializeApp, getApps, deleteApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  type Auth,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  type Firestore,
} from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import { initializeAppCheck, ReCaptchaV3Provider, type AppCheck } from 'firebase/app-check';
import appletConfig from '../../firebase-applet-config.json';

export const BOOTSTRAP_ADMIN_EMAIL = '123asad456abbas@gmail.com';

const resolvedConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || appletConfig.apiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || appletConfig.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || appletConfig.projectId,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || appletConfig.storageBucket,
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || appletConfig.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || appletConfig.appId,
  firestoreDatabaseId:
    import.meta.env.VITE_FIREBASE_DATABASE_ID || appletConfig.firestoreDatabaseId,
};

export const isFirebaseConfigured = Boolean(
  resolvedConfig.apiKey &&
    resolvedConfig.projectId &&
    resolvedConfig.projectId !== 'remixed-project-id'
);

export const app: FirebaseApp = getApps().length
  ? getApps()[0]
  : initializeApp(resolvedConfig);

export const db: Firestore = resolvedConfig.firestoreDatabaseId
  ? getFirestore(app, resolvedConfig.firestoreDatabaseId)
  : getFirestore(app);

export const auth: Auth = getAuth(app);
export const storage: FirebaseStorage = getStorage(app);

const appCheckSiteKey = import.meta.env.VITE_FIREBASE_APP_CHECK_SITE_KEY?.trim() || '';
export let appCheckInstance: AppCheck | null = null;
export const isAppCheckEnabled = Boolean(appCheckSiteKey);

if (typeof window !== 'undefined' && appCheckSiteKey && isFirebaseConfigured) {
  try {
    appCheckInstance = initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(appCheckSiteKey),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (err) {
    console.warn('App Check initialization skipped:', err);
  }
}

export const firebaseProjectInfo = {
  projectId: resolvedConfig.projectId,
  databaseId: resolvedConfig.firestoreDatabaseId || '(default)',
  authDomain: resolvedConfig.authDomain,
  appCheckEnabled: isAppCheckEnabled,
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<{ ok: boolean; offline: boolean; message?: string }> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { ok: true, offline: false };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('offline')) {
      console.error('Please check your Firebase configuration. Client appears offline.');
      return { ok: false, offline: true, message: msg };
    }
    return { ok: true, offline: false, message: msg };
  }
}

export interface ProvisionTeacherAuthResult {
  uid?: string;
  created: boolean;
  alreadyExists: boolean;
  emailPasswordDisabled: boolean;
  verificationSent: boolean;
  resetEmailSent: boolean;
  warning?: string;
}

/**
 * Safely sends a Firebase password setup / reset email so teachers receive an
 * automated sign-in link in their inbox without throwing uncaught Firebase errors.
 */
export async function sendTeacherSignInResetEmail(email: string): Promise<{
  ok: boolean;
  emailPasswordDisabled?: boolean;
  message: string;
}> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) {
    return { ok: false, message: 'Teacher email address is required.' };
  }
  try {
    await sendPasswordResetEmail(auth, cleanEmail);
    return {
      ok: true,
      message: `Firebase password setup & sign-in email sent to ${cleanEmail}.`,
    };
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    const msg = error instanceof Error ? error.message : String(error);

    if (code === 'auth/operation-not-allowed' || msg.includes('auth/operation-not-allowed')) {
      return {
        ok: false,
        emailPasswordDisabled: true,
        message:
          'Email/Password sign-in is disabled in Firebase Console. Teachers can still sign in with Google, or you can send the complete details via Gmail/Email below.',
      };
    }
    if (code === 'auth/user-not-found' || msg.includes('auth/user-not-found')) {
      return {
        ok: false,
        message:
          'No password-based Auth account exists for this teacher yet (they may be set up for Google Sign-In). Send their portal details via Gmail or Email below.',
      };
    }
    if (code === 'auth/too-many-requests' || msg.includes('auth/too-many-requests')) {
      return {
        ok: false,
        message:
          'Firebase email rate limit reached temporarily. Please wait a minute or send the sign-in info via Gmail below.',
      };
    }
    if (code === 'auth/invalid-email' || msg.includes('auth/invalid-email')) {
      return {
        ok: false,
        message: 'The email address format is invalid.',
      };
    }
    return {
      ok: false,
      message: msg || 'Could not send Firebase password setup email.',
    };
  }
}

/**
 * Creates a Firebase Authentication user for a newly added teacher using an
 * isolated secondary FirebaseApp instance so the Admin remains signed in.
 * Gracefully handles configuration limits (like disabled Email/Password auth
 * or existing accounts) without breaking Firestore profile creation.
 */
export async function provisionTeacherAuthAccount(
  email: string,
  password: string,
  displayName: string,
  options?: { sendResetEmail?: boolean }
): Promise<ProvisionTeacherAuthResult> {
  const cleanEmail = email.trim().toLowerCase();
  const secondaryAppName = `TeacherProvisioner_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 6)}`;
  const secondaryApp = initializeApp(resolvedConfig, secondaryAppName);

  try {
    const secondaryAuth = getAuth(secondaryApp);
    const cred = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, password);
    await updateProfile(cred.user, { displayName: displayName.trim() }).catch(() => {});

    let verificationSent = false;
    let resetEmailSent = false;
    let warning: string | undefined;

    if (options?.sendResetEmail !== false) {
      try {
        await sendPasswordResetEmail(secondaryAuth, cleanEmail);
        resetEmailSent = true;
      } catch (resetErr) {
        const msg = resetErr instanceof Error ? resetErr.message : '';
        warning = msg.includes('too-many-requests')
          ? 'Auth account created, but Firebase email rate limit paused the automatic reset email.'
          : 'Auth account created; you can share credentials directly below.';
      }
    } else {
      try {
        await sendEmailVerification(cred.user);
        verificationSent = true;
      } catch {
        verificationSent = false;
      }
    }

    const uid = cred.user.uid;
    await signOut(secondaryAuth).catch(() => {});

    return {
      uid,
      created: true,
      alreadyExists: false,
      emailPasswordDisabled: false,
      verificationSent,
      resetEmailSent,
      warning,
    };
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';
    const msg = error instanceof Error ? error.message : String(error);

    if (code === 'auth/operation-not-allowed' || msg.includes('auth/operation-not-allowed')) {
      return {
        created: false,
        alreadyExists: false,
        emailPasswordDisabled: true,
        verificationSent: false,
        resetEmailSent: false,
        warning:
          'Email/Password sign-in is disabled in Firebase Console -> Authentication -> Sign-in method. Teacher invite saved for Google Sign-In.',
      };
    }

    if (code === 'auth/email-already-in-use' || msg.includes('auth/email-already-in-use')) {
      let resetEmailSent = false;
      if (options?.sendResetEmail !== false) {
        const res = await sendTeacherSignInResetEmail(cleanEmail);
        resetEmailSent = res.ok;
      }
      return {
        created: false,
        alreadyExists: true,
        emailPasswordDisabled: false,
        verificationSent: false,
        resetEmailSent,
        warning:
          'An Auth account already existed for this email; teacher profile and invite were linked.',
      };
    }

    if (code === 'auth/invalid-email' || msg.includes('auth/invalid-email')) {
      throw new Error('Please enter a valid teacher email address.');
    }
    if (code === 'auth/weak-password' || msg.includes('auth/weak-password')) {
      throw new Error('Initial password must be at least 6 characters.');
    }
    throw error;
  } finally {
    await deleteApp(secondaryApp).catch(() => {});
  }
}
