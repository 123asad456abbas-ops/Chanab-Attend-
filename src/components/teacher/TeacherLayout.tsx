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
  const { account, teacherProfile, signOut, isOffline } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [crestFailed, setCrestFailed] = useState(false);

  const nowInfo = getTimeInTimezone(data.settings.timezone);
  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  const handleNavClick = (tab: TeacherTab) => {
    onSelectTab(tab);
    setSidebarOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 w-64 bg-[#0B1F3A] text-white flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 shrink-0',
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
                className="w-8 h-8 rounded-md bg-white p-0.5 object-cover shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-md bg-white text-[#0B1F3A] flex items-center justify-center font-bold text-xs shrink-0">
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
            className="lg:hidden p-1.5 text-slate-300 hover:text-white rounded-md"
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
                  'w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left cursor-pointer',
                  isActive
                    ? 'bg-white text-[#0B1F3A]'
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
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-1 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-bold text-slate-900 truncate">
                {activeNav.label}
              </div>
              <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500">
                <span>{data.settings.schoolName}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{nowInfo.displayDate}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden xl:flex items-center gap-2 text-xs text-slate-600 font-mono tabular-nums">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>{nowInfo.dateStr}</span>
            </div>
            <button
              type="button"
              onClick={signOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        {isOffline && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 flex items-center gap-2 text-xs font-medium text-amber-900">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              Internet connection lost. Attendance and messages cannot be synced until connectivity returns.
            </span>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
