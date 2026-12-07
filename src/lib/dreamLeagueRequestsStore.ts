import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { adminDb } from './firebase-admin.ts';

export type DreamLeaguePosition = 'GK' | 'Defender' | 'Midfielder' | 'Striker';
export type DreamLeagueRequestStatus =
  | 'Pending Review'
  | 'Tryout Invited'
  | 'Approved'
  | 'Declined';

export const ALLOWED_POSITIONS: DreamLeaguePosition[] = [
  'GK',
  'Defender',
  'Midfielder',
  'Striker',
];

export const ALLOWED_REQUEST_STATUSES: DreamLeagueRequestStatus[] = [
  'Pending Review',
  'Tryout Invited',
  'Approved',
  'Declined',
];

export interface DreamLeagueJoinRequest {
  id: string;
  requesterUid: string;
  playerName: string;
  position: DreamLeaguePosition;
  preferredNumber: number;
  city: string;
  contactInfo: string;
  pitch: string;
  status: DreamLeagueRequestStatus;
  ownerNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicDreamLeagueJoinRequest {
  id: string;
  playerName: string;
  position: DreamLeaguePosition;
  preferredNumber: number;
  city: string;
  pitch: string;
  status: DreamLeagueRequestStatus;
  ownerNote?: string;
  createdAt: string;
  updatedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const REQUESTS_FILE = path.join(DATA_DIR, 'dream-league-requests.json');

const requestsById = new Map<string, DreamLeagueJoinRequest>();
const lastSubmitByClientKey = new Map<string, number>();

function sanitizeText(raw: unknown, maxLen: number): string {
  return String(raw ?? '')
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function loadFromDisk() {
  try {
    if (!fs.existsSync(REQUESTS_FILE)) return;
    const parsed = JSON.parse(fs.readFileSync(REQUESTS_FILE, 'utf8'));
    const list = Array.isArray(parsed?.requests) ? parsed.requests : [];
    for (const item of list) {
      if (item && typeof item.id === 'string' && typeof item.playerName === 'string') {
        requestsById.set(item.id, item);
      }
    }
  } catch (err) {
    console.warn('Dream League requests disk load skipped:', (err as Error)?.message || err);
  }
}

function persistToDisk() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const payload = {
      requests: Array.from(requestsById.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      ),
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(REQUESTS_FILE, JSON.stringify(payload, null, 2), 'utf8');
  } catch (err) {
    console.warn('Dream League requests disk persist skipped:', (err as Error)?.message || err);
  }
}

async function mirrorToFirestore(record: DreamLeagueJoinRequest) {
  if (!adminDb) return;
  try {
    await adminDb.collection('dream_league_requests').doc(record.id).set(record);
  } catch {
    // Starter-tier non-IAM environments may block Admin writes; local store stays intact
  }
}

loadFromDisk();

export function toPublicDreamLeagueRequest(
  record: DreamLeagueJoinRequest
): PublicDreamLeagueJoinRequest {
  return {
    id: record.id,
    playerName: record.playerName,
    position: record.position,
    preferredNumber: record.preferredNumber,
    city: record.city,
    pitch: record.pitch,
    status: record.status,
    ...(record.ownerNote ? { ownerNote: record.ownerNote } : {}),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function listPublicDreamLeagueRequests(): PublicDreamLeagueJoinRequest[] {
  return Array.from(requestsById.values())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 100)
    .map(toPublicDreamLeagueRequest);
}

export function listOwnerDreamLeagueRequests(): DreamLeagueJoinRequest[] {
  return Array.from(requestsById.values())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 200);
}

export function createDreamLeagueJoinRequest(input: {
  requesterUid?: string | null;
  clientFingerprint?: string;
  playerName: unknown;
  position: unknown;
  preferredNumber: unknown;
  city: unknown;
  contactInfo: unknown;
  pitch: unknown;
}): DreamLeagueJoinRequest {
  const playerName = sanitizeText(input.playerName, 80);
  if (playerName.length < 2) {
    throw new Error('Please enter your player name (at least 2 characters).');
  }

  const rawPos = sanitizeText(input.position, 24) as DreamLeaguePosition;
  if (!ALLOWED_POSITIONS.includes(rawPos)) {
    throw new Error('Select a valid position: GK, Defender, Midfielder, or Striker.');
  }

  const numParsed = Math.floor(Number(input.preferredNumber));
  if (!Number.isFinite(numParsed) || numParsed < 1 || numParsed > 99) {
    throw new Error('Choose a preferred jersey number between 1 and 99.');
  }

  const city = sanitizeText(input.city, 60);
  if (city.length < 2) {
    throw new Error('Enter your home town or city (e.g. Kericho, Eldoret, Nairobi).');
  }

  const contactInfo = sanitizeText(input.contactInfo, 160);
  if (contactInfo.length < 5) {
    throw new Error('Provide a phone number or email so the Shabana FC coach can contact you.');
  }

  const pitch = sanitizeText(input.pitch, 500);
  if (pitch.length < 10) {
    throw new Error('Tell us about your football skills or why you want to join Shabana FC (at least 10 characters).');
  }

  const cooldownKey = `${input.requesterUid || input.clientFingerprint || 'guest'}:${contactInfo.toLowerCase()}`;
  const lastAt = lastSubmitByClientKey.get(cooldownKey) || 0;
  if (Date.now() - lastAt < 10_000) {
    throw new Error('Please wait a few seconds before submitting another join request.');
  }

  // Prevent spam duplicates from identical contact info while pending
  const existingPendingCount = Array.from(requestsById.values()).filter(
    (r) =>
      r.contactInfo.toLowerCase() === contactInfo.toLowerCase() &&
      r.status === 'Pending Review'
  ).length;
  if (existingPendingCount >= 3) {
    throw new Error('You already have pending Shabana FC requests awaiting review.');
  }

  const nowIso = new Date().toISOString();
  const id = `dlreq_${crypto.randomBytes(6).toString('hex')}`;
  const requesterUid = sanitizeText(
    input.requesterUid ||
      (input.clientFingerprint
        ? `guest_${crypto
            .createHash('sha256')
            .update(input.clientFingerprint)
            .digest('hex')
            .slice(0, 24)}`
        : 'guest_visitor'),
    128
  );

  const record: DreamLeagueJoinRequest = {
    id,
    requesterUid,
    playerName,
    position: rawPos,
    preferredNumber: numParsed,
    city,
    contactInfo,
    pitch,
    status: 'Pending Review',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  requestsById.set(id, record);
  lastSubmitByClientKey.set(cooldownKey, Date.now());
  persistToDisk();
  void mirrorToFirestore(record);

  return record;
}

export function reviewDreamLeagueJoinRequest(input: {
  id: string;
  status: unknown;
  ownerNote?: unknown;
}): DreamLeagueJoinRequest {
  const existing = requestsById.get(String(input.id || '').trim());
  if (!existing) {
    throw new Error('Team join request not found.');
  }

  const nextStatus = sanitizeText(input.status, 32) as DreamLeagueRequestStatus;
  if (!ALLOWED_REQUEST_STATUSES.includes(nextStatus)) {
    throw new Error('Invalid review status.');
  }

  const ownerNote = sanitizeText(input.ownerNote, 300);
  const updated: DreamLeagueJoinRequest = {
    ...existing,
    status: nextStatus,
    ...(ownerNote ? { ownerNote } : {}),
    updatedAt: new Date().toISOString(),
  };

  requestsById.set(updated.id, updated);
  persistToDisk();
  void mirrorToFirestore(updated);

  return updated;
}
