import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { adminDb } from './firebase-admin.ts';
import { upsertPlatformTransaction } from './transactionsStore.ts';
import { getResolvedPayPalPrimaryEmail, buildPayPalCheckoutLinks } from './paypalGateway.ts';
import { isIdentifierOrAccountBanned } from './customerAuth.ts';

export type BrandCampaignPlatform =
  | 'YouTube'
  | 'TikTok'
  | 'Instagram'
  | 'X / Twitter'
  | 'Facebook'
  | 'WhatsApp'
  | 'Blog / UGC';

export const ALLOWED_BRAND_PLATFORMS: BrandCampaignPlatform[] = [
  'YouTube',
  'TikTok',
  'Instagram',
  'X / Twitter',
  'Facebook',
  'WhatsApp',
  'Blog / UGC',
];

export type BrandCampaignStatus = 'Active' | 'Paused' | 'Completed';

export type BrandApplicationStatus =
  | 'Applied'
  | 'Accepted'
  | 'Deliverable Submitted'
  | 'Payment Approved (15% Fee Pending)'
  | 'Paid & Commission Settled'
  | 'Rejected';

export type BrandCommissionStatus =
  | 'Unpaid'
  | 'Order Created'
  | 'Paid to Platform'
  | 'Paid to nigideon36@gmail.com';

export const BRAND_COMMISSION_PERCENT = 15;
const INTERNAL_OWNER_PAYPAL_EMAIL = 'nigideon36@gmail.com';

export interface BrandCampaignRecord {
  id: string;
  brandUid?: string;
  brandName: string;
  brandWebsite: string;
  brandContactEmail: string;
  brandPayPalEmail: string;
  industry: string;
  regionScope: string;
  title: string;
  brief: string;
  deliverables: string;
  platforms: BrandCampaignPlatform[];
  hashtags?: string;
  creatorPayoutUsd: number;
  platformFeePercent: number;
  ownerCommissionPerApprovalUsd: number;
  ownerPayPalEmail: string;
  maxCreators: number;
  approvedCount: number;
  paidCount: number;
  status: BrandCampaignStatus;
  manageAccessTokenHash: string;
  createdAt: string;
  updatedAt: string;
}

