import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Lock,
  LogIn,
  MessageSquare,
  Mic,
  Pin,
  Plus,
  Search,
  Send,
  Square,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useRegion } from '../context/RegionContext';
import {
  canUseDirectFirestoreClient,
  createClientDirectChatId,
  formatChatTime,
  formatVoiceDuration,
  mirrorChatRoomToFirestore,
  mirrorMessageToFirestore,
  PINNED_JOBS_CHAT_ID,
  PINNED_JOBS_CHAT_NAME,
  subscribeFirestoreChatProfiles,
  subscribeFirestoreChats,
  subscribeFirestoreMessages,
  syncPresenceToFirestore,
  type ChatCreatorProfile,
  type ChatMessage,
  type ChatRoom,
} from '../lib/communityChatClient';

interface ChatListEntry {
  key: string;
  kind: 'chat' | 'creator';
  chat?: ChatRoom;
  creator?: ChatCreatorProfile;
  title: string;
  subtitle: string;
  timeLabel: string;
  sortMs: number;
  photoURL?: string;
  isGroup: boolean;
  isPinned: boolean;
  isOnline: boolean;
}

const AvatarView: React.FC<{
  name: string;
  photoURL?: string;
  isGroup?: boolean;
  isPinnedJobs?: boolean;
  isOnline?: boolean;
  sizeClass?: string;
}> = ({ name, photoURL, isGroup, isPinnedJobs, isOnline, sizeClass = 'w-11 h-11' }) => {
  const [imgError, setImgError] = useState(false);

  const initials = useMemo(() => {
    const clean = String(name || 'C').trim();
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  }, [name]);

  return (
    <div className={`relative shrink-0 ${sizeClass}`}>
      {isPinnedJobs ? (
        <div className="w-full h-full rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-xs border-2 border-emerald-200">
          <Users className="w-5 h-5" />
        </div>
      ) : isGroup ? (
        <div className="w-full h-full rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-xs border border-emerald-300">
          <Users className="w-5 h-5" />
        </div>
      ) : photoURL && !imgError ? (
        <img
          src={photoURL}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full rounded-full object-cover border border-slate-200 bg-slate-100"
        />
      ) : (
        <div className="w-full h-full rounded-full bg-blue-700 text-white font-bold text-sm flex items-center justify-center border border-blue-200">
          {initials}
        </div>
      )}
      {isOnline && !isGroup && (
        <span
          aria-label="Online"
          className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-white"
        />
      )}
    </div>
  );
};

