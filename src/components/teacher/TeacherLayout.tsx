import React, { useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckSquare,
  Clock,
  History,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  UserCircle,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SchoolDataState } from '../../hooks/useSchoolData';
import { cn, getTimeInTimezone } from '../../lib/utils';
import { TeacherTab } from '../../types';
import { PWAInstallButton } from '../shared/PWAInstallButton';

const NAV_ITEMS: { id: TeacherTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'classes', label: 'My Classes', icon: BookOpen },
  { id: 'attendance', label: 'Mark Attendance', icon: CheckSquare },
  { id: 'timetable', label: 'Timetable', icon: Clock },
  { id: 'announcements', label: 'Announcements', icon: Megaphone },
  { id: 'messages', label: 'Teacher Messages', icon: MessageSquare },
  { id: 'history', label: 'Attendance History', icon: History },
  { id: 'profile', label: 'Profile', icon: UserCircle },
];

const CREST_SRC = '/src/assets/images/chenab_school_crest_1796062328065.jpg';

export function TeacherLayout({
  activeTab,
  onSelectTab,
  data,
  children,
}: {
  activeTab: TeacherTab;
  onSelectTab: (tab: TeacherTab) => void;
  data: SchoolDataState;
  children: React.ReactNode;
}) {
  const { account, teacherProfile, signOut, isOffline, sessionWarningSeconds, keepSessionAlive } =
    useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [crestFailed, setCrestFailed] = useState(false);

  const nowInfo = getTimeInTimezone(data.settings.timezone);
  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  const handleNavClick = (tab: TeacherTab) => {
    onSelectTab(tab);
    setSidebarOpen(false);
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#F4F9FF] via-[#EDF5FF] to-[#E5F0FF] flex overflow-x-hidden">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 w-64 bg-gradient-to-b from-[#0B1F3A] to-[#0F2B52] text-white flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 shrink-0 shadow-xl lg:shadow-none',
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {!crestFailed ? (
              <img
                src={CREST_SRC}
                alt="Chenab Attend"
                referrerPolicy="no-referrer"
                onError={() => setCrestFailed(true)}
                className="w-8 h-8 rounded-lg bg-white p-0.5 object-cover shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-white text-[#0B1F3A] flex items-center justify-center font-bold text-xs shrink-0">
                CA
              </div>
            )}
            <div className="min-w-0">
              <div className="font-bold text-base tracking-tight whitespace-nowrap truncate">
                Chenab Attend
              </div>
              <div className="text-[11px] text-slate-300 truncate">Teacher Portal</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 text-slate-300 hover:text-white rounded-lg"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const badgeCount =
              item.id === 'announcements'
                ? data.unreadAnnouncementsCount
                : item.id === 'messages'
                ? data.unreadMessagesCount
                : 0;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={cn(
                  'w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors text-left cursor-pointer',
                  isActive
                    ? 'bg-[#EFF6FF] text-[#0B1F3A] font-semibold shadow-xs'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                )}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {badgeCount > 0 && (
                  <span
                    className={cn(
                      'text-[11px] font-mono tabular-nums font-bold px-1.5 py-0.5 rounded',
                      isActive ? 'bg-amber-100 text-amber-900' : 'bg-amber-400 text-slate-950'
                    )}
                  >
                    {badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 text-xs text-slate-300 space-y-1.5 shrink-0">
          <div className="truncate font-semibold text-white">{account?.displayName}</div>
          <div className="truncate text-slate-400">
            {teacherProfile?.employeeId || 'Faculty'}
            {teacherProfile?.subject ? ` · ${teacherProfile.subject}` : ''}
          </div>
          <PWAInstallButton variant="drawer" className="mt-2" />
          <button
            type="button"
            onClick={signOut}
            className="w-full mt-2 flex items-center justify-center gap-2 px-3 py-2 bg-white/10 hover:bg-white/15 text-white rounded-lg text-xs font-medium transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Area */}
      <div className="relative flex-1 min-w-0 flex flex-col">
        {/* Decorative ambient sky glows */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-20 w-72 h-72 rounded-full bg-[#38BDF8]/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-20 -left-20 w-72 h-72 rounded-full bg-[#0284C7]/10 blur-3xl"
        />

        <header className="sticky top-0 z-30 h-16 bg-white/85 backdrop-blur-md border-b border-[#D6E8FF] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-[#EFF6FF] hover:bg-[#E0F2FE] active:scale-95 text-[#0284C7] border border-[#CFE4FF] flex items-center justify-center transition-all shrink-0 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-[16px] sm:text-[17px] font-bold font-display text-[#0F172A] tracking-tight truncate">
                {activeNav.label}
              </div>
              <div className="hidden sm:flex items-center gap-2 text-xs text-[#64748B]">
                <span>{data.settings.schoolName}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{nowInfo.displayDate}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="hidden xl:flex items-center gap-2 text-xs text-[#64748B] font-mono tabular-nums">
              <Calendar className="w-3.5 h-3.5 text-[#0284C7]" />
              <span>{nowInfo.dateStr}</span>
            </div>
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={signOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0369A1] bg-[#EFF6FF] border border-[#CFE4FF] rounded-xl hover:bg-[#E0F2FE] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        {isOffline && (
          <div className="relative z-10 bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 flex items-center gap-2 text-xs font-medium text-amber-900">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              Internet connection lost. Attendance and messages cannot be synced until connectivity returns.
            </span>
          </div>
        )}

        {sessionWarningSeconds !== null && (
          <div className="relative z-10 bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 text-xs font-medium text-amber-950">
            <span>
              For security, your inactive session will automatically sign out in {sessionWarningSeconds}s.
            </span>
            <button
              type="button"
              onClick={keepSessionAlive}
              className="px-3 py-1 bg-[#0369A1] text-white font-semibold rounded-lg hover:bg-[#075985] shrink-0 cursor-pointer"
            >
              Stay Signed In
            </button>
          </div>
        )}

        <main className="relative z-10 flex-1 p-4 pb-24 sm:p-6 sm:pb-24 lg:p-8 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>

        {/* Mobile Standalone Bottom Navigation */}
        <nav
          aria-label="Mobile quick navigation"
          className="lg:hidden no-print fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-lg border-t border-[#D6E8FF] shadow-nav-up px-2 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] grid grid-cols-5 gap-1.5"
        >
          {(
            [
              { id: 'dashboard', label: 'Home', icon: LayoutDashboard, badge: 0 },
              { id: 'classes', label: 'Classes', icon: BookOpen, badge: 0 },
              { id: 'attendance', label: 'Mark', icon: CheckSquare, badge: 0 },
              {
                id: 'messages',
                label: 'Messages',
                icon: MessageSquare,
                badge: data.unreadMessagesCount,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={cn(
                  'relative min-h-[46px] flex flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] transition-all cursor-pointer border',
                  active
                    ? 'bg-gradient-to-b from-[#E0F2FE] to-[#D0EBFF] text-[#0369A1] border-[#BAE0FF] font-bold shadow-xs'
                    : 'text-[#64748B] hover:text-[#0284C7] hover:bg-[#F0F7FF] border-transparent font-semibold'
                )}
              >
                <Icon className="w-[18px] h-[18px]" />
                <span className="truncate max-w-full px-0.5">{item.label}</span>
                {item.badge > 0 && (
                  <span className="absolute top-1 right-2.5 w-4 h-4 rounded-full bg-amber-400 text-slate-950 text-[10px] font-bold flex items-center justify-center">
                    {item.badge > 9 ? '9+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="min-h-[46px] flex flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-semibold text-[#64748B] hover:text-[#0284C7] hover:bg-[#F0F7FF] border border-transparent transition-all cursor-pointer"
          >
            <Menu className="w-[18px] h-[18px]" />
            <span>More</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