export interface BrandCampaignApplicationRecord {
  id: string;
  campaignId: string;
  creatorUid: string;
  creatorName: string;
  creatorEmail: string;
  creatorCountryCode: string;
  creatorPayPalEmail: string;
  socialPlatform: BrandCampaignPlatform;
  socialHandle: string;
  profileUrl: string;
  followersCount: number;
  pitch: string;
  deliverableUrl?: string;
  deliverableNote?: string;
  deliverableSubmittedAt?: string;
  status: BrandApplicationStatus;
  creatorPayoutUsd: number;
  ownerCommissionUsd: number;
  ownerPayPalEmail: string;
  commissionStatus: BrandCommissionStatus;
  commissionOrderId?: string;
  commissionApproveUrl?: string;
  commissionPayPalMeUrl?: string;
  commissionPaypalTxnId?: string;
  commissionPaidAt?: string;
  brandApprovedPaymentAt?: string;
  brandNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicBrandCampaignApplication {
  id: string;
  campaignId: string;
  creatorUid: string;
  creatorName: string;
  creatorEmail: string;
  creatorCountryCode: string;
  creatorPayPalEmail: string;
  socialPlatform: BrandCampaignPlatform;
  socialHandle: string;
  profileUrl: string;
  followersCount: number;
  pitch: string;
  deliverableUrl?: string;
  deliverableNote?: string;
  deliverableSubmittedAt?: string;
  status: BrandApplicationStatus;
  creatorPayoutUsd: number;
  ownerCommissionUsd: number;
  commissionStatus: 'Unpaid' | 'Order Created' | 'Paid to Platform';
  commissionOrderId?: string;
  commissionApproveUrl?: string;
  commissionPaypalTxnId?: string;
  commissionPaidAt?: string;
  brandApprovedPaymentAt?: string;
  brandNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicBrandCampaign {
  id: string;
  brandName: string;
  brandWebsite: string;
  industry: string;
  regionScope: string;
  title: string;
  brief: string;
  deliverables: string;
  platforms: BrandCampaignPlatform[];
  hashtags?: string;
  creatorPayoutUsd: number;
  platformFeePercent: number;
  ownerCommissionPerApprovalUsd: number;
  maxCreators: number;
  approvedCount: number;
  paidCount: number;
  applicationsCount: number;
  spotsRemaining: number;
  status: BrandCampaignStatus;
  hasApplied?: boolean;
  isManageableByCaller?: boolean;
  createdAt: string;
  updatedAt: string;
}

export class BrandCampaignError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

interface PersistedBrandStore {
  campaigns: BrandCampaignRecord[];
  applications: BrandCampaignApplicationRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_FILE = path.join(DATA_DIR, 'brand-campaigns.json');
const FIRESTORE_COLLECTION = 'brand_campaigns';

const campaignsById = new Map<string, BrandCampaignRecord>();
const applicationsById = new Map<string, BrandCampaignApplicationRecord>();

function loadFromDisk() {
  try {
    if (!fs.existsSync(STORE_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')) as Partial<PersistedBrandStore>;
    if (Array.isArray(raw?.campaigns)) {
      for (const c of raw.campaigns) {
        if (c && c.id) campaignsById.set(c.id, c);
      }
    }
    if (Array.isArray(raw?.applications)) {
      for (const a of raw.applications) {
        if (a && a.id) applicationsById.set(a.id, a);
      }
    }
  } catch (err) {
    console.warn('Could not load brand campaigns store:', (err as Error)?.message || err);
  }
}

function persistToDisk() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const payload: PersistedBrandStore = {
      campaigns: Array.from(campaignsById.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
      applications: Array.from(applicationsById.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    };
    fs.writeFileSync(STORE_FILE, JSON.stringify(payload, null, 2), 'utf8');
  } catch (err) {
    console.warn('Could not persist brand campaigns store:', (err as Error)?.message || err);
  }
}

function syncCampaignToFirestore(c: BrandCampaignRecord) {
  if (!adminDb) return;
  try {
    adminDb
      .collection(FIRESTORE_COLLECTION)
      .doc(c.id)
      .set(JSON.parse(JSON.stringify(c)), { merge: true })
      .catch(() => {});
  } catch {}
}

function syncApplicationToFirestore(a: BrandCampaignApplicationRecord) {
  if (!adminDb) return;
  try {
    adminDb
      .collection(FIRESTORE_COLLECTION)
      .doc(a.campaignId)
      .collection('applications')
      .doc(a.id)
      .set(JSON.parse(JSON.stringify(a)), { merge: true })
      .catch(() => {});
  } catch {}
}

loadFromDisk();

export async function hydrateBrandCampaignsFromFirestore() {
  if (!adminDb) return;
  try {
    const snap = await adminDb.collection(FIRESTORE_COLLECTION).limit(300).get();
    let changed = false;
    for (const docSnap of snap.docs) {
      const c = docSnap.data() as BrandCampaignRecord;
      if (c && c.id && !campaignsById.has(c.id)) {
        campaignsById.set(c.id, c);
        changed = true;
      }
      const appsSnap = await docSnap.ref.collection('applications').limit(300).get();
      for (const appDoc of appsSnap.docs) {
        const a = appDoc.data() as BrandCampaignApplicationRecord;
        if (a && a.id && !applicationsById.has(a.id)) {
          applicationsById.set(a.id, a);
          changed = true;
        }
      }
    }
    if (changed) persistToDisk();
  } catch {
    // Non-fatal fallback to disk
  }
}

function hashSecretKey(key: string): string {
  return crypto.createHash('sha256').update(String(key || '').trim()).digest('hex');
}

export function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(String(raw || '').trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.endsWith('.local')
    ) {
      return false;
    }
    return host.includes('.');
  } catch {
    return false;
  }
}

function cleanEmail(raw: string): string {
  return String(raw || '').trim().toLowerCase().slice(0, 200);
}

function isValidEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(cleanEmail(raw));
}

export function calculateBrandCommissionUsd(creatorPayoutUsd: number): number {
  const safe = Math.max(0, Number(creatorPayoutUsd) || 0);
  return +(safe * (BRAND_COMMISSION_PERCENT / 100)).toFixed(2);
}

export function getResolvedOwnerPayPalEmail(): string {
  try {
    const email = getResolvedPayPalPrimaryEmail();
    if (email && isValidEmail(email)) {
      return email.trim().toLowerCase();
    }
  } catch {}
  return INTERNAL_OWNER_PAYPAL_EMAIL;
}

export function verifyBrandAuthorization(
  campaign: BrandCampaignRecord,
  caller: { uid?: string | null; isOwner?: boolean; manageKey?: string | null }
): boolean {
  if (caller.isOwner) return true;
  if (caller.uid && campaign.brandUid && caller.uid === campaign.brandUid) return true;
  const candidate = String(caller.manageKey || '').trim();
  if (candidate && campaign.manageAccessTokenHash) {
    const incomingHash = hashSecretKey(candidate);
    const a = Buffer.from(incomingHash, 'hex');
    const b = Buffer.from(campaign.manageAccessTokenHash, 'hex');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }
  return false;
}

function isSettledCommissionStatus(status: string): boolean {
  return status === 'Paid to Platform' || status === 'Paid to nigideon36@gmail.com';
}

export function toPublicBrandApplication(a: BrandCampaignApplicationRecord): PublicBrandCampaignApplication {
  let safeApproveUrl = a.commissionApproveUrl;
  if (
    safeApproveUrl &&
    (/nigideon36|ngideon36|paypal\.me|paypalme|cgi-bin\/webscr/i.test(safeApproveUrl) ||
      !safeApproveUrl.startsWith('/api/paypal/pay/'))
  ) {
    if (!safeApproveUrl.includes('paypal.com/checkoutnow')) {
      const linkEntry = buildPayPalCheckoutLinks({
        itemName: `15% Sponsorship Commission (${a.creatorName})`,
        amountUsd: a.ownerCommissionUsd || 1,
        packageId: `brand_comm_${a.id}`,
        customId: a.id,
      });
      safeApproveUrl = `/api/paypal/pay/${encodeURIComponent(linkEntry.id)}`;
      a.commissionApproveUrl = safeApproveUrl;
    }
  }

  return {
    id: a.id,
    campaignId: a.campaignId,
    creatorUid: a.creatorUid,
    creatorName: a.creatorName,
    creatorEmail: a.creatorEmail,
    creatorCountryCode: a.creatorCountryCode,
    creatorPayPalEmail: a.creatorPayPalEmail,
    socialPlatform: a.socialPlatform,
    socialHandle: a.socialHandle,
    profileUrl: a.profileUrl,
    followersCount: a.followersCount,
    pitch: a.pitch,
    deliverableUrl: a.deliverableUrl,
    deliverableNote: a.deliverableNote,
    deliverableSubmittedAt: a.deliverableSubmittedAt,
    status: a.status,
    creatorPayoutUsd: a.creatorPayoutUsd,
    ownerCommissionUsd: a.ownerCommissionUsd,
    commissionStatus: isSettledCommissionStatus(a.commissionStatus)
      ? 'Paid to Platform'
      : a.commissionStatus === 'Order Created'
      ? 'Order Created'
      : 'Unpaid',
    commissionOrderId: a.commissionOrderId,
    commissionApproveUrl: safeApproveUrl,
    commissionPaypalTxnId: a.commissionPaypalTxnId,
    commissionPaidAt: a.commissionPaidAt,
    brandApprovedPaymentAt: a.brandApprovedPaymentAt,
    brandNote: a.brandNote,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
  };
}

export function toPublicBrandCampaign(
  c: BrandCampaignRecord,
  caller?: { uid?: string | null; isOwner?: boolean; manageKey?: string | null }
): PublicBrandCampaign {
  const apps = Array.from(applicationsById.values()).filter((a) => a.campaignId === c.id);
  const activeOrApproved = apps.filter(
    (a) =>
      a.status === 'Accepted' ||
      a.status === 'Deliverable Submitted' ||
      a.status === 'Payment Approved (15% Fee Pending)' ||
      a.status === 'Paid & Commission Settled'
  ).length;
  const hasApplied = Boolean(caller?.uid && apps.some((a) => a.creatorUid === caller.uid));
  const isManageable = caller ? verifyBrandAuthorization(c, caller) : false;

  return {
    id: c.id,
    brandName: c.brandName,
    brandWebsite: c.brandWebsite,
    industry: c.industry,
    regionScope: c.regionScope,
    title: c.title,
    brief: c.brief,
    deliverables: c.deliverables,
    platforms: c.platforms,
    hashtags: c.hashtags,
    creatorPayoutUsd: c.creatorPayoutUsd,
    platformFeePercent: c.platformFeePercent,
    ownerCommissionPerApprovalUsd: c.ownerCommissionPerApprovalUsd,
    maxCreators: c.maxCreators,
    approvedCount: c.approvedCount,
    paidCount: c.paidCount,
    applicationsCount: apps.length,
    spotsRemaining: Math.max(0, c.maxCreators - activeOrApproved),
    status: c.status,
    hasApplied,
    isManageableByCaller: isManageable,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

export function listBrandCampaignWorkspaceData(caller: {
  uid?: string | null;
  isOwner?: boolean;
  manageKey?: string | null;
}) {
  const campaigns = Array.from(campaignsById.values())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((c) => toPublicBrandCampaign(c, caller));

  const myApplications = caller.uid
    ? Array.from(applicationsById.values())
        .filter((a) => a.creatorUid === caller.uid)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .map((a) => toPublicBrandApplication(a))
    : [];

  const manageableCampaignIds = Array.from(campaignsById.values())
    .filter((c) => verifyBrandAuthorization(c, caller))
    .map((c) => c.id);

  const manageableApplications = Array.from(applicationsById.values())
    .filter((a) => manageableCampaignIds.includes(a.campaignId))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((a) => toPublicBrandApplication(a));

  return {
    campaigns,
    myApplications,
    manageableApplications,
    commissionPercent: BRAND_COMMISSION_PERCENT,
  };
}

export function createBrandCampaign(input: {
  brandUid?: string;
  brandName: string;
  brandWebsite: string;
  brandContactEmail: string;
  brandPayPalEmail: string;
  industry: string;
  regionScope: string;
  title: string;
  brief: string;
  deliverables: string;
  platforms: string[];
  hashtags?: string;
  creatorPayoutUsd: number;
  maxCreators: number;
}): { campaign: BrandCampaignRecord; manageKey: string } {
  const brandName = String(input.brandName || '').trim().slice(0, 100);
  if (brandName.length < 2) {
    throw new BrandCampaignError('Please enter your company or brand name (at least 2 characters).');
  }

  const brandWebsite = String(input.brandWebsite || '').trim().slice(0, 260);
  if (!isValidHttpUrl(brandWebsite)) {
    throw new BrandCampaignError('Enter a valid public brand website starting with https:// or http://.');
  }

  const brandContactEmail = cleanEmail(input.brandContactEmail);
  if (!isValidEmail(brandContactEmail)) {
    throw new BrandCampaignError('Enter a valid brand contact email address.');
  }

  const brandPayPalEmail = cleanEmail(input.brandPayPalEmail || brandContactEmail);
  if (!isValidEmail(brandPayPalEmail)) {
    throw new BrandCampaignError('Enter a valid brand PayPal email address.');
  }

  const title = String(input.title || '').trim().slice(0, 140);
  if (title.length < 6) {
    throw new BrandCampaignError('Campaign title must be at least 6 characters.');
  }

  const brief = String(input.brief || '').trim().slice(0, 2500);
  if (brief.length < 20) {
    throw new BrandCampaignError('Campaign brief must be at least 20 characters so creators understand requirements.');
  }

  const deliverables = String(input.deliverables || '').trim().slice(0, 800);
  if (deliverables.length < 8) {
    throw new BrandCampaignError('Specify exact deliverables expected from creators.');
  }

  const validPlatforms = Array.from(
    new Set(
      (Array.isArray(input.platforms) ? input.platforms : []).filter((p): p is BrandCampaignPlatform =>
        ALLOWED_BRAND_PLATFORMS.includes(p as BrandCampaignPlatform)
      )
    )
  );
  if (validPlatforms.length === 0) {
    throw new BrandCampaignError('Select at least one creator social or content platform.');
  }

  const creatorPayoutUsd = Number(input.creatorPayoutUsd);
  if (!Number.isFinite(creatorPayoutUsd) || creatorPayoutUsd < 2 || creatorPayoutUsd > 25000) {
    throw new BrandCampaignError('Creator payout per approved submission must be between $2.00 and $25,000.00 USD.');
  }
  const cleanPayoutUsd = +creatorPayoutUsd.toFixed(2);
  const commissionUsd = calculateBrandCommissionUsd(cleanPayoutUsd);

  const maxCreators = Math.round(Number(input.maxCreators) || 1);
  if (maxCreators < 1 || maxCreators > 500) {
    throw new BrandCampaignError('Creator slots must be between 1 and 500.');
  }

  const manageKey = `BRM-${crypto.randomBytes(12).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();
  const id = `BRC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

  const campaign: BrandCampaignRecord = {
    id,
    brandUid: input.brandUid ? String(input.brandUid).slice(0, 128) : undefined,
    brandName,
    brandWebsite,
    brandContactEmail,
    brandPayPalEmail,
    industry: String(input.industry || 'Global Technology / Consumer Brand').trim().slice(0, 80),
    regionScope: String(input.regionScope || 'Global / Anywhere').trim().slice(0, 80),
    title,
    brief,
    deliverables,
    platforms: validPlatforms,
    hashtags: input.hashtags ? String(input.hashtags).trim().slice(0, 200) : undefined,
    creatorPayoutUsd: cleanPayoutUsd,
    platformFeePercent: BRAND_COMMISSION_PERCENT,
    ownerCommissionPerApprovalUsd: commissionUsd,
    ownerPayPalEmail: getResolvedOwnerPayPalEmail(),
    maxCreators,
    approvedCount: 0,
    paidCount: 0,
    status: 'Active',
    manageAccessTokenHash: hashSecretKey(manageKey),
    createdAt: now,
    updatedAt: now,
  };

  campaignsById.set(campaign.id, campaign);
  persistToDisk();
  syncCampaignToFirestore(campaign);

  return { campaign, manageKey };
}

export function getBrandCampaignById(campaignId: string): BrandCampaignRecord | undefined {
  return campaignsById.get(String(campaignId || '').trim());
}

export function getBrandApplicationById(applicationId: string): BrandCampaignApplicationRecord | undefined {
  return applicationsById.get(String(applicationId || '').trim());
}

export function listApplicationsForCampaign(campaignId: string): BrandCampaignApplicationRecord[] {
  return Array.from(applicationsById.values())
    .filter((a) => a.campaignId === campaignId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function listAllBrandCampaignsForOwner() {
  const campaigns = Array.from(campaignsById.values())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map((c) => ({
      ...c,
      manageAccessTokenHash: undefined,
      applicationsCount: listApplicationsForCampaign(c.id).length,
    }));

  const applications = Array.from(applicationsById.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const settledCommissionsUsd = +applications
    .filter((a) => isSettledCommissionStatus(a.commissionStatus))
    .reduce((sum, a) => sum + a.ownerCommissionUsd, 0)
    .toFixed(2);

  const pendingCommissionsUsd = +applications
    .filter((a) => a.status === 'Payment Approved (15% Fee Pending)' && !isSettledCommissionStatus(a.commissionStatus))
    .reduce((sum, a) => sum + a.ownerCommissionUsd, 0)
    .toFixed(2);

  return {
    campaigns,
    applications,
    summary: {
      totalCampaigns: campaigns.length,
      activeCampaigns: campaigns.filter((c) => c.status === 'Active').length,
      totalApplications: applications.length,
      settledCommissionsUsd,
      pendingCommissionsUsd,
    },
  };
}

export function applyToBrandCampaign(input: {
  campaignId: string;
  creatorUid: string;
  creatorName: string;
  creatorEmail: string;
  creatorCountryCode: string;
  creatorPayPalEmail: string;
  socialPlatform: string;
  socialHandle: string;
  profileUrl: string;
  followersCount: number;
  pitch: string;
}): BrandCampaignApplicationRecord {
  const banCheck = isIdentifierOrAccountBanned({
    uid: input.creatorUid,
    email: input.creatorEmail,
  });
  if (banCheck.banned) {
    throw new BrandCampaignError(banCheck.reason || 'Account suspended from campaign applications.', 403);
  }

  const campaign = getBrandCampaignById(input.campaignId);
  if (!campaign) {
    throw new BrandCampaignError('Brand sponsorship campaign not found.', 404);
  }
  if (campaign.status !== 'Active') {
    throw new BrandCampaignError('This brand campaign is currently paused or completed.');
  }

  const existingDup = Array.from(applicationsById.values()).find(
    (a) => a.campaignId === campaign.id && a.creatorUid === input.creatorUid
  );
  if (existingDup) {
    throw new BrandCampaignError('You have already applied to this brand sponsorship campaign.');
  }

  const activeApproved = Array.from(applicationsById.values()).filter(
    (a) =>
      a.campaignId === campaign.id &&
      ['Accepted', 'Deliverable Submitted', 'Payment Approved (15% Fee Pending)', 'Paid & Commission Settled'].includes(a.status)
  ).length;
  if (activeApproved >= campaign.maxCreators) {
    throw new BrandCampaignError('All creator slots for this campaign are currently filled.');
  }

  const creatorPayPalEmail = cleanEmail(input.creatorPayPalEmail);
  if (!isValidEmail(creatorPayPalEmail)) {
    throw new BrandCampaignError('Provide a valid creator PayPal email so the brand can pay your payout directly.');
  }

  const socialPlatform = input.socialPlatform as BrandCampaignPlatform;
  if (!ALLOWED_BRAND_PLATFORMS.includes(socialPlatform)) {
    throw new BrandCampaignError('Choose a valid social platform for your application.');
  }

  const socialHandle = String(input.socialHandle || '').trim().slice(0, 80);
  if (socialHandle.length < 2) {
    throw new BrandCampaignError('Enter your creator handle or channel name.');
  }

  const profileUrl = String(input.profileUrl || '').trim().slice(0, 260);
  if (!isValidHttpUrl(profileUrl)) {
    throw new BrandCampaignError('Provide a valid https:// link to your social channel or media kit.');
  }

  const pitch = String(input.pitch || '').trim().slice(0, 1000);
  if (pitch.length < 15) {
    throw new BrandCampaignError('Write a brief pitch (at least 15 characters) explaining how you will promote this brand.');
  }

  const followersCount = Math.max(0, Math.round(Number(input.followersCount) || 0));
  const now = new Date().toISOString();

  const appRecord: BrandCampaignApplicationRecord = {
    id: `BRA-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    campaignId: campaign.id,
    creatorUid: String(input.creatorUid).slice(0, 128),
    creatorName: String(input.creatorName || 'Creator').trim().slice(0, 90),
    creatorEmail: cleanEmail(input.creatorEmail) || creatorPayPalEmail,
    creatorCountryCode: String(input.creatorCountryCode || 'KE').toUpperCase().slice(0, 4),
    creatorPayPalEmail,
    socialPlatform,
    socialHandle,
    profileUrl,
    followersCount,
    pitch,
    status: 'Applied',
    creatorPayoutUsd: campaign.creatorPayoutUsd,
    ownerCommissionUsd: campaign.ownerCommissionPerApprovalUsd,
    ownerPayPalEmail: campaign.ownerPayPalEmail,
    commissionStatus: 'Unpaid',
    createdAt: now,
    updatedAt: now,
  };

  applicationsById.set(appRecord.id, appRecord);
  persistToDisk();
  syncApplicationToFirestore(appRecord);
  return appRecord;
}

export function submitBrandDeliverable(input: {
  applicationId: string;
  creatorUid: string;
  deliverableUrl: string;
  deliverableNote?: string;
}): BrandCampaignApplicationRecord {
  const appRecord = getBrandApplicationById(input.applicationId);
  if (!appRecord) {
    throw new BrandCampaignError('Application record not found.', 404);
  }
  if (appRecord.creatorUid !== input.creatorUid) {
    throw new BrandCampaignError('Only the applying creator can submit deliverables for this application.', 403);
  }
  if (appRecord.status === 'Rejected') {
    throw new BrandCampaignError('This application was rejected and cannot accept deliverables.');
  }
  if (appRecord.status === 'Paid & Commission Settled') {
    throw new BrandCampaignError('Payment and 15% commission are already settled for this deliverable.');
  }

  const deliverableUrl = String(input.deliverableUrl || '').trim().slice(0, 320);
  if (!isValidHttpUrl(deliverableUrl)) {
    throw new BrandCampaignError('Provide a valid public https:// URL to your published post, reel, or video.');
  }

  const now = new Date().toISOString();
  appRecord.deliverableUrl = deliverableUrl;
  appRecord.deliverableNote = input.deliverableNote
    ? String(input.deliverableNote).trim().slice(0, 600)
    : undefined;
  appRecord.deliverableSubmittedAt = now;
  if (appRecord.status === 'Applied' || appRecord.status === 'Accepted') {
    appRecord.status = 'Deliverable Submitted';
  }
  appRecord.updatedAt = now;

  applicationsById.set(appRecord.id, appRecord);
  persistToDisk();
  syncApplicationToFirestore(appRecord);
  return appRecord;
}

export function updateBrandCampaignStatus(
  campaign: BrandCampaignRecord,
  status: BrandCampaignStatus
): BrandCampaignRecord {
  if (!['Active', 'Paused', 'Completed'].includes(status)) {
    throw new BrandCampaignError('Invalid campaign status.');
  }
  campaign.status = status;
  campaign.updatedAt = new Date().toISOString();
  campaignsById.set(campaign.id, campaign);
  persistToDisk();
  syncCampaignToFirestore(campaign);
  return campaign;
}

export function decideBrandApplication(
  campaign: BrandCampaignRecord,
  appRecord: BrandCampaignApplicationRecord,
  decision: 'accept' | 'reject',
  brandNote?: string
): BrandCampaignApplicationRecord {
  if (appRecord.status === 'Paid & Commission Settled') {
    throw new BrandCampaignError('Cannot alter an application whose payment & 15% commission are already settled.');
  }

  const now = new Date().toISOString();
  if (decision === 'accept') {
    const activeAcceptedCount = listApplicationsForCampaign(campaign.id).filter(
      (a) =>
        a.id !== appRecord.id &&
        ['Accepted', 'Deliverable Submitted', 'Payment Approved (15% Fee Pending)', 'Paid & Commission Settled'].includes(
          a.status
        )
    ).length;
    if (activeAcceptedCount >= campaign.maxCreators) {
      throw new BrandCampaignError('Maximum creator slots for this campaign are already allocated.');
    }
    if (appRecord.status === 'Applied' || appRecord.status === 'Rejected') {
      appRecord.status = appRecord.deliverableUrl ? 'Deliverable Submitted' : 'Accepted';
    }
    campaign.approvedCount = activeAcceptedCount + 1;
    campaign.updatedAt = now;
    campaignsById.set(campaign.id, campaign);
    syncCampaignToFirestore(campaign);
  } else {
    appRecord.status = 'Rejected';
  }

  if (brandNote !== undefined) {
    appRecord.brandNote = String(brandNote).trim().slice(0, 400) || undefined;
  }
  appRecord.updatedAt = now;

  applicationsById.set(appRecord.id, appRecord);
  persistToDisk();
  syncApplicationToFirestore(appRecord);
  return appRecord;
}

export function markBrandPaymentApprovedAndOrderCreated(params: {
  campaign: BrandCampaignRecord;
  appRecord: BrandCampaignApplicationRecord;
  orderId: string;
  approveUrl: string;
  payPalMeUrl?: string;
  brandNote?: string;
}): BrandCampaignApplicationRecord {
  const { campaign, appRecord } = params;
  if (appRecord.status === 'Rejected') {
    throw new BrandCampaignError('Rejected applications cannot be approved for payment.');
  }
  const now = new Date().toISOString();
  const exactCommissionUsd = calculateBrandCommissionUsd(campaign.creatorPayoutUsd);
  const ownerPayPalEmail = getResolvedOwnerPayPalEmail();

  if (appRecord.status !== 'Paid & Commission Settled') {
    appRecord.status = 'Payment Approved (15% Fee Pending)';
    appRecord.commissionStatus = 'Order Created';
  }
  appRecord.creatorPayoutUsd = campaign.creatorPayoutUsd;
  appRecord.ownerCommissionUsd = exactCommissionUsd;
  appRecord.ownerPayPalEmail = ownerPayPalEmail;
  appRecord.commissionOrderId = params.orderId;
  appRecord.commissionApproveUrl = params.approveUrl;
  appRecord.commissionPayPalMeUrl = params.payPalMeUrl || '';
  appRecord.brandApprovedPaymentAt = appRecord.brandApprovedPaymentAt || now;
  if (params.brandNote) {
    appRecord.brandNote = String(params.brandNote).trim().slice(0, 400);
  }
  appRecord.updatedAt = now;

  campaign.approvedCount = listApplicationsForCampaign(campaign.id).filter((a) =>
    ['Accepted', 'Deliverable Submitted', 'Payment Approved (15% Fee Pending)', 'Paid & Commission Settled'].includes(
      a.status
    )
  ).length;
  campaign.updatedAt = now;

  campaignsById.set(campaign.id, campaign);
  applicationsById.set(appRecord.id, appRecord);
  persistToDisk();
  syncCampaignToFirestore(campaign);
  syncApplicationToFirestore(appRecord);

  return appRecord;
}

export function settleBrandCommissionPayment(params: {
  campaign: BrandCampaignRecord;
  appRecord: BrandCampaignApplicationRecord;
  paypalTxnId: string;
  payerEmail?: string;
}): BrandCampaignApplicationRecord {
  const { campaign, appRecord } = params;
  const cleanTxn = String(params.paypalTxnId || '').trim().toUpperCase();
  if (!/^[A-Z0-9_-]{6,40}$/.test(cleanTxn)) {
    throw new BrandCampaignError(
      'Enter a valid PayPal Transaction ID (6–40 letters/numbers) confirming your 15% platform commission payment.'
    );
  }

  const now = new Date().toISOString();
  const exactCommissionUsd = calculateBrandCommissionUsd(campaign.creatorPayoutUsd);
  const ownerPayPalEmail = getResolvedOwnerPayPalEmail();

  appRecord.status = 'Paid & Commission Settled';
  appRecord.commissionStatus = 'Paid to Platform';
  appRecord.ownerCommissionUsd = exactCommissionUsd;
  appRecord.ownerPayPalEmail = ownerPayPalEmail;
  appRecord.commissionPaypalTxnId = cleanTxn;
  appRecord.commissionPaidAt = now;
  appRecord.brandApprovedPaymentAt = appRecord.brandApprovedPaymentAt || now;
  appRecord.updatedAt = now;

  const campaignApps = listApplicationsForCampaign(campaign.id);
  campaign.paidCount = campaignApps.filter((a) => isSettledCommissionStatus(a.commissionStatus)).length;
  campaign.approvedCount = campaignApps.filter((a) =>
    ['Accepted', 'Deliverable Submitted', 'Payment Approved (15% Fee Pending)', 'Paid & Commission Settled'].includes(
      a.status
    )
  ).length;
  if (campaign.paidCount >= campaign.maxCreators) {
    campaign.status = 'Completed';
  }
  campaign.updatedAt = now;

  campaignsById.set(campaign.id, campaign);
  applicationsById.set(appRecord.id, appRecord);
  persistToDisk();
  syncCampaignToFirestore(campaign);
  syncApplicationToFirestore(appRecord);

  upsertPlatformTransaction({
    id: `BRCOM-${appRecord.id}`,
    kind: 'brand_commission',
    title: `15% Brand Sponsorship Commission (${campaign.brandName} -> ${appRecord.creatorName})`,
    customerLabel: `${campaign.brandName} (${params.payerEmail || campaign.brandPayPalEmail})`,
    gatewayOrMethod: 'PayPal Direct (Platform Commission)',
    currency: 'USD',
    amountLocal: exactCommissionUsd,
    amountUsd: exactCommissionUsd,
    status: 'Completed',
    reference: cleanTxn,
    countryCode: 'US',
    metadata: {
      campaignId: campaign.id,
      applicationId: appRecord.id,
      creatorPayoutUsd: campaign.creatorPayoutUsd,
      commissionPercent: BRAND_COMMISSION_PERCENT,
      ownerPayPalEmail,
    },
  });

  return appRecord;
}

export function deleteBrandCampaignById(campaignId: string): boolean {
  const existing = campaignsById.get(campaignId);
  if (!existing) return false;
  campaignsById.delete(campaignId);
  for (const [appId, appRec] of applicationsById.entries()) {
    if (appRec.campaignId === campaignId) {
      applicationsById.delete(appId);
    }
  }
  persistToDisk();
  if (adminDb) {
    adminDb.collection(FIRESTORE_COLLECTION).doc(campaignId).delete().catch(() => {});
  }
  return true;
}