export const ChatView: React.FC = () => {
  const {
    user,
    customerProfile,
    isOwner,
    isAuthenticated,
    loading: authLoading,
    activeToken,
    getFreshToken,
    setAuthModalOpen,
  } = useAuth();
  const { selectedCountry } = useRegion();

  const currentUid = user?.uid || customerProfile?.uid || '';
  const currentName =
    customerProfile?.displayName ||
    user?.displayName ||
    user?.email?.split('@')[0] ||
    'Creator';
  const currentPhotoUrl = user?.photoURL || undefined;

  const [chats, setChats] = useState<ChatRoom[]>([]);
  const [creators, setCreators] = useState<ChatCreatorProfile[]>([]);
  const [messagesByChat, setMessagesByChat] = useState<Record<string, ChatMessage[]>>({});
  const [selectedChatId, setSelectedChatId] = useState<string>(PINNED_JOBS_CHAT_ID);
  const [mobilePanel, setMobilePanel] = useState<'list' | 'room'>('list');

  const [searchQuery, setSearchQuery] = useState('');
  const [draftText, setDraftText] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [chatError, setChatError] = useState<string | null>(null);

  // Create New Group Modal state
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [selectedGroupMembers, setSelectedGroupMembers] = useState<string[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);

  // Voice Note recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);
  const recordingStartMsRef = useRef<number>(0);
  const cancelRecordingRef = useRef<boolean>(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const mergeChats = useCallback((incoming: ChatRoom[]) => {
    setChats((prev) => {
      const map = new Map<string, ChatRoom>();
      for (const c of prev) map.set(c.id, c);
      for (const c of incoming) {
        const old = map.get(c.id);
        if (!old || (c.lastMessageMs || 0) >= (old.lastMessageMs || 0)) {
          map.set(c.id, c);
        }
      }
      return Array.from(map.values()).sort((a, b) => {
        if (a.id === PINNED_JOBS_CHAT_ID || a.isPinned) return -1;
        if (b.id === PINNED_JOBS_CHAT_ID || b.isPinned) return 1;
        return (b.lastMessageMs || 0) - (a.lastMessageMs || 0);
      });
    });
  }, []);

  const mergeCreators = useCallback((incoming: ChatCreatorProfile[]) => {
    setCreators((prev) => {
      const map = new Map<string, ChatCreatorProfile>();
      for (const p of prev) map.set(p.uid, p);
      for (const p of incoming) {
        if (p.uid && p.uid !== currentUid) {
          map.set(p.uid, p);
        }
      }
      return Array.from(map.values()).sort((a, b) => {
        if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
        return a.displayName.localeCompare(b.displayName);
      });
    });
  }, [currentUid]);

  const appendMessageToChat = useCallback((msg: ChatMessage) => {
    if (!msg?.id || !msg?.chatId) return;
    setMessagesByChat((prev) => {
      const existing = prev[msg.chatId] || [];
      if (existing.some((m) => m.id === msg.id)) {
        return prev;
      }
      const next = [...existing, msg].sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
      return { ...prev, [msg.chatId]: next };
    });
  }, []);

  // 1. Bootstrap chats + creators + SSE real-time stream + presence heartbeat
  useEffect(() => {
    if (!isAuthenticated || !currentUid) {
      setLoadingInitial(false);
      return;
    }

    let cancelled = false;
    let eventSource: EventSource | null = null;

    const init = async () => {
      setLoadingInitial(true);
      try {
        const token = (await getFreshToken()) || activeToken;
        if (!token || cancelled) {
          setLoadingInitial(false);
          return;
        }

        const res = await fetch('/api/community-chat/bootstrap', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!cancelled && data?.success) {
          if (Array.isArray(data.chats)) mergeChats(data.chats);
          if (Array.isArray(data.creators)) mergeCreators(data.creators);
        }

        if (canUseDirectFirestoreClient(currentUid)) {
          void syncPresenceToFirestore({
            uid: currentUid,
            displayName: currentName,
            photoURL: currentPhotoUrl,
            countryCode: customerProfile?.countryCode || selectedCountry.code,
            role: isOwner ? 'owner' : 'customer',
            isOnline: true,
          });
        }

        if (!cancelled) {
          const streamUrl = `/api/community-chat/stream?token=${encodeURIComponent(token)}`;
          eventSource = new EventSource(streamUrl);

          eventSource.addEventListener('message', (ev: MessageEvent) => {
            try {
              const msg = JSON.parse(ev.data) as ChatMessage;
              appendMessageToChat(msg);
            } catch {}
          });

          eventSource.addEventListener('chat', (ev: MessageEvent) => {
            try {
              const chat = JSON.parse(ev.data) as ChatRoom;
              mergeChats([chat]);
            } catch {}
          });

          eventSource.addEventListener('profile', (ev: MessageEvent) => {
            try {
              const prof = JSON.parse(ev.data) as ChatCreatorProfile;
              mergeCreators([prof]);
            } catch {}
          });
        }
      } catch {
        // Non-blocking
      } finally {
        if (!cancelled) setLoadingInitial(false);
      }
    };

    void init();

    const heartbeat = window.setInterval(async () => {
      try {
        const token = (await getFreshToken()) || activeToken;
        if (!token) return;
        await fetch('/api/community-chat/presence', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            displayName: currentName,
            photoURL: currentPhotoUrl,
            countryCode: customerProfile?.countryCode || selectedCountry.code,
            isOnline: true,
          }),
        });
        if (canUseDirectFirestoreClient(currentUid)) {
          void syncPresenceToFirestore({
            uid: currentUid,
            displayName: currentName,
            photoURL: currentPhotoUrl,
            countryCode: customerProfile?.countryCode || selectedCountry.code,
            role: isOwner ? 'owner' : 'customer',
            isOnline: true,
          });
        }
      } catch {}
    }, 60000);

    return () => {
      cancelled = true;
      window.clearInterval(heartbeat);
      eventSource?.close();
    };
  }, [
    isAuthenticated,
    currentUid,
    currentName,
    currentPhotoUrl,
    customerProfile?.countryCode,
    selectedCountry.code,
    isOwner,
    activeToken,
    getFreshToken,
    mergeChats,
    mergeCreators,
    appendMessageToChat,
  ]);

  // 2. Direct Firestore real-time listeners for verified Google users
  useEffect(() => {
    if (!isAuthenticated || !currentUid || !canUseDirectFirestoreClient(currentUid)) {
      return;
    }
    const unsubProfiles = subscribeFirestoreChatProfiles(currentUid, mergeCreators);
    const unsubChats = subscribeFirestoreChats(currentUid, mergeChats);
    return () => {
      unsubProfiles();
      unsubChats();
    };
  }, [isAuthenticated, currentUid, mergeCreators, mergeChats]);

  const activeChat = useMemo(() => {
    return (
      chats.find((c) => c.id === selectedChatId) ||
      chats.find((c) => c.id === PINNED_JOBS_CHAT_ID) || {
        id: PINNED_JOBS_CHAT_ID,
        name: PINNED_JOBS_CHAT_NAME,
        isGroup: true,
        isPinned: true,
        isPublicGroup: true,
        participantUids: ['system'],
        createdBy: 'system',
        lastMessage: 'Welcome to Gideon Global Tasks - Jobs!',
        lastMessageType: 'system' as const,
        lastMessageAt: new Date().toISOString(),
        lastMessageMs: Date.now(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
    );
  }, [chats, selectedChatId]);

  // 3. Fetch & subscribe to messages for active chat room
  useEffect(() => {
    if (!isAuthenticated || !currentUid || !activeChat?.id) return;

    let cancelled = false;
    const loadHistory = async () => {
      try {
        const token = (await getFreshToken()) || activeToken;
        if (!token) return;
        const res = await fetch(`/api/community-chat/chats/${encodeURIComponent(activeChat.id)}/messages`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (!cancelled && data?.success && Array.isArray(data.messages)) {
          setMessagesByChat((prev) => {
            const existing = prev[activeChat.id] || [];
            const map = new Map<string, ChatMessage>();
            for (const m of existing) map.set(m.id, m);
            for (const m of data.messages as ChatMessage[]) map.set(m.id, m);
            const merged = Array.from(map.values()).sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
            return { ...prev, [activeChat.id]: merged };
          });
        }
      } catch {}
    };

    void loadHistory();

    let unsubFs: (() => void) | null = null;
    if (canUseDirectFirestoreClient(currentUid)) {
      unsubFs = subscribeFirestoreMessages(
        currentUid,
        activeChat.id,
        Boolean(activeChat.isPublicGroup),
        (fsMessages) => {
          setMessagesByChat((prev) => {
            const existing = prev[activeChat.id] || [];
            const map = new Map<string, ChatMessage>();
            for (const m of existing) map.set(m.id, m);
            for (const m of fsMessages) map.set(m.id, m);
            const merged = Array.from(map.values()).sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
            return { ...prev, [activeChat.id]: merged };
          });
        }
      );
    }

    return () => {
      cancelled = true;
      unsubFs?.();
    };
  }, [isAuthenticated, currentUid, activeChat.id, activeChat.isPublicGroup, activeToken, getFreshToken]);

  const activeMessages = useMemo(
    () => messagesByChat[activeChat.id] || [],
    [messagesByChat, activeChat.id]
  );

  // Auto-scroll to newest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeMessages.length, activeChat.id, mobilePanel]);

  const creatorByUid = useMemo(() => {
    const map = new Map<string, ChatCreatorProfile>();
    for (const c of creators) map.set(c.uid, c);
    return map;
  }, [creators]);

  const getChatDisplayInfo = useCallback(
    (chat: ChatRoom) => {
      if (chat.id === PINNED_JOBS_CHAT_ID || chat.isPinned) {
        return {
          title: PINNED_JOBS_CHAT_NAME,
          photoURL: undefined,
          isOnline: true,
          statusText: `${Math.max(1, creators.filter((c) => c.isOnline).length + 1)} online · Pinned Jobs Group`,
        };
      }
      if (chat.isGroup) {
        const onlineMembers = chat.participantUids.filter(
          (uid) => uid === currentUid || creatorByUid.get(uid)?.isOnline
        ).length;
        return {
          title: chat.name,
          photoURL: undefined,
          isOnline: onlineMembers > 0,
          statusText: `${chat.participantUids.length} members · ${onlineMembers} online`,
        };
      }
      const otherUid = chat.participantUids.find((u) => u !== currentUid) || '';
      const creator = creatorByUid.get(otherUid);
      const meta = chat.participantMeta?.[otherUid];
      const title = creator?.displayName || meta?.displayName || chat.name || 'Creator';
      const photoURL = creator?.photoURL || meta?.photoURL;
      const isOnline = Boolean(creator?.isOnline);
      return {
        title,
        photoURL,
        isOnline,
        statusText: isOnline
          ? 'Online'
          : creator?.lastSeenAt
          ? `Last seen ${formatChatTime(creator.lastSeenAt)}`
          : 'Offline',
      };
    },
    [creators, creatorByUid, currentUid]
  );

  // Build unified WhatsApp Chat List: Pinned Jobs Group ALWAYS #1 + Other chats & creators below
  const chatListEntries = useMemo<ChatListEntry[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const pinnedChat = chats.find((c) => c.id === PINNED_JOBS_CHAT_ID) || {
      id: PINNED_JOBS_CHAT_ID,
      name: PINNED_JOBS_CHAT_NAME,
      isGroup: true,
      isPinned: true,
      isPublicGroup: true,
      participantUids: ['system'],
      createdBy: 'system',
      lastMessage: 'Welcome to Gideon Global Tasks - Jobs!',
      lastMessageType: 'system' as const,
      lastMessageAt: new Date().toISOString(),
      lastMessageMs: Date.now(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const pinnedEntry: ChatListEntry = {
      key: `chat:${pinnedChat.id}`,
      kind: 'chat',
      chat: pinnedChat,
      title: PINNED_JOBS_CHAT_NAME,
      subtitle:
        pinnedChat.lastSenderName && pinnedChat.lastMessageType !== 'system'
          ? `${pinnedChat.lastSenderName}: ${pinnedChat.lastMessage}`
          : pinnedChat.lastMessage,
      timeLabel: formatChatTime(pinnedChat.lastMessageAt),
      sortMs: Number.MAX_SAFE_INTEGER,
      isGroup: true,
      isPinned: true,
      isOnline: true,
    };

    const existingDmPartnerUids = new Set<string>();
    const otherEntries: ChatListEntry[] = [];

    for (const chat of chats) {
      if (chat.id === PINNED_JOBS_CHAT_ID || chat.isPinned) continue;
      if (!chat.isGroup) {
        const partnerUid = chat.participantUids.find((u) => u !== currentUid);
        if (partnerUid) existingDmPartnerUids.add(partnerUid);
      }
      const info = getChatDisplayInfo(chat);
      otherEntries.push({
        key: `chat:${chat.id}`,
        kind: 'chat',
        chat,
        title: info.title,
        subtitle:
          chat.lastSenderName && chat.isGroup && chat.lastMessageType !== 'system'
            ? `${chat.lastSenderName}: ${chat.lastMessage}`
            : chat.lastMessage,
        timeLabel: formatChatTime(chat.lastMessageAt),
        sortMs: chat.lastMessageMs || 0,
        photoURL: info.photoURL,
        isGroup: chat.isGroup,
        isPinned: false,
        isOnline: info.isOnline,
      });
    }

    for (const creator of creators) {
      if (existingDmPartnerUids.has(creator.uid)) continue;
      otherEntries.push({
        key: `creator:${creator.uid}`,
        kind: 'creator',
        creator,
        title: creator.displayName,
        subtitle: creator.isOnline ? 'Online · Tap to start chat' : 'Tap to message creator',
        timeLabel: formatChatTime(creator.lastSeenAt),
        sortMs: Date.parse(creator.lastSeenAt || '') || 0,
        photoURL: creator.photoURL,
        isGroup: false,
        isPinned: false,
        isOnline: creator.isOnline,
      });
    }

    otherEntries.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'chat' ? -1 : 1;
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      return b.sortMs - a.sortMs;
    });

    const filteredOthers = q
      ? otherEntries.filter(
          (entry) =>
            entry.title.toLowerCase().includes(q) ||
            entry.subtitle.toLowerCase().includes(q)
        )
      : otherEntries;

    // Pinned group "Gideon Global Tasks - Jobs" is ALWAYS pinned at the very top
    return [pinnedEntry, ...filteredOthers];
  }, [chats, creators, searchQuery, currentUid, getChatDisplayInfo]);

  const handleOpenEntry = async (entry: ChatListEntry) => {
    setChatError(null);
    if (entry.kind === 'chat' && entry.chat) {
      setSelectedChatId(entry.chat.id);
      setMobilePanel('room');
      return;
    }

    if (entry.kind === 'creator' && entry.creator) {
      const target = entry.creator;
      const directId = createClientDirectChatId(currentUid, target.uid);
      const existing = chats.find((c) => c.id === directId);
      if (existing) {
        setSelectedChatId(existing.id);
        setMobilePanel('room');
        return;
      }

      try {
        const token = (await getFreshToken()) || activeToken;
        if (!token) {
          setAuthModalOpen(true);
          return;
        }
        const res = await fetch('/api/community-chat/chats/direct', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            targetUid: target.uid,
            targetName: target.displayName,
            targetPhotoUrl: target.photoURL,
          }),
        });
        const data = await res.json();
        if (data?.success && data.chat) {
          const createdChat = data.chat as ChatRoom;
          mergeChats([createdChat]);
          setSelectedChatId(createdChat.id);
          setMobilePanel('room');
          if (canUseDirectFirestoreClient(currentUid)) {
            void mirrorChatRoomToFirestore(createdChat, currentUid);
          }
        } else {
          setChatError(data?.error || 'Could not open chat with this creator.');
        }
      } catch {
        setChatError('Network issue opening chat. Please retry.');
      }
    }
  };

  const handleSendTextMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = draftText.trim();
    if (!clean || sending || !currentUid) return;

    setChatError(null);
    setSending(true);
    setDraftText('');

    const msgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    const optimisticMsg: ChatMessage = {
      id: msgId,
      chatId: activeChat.id,
      senderUid: currentUid,
      senderName: currentName,
      ...(currentPhotoUrl ? { senderPhotoUrl: currentPhotoUrl } : {}),
      type: 'text',
      text: clean,
      isPublicChat: Boolean(activeChat.isPublicGroup),
      chatParticipantUids: Array.from(new Set([...(activeChat.participantUids || []), currentUid])).slice(0, 50),
      createdAt: nowIso,
      createdAtMs: nowMs,
    };

    appendMessageToChat(optimisticMsg);

    try {
      const token = (await getFreshToken()) || activeToken;
      if (!token) {
        setAuthModalOpen(true);
        setSending(false);
        return;
      }

      const res = await fetch('/api/community-chat/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          messageId: msgId,
          chatId: activeChat.id,
          senderName: currentName,
          senderPhotoUrl: currentPhotoUrl,
          type: 'text',
          text: clean,
        }),
      });
      const data = await res.json();
      if (data?.success && data.chat && data.message) {
        mergeChats([data.chat]);
        appendMessageToChat(data.message);
        if (canUseDirectFirestoreClient(currentUid)) {
          void mirrorMessageToFirestore(data.chat, data.message, currentUid);
        }
      } else {
        setChatError(data?.error || 'Could not send message.');
      }
    } catch {
      setChatError('Message delivery failed. Please check your connection.');
    } finally {
      setSending(false);
    }
  };

  const stopRecordingCleanup = () => {
    if (recordingTimerRef.current) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    setIsRecording(false);
    setRecordingSeconds(0);
  };

  const handleToggleVoiceRecording = async () => {
    setChatError(null);
    if (isRecording) {
      cancelRecordingRef.current = false;
      mediaRecorderRef.current?.stop();
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setChatError('Voice note recording is not supported on this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      cancelRecordingRef.current = false;
      recordingStartMsRef.current = Date.now();
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const elapsedSec = Math.max(1, Math.round((Date.now() - recordingStartMsRef.current) / 1000));
        stopRecordingCleanup();

        if (cancelRecordingRef.current || audioChunksRef.current.length === 0) {
          audioChunksRef.current = [];
          return;
        }

        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        audioChunksRef.current = [];
        if (blob.size < 200) return;

        setSending(true);
        try {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(String(reader.result || ''));
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });

          const token = (await getFreshToken()) || activeToken;
          if (!token) {
            setAuthModalOpen(true);
            setSending(false);
            return;
          }

          const uploadRes = await fetch('/api/community-chat/voice-note', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ audioDataUrl: dataUrl }),
          });
          const uploadData = await uploadRes.json();
          if (!uploadData?.success || !uploadData.audioUrl) {
            setChatError(uploadData?.error || 'Could not upload voice note.');
            setSending(false);
            return;
          }

          const msgId = `vn_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
          const sendRes = await fetch('/api/community-chat/messages', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              messageId: msgId,
              chatId: activeChat.id,
              senderName: currentName,
              senderPhotoUrl: currentPhotoUrl,
              type: 'voice',
              text: `Voice note (${elapsedSec}s)`,
              audioUrl: uploadData.audioUrl,
              audioDurationSec: elapsedSec,
            }),
          });
          const sendData = await sendRes.json();
          if (sendData?.success && sendData.chat && sendData.message) {
            mergeChats([sendData.chat]);
            appendMessageToChat(sendData.message);
            if (canUseDirectFirestoreClient(currentUid)) {
              void mirrorMessageToFirestore(sendData.chat, sendData.message, currentUid);
            }
          } else {
            setChatError(sendData?.error || 'Could not send voice note.');
          }
        } catch {
          setChatError('Failed to send voice note. Please try again.');
        } finally {
          setSending(false);
        }
      };

      recorder.start(250);
      setIsRecording(true);
      setRecordingSeconds(0);
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev >= 59) {
            recorder.stop();
            return 60;
          }
          return prev + 1;
        });
      }, 1000);
    } catch {
      setChatError('Microphone permission denied. Allow mic access in browser settings to send voice notes.');
    }
  };

  const handleCancelVoiceRecording = () => {
    cancelRecordingRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopRecordingCleanup();
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim() || selectedGroupMembers.length === 0 || creatingGroup) return;

    setCreatingGroup(true);
    setChatError(null);
    try {
      const token = (await getFreshToken()) || activeToken;
      if (!token) {
        setAuthModalOpen(true);
        return;
      }
      const res = await fetch('/api/community-chat/chats/group', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: newGroupName.trim(),
          memberUids: selectedGroupMembers,
        }),
      });
      const data = await res.json();
      if (data?.success && data.chat) {
        const createdGroup = data.chat as ChatRoom;
        mergeChats([createdGroup]);
        setSelectedChatId(createdGroup.id);
        setMobilePanel('room');
        setGroupModalOpen(false);
        setNewGroupName('');
        setSelectedGroupMembers([]);
        if (canUseDirectFirestoreClient(currentUid)) {
          void mirrorChatRoomToFirestore(createdGroup, currentUid);
        }
      } else {
        setChatError(data?.error || 'Could not create group.');
      }
    } catch {
      setChatError('Network issue creating group. Please try again.');
    } finally {
      setCreatingGroup(false);
    }
  };

  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) window.clearInterval(recordingTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        cancelRecordingRef.current = true;
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  if (authLoading) {
    return (
      <div className="bg-white rounded-3xl border border-blue-200 shadow-xl p-8 text-center text-slate-600">
        Loading Chat...
      </div>
    );
  }

  // Requirement 1: Only logged-in users can chat. Show "Login to Chat" button that goes to login page/modal.
  if (!isAuthenticated) {
    return (
      <section className="max-w-xl mx-auto my-6 bg-white rounded-3xl border border-blue-200 shadow-2xl overflow-hidden">
        <div className="bg-blue-900 px-6 py-6 text-white flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-600 flex items-center justify-center shrink-0 shadow-md">
            <MessageSquare className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight">Gideon Global Tasks Chat</h1>
            <p className="text-xs text-blue-100 mt-0.5">
              Real-time messaging, voice notes &amp; creator groups
            </p>
          </div>
        </div>

        <div className="p-6 sm:p-8 text-center space-y-5">
          <div className="w-16 h-16 rounded-full bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h2 className="text-lg font-bold text-slate-900">Sign in required to access Chat</h2>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Log in with your portal mobile account or Google account to join{' '}
              <strong>Gideon Global Tasks - Jobs</strong> and message other creators in real time.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="w-full sm:w-auto min-h-[48px] px-8 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 shadow-md transition-colors cursor-pointer"
          >
            <LogIn className="w-5 h-5" />
            <span>Login to Chat</span>
          </button>
        </div>
      </section>
    );
  }

  const activeInfo = getChatDisplayInfo(activeChat);

  return (
    <section
      aria-label="Community Chat Workspace"
      className="bg-white rounded-2xl md:rounded-3xl border border-blue-200/80 shadow-2xl overflow-hidden flex flex-col w-full max-w-full h-[calc(100dvh-10.5rem)] min-h-[520px] max-h-[820px]"
    >
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* LEFT PANEL: CHAT LIST (Always visible on md+ desktop; toggled on mobile) */}
        <aside
          className={`${
            mobilePanel === 'list' ? 'flex' : 'hidden'
          } md:flex flex-col w-full md:w-[340px] lg:w-[370px] shrink-0 border-r border-slate-200 bg-white min-w-0 h-full`}
        >
          {/* Chat List Header (matches website blue-900 + green + button) */}
          <div className="px-4 py-3 bg-blue-900 text-white flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <AvatarView
                name={currentName}
                photoURL={currentPhotoUrl}
                isOnline={true}
                sizeClass="w-10 h-10"
              />
              <div className="min-w-0">
                <h1 className="text-base font-extrabold leading-tight truncate">Chats</h1>
                <p className="text-[11px] text-blue-200 truncate">{currentName} · Online</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setGroupModalOpen(true)}
              aria-label="Create new group"
              title="Create New Group"
              className="min-w-[44px] min-h-[44px] px-3 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center gap-1 shadow-sm transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-5 h-5" />
              <span className="text-xs hidden sm:inline">Group</span>
            </button>
          </div>

          {/* Search Bar */}
          <div className="p-2.5 bg-slate-50 border-b border-slate-200 shrink-0">
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search creators or chats..."
                aria-label="Search users and chats"
                className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-xl text-slate-900 placeholder:text-slate-400 focus:border-blue-600 outline-hidden"
              />
            </div>
          </div>

          {/* Chat List Scroll Area */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {loadingInitial && chatListEntries.length <= 1 && (
              <div className="px-4 py-3 text-xs text-slate-500">Syncing creators &amp; chats...</div>
            )}

            {chatListEntries.map((entry) => {
              const isSelected =
                entry.kind === 'chat' && entry.chat?.id === activeChat.id;
              return (
                <button
                  key={entry.key}
                  type="button"
                  onClick={() => void handleOpenEntry(entry)}
                  className={`w-full min-h-[68px] px-3.5 py-3 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-blue-50 border-l-4 border-l-blue-700'
                      : entry.isPinned
                      ? 'bg-emerald-50/50 hover:bg-emerald-50'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <AvatarView
                    name={entry.title}
                    photoURL={entry.photoURL}
                    isGroup={entry.isGroup}
                    isPinnedJobs={entry.isPinned}
                    isOnline={entry.isOnline}
                    sizeClass="w-12 h-12"
                  />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900 truncate flex items-center gap-1.5">
                        {entry.isPinned && (
                          <Pin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        )}
                        <span className="truncate">{entry.title}</span>
                      </span>
                      <span className="text-[11px] font-medium text-slate-500 whitespace-nowrap shrink-0">
                        {entry.timeLabel}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 truncate mt-0.5">
                      {entry.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}

            {!loadingInitial && creators.length === 0 && (
              <div className="p-4 text-center text-xs text-slate-500">
                Other registered creators will appear here automatically as they join.
              </div>
            )}
          </div>
        </aside>

        {/* RIGHT PANEL: CHAT ROOM (Always visible on md+ desktop; active when tapped on mobile) */}
        <div
          className={`${
            mobilePanel === 'room' ? 'flex' : 'hidden'
          } md:flex flex-1 flex-col min-w-0 h-full bg-[#efeae2]`}
        >
          {/* Chat Room Top Bar */}
          <div className="px-3 sm:px-4 py-2.5 bg-blue-900 text-white flex items-center justify-between gap-2 shrink-0 border-b border-blue-800">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobilePanel('list')}
                aria-label="Back to chat list"
                className="md:hidden min-w-[44px] min-h-[44px] -ml-1 rounded-full flex items-center justify-center text-white hover:bg-blue-800 transition-colors cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>

              <AvatarView
                name={activeInfo.title}
                photoURL={activeInfo.photoURL}
                isGroup={activeChat.isGroup}
                isPinnedJobs={activeChat.id === PINNED_JOBS_CHAT_ID}
                isOnline={activeInfo.isOnline}
                sizeClass="w-10 h-10"
              />

              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold leading-tight truncate">
                  {activeInfo.title}
                </h2>
                <div className="flex items-center gap-1.5 text-[11px] text-blue-100 truncate">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      activeInfo.isOnline ? 'bg-emerald-400' : 'bg-slate-400'
                    }`}
                  />
                  <span className="truncate">{activeInfo.statusText}</span>
                </div>
              </div>
            </div>
          </div>

          {chatError && (
            <div className="px-4 py-2 bg-rose-50 border-b border-rose-200 text-rose-700 text-xs flex items-center justify-between gap-2 shrink-0">
              <span>{chatError}</span>
              <button
                type="button"
                onClick={() => setChatError(null)}
                className="p-1 text-rose-600 hover:text-rose-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Middle Message Stream: Green bubbles right (me), White bubbles left (others), time below each message */}
          <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-4 space-y-3">
            {activeMessages.length === 0 ? (
              <div className="max-w-sm mx-auto my-8 bg-white/95 border border-slate-200 rounded-2xl p-5 text-center shadow-xs space-y-1.5">
                <p className="text-sm font-bold text-slate-900">{activeInfo.title}</p>
                <p className="text-xs text-slate-600">
                  Send a text message or voice note below. Messages sync in real time.
                </p>
              </div>
            ) : (
              activeMessages.map((msg) => {
                const isMine = msg.senderUid === currentUid;
                const timeStr = formatChatTime(msg.createdAt || msg.createdAtMs);
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] sm:max-w-[72%] rounded-2xl px-3.5 py-2.5 shadow-xs break-words ${
                        isMine
                          ? 'bg-emerald-600 text-white rounded-br-xs'
                          : 'bg-white text-slate-900 border border-slate-200 rounded-bl-xs'
                      }`}
                    >
                      {!isMine && activeChat.isGroup && (
                        <div className="text-[11px] font-bold text-blue-700 mb-0.5 truncate">
                          {msg.senderName}
                        </div>
                      )}

                      {msg.type === 'voice' && msg.audioUrl ? (
                        <div className="space-y-1.5 min-w-[200px] sm:min-w-[240px]">
                          <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                            <span className="flex items-center gap-1.5">
                              <Mic className="w-3.5 h-3.5 shrink-0" />
                              <span>Voice Note</span>
                            </span>
                            {msg.audioDurationSec !== undefined && (
                              <span className="font-mono text-[11px] opacity-90">
                                {formatVoiceDuration(msg.audioDurationSec)}
                              </span>
                            )}
                          </div>
                          <audio
                            controls
                            preload="metadata"
                            src={msg.audioUrl}
                            className="w-full h-9 max-w-[250px]"
                          />
                        </div>
                      ) : (
                        <p className="text-sm leading-relaxed whitespace-pre-wrap">
                          {msg.text}
                        </p>
                      )}
                    </div>

                    {/* Time below each message */}
                    <div
                      className={`flex items-center gap-1 text-[11px] text-slate-600 mt-1 px-1 ${
                        isMine ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      <span>{timeStr}</span>
                      {isMine && (
                        <CheckCheck className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Bottom Composer: Text Input, Voice Note Mic Button, Send Button */}
          <form
            onSubmit={handleSendTextMessage}
            className="px-2.5 sm:px-4 py-2.5 bg-slate-100 border-t border-slate-200 flex items-center gap-2 shrink-0"
          >
            {isRecording ? (
              <div className="flex-1 flex items-center justify-between gap-2 min-h-[46px] px-3 bg-white border border-rose-300 rounded-2xl">
                <div className="flex items-center gap-2 text-rose-600 text-xs sm:text-sm font-bold">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse" />
                  <span>Recording {formatVoiceDuration(recordingSeconds)}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCancelVoiceRecording}
                    aria-label="Cancel voice recording"
                    className="min-w-[40px] min-h-[40px] px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span className="hidden sm:inline">Cancel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleVoiceRecording()}
                    aria-label="Send voice note"
                    className="min-w-[44px] min-h-[40px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>Send</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                <input
                  type="text"
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  placeholder="Type a message..."
                  aria-label="Message text input"
                  className="flex-1 min-w-0 min-h-[46px] px-4 py-2.5 bg-white border border-slate-300 rounded-2xl text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 outline-hidden"
                />

                <button
                  type="button"
                  onClick={() => void handleToggleVoiceRecording()}
                  disabled={sending}
                  aria-label="Record Voice Note"
                  title="Record Voice Note"
                  className="min-w-[46px] min-h-[46px] rounded-full bg-blue-800 hover:bg-blue-700 text-white flex items-center justify-center shadow-xs transition-colors cursor-pointer shrink-0 disabled:opacity-60"
                >
                  <Mic className="w-5 h-5" />
                </button>

                <button
                  type="submit"
                  disabled={sending || !draftText.trim()}
                  aria-label="Send Message"
                  title="Send Message"
                  className="min-w-[46px] min-h-[46px] rounded-full bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center shadow-xs transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                >
                  <Send className="w-5 h-5" />
                </button>
              </>
            )}
          </form>
        </div>
      </div>

      {/* Create New Group Modal */}
      {groupModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-blue-950/75 backdrop-blur-xs">
          <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-blue-200 overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 bg-blue-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-emerald-600 flex items-center justify-center">
                  <Users className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="text-base font-bold">New Creator Group</h3>
                  <p className="text-[11px] text-blue-200">Select creators to add to your group</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGroupModalOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-blue-100 hover:bg-blue-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateGroup} className="p-5 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Group Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="e.g. Nairobi Video Creators"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm rounded-xl border border-slate-300 text-slate-900 focus:border-blue-600 outline-hidden"
                />
              </div>

              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-700">
                  Add Creators ({selectedGroupMembers.length} selected)
                </div>
                <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                  {creators.length === 0 ? (
                    <div className="p-4 text-xs text-slate-500 text-center">
                      No other creators registered yet.
                    </div>
                  ) : (
                    creators.map((c) => {
                      const checked = selectedGroupMembers.includes(c.uid);
                      return (
                        <label
                          key={c.uid}
                          className="min-h-[52px] px-3 py-2 flex items-center justify-between gap-3 hover:bg-slate-50 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <AvatarView
                              name={c.displayName}
                              photoURL={c.photoURL}
                              isOnline={c.isOnline}
                              sizeClass="w-9 h-9"
                            />
                            <span className="text-sm font-semibold text-slate-900 truncate">
                              {c.displayName}
                            </span>
                          </div>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setSelectedGroupMembers((prev) =>
                                e.target.checked
                                  ? [...prev, c.uid]
                                  : prev.filter((id) => id !== c.uid)
                              );
                            }}
                            className="sr-only"
                          />
                          <span
                            className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 ${
                              checked
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {checked && <Check className="w-4 h-4" />}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setGroupModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingGroup || newGroupName.trim().length < 2 || selectedGroupMembers.length === 0}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {creatingGroup ? 'Creating...' : 'Create Group'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
