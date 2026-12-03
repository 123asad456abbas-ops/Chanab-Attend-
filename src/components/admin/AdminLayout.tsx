import React, { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  CalendarDays,
  ClipboardList,
  Clock,
  FileBarChart2,
  GraduationCap,
  Layers,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  Search,
  Settings,
  ShieldAlert,
  UserCheck,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SchoolDataState } from '../../hooks/useSchoolData';
import { cn, getTimeInTimezone } from '../../lib/utils';
import { AdminTab } from '../../types';
import { PWAInstallButton } from '../shared/PWAInstallButton';

export type { AdminTab };

const NAV_ITEMS: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'classes', label: 'Manage Classes', icon: BookOpen },
  { id: 'sections', label: 'Manage Sections', icon: Layers },
  { id: 'students', label: 'Manage Students', icon: GraduationCap },
  { id: 'teachers', label: 'Manage Teachers', icon: Users },
  { id: 'assign-teachers', label: 'Assign Class Teachers', icon: UserCheck },
  { id: 'attendance', label: 'Attendance Records', icon: ClipboardList },
  { id: 'timetable', label: 'Period Timetable', icon: Clock },
  { id: 'holidays', label: 'Holiday Management', icon: CalendarDays },
  { id: 'announcements', label: 'Announcements', icon: Megaphone },
  { id: 'messages', label: 'Teacher Messages', icon: MessageSquare },
  { id: 'reports', label: 'Monthly Reports', icon: FileBarChart2 },
  { id: 'ranking', label: 'Absence Ranking', icon: Award },
  { id: 'security', label: 'Security & Backups', icon: ShieldAlert },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const CREST_SRC = '/src/assets/images/chenab_school_crest_1796062328065.jpg';

export function AdminLayout({
  activeTab,
  onSelectTab,
  data,
  onQuickSearchSelect,
  children,
}: {
  activeTab: AdminTab;
  onSelectTab: (tab: AdminTab) => void;
  data: SchoolDataState;
  onQuickSearchSelect: (target: { tab: AdminTab; query?: string }) => void;
  children: React.ReactNode;
}) {
  const { account, signOut, isOffline, sessionWarningSeconds, keepSessionAlive } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [crestFailed, setCrestFailed] = useState(false);

  const nowInfo = getTimeInTimezone(data.settings.timezone);
  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  const searchResults = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return [];
    const results: { type: string; title: string; subtitle: string; tab: AdminTab; query: string }[] = [];

    data.students.forEach((s) => {
      if (
        s.fullName.toLowerCase().includes(q) ||
        s.rollNumber.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q)
      ) {
        const cls = data.classes.find((c) => c.id === s.classId)?.name || '';
        const sec = data.sections.find((sec) => sec.id === s.sectionId)?.name || '';
        results.push({
          type: 'Student',
          title: s.fullName,
          subtitle: `Roll ${s.rollNumber} · ${cls} ${sec}`,
          tab: 'students',
          query: s.rollNumber,
        });
      }
    });

    data.teachers.forEach((t) => {
      if (
        t.name.toLowerCase().includes(q) ||
        t.email.toLowerCase().includes(q) ||
        t.employeeId.toLowerCase().includes(q)
      ) {
        results.push({
          type: 'Teacher',
          title: t.name,
          subtitle: `${t.employeeId} · ${t.email}`,
          tab: 'teachers',
          query: t.name,
        });
      }
    });

    data.sections.forEach((sec) => {
      if (
        sec.className.toLowerCase().includes(q) ||
        sec.name.toLowerCase().includes(q) ||
        `${sec.className} ${sec.name}`.toLowerCase().includes(q)
      ) {
        results.push({
          type: 'Section',
          title: `${sec.className} — ${sec.name}`,
          subtitle: sec.roomNumber ? `Room ${sec.roomNumber}` : 'Custom Section',
          tab: 'sections',
          query: sec.name,
        });
      }
    });

    return results.slice(0, 8);
  }, [searchTerm, data.students, data.teachers, data.sections, data.classes]);

  const handleNavClick = (tab: AdminTab) => {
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
            <span className="font-bold text-base tracking-tight whitespace-nowrap truncate">
              Chenab Attend
            </span>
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
              item.id === 'teachers'
                ? data.pendingTeachersCount
                : item.id === 'security'
                ? data.securityAlertsCount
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

        <div className="p-4 border-t border-white/10 text-xs text-slate-300 space-y-2 shrink-0">
          <div className="truncate font-medium text-white">{account?.displayName}</div>
          <div className="truncate text-slate-400">Administrator · {data.settings.academicYear}</div>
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

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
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

          {/* Global Search */}
          <div className="relative flex-1 max-w-md hidden md:block">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchTerm}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search student, roll no, teacher, section..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#0B1F3A]"
            />
            {searchFocused && searchResults.length > 0 && (
              <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg divide-y divide-slate-100 overflow-hidden z-50">
                {searchResults.map((res, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onMouseDown={() => {
                      onQuickSearchSelect({ tab: res.tab, query: res.query });
                      setSearchTerm('');
                    }}
                    className="w-full px-4 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">{res.title}</div>
                      <div className="text-xs text-slate-500 truncate">{res.subtitle}</div>
                    </div>
                    <span className="text-xs font-medium text-slate-400 shrink-0">{res.type}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="hidden xl:flex items-center gap-2 text-xs text-slate-600 font-mono tabular-nums">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>{nowInfo.dateStr}</span>
            </div>
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={signOut}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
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
              You appear to be offline. Changes will fail or remain unsaved until your internet connection is restored.
            </span>
          </div>
        )}

        {sessionWarningSeconds !== null && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 text-xs font-medium text-amber-950">
            <span>
              For security, your inactive session will automatically sign out in {sessionWarningSeconds}s.
            </span>
            <button
              type="button"
              onClick={keepSessionAlive}
              className="px-3 py-1 bg-[#0B1F3A] text-white font-semibold rounded-md hover:bg-[#132E53] shrink-0 cursor-pointer"
            >
              Stay Signed In
            </button>
          </div>
        )}

        <main className="flex-1 p-4 pb-24 sm:p-6 sm:pb-24 lg:p-8 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>

        {/* Mobile Standalone Bottom Navigation */}
        <nav
          aria-label="Mobile quick navigation"
          className="lg:hidden no-print fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 px-2 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] grid grid-cols-5 gap-1"
        >
          {(
            [
              { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
              { id: 'students', label: 'Students', icon: GraduationCap },
              { id: 'attendance', label: 'Attendance', icon: ClipboardList },
              { id: 'security', label: 'Security', icon: ShieldAlert },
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
                  'min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer',
                  active ? 'text-[#0B1F3A] font-bold bg-slate-100' : 'text-slate-500 hover:text-slate-900'
                )}
              >
                <Icon className="w-4 h-4" />
                <span className="truncate max-w-full px-0.5">{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <Menu className="w-4 h-4" />
            <span>More</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
