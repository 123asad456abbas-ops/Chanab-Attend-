import React, { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { useSchoolData } from './hooks/useSchoolData';
import { BOOTSTRAP_ADMIN_EMAIL } from './lib/firebase';
import { normalizeEmail } from './lib/utils';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { SplashScreen } from './components/shared/SplashScreen';
import { AdminLayout, AdminTab } from './components/admin/AdminLayout';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { ManageClasses } from './components/admin/ManageClasses';
import { ManageSections } from './components/admin/ManageSections';
import { ManageStudents } from './components/admin/ManageStudents';
import { ManageTeachers } from './components/admin/ManageTeachers';
import { AssignClassTeachers } from './components/admin/AssignClassTeachers';
import { AttendanceRecords } from './components/admin/AttendanceRecords';
import { PeriodTimetable } from './components/admin/PeriodTimetable';
import { HolidayManagement } from './components/admin/HolidayManagement';
import { ManageAnnouncements } from './components/admin/ManageAnnouncements';
import { MonthlyReports } from './components/admin/MonthlyReports';
import { AbsenceRanking } from './components/admin/AbsenceRanking';
import { SecurityCenter } from './components/admin/SecurityCenter';
import { AdminSettings } from './components/admin/AdminSettings';
import { TeacherMessages } from './components/shared/TeacherMessages';
import { TeacherLayout } from './components/teacher/TeacherLayout';
import { TeacherOverview } from './components/teacher/TeacherOverview';
import { TeacherMyClasses } from './components/teacher/TeacherMyClasses';
import { TeacherDashboard } from './components/teacher/TeacherDashboard';
import { TeacherTimetableView } from './components/teacher/TeacherTimetableView';
import { TeacherAnnouncements } from './components/teacher/TeacherAnnouncements';
import { TeacherAttendanceHistory } from './components/teacher/TeacherAttendanceHistory';
import { TeacherProfile } from './components/teacher/TeacherProfile';
import { TeacherTab } from './types';

function PortalRouter() {
  const { account, loading } = useAuth();
  const data = useSchoolData();

  const [adminTab, setAdminTab] = useState<AdminTab>('dashboard');
  const [teacherTab, setTeacherTab] = useState<TeacherTab>('dashboard');
  const [attendanceSectionSeed, setAttendanceSectionSeed] = useState<string>('');
  const [searchSeed, setSearchSeed] = useState('');
  const [minSplashElapsed, setMinSplashElapsed] = useState(false);
  const [maxSplashElapsed, setMaxSplashElapsed] = useState(false);

  useEffect(() => {
    const minTimer = setTimeout(() => setMinSplashElapsed(true), 650);
    const maxTimer = setTimeout(() => setMaxSplashElapsed(true), 1500);
    return () => {
      clearTimeout(minTimer);
      clearTimeout(maxTimer);
    };
  }, []);

  const showSplash = !maxSplashElapsed && (!minSplashElapsed || loading);

  if (showSplash) {
    return <SplashScreen visible={true} />;
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#F4F9FF] via-[#EDF5FF] to-[#E5F0FF] flex flex-col items-center justify-center p-6">
        <div className="w-8 h-8 border-2 border-[#0369A1] border-t-transparent rounded-full animate-spin mb-3" />
        <div className="text-sm font-medium text-[#0369A1]">Loading Chanab Attend...</div>
      </div>
    );
  }

  if (!account) {
    return <LoginScreen />;
  }

  if (account.role === 'teacher') {
    const handleTeacherNavigate = (tab: TeacherTab, sectionId?: string) => {
      if (sectionId) {
        setAttendanceSectionSeed(sectionId);
      }
      setTeacherTab(tab);
    };

    return (
      <TeacherLayout
        activeTab={teacherTab}
        onSelectTab={(tab) => setTeacherTab(tab)}
        data={data}
      >
        {teacherTab === 'dashboard' && (
          <TeacherOverview data={data} onNavigate={handleTeacherNavigate} />
        )}
        {teacherTab === 'classes' && (
          <TeacherMyClasses
            data={data}
            onMarkAttendance={(secId) => handleTeacherNavigate('attendance', secId)}
          />
        )}
        {teacherTab === 'attendance' && (
          <TeacherDashboard data={data} initialSectionId={attendanceSectionSeed} />
        )}
        {teacherTab === 'timetable' && <TeacherTimetableView data={data} />}
        {teacherTab === 'announcements' && <TeacherAnnouncements data={data} />}
        {teacherTab === 'messages' && <TeacherMessages data={data} mode="teacher" />}
        {teacherTab === 'history' && <TeacherAttendanceHistory data={data} />}
        {teacherTab === 'profile' && <TeacherProfile data={data} />}
      </TeacherLayout>
    );
  }

  const isAuthorizedSingleAdmin =
    account.role === 'admin' &&
    account.status === 'active' &&
    normalizeEmail(account.email) === normalizeEmail(BOOTSTRAP_ADMIN_EMAIL);

  if (!isAuthorizedSingleAdmin) {
    return <LoginScreen />;
  }

  const handleQuickSearch = (target: { tab: AdminTab; query?: string }) => {
    setSearchSeed(target.query || '');
    setAdminTab(target.tab);
  };

  return (
    <AdminLayout
      activeTab={adminTab}
      onSelectTab={(tab) => {
        setSearchSeed('');
        setAdminTab(tab);
      }}
      data={data}
      onQuickSearchSelect={handleQuickSearch}
    >
      {adminTab === 'dashboard' && <AdminDashboard data={data} onNavigate={setAdminTab} />}
      {adminTab === 'classes' && <ManageClasses data={data} initialQuery={searchSeed} />}
      {adminTab === 'sections' && <ManageSections data={data} initialQuery={searchSeed} />}
      {adminTab === 'students' && <ManageStudents data={data} initialQuery={searchSeed} />}
      {adminTab === 'teachers' && <ManageTeachers data={data} initialQuery={searchSeed} />}
      {adminTab === 'assign-teachers' && <AssignClassTeachers data={data} />}
      {adminTab === 'attendance' && <AttendanceRecords data={data} />}
      {adminTab === 'timetable' && <PeriodTimetable data={data} />}
      {adminTab === 'holidays' && <HolidayManagement data={data} />}
      {adminTab === 'announcements' && <ManageAnnouncements data={data} />}
      {adminTab === 'messages' && <TeacherMessages data={data} mode="admin" />}
      {adminTab === 'reports' && <MonthlyReports data={data} />}
      {adminTab === 'ranking' && <AbsenceRanking data={data} />}
      {adminTab === 'security' && <SecurityCenter data={data} />}
      {adminTab === 'settings' && <AdminSettings data={data} />}
    </AdminLayout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <PortalRouter />
      </AuthProvider>
    </ErrorBoundary>
  );
}
