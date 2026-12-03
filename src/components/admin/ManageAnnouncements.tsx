import React, { useMemo, useState } from 'react';
import { Edit2, Eye, Megaphone, Plus, Send, Trash2, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { SchoolDataState } from '../../hooks/useSchoolData';
import { deleteAnnouncement, saveAnnouncement } from '../../lib/firestoreService';
import { cn, getTimeInTimezone } from '../../lib/utils';
import {
  Announcement,
  AnnouncementAudienceType,
  AnnouncementPriority,
  AnnouncementStatus,
} from '../../types';
import { ConfirmDialog, EmptyState, StatusNotice } from '../shared/UiPrimitives';

export function ManageAnnouncements({ data }: { data: SchoolDataState }) {
  const { account } = useAuth();
  const todayStr = getTimeInTimezone(data.settings.timezone).dateStr;

  const [statusFilter, setStatusFilter] = useState<'all' | AnnouncementStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | AnnouncementPriority>('all');
  const [search, setSearch] = useState('');

  const [editing, setEditing] = useState<Partial<Announcement> | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Announcement | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const activeTeachers = useMemo(
    () => data.teachers.filter((t) => t.status === 'active' && Boolean(t.uid)),
    [data.teachers]
  );

  const readCounts = useMemo(() => {
    const map: Record<string, number> = {};
    data.announcementReads.forEach((r) => {
      map[r.announcementId] = (map[r.announcementId] || 0) + 1;
    });
    return map;
  }, [data.announcementReads]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.announcements.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && a.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.message.toLowerCase().includes(q) ||
        (a.publishedBy || '').toLowerCase().includes(q)
      );
    });
  }, [data.announcements, statusFilter, priorityFilter, search]);

  const openNew = () => {
    setEditing({
      title: '',
      message: '',
      date: todayStr,
      priority: 'normal',
      audienceType: 'all',
      targetTeacherUids: [],
      targetTeacherNames: [],
      status: 'published',
    });
  };

  const toggleTargetTeacher = (uid: string, name: string) => {
    if (!editing) return;
    const currentUids = editing.targetTeacherUids || [];
    const currentNames = editing.targetTeacherNames || [];
    if (currentUids.includes(uid)) {
      const idx = currentUids.indexOf(uid);
      const nextUids = currentUids.filter((u) => u !== uid);
      const nextNames = currentNames.filter((_, i) => i !== idx);
      setEditing({ ...editing, targetTeacherUids: nextUids, targetTeacherNames: nextNames });
    } else {
      setEditing({
        ...editing,
        targetTeacherUids: [...currentUids, uid],
        targetTeacherNames: [...currentNames, name],
      });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !account) return;
    if (!editing.title?.trim() || !editing.message?.trim() || !editing.date) {
      setNotice({ type: 'error', text: 'Title, message, and announcement date are required.' });
      return;
    }
    if (
      editing.audienceType === 'selected' &&
      (!editing.targetTeacherUids || editing.targetTeacherUids.length === 0)
    ) {
      setNotice({
        type: 'error',
        text: 'Select at least one teacher or switch audience to All Teachers.',
      });
      return;
    }

    setBusy(true);
    try {
      await saveAnnouncement(
        {
          id: editing.id,
          title: editing.title.trim(),
          message: editing.message.trim(),
          date: editing.date,
          priority: (editing.priority || 'normal') as AnnouncementPriority,
          audienceType: (editing.audienceType || 'all') as AnnouncementAudienceType,
          targetTeacherUids: editing.targetTeacherUids || [],
          targetTeacherNames: editing.targetTeacherNames || [],
          status: (editing.status || 'published') as AnnouncementStatus,
        },
        { uid: account.uid, name: account.displayName, role: account.role }
      );
      setNotice({
        type: 'success',
        text:
          editing.status === 'published'
            ? 'Announcement published and delivered to targeted teachers.'
            : `Announcement saved as ${editing.status}.`,
      });
      setEditing(null);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save announcement.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handlePublishNow = async (a: Announcement) => {
    if (!account) return;
    setBusy(true);
    try {
      await saveAnnouncement(
        {
          id: a.id,
          title: a.title,
          message: a.message,
          date: a.date,
          priority: a.priority,
          audienceType: a.audienceType,
          targetTeacherUids: a.targetTeacherUids,
          targetTeacherNames: a.targetTeacherNames,
          status: 'published',
        },
        { uid: account.uid, name: account.displayName, role: account.role }
      );
      setNotice({ type: 'success', text: `Published "${a.title}".` });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Publish failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !account) return;
    setBusy(true);
    try {
      await deleteAnnouncement(deleteTarget.id, {
        uid: account.uid,
        name: account.displayName,
        role: account.role,
      });
      setNotice({ type: 'success', text: `Deleted announcement "${deleteTarget.title}".` });
      setDeleteTarget(null);
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Delete failed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">School Announcements</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Broadcast published notices or save drafts/scheduled announcements for all teachers or specific faculty members.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B1F3A] text-white text-sm font-medium rounded-lg hover:bg-[#132E53] whitespace-nowrap self-start sm:self-center"
        >
          <Plus className="w-4 h-4" />
          <span>New Announcement</span>
        </button>
      </div>

      {notice && (
        <StatusNotice
          type={notice.type}
          message={notice.text}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search title or message..."
          className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | AnnouncementStatus)}
          className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
        >
          <option value="all">All Statuses</option>
          <option value="published">Published</option>
          <option value="scheduled">Scheduled</option>
          <option value="draft">Draft</option>
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as 'all' | AnnouncementPriority)}
          className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
        >
          <option value="all">All Priorities</option>
          <option value="normal">Normal</option>
          <option value="important">Important</option>
          <option value="urgent">Urgent</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No announcements found"
          description="Create an announcement to notify teachers about assemblies, exams, holidays, or schedule updates."
          actionLabel="Create Announcement"
          onAction={openNew}
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((a) => {
            const reads = readCounts[a.id] || 0;
            return (
              <div
                key={a.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4"
              >
                <div className="space-y-2 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Megaphone className="w-4 h-4 text-[#0B1F3A] shrink-0" />
                    <h2 className="text-base font-bold text-slate-900">{a.title}</h2>
                    <span
                      className={cn(
                        'text-[11px] font-semibold px-2 py-0.5 rounded capitalize',
                        a.priority === 'urgent'
                          ? 'bg-red-50 text-red-700 border border-red-200'
                          : a.priority === 'important'
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-slate-100 text-slate-700'
                      )}
                    >
                      {a.priority}
                    </span>
                    <span
                      className={cn(
                        'text-[11px] font-semibold px-2 py-0.5 rounded capitalize',
                        a.status === 'published'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : a.status === 'scheduled'
                          ? 'bg-blue-50 text-blue-700 border border-blue-200'
                          : 'bg-slate-100 text-slate-600'
                      )}
                    >
                      {a.status}
                    </span>
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    {a.message}
                  </p>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 pt-1">
                    <span className="font-mono tabular-nums">Date: {a.date}</span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      {a.audienceType === 'all'
                        ? 'All Teachers'
                        : `Selected (${a.targetTeacherNames?.join(', ') || a.targetTeacherUids.length})`}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Eye className="w-3.5 h-3.5" />
                      {reads} read
                    </span>
                    <span>By {a.publishedBy}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {a.status !== 'published' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handlePublishNow(a)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Publish Now</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setEditing(a)}
                    className="p-2 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50"
                    title="Edit announcement"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(a)}
                    className="p-2 text-slate-400 hover:text-red-600 border border-slate-200 rounded-lg hover:bg-red-50"
                    title="Delete announcement"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-xl bg-white border border-slate-200 rounded-xl p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-lg font-bold text-slate-900">
              {editing.id ? 'Edit Announcement' : 'Create Announcement'}
            </h3>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Title *</label>
              <input
                type="text"
                required
                maxLength={140}
                value={editing.title || ''}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                placeholder="e.g. Monthly Assessment Schedule"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Message *</label>
              <textarea
                rows={4}
                required
                maxLength={1500}
                value={editing.message || ''}
                onChange={(e) => setEditing({ ...editing, message: e.target.value })}
                placeholder="Write clear instructions or notice details for faculty..."
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Date *</label>
                <input
                  type="date"
                  required
                  value={editing.date || todayStr}
                  onChange={(e) => setEditing({ ...editing, date: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
                <select
                  value={editing.priority || 'normal'}
                  onChange={(e) =>
                    setEditing({ ...editing, priority: e.target.value as AnnouncementPriority })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
                >
                  <option value="normal">Normal</option>
                  <option value="important">Important</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={editing.status || 'published'}
                  onChange={(e) =>
                    setEditing({ ...editing, status: e.target.value as AnnouncementStatus })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
                >
                  <option value="published">Published (Live)</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="draft">Draft</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Target Audience
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    setEditing({
                      ...editing,
                      audienceType: 'all',
                      targetTeacherUids: [],
                      targetTeacherNames: [],
                    })
                  }
                  className={cn(
                    'py-2 px-3 text-xs font-semibold rounded-lg border text-center cursor-pointer',
                    editing.audienceType === 'all'
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  )}
                >
                  All Teachers
                </button>
                <button
                  type="button"
                  onClick={() => setEditing({ ...editing, audienceType: 'selected' })}
                  className={cn(
                    'py-2 px-3 text-xs font-semibold rounded-lg border text-center cursor-pointer',
                    editing.audienceType === 'selected'
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  )}
                >
                  Specific Teachers
                </button>
              </div>
            </div>

            {editing.audienceType === 'selected' && (
              <div className="border border-slate-200 rounded-lg p-3 max-h-44 overflow-y-auto space-y-1.5">
                {activeTeachers.length === 0 ? (
                  <div className="text-xs text-slate-500">
                    No active teachers with linked login accounts yet.
                  </div>
                ) : (
                  activeTeachers.map((t) => {
                    const checked = (editing.targetTeacherUids || []).includes(t.uid!);
                    return (
                      <label
                        key={t.id}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded hover:bg-slate-50 text-xs cursor-pointer"
                      >
                        <span className="font-medium text-slate-800">
                          {t.name}{' '}
                          <span className="text-slate-400 font-mono">({t.employeeId})</span>
                        </span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleTargetTeacher(t.uid!, t.name)}
                          className="rounded border-slate-300 text-[#0B1F3A]"
                        />
                      </label>
                    );
                  })
                )}
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0B1F3A] rounded-lg hover:bg-[#132E53] disabled:opacity-60"
              >
                {busy ? 'Saving...' : 'Save Announcement'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Announcement"
        message={`Permanently delete "${deleteTarget?.title}"? Teachers will no longer see this notice.`}
        confirmLabel="Delete"
        variant="danger"
        busy={busy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
