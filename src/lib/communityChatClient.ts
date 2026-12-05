import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, isPermissionError, OperationType } from './firebase';

export const PINNED_JOBS_CHAT_ID = 'gideon-global-tasks-jobs';
export const PINNED_JOBS_CHAT_NAME = 'Gideon Global Tasks - Jobs';

export interface ChatCreatorProfile {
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

export interface ChatRoom {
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

export interface ChatMessage {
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

export function canUseDirectFirestoreClient(uid?: string | null): boolean {
  return Boolean(
    uid &&
      auth.currentUser &&
      auth.currentUser.uid === uid &&
      auth.currentUser.emailVerified
  );
}

export function sanitizeFirestoreId(raw: string): string {
  return String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

export function createClientDirectChatId(uidA: string, uidB: string): string {
  const sorted = [sanitizeFirestoreId(uidA), sanitizeFirestoreId(uidB)].sort();
  const joined = `dm_${sorted[0]}_${sorted[1]}`;
  if (joined.length <= 120) return joined;
  let hash = 0;
  for (let i = 0; i < joined.length; i += 1) {
    hash = (hash * 31 + joined.charCodeAt(i)) >>> 0;
  }
  return `dm_${hash.toString(16)}_${sorted[0].slice(0, 16)}_${sorted[1].slice(0, 16)}`.slice(0, 120);
}

export function formatChatTime(isoOrMs: string | number | undefined): string {
  if (!isoOrMs) return '';
  const date = typeof isoOrMs === 'number' ? new Date(isoOrMs) : new Date(isoOrMs);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatVoiceDuration(sec?: number): string {
  const total = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function subscribeFirestoreChatProfiles(
  uid: string,
  onProfiles: (profiles: ChatCreatorProfile[]) => void
): Unsubscribe {
  if (!canUseDirectFirestoreClient(uid)) return () => {};
  const q = query(collection(db, 'chat_profiles'), limit(120));
  return onSnapshot(
    q,
    (snap) => {
      const list: ChatCreatorProfile[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as ChatCreatorProfile;
        if (d?.uid && d.uid !== uid) {
          list.push(d);
        }
      });
      onProfiles(list);
    },
    (err) => {
      if (isPermissionError(err)) {
        try {
          handleFirestoreError(err, OperationType.LIST, 'chat_profiles');
        } catch {
          // logged concisely by handleFirestoreError
        }
      }
    }
  );
}

export function subscribeFirestoreChats(
  uid: string,
  onChatsUpdate: (chats: ChatRoom[]) => void
): Unsubscribe {
  if (!canUseDirectFirestoreClient(uid)) return () => {};

  const publicMap = new Map<string, ChatRoom>();
  const memberMap = new Map<string, ChatRoom>();

  const emitMerged = () => {
    const combined = new Map<string, ChatRoom>();
    publicMap.forEach((v, k) => combined.set(k, v));
    memberMap.forEach((v, k) => combined.set(k, v));
    onChatsUpdate(Array.from(combined.values()));
  };

  const publicQ = query(collection(db, 'chats'), where('isPublicGroup', '==', true), limit(5));
  const memberQ = query(collection(db, 'chats'), where('participantUids', 'array-contains', uid), limit(60));

  const unsubPublic = onSnapshot(
    publicQ,
    (snap) => {
      publicMap.clear();
      snap.forEach((d) => {
        const chat = d.data() as ChatRoom;
        if (chat?.id) publicMap.set(chat.id, chat);
      });
      emitMerged();
    },
    (err) => {
      if (isPermissionError(err)) {
        try {
          handleFirestoreError(err, OperationType.LIST, 'chats');
        } catch {
          // logged
        }
      }
    }
  );

  const unsubMember = onSnapshot(
    memberQ,
    (snap) => {
      memberMap.clear();
      snap.forEach((d) => {
        const chat = d.data() as ChatRoom;
        if (chat?.id) memberMap.set(chat.id, chat);
      });
      emitMerged();
    },
    (err) => {
      if (isPermissionError(err)) {
        try {
          handleFirestoreError(err, OperationType.LIST, 'chats');
        } catch {
          // logged
        }
      }
    }
  );

  return () => {
    unsubPublic();
    unsubMember();
  };
}

export function subscribeFirestoreMessages(
  uid: string,
  chatId: string,
  isPublicChat: boolean,
  onMessages: (msgs: ChatMessage[]) => void
): Unsubscribe {
  if (!canUseDirectFirestoreClient(uid) || !chatId) return () => {};

  const msgQuery = isPublicChat
    ? query(
        collection(db, 'messages'),
        where('chatId', '==', chatId),
        where('isPublicChat', '==', true),
        limit(150)
      )
    : query(
        collection(db, 'messages'),
        where('chatId', '==', chatId),
        where('chatParticipantUids', 'array-contains', uid),
        limit(150)
      );

  return onSnapshot(
    msgQuery,
    (snap) => {
      const items: ChatMessage[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as ChatMessage;
        if (d?.id) items.push(d);
      });
      items.sort((a, b) => (a.createdAtMs || 0) - (b.createdAtMs || 0));
      onMessages(items);
    },
    (err) => {
      if (isPermissionError(err)) {
        try {
          handleFirestoreError(err, OperationType.LIST, `messages/${chatId}`);
        } catch {
          // logged
        }
      }
    }
  );
}

export async function mirrorChatRoomToFirestore(chat: ChatRoom, uid: string): Promise<void> {
  if (!canUseDirectFirestoreClient(uid)) return;
  try {
    const cleanPayload = JSON.parse(JSON.stringify(chat));
    await setDoc(doc(db, 'chats', chat.id), cleanPayload, { merge: true });
  } catch (err) {
    if (isPermissionError(err)) {
      console.warn('Firestore chat mirror deferred:', (err as Error)?.message);
    }
  }
}

export async function mirrorMessageToFirestore(chat: ChatRoom, message: ChatMessage, uid: string): Promise<void> {
  if (!canUseDirectFirestoreClient(uid)) return;
  try {
    const cleanChat = JSON.parse(JSON.stringify(chat));
    await setDoc(doc(db, 'chats', chat.id), cleanChat, { merge: true });
    const cleanMsg = JSON.parse(JSON.stringify(message));
    await setDoc(doc(db, 'messages', message.id), cleanMsg);
    await updateDoc(doc(db, 'chats', chat.id), {
      lastMessage: chat.lastMessage,
      lastMessageType: chat.lastMessageType,
      lastMessageAt: chat.lastMessageAt,
      lastMessageMs: chat.lastMessageMs,
      lastSenderUid: message.senderUid,
      lastSenderName: message.senderName,
      participantUids: chat.participantUids,
      participantMeta: chat.participantMeta || {},
      updatedAt: chat.updatedAt,
    }).catch(() => {});
  } catch (err) {
    if (isPermissionError(err)) {
      console.warn('Firestore message mirror deferred:', (err as Error)?.message);
    }
  }
}

export async function syncPresenceToFirestore(profile: {
  uid: string;
  displayName: string;
  photoURL?: string;
  countryCode?: string;
  role: 'customer' | 'owner';
  isOnline: boolean;
}): Promise<void> {
  if (!canUseDirectFirestoreClient(profile.uid)) return;
  try {
    const now = new Date().toISOString();
    const payload = JSON.parse(
      JSON.stringify({
        uid: profile.uid,
        displayName: profile.displayName.slice(0, 100),
        ...(profile.photoURL ? { photoURL: profile.photoURL.slice(0, 500) } : {}),
        countryCode: (profile.countryCode || 'KE').slice(0, 4),
        role: profile.role,
        isOnline: profile.isOnline,
        lastSeenAt: now,
        updatedAt: now,
      })
    );
    await setDoc(doc(db, 'chat_profiles', profile.uid), payload, { merge: true });
  } catch {
    // Non-blocking
  }
}
