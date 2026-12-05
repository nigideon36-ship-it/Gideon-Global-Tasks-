import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Response } from 'express';
import { adminDb } from './firebase-admin.ts';
import { listAllCustomerProfiles, isProtectedAdminIdentifier } from './customerAuth.ts';

export const PINNED_JOBS_CHAT_ID = 'gideon-global-tasks-jobs';
export const PINNED_JOBS_CHAT_NAME = 'Gideon Global Tasks - Jobs';

export interface ChatProfileItem {
  uid: string;
  displayName: string;
  photoURL?: string;
  countryCode?: string;
  role: 'customer' | 'owner';
  isOnline: boolean;
  lastSeenAt: string;
  updatedAt: string;
}

export interface ChatParticipantMetaEntry {
  displayName: string;
  photoURL?: string;
}

export interface ChatRoomItem {
  id: string;
  name: string;
  isGroup: boolean;
  isPinned: boolean;
  isPublicGroup: boolean;
  participantUids: string[];
  participantMeta?: Record<string, ChatParticipantMetaEntry>;
  createdBy: string;
  lastMessage: string;
  lastMessageType: 'text' | 'voice' | 'system';
  lastMessageAt: string;
  lastMessageMs: number;
  lastSenderUid?: string;
  lastSenderName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessageItem {
  id: string;
  chatId: string;
  senderUid: string;
  senderName: string;
  senderPhotoUrl?: string;
  type: 'text' | 'voice';
  text: string;
  audioUrl?: string;
  audioDurationSec?: number;
  isPublicChat: boolean;
  chatParticipantUids: string[];
  createdAt: string;
  createdAtMs: number;
}

interface CommunityChatDiskState {
  chats: ChatRoomItem[];
  messages: ChatMessageItem[];
  profiles: ChatProfileItem[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const CHAT_FILE = path.join(DATA_DIR, 'community-chat.json');
const VOICE_DIR = path.join(DATA_DIR, 'chat-voice');

const chatsById = new Map<string, ChatRoomItem>();
const messagesByChatId = new Map<string, ChatMessageItem[]>();
const profilesByUid = new Map<string, ChatProfileItem>();
const sseClients = new Map<string, Set<Response>>();

function sanitizeDocId(raw: string): string {
  return String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function buildDirectChatId(uidA: string, uidB: string): string {
  const sorted = [sanitizeDocId(uidA), sanitizeDocId(uidB)].sort();
  const joined = `dm_${sorted[0]}_${sorted[1]}`;
  if (joined.length <= 120) return joined;
  const hash = crypto.createHash('sha256').update(joined).digest('hex').slice(0, 32);
  return `dm_${hash}`;
}

export function ensurePinnedJobsGroup(): ChatRoomItem {
  const existing = chatsById.get(PINNED_JOBS_CHAT_ID);
  if (existing) {
    existing.name = PINNED_JOBS_CHAT_NAME;
    existing.isGroup = true;
    existing.isPinned = true;
    existing.isPublicGroup = true;
    return existing;
  }

  const nowIso = new Date().toISOString();
  const nowMs = Date.now();
  const jobsChat: ChatRoomItem = {
    id: PINNED_JOBS_CHAT_ID,
    name: PINNED_JOBS_CHAT_NAME,
    isGroup: true,
    isPinned: true,
    isPublicGroup: true,
    participantUids: ['system'],
    participantMeta: {},
    createdBy: 'system',
    lastMessage: 'Welcome to Gideon Global Tasks - Jobs! Discuss tasks, tips & opportunities.',
    lastMessageType: 'system',
    lastMessageAt: nowIso,
    lastMessageMs: nowMs,
    lastSenderUid: 'system',
    lastSenderName: 'Gideon Global Tasks',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  chatsById.set(jobsChat.id, jobsChat);
  persistChatStateToDisk();
  syncDocToFirestore('chats', jobsChat.id, jobsChat);
  return jobsChat;
}

function syncDocToFirestore(collectionName: string, docId: string, data: unknown) {
  if (!adminDb) return;
  try {
    adminDb
      .collection(collectionName)
      .doc(docId)
      .set(JSON.parse(JSON.stringify(data)), { merge: true })
      .catch(() => {
        // Non-blocking fallback when Admin ADC credentials are absent in preview
      });
  } catch {
    // Non-blocking
  }
}

function loadChatStateFromDisk() {
  try {
    if (!fs.existsSync(CHAT_FILE)) {
      ensurePinnedJobsGroup();
      return;
    }
    const raw = JSON.parse(fs.readFileSync(CHAT_FILE, 'utf8')) as Partial<CommunityChatDiskState>;
    if (Array.isArray(raw.chats)) {
      for (const c of raw.chats) {
        if (c && c.id) chatsById.set(c.id, c);
      }
    }
    if (Array.isArray(raw.messages)) {
      for (const m of raw.messages) {
        if (m && m.id && m.chatId) {
          const arr = messagesByChatId.get(m.chatId) || [];
          arr.push(m);
          messagesByChatId.set(m.chatId, arr);
        }
      }
      for (const [cid, arr] of messagesByChatId.entries()) {
        arr.sort((a, b) => a.createdAtMs - b.createdAtMs);
        messagesByChatId.set(cid, arr.slice(-300));
      }
    }
    if (Array.isArray(raw.profiles)) {
      for (const p of raw.profiles) {
        if (p && p.uid) profilesByUid.set(p.uid, p);
      }
    }
  } catch (err) {
    console.warn('Could not load community chat store:', (err as Error)?.message || err);
  }
  ensurePinnedJobsGroup();
}

function persistChatStateToDisk() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const allMessages: ChatMessageItem[] = [];
    for (const arr of messagesByChatId.values()) {
      allMessages.push(...arr.slice(-250));
    }
    const payload: CommunityChatDiskState = {
      chats: Array.from(chatsById.values()),
      messages: allMessages,
      profiles: Array.from(profilesByUid.values()),
    };
    fs.writeFileSync(CHAT_FILE, JSON.stringify(payload, null, 2), 'utf8');
  } catch (err) {
    console.warn('Could not persist community chat store:', (err as Error)?.message || err);
  }
}

loadChatStateFromDisk();

export async function hydrateCommunityChatFromFirestore(): Promise<void> {
  if (!adminDb) return;
  try {
    const [chatSnap, msgSnap, profSnap] = await Promise.all([
      adminDb.collection('chats').limit(100).get(),
      adminDb.collection('messages').orderBy('createdAtMs', 'desc').limit(300).get(),
      adminDb.collection('chat_profiles').limit(200).get(),
    ]);
    chatSnap.forEach((snap) => {
      const data = snap.data() as ChatRoomItem | undefined;
      if (data?.id) {
        const existing = chatsById.get(data.id);
        if (!existing || (data.lastMessageMs || 0) > (existing.lastMessageMs || 0)) {
          chatsById.set(data.id, data);
        }
      }
    });
    msgSnap.forEach((snap) => {
      const data = snap.data() as ChatMessageItem | undefined;
      if (data?.id && data?.chatId) {
        const arr = messagesByChatId.get(data.chatId) || [];
        if (!arr.some((m) => m.id === data.id)) {
          arr.push(data);
          arr.sort((a, b) => a.createdAtMs - b.createdAtMs);
          messagesByChatId.set(data.chatId, arr.slice(-300));
        }
      }
    });
    profSnap.forEach((snap) => {
      const data = snap.data() as ChatProfileItem | undefined;
      if (data?.uid) {
        profilesByUid.set(data.uid, data);
      }
    });
    ensurePinnedJobsGroup();
    persistChatStateToDisk();
  } catch {
    // Non-blocking fallback when Admin ADC credentials are absent
  }
}

export function registerChatSseClient(uid: string, res: Response): () => void {
  const existing = sseClients.get(uid) || new Set<Response>();
  existing.add(res);
  sseClients.set(uid, existing);

  return () => {
    const set = sseClients.get(uid);
    if (!set) return;
    set.delete(res);
    if (set.size === 0) {
      sseClients.delete(uid);
    }
  };
}

function emitSseToTargets(targetUids: string[] | 'all', eventName: string, payload: unknown) {
  const data = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  if (targetUids === 'all') {
    for (const set of sseClients.values()) {
      for (const res of set) {
        try {
          res.write(data);
        } catch {
          // ignore broken pipes
        }
      }
    }
    return;
  }
  const seen = new Set<Response>();
  for (const uid of targetUids) {
    const set = sseClients.get(uid);
    if (!set) continue;
    for (const res of set) {
      if (seen.has(res)) continue;
      seen.add(res);
      try {
        res.write(data);
      } catch {
        // ignore broken pipes
      }
    }
  }
}

export function touchChatUserProfile(params: {
  uid: string;
  displayName: string;
  photoURL?: string;
  countryCode?: string;
  email?: string;
  isOnline?: boolean;
}): ChatProfileItem {
  const now = new Date().toISOString();
  const prev = profilesByUid.get(params.uid);
  const role: 'customer' | 'owner' = isProtectedAdminIdentifier({ email: params.email }) ? 'owner' : 'customer';
  const cleanName = String(params.displayName || prev?.displayName || 'Creator').trim().slice(0, 100) || 'Creator';
  const cleanPhoto = params.photoURL ? String(params.photoURL).trim().slice(0, 500) : prev?.photoURL;

  const profile: ChatProfileItem = {
    uid: params.uid,
    displayName: cleanName,
    ...(cleanPhoto ? { photoURL: cleanPhoto } : {}),
    countryCode: (params.countryCode || prev?.countryCode || 'KE').toUpperCase().slice(0, 4),
    role,
    isOnline: params.isOnline !== undefined ? params.isOnline : true,
    lastSeenAt: now,
    updatedAt: now,
  };
  profilesByUid.set(profile.uid, profile);
  persistChatStateToDisk();
  syncDocToFirestore('chat_profiles', profile.uid, profile);
  emitSseToTargets('all', 'profile', profile);
  return profile;
}

export function listNonPiiCreators(currentUid?: string): ChatProfileItem[] {
  const map = new Map<string, ChatProfileItem>();
  const nowMs = Date.now();
  const ONLINE_WINDOW_MS = 3 * 60 * 1000;

  for (const cust of listAllCustomerProfiles()) {
    if (cust.banned || cust.deactivated) continue;
    const isOwner = isProtectedAdminIdentifier({ phone: cust.phone, email: cust.email, countryCode: cust.countryCode });
    const existing = profilesByUid.get(cust.uid);
    const lastSeenMs = Date.parse(existing?.lastSeenAt || cust.lastLoginAt || cust.createdAt || '') || 0;
    const isOnline = Boolean(
      sseClients.has(cust.uid) || (existing?.isOnline && nowMs - lastSeenMs < ONLINE_WINDOW_MS)
    );
    map.set(cust.uid, {
      uid: cust.uid,
      displayName: existing?.displayName || cust.displayName || 'Creator',
      ...(existing?.photoURL ? { photoURL: existing.photoURL } : {}),
      countryCode: cust.countryCode || existing?.countryCode || 'KE',
      role: isOwner ? 'owner' : 'customer',
      isOnline,
      lastSeenAt: existing?.lastSeenAt || cust.lastLoginAt || cust.createdAt,
      updatedAt: existing?.updatedAt || cust.updatedAt,
    });
  }

  for (const prof of profilesByUid.values()) {
    const lastSeenMs = Date.parse(prof.lastSeenAt || '') || 0;
    const isOnline = Boolean(sseClients.has(prof.uid) || (prof.isOnline && nowMs - lastSeenMs < ONLINE_WINDOW_MS));
    const prev = map.get(prof.uid);
    map.set(prof.uid, {
      ...(prev || prof),
      ...prof,
      isOnline,
    });
  }

  return Array.from(map.values())
    .filter((p) => !currentUid || p.uid !== currentUid)
    .sort((a, b) => {
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      if (a.role === 'owner' && b.role !== 'owner') return -1;
      if (b.role === 'owner' && a.role !== 'owner') return 1;
      return (Date.parse(b.lastSeenAt || '') || 0) - (Date.parse(a.lastSeenAt || '') || 0);
    });
}

export function listChatsForUser(uid: string): ChatRoomItem[] {
  const jobsGroup = ensurePinnedJobsGroup();
  const visible: ChatRoomItem[] = [jobsGroup];
  for (const chat of chatsById.values()) {
    if (chat.id === PINNED_JOBS_CHAT_ID) continue;
    if (chat.isPublicGroup || chat.participantUids.includes(uid)) {
      visible.push(chat);
    }
  }
  return visible.sort((a, b) => {
    if (a.id === PINNED_JOBS_CHAT_ID || a.isPinned) return -1;
    if (b.id === PINNED_JOBS_CHAT_ID || b.isPinned) return 1;
    return (b.lastMessageMs || 0) - (a.lastMessageMs || 0);
  });
}

export function getChatRoomForUser(chatId: string, uid: string): ChatRoomItem | null {
  const jobsGroup = ensurePinnedJobsGroup();
  const chat = chatId === PINNED_JOBS_CHAT_ID ? jobsGroup : chatsById.get(chatId);
  if (!chat) return null;
  if (!chat.isPublicGroup && !chat.participantUids.includes(uid)) {
    return null;
  }
  return chat;
}

export function listMessagesForChat(chatId: string, uid: string, limitCount = 150): ChatMessageItem[] {
  const chat = getChatRoomForUser(chatId, uid);
  if (!chat) return [];
  const arr = messagesByChatId.get(chat.id) || [];
  return arr.slice(-Math.max(1, Math.min(300, limitCount)));
}

export function createOrOpenDirectChat(params: {
  actorUid: string;
  actorName: string;
  actorPhotoUrl?: string;
  targetUid: string;
  targetName?: string;
  targetPhotoUrl?: string;
}): ChatRoomItem {
  if (!params.targetUid || params.targetUid === params.actorUid) {
    throw new Error('Choose another creator to start a direct chat.');
  }
  const chatId = buildDirectChatId(params.actorUid, params.targetUid);
  const existing = chatsById.get(chatId);
  if (existing) {
    return existing;
  }

  const targetProfile = profilesByUid.get(params.targetUid);
  const resolvedTargetName = String(params.targetName || targetProfile?.displayName || 'Creator').trim().slice(0, 100);
  const resolvedTargetPhoto = params.targetPhotoUrl || targetProfile?.photoURL;

  const nowIso = new Date().toISOString();
  const nowMs = Date.now();
  const chat: ChatRoomItem = {
    id: chatId,
    name: resolvedTargetName,
    isGroup: false,
    isPinned: false,
    isPublicGroup: false,
    participantUids: [params.actorUid, params.targetUid],
    participantMeta: {
      [params.actorUid]: {
        displayName: String(params.actorName || 'Creator').trim().slice(0, 100),
        ...(params.actorPhotoUrl ? { photoURL: params.actorPhotoUrl.slice(0, 500) } : {}),
      },
      [params.targetUid]: {
        displayName: resolvedTargetName,
        ...(resolvedTargetPhoto ? { photoURL: resolvedTargetPhoto.slice(0, 500) } : {}),
      },
    },
    createdBy: params.actorUid,
    lastMessage: 'Start a conversation',
    lastMessageType: 'system',
    lastMessageAt: nowIso,
    lastMessageMs: nowMs,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  chatsById.set(chat.id, chat);
  persistChatStateToDisk();
  syncDocToFirestore('chats', chat.id, chat);
  emitSseToTargets(chat.participantUids, 'chat', chat);
  return chat;
}

export function createGroupChat(params: {
  actorUid: string;
  actorName: string;
  actorPhotoUrl?: string;
  name: string;
  memberUids: string[];
}): ChatRoomItem {
  const cleanName = String(params.name || '').trim().slice(0, 100);
  if (cleanName.length < 2) {
    throw new Error('Group name must be at least 2 characters.');
  }

  const uniqueMembers = Array.from(
    new Set([params.actorUid, ...(Array.isArray(params.memberUids) ? params.memberUids : [])].filter(Boolean))
  ).slice(0, 50);

  if (uniqueMembers.length < 2) {
    throw new Error('Select at least 1 creator to create a group.');
  }

  const creatorList = listNonPiiCreators();
  const creatorMap = new Map(creatorList.map((c) => [c.uid, c]));
  const participantMeta: Record<string, ChatParticipantMetaEntry> = {
    [params.actorUid]: {
      displayName: String(params.actorName || 'Creator').trim().slice(0, 100),
      ...(params.actorPhotoUrl ? { photoURL: params.actorPhotoUrl.slice(0, 500) } : {}),
    },
  };
  for (const uid of uniqueMembers) {
    if (uid === params.actorUid) continue;
    const found = creatorMap.get(uid) || profilesByUid.get(uid);
    if (found) {
      participantMeta[uid] = {
        displayName: found.displayName,
        ...(found.photoURL ? { photoURL: found.photoURL } : {}),
      };
    }
  }

  const nowIso = new Date().toISOString();
  const nowMs = Date.now();
  const chatId = `grp_${crypto.randomBytes(8).toString('hex')}`;
  const chat: ChatRoomItem = {
    id: chatId,
    name: cleanName,
    isGroup: true,
    isPinned: false,
    isPublicGroup: false,
    participantUids: uniqueMembers,
    participantMeta,
    createdBy: params.actorUid,
    lastMessage: `${params.actorName} created group "${cleanName}"`,
    lastMessageType: 'system',
    lastMessageAt: nowIso,
    lastMessageMs: nowMs,
    lastSenderUid: params.actorUid,
    lastSenderName: String(params.actorName || 'Creator').trim().slice(0, 100),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  chatsById.set(chat.id, chat);
  persistChatStateToDisk();
  syncDocToFirestore('chats', chat.id, chat);
  emitSseToTargets(chat.participantUids, 'chat', chat);
  return chat;
}

export function addChatMessage(params: {
  messageId?: string;
  chatId: string;
  senderUid: string;
  senderName: string;
  senderPhotoUrl?: string;
  type: 'text' | 'voice';
  text?: string;
  audioUrl?: string;
  audioDurationSec?: number;
}): { chat: ChatRoomItem; message: ChatMessageItem } {
  const chat = getChatRoomForUser(params.chatId, params.senderUid);
  if (!chat) {
    throw new Error('Chat room not found or access denied.');
  }

  const msgType = params.type === 'voice' ? 'voice' : 'text';
  const cleanText = String(params.text || '').trim().slice(0, 2000);
  const cleanAudioUrl = params.audioUrl ? String(params.audioUrl).trim().slice(0, 500) : undefined;
  const durationSec =
    typeof params.audioDurationSec === 'number' && Number.isFinite(params.audioDurationSec)
      ? Math.max(0, Math.min(300, Math.round(params.audioDurationSec)))
      : undefined;

  if (msgType === 'text' && !cleanText) {
    throw new Error('Message text cannot be empty.');
  }
  if (msgType === 'voice' && !cleanAudioUrl) {
    throw new Error('Voice note audio URL is required.');
  }

  const rawId = params.messageId ? sanitizeDocId(params.messageId).slice(0, 128) : '';
  const msgId = rawId || `msg_${Date.now()}_${crypto.randomBytes(5).toString('hex')}`;
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();

  if (chat.isPublicGroup && !chat.participantUids.includes(params.senderUid) && chat.participantUids.length < 50) {
    chat.participantUids = [...chat.participantUids, params.senderUid];
  }
  chat.participantMeta = {
    ...(chat.participantMeta || {}),
    [params.senderUid]: {
      displayName: String(params.senderName || 'Creator').trim().slice(0, 100),
      ...(params.senderPhotoUrl ? { photoURL: params.senderPhotoUrl.slice(0, 500) } : {}),
    },
  };

  const message: ChatMessageItem = {
    id: msgId,
    chatId: chat.id,
    senderUid: params.senderUid,
    senderName: String(params.senderName || 'Creator').trim().slice(0, 100) || 'Creator',
    ...(params.senderPhotoUrl ? { senderPhotoUrl: params.senderPhotoUrl.slice(0, 500) } : {}),
    type: msgType,
    text: msgType === 'voice' ? (cleanText || 'Voice note') : cleanText,
    ...(cleanAudioUrl ? { audioUrl: cleanAudioUrl } : {}),
    ...(durationSec !== undefined ? { audioDurationSec: durationSec } : {}),
    isPublicChat: Boolean(chat.isPublicGroup),
    chatParticipantUids: chat.participantUids.slice(0, 50),
    createdAt: nowIso,
    createdAtMs: nowMs,
  };

  const list = messagesByChatId.get(chat.id) || [];
  if (!list.some((m) => m.id === message.id)) {
    list.push(message);
    list.sort((a, b) => a.createdAtMs - b.createdAtMs);
    messagesByChatId.set(chat.id, list.slice(-300));
  }

  chat.lastMessage = msgType === 'voice' ? `Voice note (${durationSec || 0}s)` : cleanText.slice(0, 240);
  chat.lastMessageType = msgType;
  chat.lastMessageAt = nowIso;
  chat.lastMessageMs = nowMs;
  chat.lastSenderUid = params.senderUid;
  chat.lastSenderName = message.senderName;
  chat.updatedAt = nowIso;

  chatsById.set(chat.id, chat);
  persistChatStateToDisk();
  syncDocToFirestore('chats', chat.id, chat);
  syncDocToFirestore('messages', message.id, message);

  const targets = chat.isPublicGroup ? 'all' : chat.participantUids;
  emitSseToTargets(targets, 'message', message);
  emitSseToTargets(targets, 'chat', chat);

  return { chat, message };
}

export function saveVoiceNoteAudio(dataUrl: string): { audioUrl: string; filename: string } {
  const match = String(dataUrl || '').match(/^data:(audio\/[a-zA-Z0-9.+-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new Error('Invalid voice note audio format.');
  }
  const mime = match[1].toLowerCase();
  const base64Body = match[2];
  const extMap: Record<string, string> = {
    'audio/webm': 'webm',
    'audio/ogg': 'ogg',
    'audio/mp4': 'm4a',
    'audio/x-m4a': 'm4a',
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/wav': 'wav',
    'audio/aac': 'aac',
  };
  const ext = extMap[mime];
  if (!ext) {
    throw new Error(`Unsupported audio MIME type: ${mime}`);
  }
  const buffer = Buffer.from(base64Body, 'base64');
  if (buffer.length === 0 || buffer.length > 2.5 * 1024 * 1024) {
    throw new Error('Voice note must be under 2.5MB.');
  }

  if (!fs.existsSync(VOICE_DIR)) {
    fs.mkdirSync(VOICE_DIR, { recursive: true });
  }
  const filename = `vn_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(VOICE_DIR, filename), buffer);

  return {
    filename,
    audioUrl: `/api/community-chat/voice-note/${filename}`,
  };
}

export function resolveVoiceNoteFile(filename: string): { filePath: string; contentType: string } | null {
  const clean = path.basename(String(filename || ''));
  if (!/^vn_\d+_[a-f0-9]+\.(webm|ogg|m4a|mp3|wav|aac)$/.test(clean)) {
    return null;
  }
  const fullPath = path.join(VOICE_DIR, clean);
  if (!fs.existsSync(fullPath)) return null;
  const ext = path.extname(clean).slice(1);
  const mimeMap: Record<string, string> = {
    webm: 'audio/webm',
    ogg: 'audio/ogg',
    m4a: 'audio/mp4',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    aac: 'audio/aac',
  };
  return {
    filePath: fullPath,
    contentType: mimeMap[ext] || 'audio/webm',
  };
}
