import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  User,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { firebaseProjectInfo, isFirebaseConfigured } from '../lib/firebase';
import {
  clearFailedLoginAttempts,
  getLoginRateLimitStatus,
  recordFailedLoginAttempt,
} from '../lib/securityService';
import { cn } from '../lib/utils';
import { PWAInstallButton } from './shared/PWAInstallButton';
import { StatusNotice } from './shared/UiPrimitives';

const CREST_SRC = '/src/assets/images/chenab_school_crest_1796062328065.jpg';
const CAMPUS_SRC = '/src/assets/images/chenab_campus_architecture_1796062328731.jpg';

export function LoginScreen() {
  const {
    firebaseUser,
    teacherProfile,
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
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [regName, setRegName] = useState('');
  const [regEmployeeId, setRegEmployeeId] = useState('');
  const [regSubject, setRegSubject] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [unauthorizedHost, setUnauthorizedHost] = useState<string | null>(null);
  const [emailProviderDisabled, setEmailProviderDisabled] = useState(false);
  const [copiedHost, setCopiedHost] = useState(false);
  const [lockoutSeconds, setLockoutSeconds] = useState<number>(
    () => getLoginRateLimitStatus().remainingSeconds
  );
  const [showSetupHelp, setShowSetupHelp] = useState(!isFirebaseConfigured);
  const [crestFailed, setCrestFailed] = useState(false);
  const [campusFailed, setCampusFailed] = useState(false);

  React.useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = setInterval(() => {
      const st = getLoginRateLimitStatus();
      setLockoutSeconds(st.remainingSeconds);
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutSeconds]);

  const handleCopyHost = async (host: string) => {
    try {
      await navigator.clipboard.writeText(host);
      setCopiedHost(true);
      setTimeout(() => setCopiedHost(false), 2000);
    } catch {
      // Clipboard blocked in restricted context; user can copy from displayed badge
    }
  };

  const handleGoogleAuthError = (err: unknown) => {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    const msg = err instanceof Error ? err.message : 'Unable to sign in with Google.';

    if (code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain')) {
      const host =
        typeof window !== 'undefined' ? window.location.hostname : 'your-deployed-domain';
      setUnauthorizedHost(host);
      setErrorMsg(
        `Domain "${host}" is not authorized in Firebase Authentication yet. Add this domain to Firebase Console -> Authentication -> Settings -> Authorized domains.`
      );
    } else if (
      code === 'auth/popup-closed-by-user' ||
      msg.includes('popup-closed-by-user') ||
      code === 'auth/cancelled-popup-request'
    ) {
      setErrorMsg('Sign-in window was closed before completing login.');
    } else if (code === 'auth/popup-blocked' || msg.includes('auth/popup-blocked')) {
      setErrorMsg('Pop-up was blocked by your browser. Please allow pop-ups for this site and try again.');
    } else {
      setErrorMsg(msg);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setUnauthorizedHost(null);
    setEmailProviderDisabled(false);
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      handleGoogleAuthError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleTeacherRegister = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setUnauthorizedHost(null);
    setEmailProviderDisabled(false);

    if (!regName.trim() || !regEmployeeId.trim()) {
      setErrorMsg(
        'Please enter your Full Name and Employee ID above, then click Register with Google Account.'
      );
      return;
    }

    setSubmitting(true);
    try {
      await registerTeacherWithGoogle({
        name: regName.trim(),
        employeeId: regEmployeeId.trim(),
        subject: regSubject.trim(),
      });
    } catch (err) {
      handleGoogleAuthError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setUnauthorizedHost(null);
    setEmailProviderDisabled(false);

    if (!email.trim()) {
      setErrorMsg('Please enter your school email address.');
      return;
    }

    if (mode === 'login') {
      const rl = getLoginRateLimitStatus();
      if (rl.blocked) {
        setLockoutSeconds(rl.remainingSeconds);
        setErrorMsg(
          `Too many failed sign-in attempts. For account security, please wait ${rl.remainingSeconds}s before trying again.`
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'reset') {
        await requestPasswordReset(email);
        setInfoMsg(`Password reset link sent to ${email.trim().toLowerCase()}. Check your inbox.`);
        setMode('login');
      } else if (mode === 'register') {
        if (!regName.trim() || !regEmployeeId.trim()) {
          setErrorMsg('Full name and Employee ID are required for teacher registration.');
          setSubmitting(false);
          return;
        }
        if (password.length < 6) {
          setErrorMsg('Password must be at least 6 characters long.');
          setSubmitting(false);
          return;
        }
        if (password !== regConfirmPassword) {
          setErrorMsg('Passwords do not match.');
          setSubmitting(false);
          return;
        }
        await registerTeacher({
          name: regName,
          email,
          employeeId: regEmployeeId,
          subject: regSubject,
          password,
        });
      } else {
        if (!password) {
          setErrorMsg('Please enter your password.');
          setSubmitting(false);
          return;
        }
        await signInWithEmail(email, password);
        clearFailedLoginAttempts();
        setLockoutSeconds(0);
      }
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      if (code === 'auth/operation-not-allowed' || msg.includes('auth/operation-not-allowed')) {
        setEmailProviderDisabled(true);
        setErrorMsg(
          'Email/Password sign-in is disabled in Firebase Console. Use "Google Account" below immediately, or enable Email/Password in Firebase Console.'
        );
      } else if (code === 'auth/too-many-requests' || msg.includes('auth/too-many-requests')) {
        const res = recordFailedLoginAttempt();
        setLockoutSeconds(Math.max(res.remainingSeconds, 60));
        setErrorMsg(
          'Too many unsuccessful attempts. Sign-in is temporarily paused to protect your account.'
        );
      } else if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found' ||
        msg.includes('auth/invalid-credential') ||
        msg.includes('auth/wrong-password') ||
        msg.includes('auth/user-not-found')
      ) {
        const res = recordFailedLoginAttempt();
        if (res.blocked) {
          setLockoutSeconds(res.remainingSeconds);
          setErrorMsg(
            `Invalid credentials. Sign-in temporarily locked for ${res.remainingSeconds}s after multiple failed attempts.`
          );
        } else {
          setErrorMsg(
            `Invalid email or password (${Math.max(0, 5 - res.attempts)} attempt(s) remaining before temporary cooldown).`
          );
        }
      } else if (code === 'auth/email-already-in-use' || msg.includes('auth/email-already-in-use')) {
        setErrorMsg('An account with this email already exists. Please switch to Staff Sign In.');
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      await resendVerificationEmail();
      setInfoMsg('Verification email sent. Open the link in your inbox, then click Refresh Status.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send verification email.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefreshStatus = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      await refreshAuthState();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not refresh status.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#F4F9FF] via-[#EDF5FF] to-[#E5F0FF] flex flex-col lg:flex-row">
      {/* Left Institutional Panel (Desktop) */}
      <div className="hidden lg:flex lg:w-[46%] xl:w-[48%] relative bg-[#0B1F3A] text-white flex-col justify-between overflow-hidden">
        {!campusFailed && (
          <img
            src={CAMPUS_SRC}
            alt="Chenab Attend school campus courtyard"
            referrerPolicy="no-referrer"
            onError={() => setCampusFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-35"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B1F3A] via-[#0B1F3A]/85 to-[#0B1F3A]/75" />

        <div className="relative z-10 p-10 xl:p-12 flex items-center gap-4">
          {!crestFailed ? (
            <img
              src={CREST_SRC}
              alt="Chenab Attend crest"
              referrerPolicy="no-referrer"
              onError={() => setCrestFailed(true)}
              className="w-12 h-12 rounded-xl object-cover bg-white p-1 shrink-0"
            />
          ) : (
            <div className="w-12 h-12 rounded-xl bg-white text-[#0B1F3A] flex items-center justify-center font-bold text-lg">
              CA
            </div>
          )}
          <div>
            <div className="text-xl font-bold tracking-tight">Chenab Attend</div>
            <div className="text-xs text-slate-300">School Attendance Management Portal</div>
          </div>
        </div>

        <div className="relative z-10 p-10 xl:p-12 max-w-xl">
          <h1 className="text-3xl xl:text-4xl font-bold tracking-tight leading-tight text-balance mb-4">
            Cloud-Based Digital Attendance for Modern Schools
          </h1>
          <p className="text-sm xl:text-base text-slate-200 leading-relaxed mb-8">
            Replace paper registers with real-time class rosters, dynamic custom sections, announcements, teacher collaboration, and verified monthly attendance reports across desktop, tablet, and mobile browsers.
          </p>

          <div className="grid grid-cols-3 gap-6 pt-6 border-t border-white/15">
            <div>
              <div className="text-lg font-semibold tabular-nums">Dynamic</div>
              <div className="text-xs text-slate-300 mt-0.5">Classes &amp; Custom Sections</div>
            </div>
            <div>
              <div className="text-lg font-semibold tabular-nums">Live Clock</div>
              <div className="text-xs text-slate-300 mt-0.5">Period Timetable Sync</div>
            </div>
            <div>
              <div className="text-lg font-semibold tabular-nums">PDF &amp; CSV</div>
              <div className="text-xs text-slate-300 mt-0.5">Verified Monthly Audits</div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Panel */}
      <div className="flex-1 flex flex-col justify-center px-5 py-8 sm:px-10 lg:px-14 xl:px-20 bg-gradient-to-b from-[#F4F9FF] via-[#EDF5FF] to-[#E5F0FF]">
        <div className="w-full max-w-md mx-auto">
          {/* Mobile/Tablet Brand Lockup */}
          <div className="flex lg:hidden items-center gap-3 mb-7">
            {!crestFailed ? (
              <img
                src={CREST_SRC}
                alt="Chenab Attend crest"
                referrerPolicy="no-referrer"
                onError={() => setCrestFailed(true)}
                className="w-11 h-11 rounded-xl object-cover border border-[#D6E8FF] bg-white p-0.5 shrink-0 shadow-xs"
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-[#0369A1] text-white flex items-center justify-center font-bold shadow-xs">
                CA
              </div>
            )}
            <div>
              <div className="text-xl font-bold font-display text-[#0F172A]">Chenab Attend</div>
              <div className="text-xs text-[#64748B]">School Attendance Management</div>
            </div>
          </div>

          <div className="bg-white border border-[#D6E8FF] rounded-[22px] shadow-card-blue p-6 sm:p-8">
            {pendingApproval && firebaseUser ? (
              <div className="space-y-4">
                <div className="w-11 h-11 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                  <Clock className="w-5 h-5" />
                </div>
                <h2 className="text-xl font-bold text-slate-900">Pending Admin Approval</h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Your teacher registration has been saved and is awaiting approval from your school administrator.
                </p>
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 space-y-1.5">
                  <div>
                    <span className="text-slate-500">Name:</span>{' '}
                    <span className="font-semibold text-slate-900">
                      {teacherProfile?.name || firebaseUser.displayName || 'Teacher'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Email:</span>{' '}
                    <span className="font-semibold text-slate-900">{firebaseUser.email}</span>
                  </div>
                  {teacherProfile?.employeeId && (
                    <div>
                      <span className="text-slate-500">Employee ID:</span>{' '}
                      <span className="font-mono font-semibold text-slate-900">
                        {teacherProfile.employeeId}
                      </span>
                    </div>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  Once the administrator approves your account and assigns your class sections, click Check Approval Status below to enter your Teacher Dashboard.
                </p>
                {errorMsg && <StatusNotice type="error" message={errorMsg} />}
                <div className="flex flex-col gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleRefreshStatus}
                    disabled={submitting}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0B1F3A] text-white text-sm font-medium rounded-lg hover:bg-[#132E53] transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    <RefreshCw className={cn('w-4 h-4', submitting && 'animate-spin')} />
                    <span>{submitting ? 'Checking Status...' : 'Check Approval Status'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={signOut}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2 text-sm text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Sign out and use another account</span>
                  </button>
                </div>
              </div>
            ) : needsVerification && firebaseUser ? (
              <div className="space-y-4">
                <div className="w-11 h-11 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                  <Mail className="w-5 h-5" />
                </div>
                <h2 className="text-xl font-bold text-slate-900">Verify Administrator Email</h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  You are signed in as <span className="font-semibold text-slate-900">{firebaseUser.email}</span>, which requires email verification for administrator access.
                </p>
                {errorMsg && <StatusNotice type="error" message={errorMsg} />}
                {infoMsg && <StatusNotice type="success" message={infoMsg} />}
                <div className="flex flex-col gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={handleRefreshStatus}
                    disabled={submitting}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0B1F3A] text-white text-sm font-medium rounded-lg hover:bg-[#132E53] transition-colors disabled:opacity-60"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Check Verification Status</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResendVerification}
                    disabled={submitting}
                    className="w-full px-4 py-2.5 bg-white border border-slate-300 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors"
                  >
                    Resend Verification Email
                  </button>
                  <button
                    type="button"
                    onClick={signOut}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2 text-sm text-slate-500 hover:text-slate-800"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Sign out and use a different account</span>
                  </button>
                </div>
              </div>
            ) : accessDeniedReason && firebaseUser ? (
              <div className="space-y-4">
                <div className="w-11 h-11 rounded-lg bg-red-50 text-red-700 flex items-center justify-center">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <h2 className="text-xl font-bold text-slate-900">
                  {missingTeacherProfile ? 'Teacher Profile Missing' : 'Account Not Authorized'}
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">{accessDeniedReason}</p>
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
                  Signed in as <span className="font-semibold text-slate-900">{firebaseUser.email}</span>.
                </div>
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={handleRefreshStatus}
                    disabled={submitting}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-slate-300 text-slate-800 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <RefreshCw className={cn('w-4 h-4', submitting && 'animate-spin')} />
                    <span>Retry Loading Dashboard</span>
                  </button>
                  <button
                    type="button"
                    onClick={signOut}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0B1F3A] text-white text-sm font-medium rounded-lg hover:bg-[#132E53] transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Segmented Toggle: Sign In vs Teacher Register */}
                {mode !== 'reset' && (
                  <div className="grid grid-cols-2 gap-1 p-1 bg-[#EFF6FF] border border-[#D6E8FF] rounded-xl mb-6">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        setErrorMsg(null);
                        setInfoMsg(null);
                        setUnauthorizedHost(null);
                        setEmailProviderDisabled(false);
                      }}
                      className={cn(
                        'py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer',
                        mode === 'login'
                          ? 'bg-white text-[#0369A1] shadow-xs'
                          : 'text-[#64748B] hover:text-[#0F172A]'
                      )}
                    >
                      Staff Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('register');
                        setErrorMsg(null);
                        setInfoMsg(null);
                        setUnauthorizedHost(null);
                        setEmailProviderDisabled(false);
                      }}
                      className={cn(
                        'py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer',
                        mode === 'register'
                          ? 'bg-white text-[#0369A1] shadow-xs'
                          : 'text-[#64748B] hover:text-[#0F172A]'
                      )}
                    >
                      Teacher Register
                    </button>
                  </div>
                )}

                <div className="mb-5">
                  <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
                    {mode === 'login'
                      ? 'Staff Portal Sign In'
                      : mode === 'register'
                      ? 'Teacher Registration'
                      : 'Reset Password'}
                  </h2>
                  <p className="text-sm text-slate-500 mt-1">
                    {mode === 'login'
                      ? 'Sign in to access the Admin or Teacher Dashboard.'
                      : mode === 'register'
                      ? 'Register your teacher profile for administrator approval.'
                      : 'Enter your registered email to receive a reset link.'}
                  </p>
                </div>

                {errorMsg && (
                  <div className="mb-4 space-y-2.5">
                    <StatusNotice
                      type="error"
                      message={errorMsg}
                      onDismiss={() => {
                        setErrorMsg(null);
                        setUnauthorizedHost(null);
                        setEmailProviderDisabled(false);
                      }}
                    />
                    {emailProviderDisabled && (
                      <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-950 space-y-2.5">
                        <div className="font-semibold">
                          2 ways to fix this right now:
                        </div>
                        <ul className="list-disc list-inside space-y-1 text-amber-900">
                          <li>
                            <span className="font-semibold">Fastest (Recommended):</span>{' '}
                            {mode === 'register'
                              ? 'Enter your Full Name & Employee ID below and click "Register with Google Account".'
                              : 'Click "Continue with Google Account" above to sign in immediately.'}
                          </li>
                          <li>
                            <span className="font-semibold">Enable Password Login:</span> Open Firebase Console → <span className="font-semibold">Authentication → Sign-in method → Email/Password → Enable → Save</span>.
                          </li>
                        </ul>
                        <div className="flex flex-wrap gap-2">
                          <a
                            href={`https://console.firebase.google.com/project/${firebaseProjectInfo.projectId}/authentication/providers`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0B1F3A] text-white text-xs font-semibold rounded-md hover:bg-[#132E53]"
                          >
                            <span>Enable Email/Password in Firebase</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>
                    )}
                    {unauthorizedHost && (
                      <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-950 space-y-2.5">
                        <div className="font-semibold">
                          How to enable Google Sign-In on this Vercel / live domain:
                        </div>
                        <div className="flex items-center justify-between gap-2 bg-white border border-amber-200 rounded-md px-2.5 py-1.5">
                          <span className="font-mono font-semibold text-slate-900 truncate">
                            {unauthorizedHost}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyHost(unauthorizedHost)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded shrink-0 cursor-pointer"
                          >
                            {copiedHost ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600" />
                                <span className="text-emerald-700">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy Domain</span>
                              </>
                            )}
                          </button>
                        </div>
                        <ol className="list-decimal list-inside space-y-1 text-amber-900">
                          <li>Open Firebase Authentication Settings below.</li>
                          <li>Go to <span className="font-semibold">Authorized domains</span> → <span className="font-semibold">Add domain</span>.</li>
                          <li>Paste <span className="font-mono font-semibold">{unauthorizedHost}</span> and save, then refresh this page.</li>
                        </ol>
                        <a
                          href={`https://console.firebase.google.com/project/${firebaseProjectInfo.projectId}/authentication/settings`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0B1F3A] text-white text-xs font-semibold rounded-md hover:bg-[#132E53]"
                        >
                          <span>Open Firebase Authorized Domains</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    )}
                  </div>
                )}

                {infoMsg && (
                  <div className="mb-4">
                    <StatusNotice
                      type="success"
                      message={infoMsg}
                      onDismiss={() => setInfoMsg(null)}
                    />
                  </div>
                )}

                {mode === 'login' && (
                  <>
                    <button
                      type="button"
                      onClick={handleGoogleSignIn}
                      disabled={submitting || !isFirebaseConfigured}
                      className="w-full flex items-center justify-center gap-3 px-4 py-2.5 bg-[#0B1F3A] text-white text-sm font-semibold rounded-lg hover:bg-[#132E53] transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>Continue with Google Account</span>
                    </button>

                    <div className="relative my-5">
                      <div className="absolute inset-0 flex items-center">
                        <div className="w-full border-t border-slate-200" />
                      </div>
                      <div className="relative flex justify-center text-xs">
                        <span className="bg-white px-3 text-slate-400">
                          or sign in with email &amp; password
                        </span>
                      </div>
                    </div>
                  </>
                )}

                <form onSubmit={handleAuthSubmit} className="space-y-3.5">
                  {mode === 'register' && (
                    <>
                      <div>
                        <label htmlFor="reg-name" className="block text-xs font-medium text-slate-700 mb-1">
                          Full Name *
                        </label>
                        <div className="relative">
                          <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            id="reg-name"
                            type="text"
                            required
                            value={regName}
                            onChange={(e) => setRegName(e.target.value)}
                            placeholder="e.g. Muhammad Tariq"
                            className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]/20 focus:border-[#0B1F3A]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="reg-emp" className="block text-xs font-medium text-slate-700 mb-1">
                            Employee ID *
                          </label>
                          <div className="relative">
                            <BadgeCheck className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                              id="reg-emp"
                              type="text"
                              required
                              value={regEmployeeId}
                              onChange={(e) => setRegEmployeeId(e.target.value)}
                              placeholder="EMP-105"
                              className="w-full pl-9 pr-3 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]/20 focus:border-[#0B1F3A]"
                            />
                          </div>
                        </div>

                        <div>
                          <label htmlFor="reg-subject" className="block text-xs font-medium text-slate-700 mb-1">
                            Subject (Optional)
                          </label>
                          <div className="relative">
                            <BookOpen className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                              id="reg-subject"
                              type="text"
                              value={regSubject}
                              onChange={(e) => setRegSubject(e.target.value)}
                              placeholder="Computer Science"
                              className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]/20 focus:border-[#0B1F3A]"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="pt-1">
                        <button
                          type="button"
                          onClick={handleGoogleTeacherRegister}
                          disabled={submitting || !isFirebaseConfigured}
                          className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 bg-emerald-700 text-white text-sm font-semibold rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-60 cursor-pointer"
                        >
                          <ShieldCheck className="w-4 h-4" />
                          <span>Register with Google Account (Instant)</span>
                        </button>
                      </div>

                      <div className="relative my-2">
                        <div className="absolute inset-0 flex items-center">
                          <div className="w-full border-t border-slate-200" />
                        </div>
                        <div className="relative flex justify-center text-xs">
                          <span className="bg-white px-3 text-slate-400">
                            or register with email &amp; password
                          </span>
                        </div>
                      </div>
                    </>
                  )}

                  <div>
                    <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1">
                      School Email Address *
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="login-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="staff@chenab.com"
                        autoComplete="email"
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]/20 focus:border-[#0B1F3A]"
                      />
                    </div>
                  </div>

                  {mode !== 'reset' && (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label htmlFor="login-password" className="block text-xs font-medium text-slate-700">
                          Password *
                        </label>
                        {mode === 'login' && (
                          <button
                            type="button"
                            onClick={() => {
                              setMode('reset');
                              setErrorMsg(null);
                              setInfoMsg(null);
                            }}
                            className="text-xs font-medium text-[#0B1F3A] hover:underline"
                          >
                            Forgot password?
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          id="login-password"
                          type="password"
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={mode === 'register' ? 'Minimum 6 characters' : 'Enter your password'}
                          autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                          className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]/20 focus:border-[#0B1F3A]"
                        />
                      </div>
                    </div>
                  )}

                  {mode === 'register' && (
                    <div>
                      <label htmlFor="reg-confirm" className="block text-xs font-medium text-slate-700 mb-1">
                        Confirm Password *
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          id="reg-confirm"
                          type="password"
                          required
                          value={regConfirmPassword}
                          onChange={(e) => setRegConfirmPassword(e.target.value)}
                          placeholder="Re-enter your password"
                          autoComplete="new-password"
                          className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]/20 focus:border-[#0B1F3A]"
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={
                      submitting ||
                      !isFirebaseConfigured ||
                      (mode === 'login' && lockoutSeconds > 0)
                    }
                    className={cn(
                      'w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg transition-colors disabled:opacity-60 cursor-pointer',
                      mode === 'login'
                        ? 'bg-[#0B1F3A] text-white hover:bg-[#132E53]'
                        : 'bg-[#0B1F3A] text-white hover:bg-[#132E53]'
                    )}
                  >
                    {mode === 'login' ? (
                      <>
                        <span>
                          {lockoutSeconds > 0
                            ? `Locked (${lockoutSeconds}s)`
                            : submitting
                            ? 'Signing in...'
                            : 'Sign In with Email'}
                        </span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    ) : mode === 'register' ? (
                      <>
                        <UserPlus className="w-4 h-4" />
                        <span>{submitting ? 'Creating Account...' : 'Register Teacher Account'}</span>
                      </>
                    ) : (
                      <>
                        <KeyRound className="w-4 h-4" />
                        <span>{submitting ? 'Sending...' : 'Send Password Reset Link'}</span>
                      </>
                    )}
                  </button>

                  {mode === 'reset' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        setErrorMsg(null);
                      }}
                      className="w-full text-center text-xs font-medium text-slate-600 hover:text-slate-900 py-1"
                    >
                      Back to Sign In
                    </button>
                  )}
                </form>
              </>
            )}
          </div>

          <PWAInstallButton variant="card" className="mt-4" />

          {/* Firebase Configuration Status Drawer */}
          <div className="mt-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowSetupHelp((v) => !v)}
              className="w-full px-4 py-3 flex items-center justify-between text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <span className="flex items-center gap-2">
                {isFirebaseConfigured ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-amber-600" />
                )}
                <span>
                  {isFirebaseConfigured
                    ? `Firebase Connected · ${firebaseProjectInfo.projectId}`
                    : 'Firebase Configuration Required'}
                </span>
              </span>
              {showSetupHelp ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showSetupHelp && (
              <div className="px-4 pb-4 pt-2 border-t border-slate-100 text-xs text-slate-600 space-y-2 leading-relaxed">
                <p>
                  <span className="font-semibold text-slate-800">Project ID:</span>{' '}
                  <span className="font-mono">{firebaseProjectInfo.projectId}</span>
                </p>
                <p>
                  <span className="font-semibold text-slate-800">Firestore DB:</span>{' '}
                  <span className="font-mono">{firebaseProjectInfo.databaseId}</span>
                </p>
                <p className="text-slate-500">
                  Teachers can register with Email &amp; Password or sign in via Google once approved by the school administrator.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
