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
            <span className="font-bold text-base tracking-tight whitespace-nowrap truncate">
              Chenab Attend
            </span>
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

        {/* Top Bar */}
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

          {/* Global Search */}
          <div className="relative flex-1 max-w-md hidden md:block">
            <Search className="w-4 h-4 text-[#0284C7]/70 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchTerm}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search student, roll no, teacher, section..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-[#F4F9FF] border border-[#D6E8FF] rounded-xl focus:outline-none focus:bg-white focus:border-[#0284C7] text-[#0F172A] placeholder:text-[#64748B]"
            />
            {searchFocused && searchResults.length > 0 && (
              <div className="absolute left-0 right-0 mt-1.5 bg-white border border-[#D6E8FF] rounded-2xl shadow-card-blue divide-y divide-[#EFF6FF] overflow-hidden z-50">
                {searchResults.map((res, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onMouseDown={() => {
                      onQuickSearchSelect({ tab: res.tab, query: res.query });
                      setSearchTerm('');
                    }}
                    className="w-full px-4 py-2.5 text-left hover:bg-[#F4F9FF] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#0F172A] truncate">{res.title}</div>
                      <div className="text-xs text-[#64748B] truncate">{res.subtitle}</div>
                    </div>
                    <span className="text-xs font-semibold text-[#0284C7] shrink-0">{res.type}</span>
                  </button>
                ))}
              </div>
            )}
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
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0369A1] bg-[#EFF6FF] border border-[#CFE4FF] rounded-xl hover:bg-[#E0F2FE] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        {isOffline && (
          <div className="relative z-10 bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 flex items-center gap-2 text-xs font-medium text-amber-900">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              You appear to be offline. Changes will fail or remain unsaved until your internet connection is restored.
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
                  'min-h-[46px] flex flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] transition-all cursor-pointer border',
                  active
                    ? 'bg-gradient-to-b from-[#E0F2FE] to-[#D0EBFF] text-[#0369A1] border-[#BAE0FF] font-bold shadow-xs'
                    : 'text-[#64748B] hover:text-[#0284C7] hover:bg-[#F0F7FF] border-transparent font-semibold'
                )}
              >
                <Icon className="w-[18px] h-[18px]" />
                <span className="truncate max-w-full px-0.5">{item.label}</span>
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
