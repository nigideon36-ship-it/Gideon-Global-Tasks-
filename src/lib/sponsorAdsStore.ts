import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { adminDb } from './firebase-admin.ts';

export type SponsorBudgetOption = 'KSh 500/week' | 'KSh 1,500/month' | 'Custom';
export type SponsorInquiryStatus = 'New Inquiry' | 'Contacted' | 'Active Sponsor' | 'Archived';

export const ALLOWED_SPONSOR_BUDGETS: SponsorBudgetOption[] = [
  'KSh 500/week',
  'KSh 1,500/month',
  'Custom',
];

export const ALLOWED_SPONSOR_STATUSES: SponsorInquiryStatus[] = [
  'New Inquiry',
  'Contacted',
  'Active Sponsor',
  'Archived',
];

export interface SponsorInquiry {
  id: string;
  requesterUid: string;
  fullName: string;
  businessName: string;
  whatsappNumber: string;
  advertiseDetails: string;
  budgetOption: SponsorBudgetOption;
  customBudget?: string;
  status: SponsorInquiryStatus;
  ownerNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicSponsorInquiryReceipt {
  id: string;
  fullName: string;
  businessName: string;
  budgetOption: SponsorBudgetOption;
  customBudget?: string;
  status: SponsorInquiryStatus;
  createdAt: string;
  updatedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const INQUIRIES_FILE = path.join(DATA_DIR, 'sponsor-inquiries.json');

const inquiriesById = new Map<string, SponsorInquiry>();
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
    if (!fs.existsSync(INQUIRIES_FILE)) return;
    const parsed = JSON.parse(fs.readFileSync(INQUIRIES_FILE, 'utf8'));
    const list = Array.isArray(parsed?.inquiries) ? parsed.inquiries : [];
    for (const item of list) {
      if (item && typeof item.id === 'string' && typeof item.fullName === 'string') {
        inquiriesById.set(item.id, item);
      }
    }
  } catch (err) {
    console.warn('Sponsor inquiries disk load skipped:', (err as Error)?.message || err);
  }
}

function persistToDisk() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const payload = {
      inquiries: Array.from(inquiriesById.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      ),
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(INQUIRIES_FILE, JSON.stringify(payload, null, 2), 'utf8');
  } catch (err) {
    console.warn('Sponsor inquiries disk persist skipped:', (err as Error)?.message || err);
  }
}

async function mirrorToFirestore(record: SponsorInquiry) {
  if (!adminDb) return;
  try {
    await adminDb.collection('sponsor_inquiries').doc(record.id).set(record);
  } catch {
    // Starter-tier non-IAM environments may block Admin writes; local store stays intact
  }
}

loadFromDisk();

export function toPublicSponsorInquiryReceipt(
  record: SponsorInquiry
): PublicSponsorInquiryReceipt {
  return {
    id: record.id,
    fullName: record.fullName,
    businessName: record.businessName,
    budgetOption: record.budgetOption,
    ...(record.customBudget ? { customBudget: record.customBudget } : {}),
    status: record.status,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function listOwnerSponsorInquiries(): SponsorInquiry[] {
  return Array.from(inquiriesById.values())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 200);
}

export function createSponsorInquiry(input: {
  requesterUid?: string | null;
  clientFingerprint?: string;
  fullName: unknown;
  businessName: unknown;
  whatsappNumber: unknown;
  advertiseDetails: unknown;
  budgetOption: unknown;
  customBudget?: unknown;
}): SponsorInquiry {
  const fullName = sanitizeText(input.fullName, 80);
  if (fullName.length < 2) {
    throw new Error('Please enter your Full Name (at least 2 characters).');
  }

  const businessName = sanitizeText(input.businessName, 100);
  if (businessName.length < 2) {
    throw new Error('Please enter your Business Name (at least 2 characters).');
  }

  const whatsappNumber = sanitizeText(input.whatsappNumber, 40);
  const digitsOnly = whatsappNumber.replace(/\D/g, '');
  if (whatsappNumber.length < 6 || digitsOnly.length < 7) {
    throw new Error('Please enter a valid WhatsApp Number so Gideon can reach you.');
  }

  const advertiseDetails = sanitizeText(input.advertiseDetails, 1000);
  if (advertiseDetails.length < 5) {
    throw new Error('Please tell us what you want to advertise (at least 5 characters).');
  }

  const budgetOption = sanitizeText(input.budgetOption, 32) as SponsorBudgetOption;
  if (!ALLOWED_SPONSOR_BUDGETS.includes(budgetOption)) {
    throw new Error('Please select a budget option: KSh 500/week, KSh 1,500/month, or Custom.');
  }

  const customBudget = sanitizeText(input.customBudget, 80);
  if (budgetOption === 'Custom' && customBudget.length < 2) {
    throw new Error('Please enter your custom budget amount (e.g. KSh 5,000/month).');
  }

  const cooldownKey = `${input.requesterUid || input.clientFingerprint || 'guest'}:${digitsOnly}`;
  const lastAt = lastSubmitByClientKey.get(cooldownKey) || 0;
  if (Date.now() - lastAt < 10_000) {
    throw new Error('Please wait a few seconds before submitting another sponsorship inquiry.');
  }

  const existingNewCount = Array.from(inquiriesById.values()).filter(
    (item) =>
      item.whatsappNumber.replace(/\D/g, '') === digitsOnly && item.status === 'New Inquiry'
  ).length;
  if (existingNewCount >= 5) {
    throw new Error('You already have recent inquiries awaiting response. Gideon will reply on WhatsApp soon.');
  }

  const nowIso = new Date().toISOString();
  const id = `spon_${crypto.randomBytes(6).toString('hex')}`;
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

  const record: SponsorInquiry = {
    id,
    requesterUid,
    fullName,
    businessName,
    whatsappNumber,
    advertiseDetails,
    budgetOption,
    ...(budgetOption === 'Custom' && customBudget ? { customBudget } : {}),
    status: 'New Inquiry',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  inquiriesById.set(id, record);
  lastSubmitByClientKey.set(cooldownKey, Date.now());
  persistToDisk();
  void mirrorToFirestore(record);

  return record;
}

export function reviewSponsorInquiry(input: {
  id: string;
  status: unknown;
  ownerNote?: unknown;
}): SponsorInquiry {
  const existing = inquiriesById.get(String(input.id || '').trim());
  if (!existing) {
    throw new Error('Sponsor inquiry not found.');
  }

  const nextStatus = sanitizeText(input.status, 32) as SponsorInquiryStatus;
  if (!ALLOWED_SPONSOR_STATUSES.includes(nextStatus)) {
    throw new Error('Invalid status value.');
  }

  const ownerNote = sanitizeText(input.ownerNote, 300);
  const updated: SponsorInquiry = {
    ...existing,
    status: nextStatus,
    ...(ownerNote ? { ownerNote } : {}),
    updatedAt: new Date().toISOString(),
  };

  inquiriesById.set(updated.id, updated);
  persistToDisk();
  void mirrorToFirestore(updated);

  return updated;
}
