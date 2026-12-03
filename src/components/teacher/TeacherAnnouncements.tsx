import React, { useMemo, useState } from 'react';
import { Check, CheckCheck, Megaphone, Search, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SchoolDataState } from '../../hooks/useSchoolData';
import { markAllAnnouncementsRead, markAnnouncementRead } from '../../lib/firestoreService';
import { cn, formatRelativeTimestamp } from '../../lib/utils';
import { AnnouncementPriority } from '../../types';
import { EmptyState, StatusNotice } from '../shared/UiPrimitives';

const PRIORITY_STYLES: Record<AnnouncementPriority, { label: string; className: string }> = {
  normal: { label: 'Normal', className: 'bg-slate-100 text-slate-700 border-slate-200' },
  important: { label: 'Important', className: 'bg-amber-50 text-amber-900 border-amber-200' },
  urgent: { label: 'Urgent', className: 'bg-red-50 text-red-800 border-red-200' },
};

export function TeacherAnnouncements({ data }: { data: SchoolDataState }) {
  const { account, isOffline } = useAuth();
  const [filterMode, setFilterMode] = useState<'all' | 'unread'>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | AnnouncementPriority>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const readSet = useMemo(
    () => new Set(data.announcementReads.map((r) => r.announcementId)),
    [data.announcementReads]
  );

  const publishedAnnouncements = useMemo(
    () => data.announcements.filter((a) => a.status === 'published'),
    [data.announcements]
  );

  const unreadIds = useMemo(
    () => publishedAnnouncements.filter((a) => !readSet.has(a.id)).map((a) => a.id),
    [publishedAnnouncements, readSet]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return publishedAnnouncements.filter((a) => {
      if (filterMode === 'unread' && readSet.has(a.id)) return false;
      if (priorityFilter !== 'all' && a.priority !== priorityFilter) return false;
      if (
        q &&
        !a.title.toLowerCase().includes(q) &&
        !a.message.toLowerCase().includes(q) &&
        !a.publishedBy.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [publishedAnnouncements, filterMode, priorityFilter, searchQuery, readSet]);

  const handleMarkRead = async (annId: string) => {
    if (!account || isOffline) return;
    setBusyId(annId);
    setNotice(null);
    try {
      await markAnnouncementRead(annId, account.uid);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to mark announcement as read.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (!account || unreadIds.length === 0 || isOffline) return;
    setMarkingAll(true);
    setNotice(null);
    try {
      await markAllAnnouncementsRead(unreadIds, account.uid);
      setNotice({
        type: 'success',
        text: `Marked ${unreadIds.length} announcement(s) as read.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to mark all announcements as read.',
      });
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">School Announcements</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Official notices from administration ({unreadIds.length} unread of{' '}
            {publishedAnnouncements.length}).
          </p>
        </div>

        <button
          type="button"
          disabled={unreadIds.length === 0 || markingAll || isOffline}
          onClick={handleMarkAllRead}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#0B1F3A] text-white text-xs sm:text-sm font-semibold rounded-lg hover:bg-[#132E53] disabled:opacity-50 cursor-pointer shrink-0"
        >
          <CheckCheck className="w-4 h-4" />
          <span>{markingAll ? 'Updating...' : 'Mark All as Read'}</span>
        </button>
      </div>

      {notice && (
        <StatusNotice
          type={notice.type}
          message={notice.text}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={cn(
              'px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer',
              filterMode === 'all'
                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            )}
          >
            All ({publishedAnnouncements.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('unread')}
            className={cn(
              'px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer',
              filterMode === 'unread'
                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            )}
          >
            Unread ({unreadIds.length})
          </button>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | AnnouncementPriority)}
            className="px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-700 focus:outline-none focus:border-[#0B1F3A]"
          >
            <option value="all">All Priorities</option>
            <option value="urgent">Urgent Only</option>
            <option value="important">Important Only</option>
            <option value="normal">Normal Only</option>
          </select>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search announcements..."
            className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
          />
        </div>
      </div>

      {/* Announcements List */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Megaphone className="w-6 h-6" />}
          title={
            filterMode === 'unread' ? 'You are all caught up' : 'No matching announcements'
          }
          description={
            filterMode === 'unread'
              ? 'All announcements sent to you have been marked as read.'
              : 'No announcements match the selected filters.'
          }
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((ann) => {
            const isRead = readSet.has(ann.id);
            const pStyle = PRIORITY_STYLES[ann.priority] || PRIORITY_STYLES.normal;
            return (
              <article
                key={ann.id}
                className={cn(
                  'bg-white rounded-xl border p-5 transition-colors space-y-3',
                  isRead
                    ? 'border-slate-200'
                    : 'border-[#0B1F3A]/40 ring-1 ring-[#0B1F3A]/10'
                )}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {!isRead && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-[#0B1F3A] text-white">
                          Unread
                        </span>
                      )}
                      <span
                        className={cn(
                          'text-[11px] font-semibold px-2 py-0.5 rounded border',
                          pStyle.className
                        )}
                      >
                        {pStyle.label}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                        <Users className="w-3 h-3" />
                        {ann.audienceType === 'all' ? 'All Teachers' : 'Direct Notice'}
                      </span>
                    </div>
                    <h2 className="text-base font-bold text-slate-900">{ann.title}</h2>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {ann.date} · {formatRelativeTimestamp(ann.createdAt)}
                    </span>
                    {!isRead ? (
                      <button
                        type="button"
                        disabled={busyId === ann.id || isOffline}
                        onClick={() => handleMarkRead(ann.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{busyId === ann.id ? '...' : 'Mark as Read'}</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                        <Check className="w-3.5 h-3.5" />
                        Read
                      </span>
                    )}
                  </div>
                </div>

                <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {ann.message}
                </p>

                <div className="pt-2 border-t border-slate-100 text-xs text-slate-500">
                  Published by <span className="font-semibold text-slate-700">{ann.publishedBy}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
