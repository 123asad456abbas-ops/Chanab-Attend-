import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Lock,
  MessageSquare,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../../context/AuthContext';
import { SchoolDataState } from '../../hooks/useSchoolData';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  deleteGroupMessage,
  ensureGroupConversation,
  getOrCreatePrivateConversation,
  GROUP_TEACHERS_CONVERSATION_ID,
  markConversationRead,
  sendChatMessage,
} from '../../lib/firestoreService';
import { cn, formatRelativeTimestamp, toMillis } from '../../lib/utils';
import { ChatMessage, Conversation, TeacherDirectoryEntry } from '../../types';
import { ConfirmDialog, EmptyState, StatusNotice } from './UiPrimitives';

export function TeacherMessages({
  data,
  mode,
}: {
  data: SchoolDataState;
  mode: 'admin' | 'teacher';
}) {
  const { account, isOffline } = useAuth();
  const [selectedConvId, setSelectedConvId] = useState<string>(GROUP_TEACHERS_CONVERSATION_ID);
  const [mobileShowThread, setMobileShowThread] = useState(false);
  const [directorySearch, setDirectorySearch] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messageInput, setMessageInput] = useState('');
  const [sending, setSending] = useState(false);
  const [startingDmUid, setStartingDmUid] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'warning'; text: string } | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = useState<ChatMessage | null>(null);
  const [deleting, setDeleting] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const groupEnsuredRef = useRef(false);

  // Ensure Teachers Group Chat exists on first load
  useEffect(() => {
    if (!account || groupEnsuredRef.current) return;
    const hasGroup = data.conversations.some((c) => c.id === GROUP_TEACHERS_CONVERSATION_ID);
    if (!hasGroup) {
      groupEnsuredRef.current = true;
      ensureGroupConversation().catch(() => {
        groupEnsuredRef.current = false;
      });
    } else {
      groupEnsuredRef.current = true;
    }
  }, [account, data.conversations]);

  const groupConversation = useMemo<Conversation>(() => {
    return (
      data.conversations.find((c) => c.id === GROUP_TEACHERS_CONVERSATION_ID) || {
        id: GROUP_TEACHERS_CONVERSATION_ID,
        conversationType: 'group',
        title: 'Teachers Group Chat',
        participantUids: [],
        participantLabels: ['All Active Faculty'],
      }
    );
  }, [data.conversations]);

  const privateConversations = useMemo(() => {
    if (mode === 'admin') return [];
    return data.conversations
      .filter((c) => c.conversationType === 'private')
      .sort((a, b) => toMillis(b.updatedAt) - toMillis(a.updatedAt));
  }, [data.conversations, mode]);

  const activeConversation = useMemo<Conversation>(() => {
    if (selectedConvId === GROUP_TEACHERS_CONVERSATION_ID || mode === 'admin') {
      return groupConversation;
    }
    return (
      privateConversations.find((c) => c.id === selectedConvId) || groupConversation
    );
  }, [selectedConvId, mode, groupConversation, privateConversations]);

  // Read tracking lookup for teacher unread badges
  const readTimestampMap = useMemo(() => {
    const map = new Map<string, number>();
    data.messageReads.forEach((r) => {
      map.set(r.conversationId, toMillis(r.lastReadAt));
    });
    return map;
  }, [data.messageReads]);

  const isConversationUnread = (conv: Conversation): boolean => {
    if (mode !== 'teacher' || !account) return false;
    if (!conv.lastMessageAt || conv.lastMessageSenderId === account.uid) return false;
    const msgTime = toMillis(conv.lastMessageAt);
    const lastRead = readTimestampMap.get(conv.id) || 0;
    return msgTime > lastRead;
  };

  // Helper to get the other teacher's display name for private 1-on-1 conversations
  const getOtherParticipantLabel = (conv: Conversation): string => {
    if (!account) return conv.title || 'Private Chat';
    const otherIdx = conv.participantUids.findIndex((u) => u !== account.uid);
    if (otherIdx >= 0 && conv.participantLabels[otherIdx]) {
      return conv.participantLabels[otherIdx];
    }
    return conv.title || 'Private Chat';
  };

  // Active teachers available for direct messaging (excluding self and accounts without UID)
  const directoryTeachers = useMemo(() => {
    if (mode !== 'teacher' || !account) return [];
    const q = directorySearch.trim().toLowerCase();
    return data.teacherDirectory
      .filter((t) => t.status === 'active' && Boolean(t.uid) && t.uid !== account.uid)
      .filter((t) =>
        q
          ? t.name.toLowerCase().includes(q) ||
            t.employeeId.toLowerCase().includes(q) ||
            (t.subject || '').toLowerCase().includes(q)
          : true
      );
  }, [data.teacherDirectory, mode, account, directorySearch]);

  // Subscribe to messages for the active conversation with exact rule-aligned filters
  useEffect(() => {
    if (!account || !activeConversation) {
      setMessages([]);
      return;
    }

    setLoadingMessages(true);
    const baseQuery =
      activeConversation.conversationType === 'group'
        ? query(
            collection(db, 'messages'),
            where('conversationId', '==', activeConversation.id),
            where('conversationType', '==', 'group')
          )
        : query(
            collection(db, 'messages'),
            where('conversationId', '==', activeConversation.id),
            where('conversationType', '==', 'private'),
            where('participantUids', 'array-contains', account.uid)
          );

    const unsub = onSnapshot(
      baseQuery,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as ChatMessage);
        list.sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
        setMessages(list);
        setLoadingMessages(false);

        if (mode === 'teacher') {
          markConversationRead(activeConversation.id, account.uid).catch(() => {});
        }
      },
      (err) => {
        setLoadingMessages(false);
        handleFirestoreError(err, OperationType.LIST, 'messages');
      }
    );

    return () => unsub();
  }, [account, activeConversation.id, activeConversation.conversationType, mode]);

  // Mark read on conversation switch and scroll to bottom
  useEffect(() => {
    if (mode === 'teacher' && account && activeConversation.id) {
      markConversationRead(activeConversation.id, account.uid).catch(() => {});
    }
  }, [activeConversation.id, account, mode]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeConversation.id]);

  const handleSelectConversation = (convId: string) => {
    setSelectedConvId(convId);
    setMobileShowThread(true);
    setNotice(null);
  };

  const handleStartPrivateChat = async (peer: TeacherDirectoryEntry) => {
    if (!account || !peer.uid || isOffline) return;
    setStartingDmUid(peer.uid);
    setNotice(null);
    try {
      const conv = await getOrCreatePrivateConversation(
        { uid: account.uid, name: account.displayName },
        { uid: peer.uid, name: peer.name }
      );
      setSelectedConvId(conv.id);
      setMobileShowThread(true);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to start private conversation.',
      });
    } finally {
      setStartingDmUid(null);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!account || !messageInput.trim() || sending || isOffline) return;
    const text = messageInput.trim();
    setSending(true);
    setNotice(null);
    try {
      await sendChatMessage({
        conversation: activeConversation,
        sender: {
          uid: account.uid,
          name: account.displayName,
          role: account.role,
        },
        messageText: text,
      });
      setMessageInput('');
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to send message.',
      });
    } finally {
      setSending(false);
    }
  };

  const handleConfirmDeleteMessage = async () => {
    if (!deleteTarget || !account || mode !== 'admin') return;
    setDeleting(true);
    try {
      await deleteGroupMessage(deleteTarget.id, {
        uid: account.uid,
        name: account.displayName,
        role: account.role,
      });
      setDeleteTarget(null);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete message.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const activeTeacherCount = data.teacherDirectory.filter((t) => t.status === 'active').length;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {mode === 'admin' ? 'Teachers Group Chat & Moderation' : 'Teacher Messaging'}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {mode === 'admin'
              ? 'Communicate with faculty in the shared Teachers Group Chat and moderate group messages.'
              : 'Collaborate with colleagues in the Teachers Group Chat or private 1-on-1 conversations.'}
          </p>
        </div>
      </div>

      {notice && (
        <StatusNotice
          type={notice.type}
          message={notice.text}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* 2-Pane Responsive Messaging Container */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[560px] max-h-[75vh]">
        {/* Left Pane: Group Chat, Direct Messages & Directory */}
        <div
          className={cn(
            'lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col overflow-hidden bg-slate-50/40',
            mobileShowThread ? 'hidden lg:flex' : 'flex'
          )}
        >
          <div className="p-4 border-b border-slate-200 bg-white space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Conversations
            </div>

            {/* Pinned Teachers Group Chat */}
            <button
              type="button"
              onClick={() => handleSelectConversation(GROUP_TEACHERS_CONVERSATION_ID)}
              className={cn(
                'w-full text-left p-3 rounded-xl border transition-colors cursor-pointer flex items-start gap-3',
                activeConversation.id === GROUP_TEACHERS_CONVERSATION_ID
                  ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                  : 'bg-white text-slate-900 border-slate-200 hover:bg-slate-50'
              )}
            >
              <div
                className={cn(
                  'w-9 h-9 rounded-lg flex items-center justify-center shrink-0',
                  activeConversation.id === GROUP_TEACHERS_CONVERSATION_ID
                    ? 'bg-white/15 text-white'
                    : 'bg-slate-100 text-[#0B1F3A]'
                )}
              >
                <Users className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold truncate">Teachers Group Chat</span>
                  {isConversationUnread(groupConversation) && (
                    <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                  )}
                </div>
                <div
                  className={cn(
                    'text-xs truncate mt-0.5',
                    activeConversation.id === GROUP_TEACHERS_CONVERSATION_ID
                      ? 'text-slate-300'
                      : 'text-slate-500'
                  )}
                >
                  {groupConversation.lastMessage
                    ? `${groupConversation.lastMessageSenderName || 'Staff'}: ${
                        groupConversation.lastMessage
                      }`
                    : `${activeTeacherCount} active teachers · Shared channel`}
                </div>
              </div>
            </button>
          </div>

          {/* Left Pane Scrollable Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-5">
            {mode === 'admin' ? (
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 text-xs text-slate-600">
                <div className="flex items-center gap-2 font-bold text-slate-900">
                  <ShieldCheck className="w-4 h-4 text-[#0B1F3A]" />
                  <span>Teacher Privacy Enforced</span>
                </div>
                <p className="leading-relaxed">
                  Private 1-on-1 conversations between teachers are isolated to the two participating teachers only. Administrators participate in and moderate the shared Teachers Group Chat.
                </p>
              </div>
            ) : (
              <>
                {/* Existing Private Chats */}
                {privateConversations.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500 px-1">
                      Direct Messages ({privateConversations.length})
                    </div>
                    <div className="space-y-1.5">
                      {privateConversations.map((conv) => {
                        const selected = activeConversation.id === conv.id;
                        const unread = isConversationUnread(conv);
                        return (
                          <button
                            key={conv.id}
                            type="button"
                            onClick={() => handleSelectConversation(conv.id)}
                            className={cn(
                              'w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer flex items-center justify-between gap-2',
                              selected
                                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                                : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                            )}
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-semibold truncate">
                                {getOtherParticipantLabel(conv)}
                              </div>
                              <div
                                className={cn(
                                  'text-xs truncate',
                                  selected ? 'text-slate-300' : 'text-slate-500'
                                )}
                              >
                                {conv.lastMessage || 'No messages yet'}
                              </div>
                            </div>
                            <div className="flex flex-col items-end gap-1 shrink-0">
                              {Boolean(conv.lastMessageAt) && (
                                <span
                                  className={cn(
                                    'text-[11px] font-mono tabular-nums',
                                    selected ? 'text-slate-300' : 'text-slate-400'
                                  )}
                                >
                                  {formatRelativeTimestamp(conv.lastMessageAt)}
                                </span>
                              )}
                              {unread && (
                                <span className="w-2 h-2 rounded-full bg-amber-400" />
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Faculty Directory to start private chats */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Faculty Directory
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {directoryTeachers.length} active
                    </span>
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={directorySearch}
                      onChange={(e) => setDirectorySearch(e.target.value)}
                      placeholder="Find a teacher..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
                    />
                  </div>

                  {directoryTeachers.length === 0 ? (
                    <div className="text-xs text-slate-500 bg-white border border-slate-200 rounded-lg p-3">
                      No other active teacher accounts found yet. Teachers appear here once their accounts are active.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {directoryTeachers.map((peer) => (
                        <button
                          key={peer.id}
                          type="button"
                          disabled={startingDmUid === peer.uid || isOffline}
                          onClick={() => handleStartPrivateChat(peer)}
                          className="w-full text-left px-3 py-2 bg-white border border-slate-200 rounded-lg hover:border-[#0B1F3A] hover:bg-slate-50 transition-colors cursor-pointer flex items-center justify-between gap-2 disabled:opacity-50"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {peer.name}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {peer.employeeId}
                              {peer.subject ? ` · ${peer.subject}` : ''}
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0B1F3A] shrink-0">
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>{startingDmUid === peer.uid ? '...' : 'Message'}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Right Pane: Active Message Thread */}
        <div
          className={cn(
            'lg:col-span-8 flex flex-col overflow-hidden bg-white',
            mobileShowThread ? 'flex' : 'hidden lg:flex'
          )}
        >
          {/* Thread Header */}
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 bg-white">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileShowThread(false)}
                className="lg:hidden p-1.5 -ml-1 text-slate-600 hover:bg-slate-100 rounded-lg"
                aria-label="Back to conversations"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div className="w-9 h-9 rounded-lg bg-slate-100 text-[#0B1F3A] flex items-center justify-center shrink-0">
                {activeConversation.conversationType === 'group' ? (
                  <Users className="w-4 h-4" />
                ) : (
                  <Lock className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 truncate">
                  {activeConversation.conversationType === 'group'
                    ? 'Teachers Group Chat'
                    : getOtherParticipantLabel(activeConversation)}
                </div>
                <div className="text-xs text-slate-500 truncate">
                  {activeConversation.conversationType === 'group'
                    ? `Shared faculty channel · ${activeTeacherCount} active teacher(s)`
                    : 'Private teacher-to-teacher conversation'}
                </div>
              </div>
            </div>
          </div>

          {/* Messages Scroll Area */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-slate-50/50">
            {loadingMessages ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Loading messages...
              </div>
            ) : messages.length === 0 ? (
              <EmptyState
                icon={<MessageSquare className="w-6 h-6" />}
                title="No messages yet"
                description={
                  activeConversation.conversationType === 'group'
                    ? 'Start a discussion in the Teachers Group Chat below.'
                    : 'Send a direct message to start this private conversation.'
                }
              />
            ) : (
              messages.map((msg) => {
                const isMine = msg.senderId === account?.uid;
                return (
                  <div
                    key={msg.id}
                    className={cn(
                      'flex flex-col max-w-[85%] sm:max-w-[75%]',
                      isMine ? 'ml-auto items-end' : 'mr-auto items-start'
                    )}
                  >
                    <div className="flex items-center gap-2 mb-1 px-1">
                      <span className="text-[11px] font-semibold text-slate-600">
                        {isMine ? 'You' : msg.senderName}
                      </span>
                      <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                        {formatRelativeTimestamp(msg.createdAt)}
                      </span>
                      {mode === 'admin' && activeConversation.conversationType === 'group' && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(msg)}
                          className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                          title="Delete message from group chat"
                          aria-label="Delete message"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    <div
                      className={cn(
                        'px-3.5 py-2.5 rounded-xl text-sm whitespace-pre-wrap break-words',
                        isMine
                          ? 'bg-[#0B1F3A] text-white'
                          : 'bg-white border border-slate-200 text-slate-800'
                      )}
                    >
                      {msg.messageText}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Message Input Bar */}
          <form
            onSubmit={handleSendMessage}
            className="p-3 sm:p-4 border-t border-slate-200 bg-white flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={messageInput}
              onChange={(e) => setMessageInput(e.target.value)}
              placeholder={
                isOffline
                  ? 'Offline — reconnect to send messages'
                  : activeConversation.conversationType === 'group'
                  ? 'Message Teachers Group Chat...'
                  : `Message ${getOtherParticipantLabel(activeConversation)}...`
              }
              disabled={sending || isOffline}
              maxLength={2000}
              className="flex-1 px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A] disabled:bg-slate-50"
            />
            <button
              type="submit"
              disabled={!messageInput.trim() || sending || isOffline}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#0B1F3A] text-white text-sm font-semibold rounded-lg hover:bg-[#132E53] disabled:opacity-50 cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">{sending ? 'Sending...' : 'Send'}</span>
            </button>
          </form>
        </div>
      </div>

      {/* Admin Group Message Moderation Dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Group Message"
        message={
          deleteTarget
            ? `Remove this message from ${deleteTarget.senderName}? This action is logged in Audit History.`
            : ''
        }
        confirmLabel="Delete Message"
        variant="danger"
        busy={deleting}
        onConfirm={handleConfirmDeleteMessage}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
