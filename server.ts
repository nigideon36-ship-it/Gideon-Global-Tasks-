import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import compression from 'compression';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import { adminDb } from './src/lib/firebase-admin.ts';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { requireAuth, optionalAuth, requireOwner, OWNER_EMAIL, type AuthRequest } from './src/middleware/auth.ts';
import { getOrCreateUser } from './src/db/users.ts';
import { db } from './src/db/index.ts';
import { completedTasks, referrals, payouts } from './src/db/schema.ts';
import { eq, desc } from 'drizzle-orm';
import { generateSitemapXml } from './src/utils/sitemapGenerator.ts';
import { CANONICAL_PLATFORM_ORIGIN, CANONICAL_PLATFORM_URL, resolvePlatformOrigin } from './src/utils/platformUrl.ts';
import QRCode from 'qrcode';
import {
  EAST_AFRICA_COUNTRIES,
  getCountryByCode,
  formatCurrencyFromUsd,
  formatCurrencyFromKes,
  WITHDRAWAL_THRESHOLD_KES,
  WITHDRAWAL_THRESHOLD_USD,
  REFERRAL_BONUS_KES,
  meetsWithdrawalThreshold,
  isEastAfricaCountryCode,
  isEastAfricaPhone,
} from './src/lib/eastAfrica.ts';
import {
  validateRegistrationInputs,
  registerCustomerAccount,
  getCustomerByIdentifier,
  getCustomerByUid,
  ensureShadowCustomerForGoogleUid,
  isPhoneOwnedByDifferentCustomer,
  listAllCustomerProfiles,
  recordCustomerLoginSuccess,
  verifyPassword,
  saveCustomerRecord,
  updateCustomerProfileDetails,
  ownerResetCustomerWithdrawalLock,
  ImmutableFieldError,
  toPublicCustomerProfile,
  signCustomerToken,
  verifyCustomerToken,
  generateBase32Secret,
  verifyTotpCode,
  buildOtpAuthUri,
  sendSmsOtp,
  verifySmsOtp,
  normalizeEastAfricaPhone,
  maskPhone,
  banCustomerPermanently,
  unbanCustomerByOwner,
  isIdentifierOrAccountBanned,
  deactivateCustomerAccount,
  reactivateCustomerAccount,
  deleteCustomerAccountPermanently,
  ownerUpdateCustomerRecord,
  hydrateCustomerFromClientFirestore,
} from './src/lib/customerAuth.ts';
import {
  listAuctions,
  getAuctionById,
  createAuction,
  placeAuctionBid,
  buyNowAuction,
  closeOrCancelAuction,
  ownerUpdateAuction,
  deleteAuction,
  hydrateAuctionFromClient,
} from './src/lib/auctionsStore.ts';
import {
  createSupportTicket,
  listAllSupportTickets,
  updateSupportTicket,
} from './src/lib/supportTicketsStore.ts';
import {
  upsertTaskAlertSubscription,
  getTaskAlertsForUser,
  deleteTaskAlertSubscription,
  listAllTaskAlertsForOwner,
  dispatchAlertsForNewTask,
  hydrateTaskAlertFromClient,
} from './src/lib/taskAlertsStore.ts';
import {
  adminEmailNotificationHandler,
  getPublicAdminNotificationStatus,
  notifyAdminPlatformEvent,
  sendAdminTestEmail,
  updateAdminNotificationSettings,
} from './src/lib/adminNotifications.ts';
import {
  buildPayPalCheckoutLinks,
  capturePayPalRestOrder,
  createPayPalOrderOrLink,
  getOwnerPayPalStatus,
  getPublicPayPalStatus,
  recordPayPalWebhookLog,
  resolvePayPalCheckoutRedirect,
  toPublicPayPalLink,
  updatePayPalConfig,
} from './src/lib/paypalGateway.ts';
import {
  createWithdrawalRequest,
  hydrateWithdrawalsFromFirestore,
  listAllWithdrawals,
  listCustomerWithdrawals,
  getWithdrawalById,
  approveWithdrawalRequest,
  rejectWithdrawalRequest,
} from './src/lib/withdrawalsStore.ts';
import {
  hydrateCustomerStatesFromFirestore,
  getOrCreateCustomerState,
  getCustomerStateSnapshot,
  saveMergedCustomerState,
  registerReferralAttribution,
  recordServerWithdrawalDebit,
  syncServerWithdrawalDecision,
  ownerUpdateCustomerStateSupport,
  listAllCustomerStatesSummary,
} from './src/lib/customerStateStore.ts';
import {
  upsertPlatformTransaction,
  listAllPlatformTransactions,
} from './src/lib/transactionsStore.ts';
import {
  createDreamLeagueJoinRequest,
  listOwnerDreamLeagueRequests,
  listPublicDreamLeagueRequests,
  reviewDreamLeagueJoinRequest,
  toPublicDreamLeagueRequest,
} from './src/lib/dreamLeagueRequestsStore.ts';
import {
  createSponsorInquiry,
  listOwnerSponsorInquiries,
  reviewSponsorInquiry,
  toPublicSponsorInquiryReceipt,
} from './src/lib/sponsorAdsStore.ts';
import {
  INVESTMENT_PLANS,
  MIN_INVESTMENT_KES,
  createInvestmentDeposit,
  listAllInvestments,
  listCustomerInvestments,
  approveInvestment,
  rejectInvestment,
  settleInvestment,
  ownerUpdateInvestment,
  deleteInvestment,
  InvestmentValidationError,
} from './src/lib/investmentsStore.ts';
import {
  createTestimonial,
  listPublicTestimonials,
  listAllTestimonialsForOwner,
  ownerUpdateTestimonial,
  deleteTestimonial,
  TestimonialError,
} from './src/lib/testimonialsStore.ts';
import {
  executeLiveOutboundTransfer,
  getGatewayReadiness,
  getPublicAutoPayoutStatus,
  hydrateAutoPayoutFromFirestore,
  tryInstantAutoPayout,
  updateAutoPayoutConfig,
  type PayoutGatewayMode,
} from './src/lib/payoutGateway.ts';
import {
  getPublicSmsGatewayStatus,
  saveSmsGatewayConfig,
  dispatchSmsViaGateway,
  type SmsProviderType,
} from './src/lib/smsGateway.ts';
import {
  createCreatorCampaignSubmission,
  listCreatorCampaignSubmissions,
} from './src/lib/creatorCampaignStore.ts';
import {
  OPEN_ACCESS_DAILY_LIMIT,
  DAILY_DROP_TASK_IDS,
  getEatNowInfo,
  formatCountdownHms,
  getDailyDroppedTaskId,
  getUserDailyQuotaRecord,
  validateAndRecordDailyTaskUsage,
} from './src/lib/dailyQuotaStore.ts';
import {
  ALLOWED_BRAND_PLATFORMS,
  BRAND_COMMISSION_PERCENT,
  applyToBrandCampaign,
  createBrandCampaign,
  decideBrandApplication,
  deleteBrandCampaignById,
  getBrandApplicationById,
  getBrandCampaignById,
  getResolvedOwnerPayPalEmail,
  hydrateBrandCampaignsFromFirestore,
  listAllBrandCampaignsForOwner,
  listApplicationsForCampaign,
  listBrandCampaignWorkspaceData,
  markBrandPaymentApprovedAndOrderCreated,
  settleBrandCommissionPayment,
  submitBrandDeliverable,
  toPublicBrandApplication,
  updateBrandCampaignStatus,
  verifyBrandAuthorization,
} from './src/lib/brandCampaignsStore.ts';
import {
  addChatMessage,
  createGroupChat,
  createOrOpenDirectChat,
  hydrateCommunityChatFromFirestore,
  listChatsForUser,
  listMessagesForChat,
  listNonPiiCreators,
  registerChatSseClient,
  resolveVoiceNoteFile,
  saveVoiceNoteAudio,
  touchChatUserProfile,
} from './src/lib/communityChatStore.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';

dotenv.config();
void hydrateWithdrawalsFromFirestore();
void hydrateCustomerStatesFromFirestore();
void hydrateAutoPayoutFromFirestore();
void hydrateBrandCampaignsFromFirestore();
void hydrateCommunityChatFromFirestore();

const app = express();
app.use(compression({
  filter: (req, res) => {
    if (
      req.path === '/api/chat/stream' ||
      req.path === '/api/community-chat/stream' ||
      req.headers.accept === 'text/event-stream'
    ) {
      return false;
    }
    return compression.filter(req, res);
  },
}));
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Security Headers for AdSense & Browser Hardening (HSTS, CSP, nosniff)
app.use((_req, res, next) => {
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self' https: data: blob: 'unsafe-inline' 'unsafe-eval'; " +
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://pagead2.googlesyndication.com https://*.googlesyndication.com https://*.google.com https://*.doubleclick.net https://*.gstatic.com https://apis.google.com https://adservice.google.com https://*.google-analytics.com https://unpkg.com https://www.paypal.com https://*.paypal.com https://*.paypalobjects.com; " +
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://*.paypal.com https://*.paypalobjects.com; " +
    "font-src 'self' https://fonts.gstatic.com data:; " +
    "img-src 'self' data: https: blob: https://*.paypal.com https://*.paypalobjects.com; " +
    "frame-src 'self' https://*.google.com https://*.googlesyndication.com https://*.doubleclick.net https://*.firebaseapp.com https://www.paypal.com https://*.paypal.com; " +
    "connect-src 'self' https: wss: https://firestore.googleapis.com https://*.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://*.paypal.com https://api-m.paypal.com https://api-m.sandbox.paypal.com;"
  );
  next();
});

// Shared Gemini client utility (lazy resolution across supported key env vars)
let cachedGeminiKey = '';
let cachedGeminiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const key = (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.API_KEY ||
    ''
  ).trim();
  if (!key) return null;
  if (!cachedGeminiClient || cachedGeminiKey !== key) {
    cachedGeminiKey = key;
    cachedGeminiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedGeminiClient;
}

// Publisher & Search Engine Configuration
const DEFAULT_CANONICAL_URL = CANONICAL_PLATFORM_URL;

const PUBLISHER_CONFIG_FILE = path.resolve(process.cwd(), '.data', 'publisher-config.json');

interface PublisherConfigState {
  searchConsoleToken: string;
  adsensePublisherId: string;
  adsenseClientId: string;
  monetagEnabled: boolean;
  monetagDomain: string;
  monetagZoneId: string;
  monetagMetaTag: string;
  monetagScriptSrc: string;
  monetagScriptTag: string;
  monetagSwCode: string;
  monetagSourceAsset: string;
  canonicalUrl: string;
}

const DEFAULT_PUBLISHER_CONFIG: PublisherConfigState = {
  searchConsoleToken: 'google2d71976008fafb8e',
  adsensePublisherId: 'pub-8366092986496846',
  adsenseClientId: 'ca-pub-8366092986496846',
  monetagEnabled: true,
  monetagDomain: '5gvci.com',
  monetagZoneId: '12292827',
  monetagMetaTag: '',
  monetagScriptSrc: '',
  monetagScriptTag: '',
  monetagSwCode:
    'self.options = {\n    "domain": "5gvci.com",\n    "zoneId": 12292827\n}\nself.lary = ""\nimportScripts(\'https://5gvci.com/act/files/service-worker.min.js?r=sw\')',
  monetagSourceAsset: '/assets/aistudio/sw_563a301a.js',
  canonicalUrl: DEFAULT_CANONICAL_URL
};

function loadPublisherConfig(): PublisherConfigState {
  try {
    if (fs.existsSync(PUBLISHER_CONFIG_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(PUBLISHER_CONFIG_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        const merged = { ...DEFAULT_PUBLISHER_CONFIG, ...parsed };
        if (/run\.app|gideonglobal\.com|localhost/i.test(String(merged.canonicalUrl || ''))) {
          merged.canonicalUrl = DEFAULT_CANONICAL_URL;
        }
        return merged;
      }
    }
  } catch {
    // fallback to defaults
  }
  return { ...DEFAULT_PUBLISHER_CONFIG };
}

function persistPublisherConfig(cfg: PublisherConfigState, updatedBy = OWNER_EMAIL) {
  try {
    const dir = path.dirname(PUBLISHER_CONFIG_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(PUBLISHER_CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8');
  } catch (err) {
    console.warn('Could not persist publisher config:', (err as Error)?.message || err);
  }
  if (adminDb) {
    try {
      adminDb
        .collection('platform_settings')
        .doc('global')
        .set(
          {
            searchConsoleToken: cfg.searchConsoleToken,
            adsensePublisherId: cfg.adsensePublisherId,
            adsenseClientId: cfg.adsenseClientId,
            monetagEnabled: cfg.monetagEnabled,
            monetagDomain: cfg.monetagDomain,
            monetagZoneId: cfg.monetagZoneId,
            monetagMetaTag: cfg.monetagMetaTag,
            monetagScriptSrc: cfg.monetagScriptSrc,
            monetagScriptTag: cfg.monetagScriptTag,
            monetagSwCode: cfg.monetagSwCode,
            monetagSourceAsset: cfg.monetagSourceAsset,
            updatedBy,
            updatedAt: new Date(),
          },
          { merge: true }
        )
        .catch(() => {});
    } catch {
      // non-blocking
    }
  }
}

let publisherConfig: PublisherConfigState = loadPublisherConfig();

if (adminDb) {
  adminDb
    .collection('platform_settings')
    .doc('global')
    .get()
    .then((snap) => {
      if (snap.exists) {
        const d = snap.data() || {};
        publisherConfig = {
          ...publisherConfig,
          ...(typeof d.searchConsoleToken === 'string' && d.searchConsoleToken ? { searchConsoleToken: d.searchConsoleToken } : {}),
          ...(typeof d.adsensePublisherId === 'string' && d.adsensePublisherId ? { adsensePublisherId: d.adsensePublisherId } : {}),
          ...(typeof d.adsenseClientId === 'string' && d.adsenseClientId ? { adsenseClientId: d.adsenseClientId } : {}),
          ...(typeof d.monetagEnabled === 'boolean' ? { monetagEnabled: d.monetagEnabled } : {}),
          ...(typeof d.monetagDomain === 'string' && d.monetagDomain ? { monetagDomain: d.monetagDomain } : {}),
          ...(typeof d.monetagZoneId === 'string' && d.monetagZoneId ? { monetagZoneId: d.monetagZoneId } : {}),
          ...(typeof d.monetagMetaTag === 'string' ? { monetagMetaTag: d.monetagMetaTag } : {}),
          ...(typeof d.monetagScriptSrc === 'string' ? { monetagScriptSrc: d.monetagScriptSrc } : {}),
          ...(typeof d.monetagScriptTag === 'string' ? { monetagScriptTag: d.monetagScriptTag } : {}),
          ...(typeof d.monetagSwCode === 'string' ? { monetagSwCode: d.monetagSwCode } : {}),
        };
      }
    })
    .catch(() => {});
}

function resolveCanonicalOrigin(req: express.Request): string {
  const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  const host = forwardedHost || req.get('host') || '';
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const proto = forwardedProto || req.protocol || 'https';
  if (host) {
    return resolvePlatformOrigin(`${proto}://${host}`);
  }
  return resolvePlatformOrigin(publisherConfig.canonicalUrl);
}

// --- East Africa Exclusive Region Enforcement ---
function extractHeaderCountry(req: express.Request): string | null {
  const candidates = [
    req.headers['cf-ipcountry'],
    req.headers['x-appengine-country'],
    req.headers['x-vercel-ip-country'],
    req.headers['fastly-client-country'],
    req.headers['x-country-code'],
    req.headers['x-geo-country'],
  ];
  for (const val of candidates) {
    if (typeof val === 'string' && val.trim().length === 2) {
      const upper = val.trim().toUpperCase();
      if (upper !== 'ZZ' && upper !== 'XX' && upper !== 'T1') {
        return upper;
      }
    }
  }
  return null;
}

function requireEastAfrica(req: express.Request, res: express.Response, next: express.NextFunction) {
  const authedUser = (req as AuthRequest).user;
  if (authedUser?.email?.toLowerCase() === 'nigideon36@gmail.com' && authedUser?.email_verified) {
    return next();
  }

  const headerCountry = extractHeaderCountry(req);
  const explicitCountry =
    (typeof req.headers['x-ea-country'] === 'string' && req.headers['x-ea-country']) ||
    (req.body && typeof req.body.countryCode === 'string' && req.body.countryCode) ||
    '';

  if (explicitCountry && !isEastAfricaCountryCode(explicitCountry)) {
    return res.status(403).json({
      error: 'East Africa Access Only: Gideon Global Tasks is exclusively available in Kenya, Uganda, Tanzania, Rwanda, Burundi, South Sudan, Ethiopia, and Somalia.'
    });
  }

  const hasEaVerifiedHeader = req.headers['x-ea-verified'] === 'true';
  if (headerCountry && !isEastAfricaCountryCode(headerCountry) && !hasEaVerifiedHeader) {
    return res.status(403).json({
      error: `East Africa Access Only: Access from ${headerCountry} is restricted. Only East African countries are supported.`
    });
  }

  next();
}

app.get('/api/region/status', (req, res) => {
  const detectedCountry = extractHeaderCountry(req);
  const blockedByHeader = Boolean(detectedCountry && !isEastAfricaCountryCode(detectedCountry));
  const allowedByHeader = Boolean(detectedCountry && isEastAfricaCountryCode(detectedCountry));
  res.json({
    eastAfricaOnly: true,
    allowedCountries: EAST_AFRICA_COUNTRIES,
    detectedCountry,
    blockedByHeader,
    allowedByHeader,
  });
});

app.post('/api/region/verify', (req, res) => {
  const { countryCode, phone } = req.body || {};
  if (!isEastAfricaCountryCode(countryCode)) {
    return res.status(403).json({
      success: false,
      error: 'Access denied: Only East African countries (KE, UG, TZ, RW, BI, SS, ET, SO) are permitted.'
    });
  }
  if (phone && !isEastAfricaPhone(String(phone))) {
    return res.status(400).json({
      success: false,
      error: 'Please provide a valid East Africa mobile number (e.g. +254, +256, +255, +250).'
    });
  }
  return res.json({
    success: true,
    countryCode: String(countryCode).toUpperCase(),
    eastAfricaOnly: true
  });
});

// --- Google Search Console & AdSense Routes ---
app.get('/google2d71976008fafb8e.html', (_req, res) => {
  res.type('text/html').send('google-site-verification: google2d71976008fafb8e.html\n');
});

app.get('/robots.txt', (req, res) => {
  const baseUrl = resolveCanonicalOrigin(req);
  res.type('text/plain; charset=utf-8').send([
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    '',
    'User-agent: Googlebot',
    'Allow: /',
    '',
    'User-agent: Mediapartners-Google',
    'Allow: /',
    '',
    `Sitemap: ${baseUrl}/sitemap.xml`
  ].join('\n') + '\n');
});

app.get('/sitemap.xml', (req, res) => {
  const baseUrl = resolveCanonicalOrigin(req);
  const xml = generateSitemapXml(baseUrl);
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.type('application/xml; charset=utf-8').send(xml);
});

app.get('/ads.txt', (_req, res) => {
  const pubId = publisherConfig.adsensePublisherId.replace(/^ca-/, '');
  res.type('text/plain; charset=utf-8').send(`google.com, ${pubId}, DIRECT, f08c47fec0942fa0\n`);
});

// --- Monetag Push / Service Worker Route (/sw.js) ---
app.get('/sw.js', (_req, res) => {
  if (!publisherConfig.monetagEnabled) {
    return res
      .status(404)
      .type('application/javascript; charset=utf-8')
      .send('// Monetag monetization service worker is currently disabled.\n');
  }

  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Service-Worker-Allowed', '/');
  res.setHeader('Cache-Control', 'no-cache, must-revalidate');

  if (
    publisherConfig.monetagSwCode &&
    publisherConfig.monetagSwCode.includes('importScripts(')
  ) {
    return res.send(publisherConfig.monetagSwCode);
  }

  const domain = String(publisherConfig.monetagDomain || '3nbf4.com')
    .replace(/[^a-zA-Z0-9.-]/g, '')
    .slice(0, 120) || '3nbf4.com';
  const rawZone = String(publisherConfig.monetagZoneId || '12292694').replace(/[^0-9]/g, '');
  const zoneNum = Number(rawZone) || 12292694;

  if (domain === '3nbf4.com' && zoneNum === 12292694) {
    const attachedSw = path.resolve(process.cwd(), 'public', 'assets', 'aistudio', 'sw_563a301a.js');
    if (fs.existsSync(attachedSw)) {
      return res.send(fs.readFileSync(attachedSw, 'utf8'));
    }
  }

  return res.send(
    `self.options = {\n    "domain": "${domain}",\n    "zoneId": ${zoneNum}\n}\nself.lary = ""\nimportScripts('https://${domain}/act/files/service-worker.min.js?r=sw')\n`
  );
});

app.get('/api/publisher-config', (_req, res) => {
  res.json(publisherConfig);
});

app.post('/api/publisher-config', requireOwner, (req: AuthRequest, res) => {
  const {
    searchConsoleToken,
    adsensePublisherId,
    adsenseClientId,
    monetagEnabled,
    monetagDomain,
    monetagZoneId,
    monetagMetaTag,
    monetagScriptSrc,
    monetagScriptTag,
    monetagSwCode,
  } = req.body || {};

  if (typeof searchConsoleToken === 'string' && searchConsoleToken.trim()) {
    publisherConfig.searchConsoleToken = searchConsoleToken.trim().slice(0, 128);
  }
  if (typeof adsensePublisherId === 'string' && adsensePublisherId.trim()) {
    publisherConfig.adsensePublisherId = adsensePublisherId.trim().slice(0, 64);
  }
  if (typeof adsenseClientId === 'string' && adsenseClientId.trim()) {
    publisherConfig.adsenseClientId = adsenseClientId.trim().slice(0, 64);
  }
  if (typeof monetagEnabled === 'boolean') {
    publisherConfig.monetagEnabled = monetagEnabled;
  }
  if (typeof monetagDomain === 'string' && monetagDomain.trim()) {
    publisherConfig.monetagDomain = monetagDomain.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').slice(0, 120);
  }
  if (typeof monetagZoneId === 'string' || typeof monetagZoneId === 'number') {
    const cleanedZone = String(monetagZoneId).replace(/[^0-9]/g, '').slice(0, 32);
    if (cleanedZone) publisherConfig.monetagZoneId = cleanedZone;
  }
  if (typeof monetagMetaTag === 'string') {
    publisherConfig.monetagMetaTag = monetagMetaTag.trim().replace(/["<>]/g, '').slice(0, 128);
  }
  if (typeof monetagScriptSrc === 'string') {
    const cleanedScript = monetagScriptSrc.trim().slice(0, 300);
    if (!cleanedScript || /^https:\/\/[a-zA-Z0-9.-]+/.test(cleanedScript)) {
      publisherConfig.monetagScriptSrc = cleanedScript;
    }
  }
  if (typeof monetagScriptTag === 'string') {
    const trimmed = monetagScriptTag.trim().slice(0, 1000);
    if (!trimmed) {
      publisherConfig.monetagScriptTag = '';
    } else if (/^<script\b[^>]*>[\s\S]*<\/script>$/i.test(trimmed) && !/<\/script>[\s\S]*<script/i.test(trimmed)) {
      publisherConfig.monetagScriptTag = trimmed;
      const srcMatch = trimmed.match(/src\s*=\s*["'](https:\/\/[^"']+)["']/i);
      if (srcMatch?.[1]) {
        publisherConfig.monetagScriptSrc = srcMatch[1].slice(0, 300);
      } else if (typeof monetagScriptSrc !== 'string' || !monetagScriptSrc.trim()) {
        publisherConfig.monetagScriptSrc = '';
      }
      const zoneMatch = trimmed.match(/data-zone\s*=\s*["']([0-9]+)["']/i);
      if (zoneMatch?.[1] && !monetagZoneId) {
        publisherConfig.monetagZoneId = zoneMatch[1].slice(0, 32);
      }
    } else if (/^https:\/\/[a-zA-Z0-9.-]+/.test(trimmed)) {
      publisherConfig.monetagScriptSrc = trimmed.slice(0, 300);
      publisherConfig.monetagScriptTag = `<script src="${trimmed.slice(0, 300)}" async data-cfasync="false"></script>`;
    }
  }
  if (typeof monetagSwCode === 'string') {
    const trimmedSw = monetagSwCode.trim().slice(0, 1000);
    if (!trimmedSw) {
      publisherConfig.monetagSwCode = '';
    } else if (trimmedSw.includes('importScripts(') && trimmedSw.includes('https://')) {
      publisherConfig.monetagSwCode = trimmedSw;
      const domMatch = trimmedSw.match(/"domain"\s*:\s*"([^"]+)"/);
      if (domMatch?.[1]) publisherConfig.monetagDomain = domMatch[1].slice(0, 120);
      const zMatch = trimmedSw.match(/"zoneId"\s*:\s*(\d+)/);
      if (zMatch?.[1]) publisherConfig.monetagZoneId = zMatch[1].slice(0, 32);
    }
  }

  persistPublisherConfig(publisherConfig, req.user?.email || OWNER_EMAIL);
  res.json({ success: true, config: publisherConfig });
});

// --- PayPal International Payment Gateway (Only Supported Gateway) ---
const payPalOrders = new Map<string, any>();

app.get('/api/paypal/config', (_req, res) => {
  return res.json({
    success: true,
    ...getPublicPayPalStatus(),
  });
});

app.get('/api/owner/paypal/config', requireOwner, (_req, res) => {
  return res.json({
    success: true,
    ...getOwnerPayPalStatus(),
  });
});

app.post('/api/paypal/config', requireOwner, (req, res) => {
  try {
    const { enabled, primaryEmail, payPalMeHandle, mode } = req.body || {};
    const status = updatePayPalConfig({
      enabled: enabled !== undefined ? Boolean(enabled) : undefined,
      primaryEmail: primaryEmail !== undefined ? String(primaryEmail) : undefined,
      payPalMeHandle: payPalMeHandle !== undefined ? String(payPalMeHandle) : undefined,
      mode: mode === 'sandbox' ? 'sandbox' : mode === 'live' ? 'live' : undefined,
    });
    return res.json({
      success: true,
      message: 'PayPal International settings saved.',
      ...status,
    });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      error: err?.message || 'Could not update PayPal configuration.',
    });
  }
});

// Opaque PayPal checkout redirect so only PayPal Payment Buttons appear publicly
app.get('/api/paypal/pay/:refId', (req, res) => {
  const targetUrl = resolvePayPalCheckoutRedirect(String(req.params.refId || ''));
  if (!targetUrl) {
    return res.status(404).send('PayPal checkout session unavailable or paused.');
  }
  return res.redirect(302, targetUrl);
});

app.post('/api/paypal/generate-link', optionalAuth, (req: AuthRequest, res) => {
  try {
    const { itemName, amountUsd, packageId, customId, returnUrl } = req.body || {};
    const linkEntry = buildPayPalCheckoutLinks({
      itemName: String(itemName || 'Gideon Global Tasks International Order'),
      amountUsd: Number(amountUsd || 1),
      packageId: packageId ? String(packageId) : undefined,
      customId: customId ? String(customId) : req.user?.uid,
      returnUrl: returnUrl ? String(returnUrl) : undefined,
    });

    const isOwnerCaller =
      req.user?.authKind === 'firebase' &&
      req.user?.email?.toLowerCase() === OWNER_EMAIL &&
      Boolean(req.user?.email_verified);

    return res.json({
      success: true,
      link: isOwnerCaller ? linkEntry : toPublicPayPalLink(linkEntry),
    });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      error: err?.message || 'Could not generate PayPal checkout link.',
    });
  }
});

app.post('/api/paypal/create-order', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const { itemName, amountUsd, packageId, customId, returnUrl } = req.body || {};
    const result = await createPayPalOrderOrLink({
      itemName: String(itemName || 'Gideon Global Tasks Order'),
      amountUsd: Number(amountUsd || 1),
      packageId: packageId ? String(packageId) : undefined,
      customId: customId ? String(customId) : req.user?.uid,
      returnUrl: returnUrl ? String(returnUrl) : undefined,
    });

    payPalOrders.set(result.orderId, {
      ...result,
      status: 'CREATED',
      buyerEmail: req.user?.email,
      createdAt: new Date().toISOString(),
    });

    upsertPlatformTransaction({
      id: result.orderId,
      kind: 'paypal_checkout',
      title: `PayPal Checkout: ${result.itemName}`,
      customerLabel: req.user?.email || req.user?.name || 'International Buyer (PayPal)',
      gatewayOrMethod: 'PayPal (USD)',
      currency: 'USD',
      amountLocal: result.amountUsd,
      amountUsd: result.amountUsd,
      status: 'Pending',
      reference: result.orderId,
      countryCode: 'US',
      metadata: {
        packageId: packageId ? String(packageId) : 'custom',
        restApiOrder: result.restApiOrder,
        mode: result.mode,
      },
    });

    return res.json({
      success: true,
      orderId: result.orderId,
      linkId: result.linkId,
      restApiOrder: result.restApiOrder,
      approveUrl: result.approveUrl,
      amountUsd: result.amountUsd,
      itemName: result.itemName,
      mode: result.mode,
    });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      error: err?.message || 'Could not create PayPal checkout order.',
    });
  }
});

app.post('/api/paypal/capture-order', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const orderId = String(req.body?.orderId || '').trim();
    if (!orderId) {
      return res.status(400).json({ success: false, error: 'orderId is required.' });
    }
    const capture = await capturePayPalRestOrder(orderId);
    if (capture.captured) {
      const prev = payPalOrders.get(orderId);
      const amountUsd = capture.amountUsd || prev?.amountUsd || 1;
      payPalOrders.set(orderId, { ...(prev || {}), ...capture, status: 'COMPLETED' });

      upsertPlatformTransaction({
        id: orderId,
        kind: 'paypal_checkout',
        title: `PayPal Payment Captured (${prev?.itemName || orderId})`,
        customerLabel: capture.payerEmail || req.user?.email || 'International Buyer',
        gatewayOrMethod: 'PayPal (USD)',
        currency: 'USD',
        amountLocal: amountUsd,
        amountUsd,
        status: 'Completed',
        reference: capture.transactionId || orderId,
        countryCode: 'US',
        metadata: {
          orderId,
          transactionId: capture.transactionId,
        },
      });

      void notifyAdminPlatformEvent({
        eventType: 'investment_deposit',
        title: `PayPal Payment Completed: $${amountUsd.toFixed(2)} USD`,
        summary: `PayPal buyer (${capture.payerEmail || 'PayPal'}) completed order ${orderId}.`,
        actorEmail: capture.payerEmail || req.user?.email,
        amountLabel: `$${amountUsd.toFixed(2)} USD`,
        details: {
          OrderId: orderId,
          TransactionId: capture.transactionId || orderId,
          Item: prev?.itemName || 'PayPal Checkout Order',
        },
      });
    }

    return res.json({ success: true, ...capture });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      error: err?.message || 'Could not capture PayPal order.',
    });
  }
});

app.post('/api/paypal/submit-proof', optionalAuth, (req: AuthRequest, res) => {
  try {
    const { transactionId, payerEmail, payerName, amountUsd, packageId, itemName } = req.body || {};
    const cleanTxn = String(transactionId || '').trim().toUpperCase();
    if (!/^[A-Z0-9_-]{6,40}$/.test(cleanTxn)) {
      return res.status(400).json({
        success: false,
        error: 'Enter a valid PayPal Transaction ID (6–40 letters/numbers) from your PayPal receipt.',
      });
    }
    const cleanEmail = String(payerEmail || req.user?.email || '').trim();
    const numericUsd = Math.max(0.35, Number(amountUsd || 1));

    const txRecord = upsertPlatformTransaction({
      id: `PP-${cleanTxn}`,
      kind: 'investment_deposit',
      title: `PayPal Payment Proof: ${String(itemName || packageId || 'Investment / Brand Campaign')}`,
      customerLabel: String(payerName || cleanEmail || 'PayPal Buyer'),
      gatewayOrMethod: 'PayPal (USD)',
      currency: 'USD',
      amountLocal: numericUsd,
      amountUsd: numericUsd,
      status: 'Pending',
      reference: cleanTxn,
      countryCode: 'US',
      metadata: {
        payerEmail: cleanEmail || undefined,
        packageId: packageId ? String(packageId) : undefined,
      },
    });

    void notifyAdminPlatformEvent({
      eventType: 'investment_deposit',
      title: `PayPal Receipt Submitted: $${numericUsd.toFixed(2)} USD (${cleanTxn})`,
      summary: `${payerName || cleanEmail || 'PayPal Payer'} submitted PayPal Transaction ${cleanTxn} for ${itemName || 'Platform Deposit'}.`,
      actorName: payerName ? String(payerName) : undefined,
      actorEmail: cleanEmail || undefined,
      amountLabel: `$${numericUsd.toFixed(2)} USD`,
      details: {
        TransactionId: cleanTxn,
        Item: String(itemName || 'PayPal Payment'),
        PayerEmail: cleanEmail || 'Not provided',
      },
    });

    return res.status(201).json({
      success: true,
      message: `PayPal Transaction ${cleanTxn} received! Owner verification triggered.`,
      transaction: txRecord,
    });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      error: err?.message || 'Could not submit PayPal receipt.',
    });
  }
});

app.get('/api/paypal/order/:orderId', (req, res) => {
  const { orderId } = req.params;
  const order = payPalOrders.get(orderId);
  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }
  res.json(order);
});

app.post('/api/paypal/webhook', (req, res) => {
  try {
    const event = req.body || {};
    const eventType = String(event?.event_type || event?.txn_type || 'PayPal Webhook');
    const resource = event?.resource || event;
    const amountUsd = Number(resource?.amount?.value || resource?.mc_gross || 0) || undefined;
    const txnId = String(resource?.id || resource?.txn_id || `PPWH-${Date.now()}`);

    recordPayPalWebhookLog({
      direction: 'inbound',
      event: eventType,
      status: 'Received',
      detail: `PayPal webhook "${eventType}" received for ${txnId}.`,
      amountUsd,
      transactionId: txnId,
    });

    res.json({ status: 'received' });
  } catch (err) {
    res.status(500).json({ error: 'Webhook error' });
  }
});

// --- Customer Mobile Registration, Login & 2FA (SMS / Authenticator App TOTP) ---

// 1a. Request mandatory 6-digit SMS OTP before completing customer registration
app.post('/api/customer/register/request-otp', requireEastAfrica, async (req, res) => {
  try {
    const { phone, countryCode, email, password } = req.body || {};
    const { normalizedPhone } = validateRegistrationInputs({
      phone: String(phone || ''),
      countryCode: countryCode ? String(countryCode) : undefined,
      email: email ? String(email) : undefined,
      password: String(password || ''),
    });

    const smsResult = await sendSmsOtp(normalizedPhone, 'register');
    return res.json({
      success: true,
      maskedPhone: smsResult.maskedPhone,
      normalizedPhone,
      carrierDelivered: smsResult.carrierDelivered,
      smsDeliveryMode: smsResult.deliveryMode,
      providerLabel: smsResult.providerLabel,
      ...(smsResult.carrierMessageId ? { carrierMessageId: smsResult.carrierMessageId } : {}),
      ...(smsResult.fallbackReason ? { fallbackReason: smsResult.fallbackReason } : {}),
      ...(smsResult.previewCode ? { previewCode: smsResult.previewCode } : {}),
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Could not send registration SMS OTP.',
    });
  }
});

// 1b. Verify mandatory SMS OTP & register new East Africa customer account
app.post('/api/customer/register', requireEastAfrica, async (req, res) => {
  try {
    const {
      phone,
      countryCode,
      email,
      displayName,
      city,
      password,
      otpCode,
      withdrawalMethod,
      withdrawalAccount,
      withdrawalAccountHolder,
      referralCode,
    } = req.body || {};
    const { normalizedPhone } = validateRegistrationInputs({
      phone: String(phone || ''),
      countryCode: countryCode ? String(countryCode) : undefined,
      email: email ? String(email) : undefined,
      password: String(password || ''),
    });

    const cleanOtp = String(otpCode || '').trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      return res.status(400).json({
        success: false,
        error: 'A 6-digit SMS OTP sent to your phone is required to complete registration.',
      });
    }

    const otpValid = verifySmsOtp(normalizedPhone, 'register', cleanOtp);
    if (!otpValid) {
      return res.status(400).json({
        success: false,
        error: 'Invalid or expired SMS OTP code. Please request a new SMS code and try again.',
      });
    }

    const record = registerCustomerAccount({
      phone: normalizedPhone,
      countryCode: countryCode ? String(countryCode) : undefined,
      email: email ? String(email) : undefined,
      displayName: displayName ? String(displayName) : undefined,
      city: city ? String(city) : undefined,
      password: String(password || ''),
      phoneVerified: true,
      withdrawalMethod: withdrawalMethod ? String(withdrawalMethod) : undefined,
      withdrawalAccount: withdrawalAccount ? String(withdrawalAccount) : undefined,
      withdrawalAccountHolder: withdrawalAccountHolder ? String(withdrawalAccountHolder) : undefined,
      referralCode: referralCode ? String(referralCode) : undefined,
    });

    if (referralCode) {
      const refResult = registerReferralAttribution({
        newUserUid: record.uid,
        newUserName: record.displayName,
        countryCode: record.countryCode,
        referredByCode: String(referralCode),
      });
      if (refResult.credited && refResult.bonusUsd && refResult.transactionId) {
        const refCountry = getCountryByCode(record.countryCode);
        upsertPlatformTransaction({
          id: refResult.transactionId,
          kind: 'referral_commission',
          title: `Fixed Referral Bonus (KSh ${REFERRAL_BONUS_KES}) · ${record.displayName}`,
          customerLabel: `${record.displayName} (${refCountry.name})`,
          gatewayOrMethod: 'PayPal',
          currency: refCountry.currency,
          amountLocal: Math.round(refResult.bonusUsd * refCountry.approxRatePerUsd),
          amountUsd: refResult.bonusUsd,
          status: 'Completed',
          reference: refResult.transactionId,
          countryCode: record.countryCode,
          metadata: {
            referrerUid: refResult.referrerUid,
            newUserUid: record.uid,
            fixedBonusKes: REFERRAL_BONUS_KES,
          },
        });
      }
    }

    void notifyAdminPlatformEvent({
      eventType: 'new_registration',
      title: `New Customer Registered: ${record.displayName}`,
      summary: `${record.displayName} (${record.countryCode}) completed SMS-verified registration on Gideon Global Tasks.`,
      actorName: record.displayName,
      actorPhone: record.phone,
      actorEmail: record.email,
      countryCode: record.countryCode,
      details: {
        UID: record.uid,
        City: record.city || 'Not provided',
        PayoutMethod: record.withdrawalDetails?.method || 'Not set',
        ReferredBy: record.referredByCode || 'Direct / Organic',
      },
    });

    const token = signCustomerToken(record, 'session');
    return res.status(201).json({
      success: true,
      token,
      customer: toPublicCustomerProfile(record),
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Registration failed',
    });
  }
});

// 2. Customer Sign In with Mobile Number OR Email + Password (triggers 2FA challenge if enabled)
app.post('/api/customer/login', requireEastAfrica, async (req, res) => {
  try {
    const { identifier, phone, countryCode, password } = req.body || {};
    const loginIdentifier = String(identifier || phone || '').trim();
    const record = getCustomerByIdentifier(loginIdentifier, countryCode ? String(countryCode) : undefined);
    if (!record || !record.passwordHash || !verifyPassword(String(password || ''), record.passwordHash)) {
      const banCheck = isIdentifierOrAccountBanned({
        phone: loginIdentifier.includes('@') ? undefined : loginIdentifier,
        email: loginIdentifier.includes('@') ? loginIdentifier : undefined,
        countryCode: countryCode ? String(countryCode) : undefined,
      });
      if (banCheck.banned) {
        return res.status(403).json({
          success: false,
          error: `Account permanently banned 🚫 forever (no second chance): ${banCheck.reason || 'Policy violation.'}`,
        });
      }
      return res.status(401).json({
        success: false,
        error: 'Invalid mobile number/email or password/PIN.',
      });
    }

    if (record.banned) {
      return res.status(403).json({
        success: false,
        error: `Account permanently banned 🚫 forever (no second chance): ${record.bannedReason || 'Policy violation.'}`,
      });
    }

    if (record.deactivated) {
      return res.status(403).json({
        success: false,
        error: `Account deactivated by Platform Operations: ${record.deactivatedReason || 'Submit a Support Ticket via the Contact Desk (/contact) to restore access.'}`,
      });
    }

    if (record.twoFactorEnabled && record.twoFactorMethod !== 'none') {
      const challengeToken = signCustomerToken(record, '2fa-challenge', 60 * 10);
      if (record.twoFactorMethod === 'sms') {
        const smsResult = await sendSmsOtp(record.phone, 'login-2fa');
        return res.json({
          success: true,
          requires2FA: true,
          twoFactorMethod: 'sms',
          challengeToken,
          maskedPhone: smsResult.maskedPhone,
          carrierDelivered: smsResult.carrierDelivered,
          smsDeliveryMode: smsResult.deliveryMode,
          providerLabel: smsResult.providerLabel,
          ...(smsResult.fallbackReason ? { fallbackReason: smsResult.fallbackReason } : {}),
          ...(smsResult.previewCode ? { previewCode: smsResult.previewCode } : {}),
        });
      }

      return res.json({
        success: true,
        requires2FA: true,
        twoFactorMethod: 'totp',
        challengeToken,
        maskedPhone: maskPhone(record.phone),
      });
    }

    recordCustomerLoginSuccess(record);
    const token = signCustomerToken(record, 'session');
    return res.json({
      success: true,
      requires2FA: false,
      token,
      customer: toPublicCustomerProfile(record),
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Sign in failed',
    });
  }
});

// 3. Complete 2FA Challenge during Login (SMS OTP or Authenticator App TOTP)
app.post('/api/customer/verify-2fa-login', async (req, res) => {
  try {
    const { challengeToken, code } = req.body || {};
    const challenge = verifyCustomerToken(String(challengeToken || ''), '2fa-challenge');
    if (!challenge) {
      return res.status(401).json({
        success: false,
        error: '2FA session expired. Please sign in again.',
      });
    }

    const record = getCustomerByUid(challenge.sub);
    if (!record || !record.twoFactorEnabled) {
      return res.status(400).json({ success: false, error: 'Account 2FA configuration not found.' });
    }

    let valid = false;
    if (record.twoFactorMethod === 'totp' && record.totpSecret) {
      valid = verifyTotpCode(record.totpSecret, String(code || ''));
    } else if (record.twoFactorMethod === 'sms') {
      valid = verifySmsOtp(record.phone, 'login-2fa', String(code || ''));
    }

    if (!valid) {
      return res.status(401).json({
        success: false,
        error: 'Invalid or expired 6-digit verification code.',
      });
    }

    recordCustomerLoginSuccess(record);
    const token = signCustomerToken(record, 'session');
    return res.json({
      success: true,
      token,
      customer: toPublicCustomerProfile(record),
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || '2FA verification failed',
    });
  }
});

// 4. Get Current Customer Profile & 2FA Status
app.get('/api/customer/me', requireAuth, (req: AuthRequest, res) => {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ error: 'Unauthorized' });

  const existing = getCustomerByUid(uid);
  const record =
    existing ||
    ensureShadowCustomerForGoogleUid({
      uid,
      email: req.user?.email,
      displayName: req.user?.name,
      phone: req.user?.phone_number,
    });

  if (!existing && record.email?.toLowerCase() !== OWNER_EMAIL) {
    void notifyAdminPlatformEvent({
      eventType: 'new_registration',
      title: `New Google Sign-In Member: ${record.displayName}`,
      summary: `${record.displayName} signed in with Google for the first time and joined the East Africa contributor portal.`,
      actorName: record.displayName,
      actorPhone: record.phone || undefined,
      actorEmail: record.email,
      countryCode: record.countryCode,
      details: {
        UID: record.uid,
        AuthMethod: 'Google Sign-In',
      },
    });
  }

  return res.json({
    customer: toPublicCustomerProfile(record),
  });
});

// 4b. Customer Profile Update (Editable fields allowed; registered phone & withdrawal details strictly locked for customers; Platform Owner may update freely)
app.patch('/api/customer/profile', requireAuth, (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });

    const existingRec = getCustomerByUid(uid);
    if (existingRec?.banned) {
      return res.status(403).json({
        success: false,
        error: `Account permanently banned 🚫 forever (no second chance): ${existingRec.bannedReason || 'Policy violation.'}`,
      });
    }
    if (existingRec?.deactivated) {
      return res.status(403).json({
        success: false,
        error: `Account deactivated: ${existingRec.deactivatedReason || 'Contact Support via the Contact Desk (/contact).'}`,
      });
    }

    if (!existingRec) {
      ensureShadowCustomerForGoogleUid({
        uid,
        email: req.user?.email,
        displayName: req.user?.name,
        phone: req.user?.phone_number,
      });
    }

    const isOwner =
      req.user?.authKind === 'firebase' &&
      req.user?.email?.toLowerCase() === OWNER_EMAIL &&
      Boolean(req.user?.email_verified);

    const {
      displayName,
      email,
      city,
      bio,
      socialHandles,
      phone,
      withdrawalMethod,
      withdrawalAccount,
      withdrawalAccountHolder,
    } = req.body || {};

    const updated = updateCustomerProfileDetails(uid, {
      displayName,
      email,
      city,
      bio,
      socialHandles,
      phone,
      withdrawalMethod,
      withdrawalAccount,
      withdrawalAccountHolder,
      bypassLock: isOwner,
    });

    return res.json({
      success: true,
      message: isOwner
        ? 'Admin account, withdrawal & verification details updated and saved.'
        : 'My Account details saved and permanently locked. Submit a Support Ticket via the Contact Desk (/contact) if verified recovery is ever required.',
      customer: toPublicCustomerProfile(updated),
    });
  } catch (error: any) {
    const status = error instanceof ImmutableFieldError ? 403 : 400;
    return res.status(status).json({
      success: false,
      error: error?.message || 'Could not update profile.',
    });
  }
});

// 4c. Hydrate & Merge Client Firestore Backup into Server Customer Store (prevents resets on restart)
app.post('/api/customer/hydrate-sync', requireAuth, (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });

    const existedBefore = Boolean(getCustomerByUid(uid));
    const hydrated = hydrateCustomerFromClientFirestore({
      uid,
      email: req.user?.email,
      displayName: req.user?.name,
      incoming: req.body || {},
    });

    if (!existedBefore && hydrated.email?.toLowerCase() !== OWNER_EMAIL) {
      void notifyAdminPlatformEvent({
        eventType: 'new_registration',
        title: `New Customer Synced: ${hydrated.displayName}`,
        summary: `${hydrated.displayName} (${hydrated.countryCode}) initialized their portal account.`,
        actorName: hydrated.displayName,
        actorPhone: hydrated.phone || undefined,
        actorEmail: hydrated.email,
        countryCode: hydrated.countryCode,
        details: { UID: hydrated.uid },
      });
    }

    return res.json({
      success: true,
      customer: toPublicCustomerProfile(hydrated),
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Failed to hydrate customer profile.',
    });
  }
});

// 5. Begin 2FA Setup (Authenticator App QR/Secret OR SMS OTP)
app.post('/api/customer/2fa/setup', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });

    const { method, phone, countryCode } = req.body || {};
    if (method !== 'totp' && method !== 'sms') {
      return res.status(400).json({ error: '2FA method must be "sms" or "totp".' });
    }

    const record =
      getCustomerByUid(uid) ||
      ensureShadowCustomerForGoogleUid({
        uid,
        email: req.user?.email,
        displayName: req.user?.name,
        phone: phone ? String(phone) : undefined,
        countryCode: countryCode ? String(countryCode) : undefined,
      });

    if (method === 'totp') {
      const secret = generateBase32Secret(20);
      record.pendingTotpSecret = secret;
      saveCustomerRecord(record);

      const label = record.phone || record.email || record.displayName;
      const otpauthUrl = buildOtpAuthUri(label, secret);
      const qrCodeDataUrl = await QRCode.toDataURL(otpauthUrl, {
        width: 220,
        margin: 1,
        color: { dark: '#1e3a8a', light: '#ffffff' },
      });

      return res.json({
        success: true,
        method: 'totp',
        secret,
        otpauthUrl,
        qrCodeDataUrl,
      });
    }

    // SMS 2FA setup
    const candidatePhone = phone
      ? normalizeEastAfricaPhone(String(phone), countryCode ? String(countryCode) : record.countryCode)
      : record.phone;

    if (!candidatePhone || !isEastAfricaPhone(candidatePhone)) {
      return res.status(400).json({
        error: 'Enter a valid East Africa mobile number (+254, +256, +255, +250, +257, +211, +251, or +252) to enable SMS 2FA.',
      });
    }

    if (isPhoneOwnedByDifferentCustomer(candidatePhone, uid, record.countryCode)) {
      return res.status(409).json({
        error: 'This mobile number is already registered to another portal account. Duplicate accounts are not permitted.',
      });
    }

    record.phone = candidatePhone;
    saveCustomerRecord(record);

    const smsResult = await sendSmsOtp(candidatePhone, 'enable-sms-2fa');
    return res.json({
      success: true,
      method: 'sms',
      maskedPhone: smsResult.maskedPhone,
      carrierDelivered: smsResult.carrierDelivered,
      smsDeliveryMode: smsResult.deliveryMode,
      providerLabel: smsResult.providerLabel,
      ...(smsResult.fallbackReason ? { fallbackReason: smsResult.fallbackReason } : {}),
      ...(smsResult.previewCode ? { previewCode: smsResult.previewCode } : {}),
    });
  } catch (error: any) {
    return res.status(500).json({ error: error?.message || 'Failed to initiate 2FA setup' });
  }
});

// Owner SMS Gateway Config & Live Test Routes
app.get('/api/owner/sms-config', requireOwner, (_req: AuthRequest, res) => {
  res.json({ success: true, ...getPublicSmsGatewayStatus() });
});

app.post('/api/owner/sms-config', requireOwner, (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    const validProviders: SmsProviderType[] = ['none', 'africastalking', 'textsms', 'twilio'];
    const provider = validProviders.includes(body.provider) ? (body.provider as SmsProviderType) : 'none';
    saveSmsGatewayConfig({
      provider,
      atUsername: body.atUsername,
      atApiKey: body.atApiKey,
      atSenderId: body.atSenderId,
      textsmsPartnerId: body.textsmsPartnerId,
      textsmsApiKey: body.textsmsApiKey,
      textsmsShortcode: body.textsmsShortcode,
      textsmsEndpoint: body.textsmsEndpoint,
      twilioAccountSid: body.twilioAccountSid,
      twilioAuthToken: body.twilioAuthToken,
      twilioFromNumber: body.twilioFromNumber,
    });
    return res.json({ success: true, ...getPublicSmsGatewayStatus() });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error?.message || 'Could not save SMS config' });
  }
});

app.post('/api/owner/sms-test', requireOwner, async (req: AuthRequest, res) => {
  try {
    const rawPhone = String(req.body?.phone || '+254712727558');
    const normalized = normalizeEastAfricaPhone(rawPhone, req.body?.countryCode || 'KE');
    if (!isEastAfricaPhone(normalized)) {
      return res.status(400).json({ success: false, error: 'Enter a valid East Africa test phone number.' });
    }
    const testCode = '482910';
    const result = await dispatchSmsViaGateway(
      normalized,
      `Gideon Global Tasks LIVE SMS Test OTP: ${testCode}. Carrier routing verified.`,
      maskPhone(normalized),
      'owner-test'
    );
    return res.json({
      success: result.carrierDelivered,
      phone: maskPhone(normalized),
      ...result,
      status: getPublicSmsGatewayStatus(),
    });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error?.message || 'SMS test failed' });
  }
});

// Owner ONLY: View saved customer directory (non-secret profile metadata + locked payout/registration details)
app.get('/api/owner/customers', requireOwner, (_req: AuthRequest, res) => {
  const customers = listAllCustomerProfiles();
  const stateSummaryByUid = listAllCustomerStatesSummary();
  res.json({
    success: true,
    customers,
    stateSummaryByUid,
    stats: {
      totalCustomers: customers.length,
      phoneVerifiedCount: customers.filter((c) => c.phoneVerified).length,
      twoFactorCount: customers.filter((c) => c.twoFactorEnabled).length,
      uniqueEmailsCount: customers.filter((c) => Boolean(c.email)).length,
      lockedPayoutCount: customers.filter((c) => Boolean(c.withdrawalDetails?.locked)).length,
      bannedCount: customers.filter((c) => Boolean(c.banned)).length,
      deactivatedCount: customers.filter((c) => Boolean(c.deactivated)).length,
    },
  });
});

// Owner ONLY: Edit ANY customer profile field, phone, PayPal payout details, locks, or 2FA
app.patch('/api/owner/customers/:uid', requireOwner, (req: AuthRequest, res) => {
  try {
    const uid = String(req.params.uid || '').trim();
    const updated = ownerUpdateCustomerRecord(uid, req.body || {});
    return res.json({
      success: true,
      customer: toPublicCustomerProfile(updated),
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Could not update customer record.',
    });
  }
});

// Owner ONLY: Support adjustment of persisted customer wallet balance or VIP referral count
app.post('/api/owner/customers/:uid/state', requireOwner, (req: AuthRequest, res) => {
  try {
    const uid = String(req.params.uid || '').trim();
    const updatedState = ownerUpdateCustomerStateSupport({
      uid,
      balanceDeltaUsd: typeof req.body?.balanceDeltaUsd === 'number' ? req.body.balanceDeltaUsd : undefined,
      setBalanceUsd: typeof req.body?.setBalanceUsd === 'number' ? req.body.setBalanceUsd : undefined,
      setVipReferralCount: typeof req.body?.setVipReferralCount === 'number' ? req.body.setVipReferralCount : undefined,
    });
    return res.json({ success: true, state: updatedState });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Could not update customer state.',
    });
  }
});

// Owner ONLY: Deactivate a customer account temporarily (blocks login, tasks, withdrawals, deposits)
app.post('/api/owner/customers/:uid/deactivate', requireOwner, (req: AuthRequest, res) => {
  try {
    const uid = String(req.params.uid || '').trim();
    const updated = deactivateCustomerAccount({
      uid,
      ownerEmail: req.user?.email || 'nigideon36@gmail.com',
      reason: req.body?.reason ? String(req.body.reason) : undefined,
    });
    return res.json({
      success: true,
      customer: toPublicCustomerProfile(updated),
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Could not deactivate customer account.',
    });
  }
});

// Owner ONLY: Reactivate a deactivated customer account
app.post('/api/owner/customers/:uid/reactivate', requireOwner, (req: AuthRequest, res) => {
  try {
    const uid = String(req.params.uid || '').trim();
    const updated = reactivateCustomerAccount({
      uid,
      ownerEmail: req.user?.email || 'nigideon36@gmail.com',
    });
    return res.json({
      success: true,
      customer: toPublicCustomerProfile(updated),
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Could not reactivate customer account.',
    });
  }
});

// Owner ONLY: Permanently delete a customer account from portal storage & Firestore
app.delete('/api/owner/customers/:uid', requireOwner, (req: AuthRequest, res) => {
  try {
    const uid = String(req.params.uid || '').trim();
    const result = deleteCustomerAccountPermanently({ uid });
    return res.json({
      success: true,
      ...result,
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Could not delete customer account.',
    });
  }
});

// Owner ONLY: Unlock a verified customer's withdrawal details if support recovery is needed
app.post('/api/owner/customers/:uid/unlock-payout', requireOwner, (req: AuthRequest, res) => {
  try {
    const updated = ownerResetCustomerWithdrawalLock(String(req.params.uid || ''));
    return res.json({
      success: true,
      customer: toPublicCustomerProfile(updated),
    });
  } catch (error: any) {
    return res.status(404).json({
      success: false,
      error: error?.message || 'Customer account not found.',
    });
  }
});

// Owner ONLY: Permanently ban a customer account forever (no second chance)
app.post('/api/owner/customers/:uid/ban', requireOwner, (req: AuthRequest, res) => {
  try {
    const uid = String(req.params.uid || '').trim();
    const reason = String(req.body?.reason || '').trim();
    const target = getCustomerByUid(uid);
    if (!target) {
      return res.status(404).json({ success: false, error: 'Customer account not found.' });
    }
    const banned = banCustomerPermanently({
      uid: target.uid,
      phone: target.phone,
      email: target.email,
      countryCode: target.countryCode,
      ownerEmail: req.user?.email || 'nigideon36@gmail.com',
      reason:
        reason ||
        'Account permanently banned by Platform Owner for verification or integrity violation.',
    });
    return res.json({
      success: true,
      customer: banned ? toPublicCustomerProfile(banned) : undefined,
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Cannot ban protected Platform Owner / Admin account.',
    });
  }
});

// Owner ONLY: Unban / recover an accidentally banned customer account by UID
app.post('/api/owner/customers/:uid/unban', requireOwner, (req: AuthRequest, res) => {
  const uid = String(req.params.uid || '').trim();
  const target = getCustomerByUid(uid);
  const ownerEmail = req.user?.email || 'nigideon36@gmail.com';
  const result = unbanCustomerByOwner({
    uid,
    phone: target?.phone,
    email: target?.email,
    countryCode: target?.countryCode || 'KE',
    ownerEmail,
  });

  if (!target && result.clearedKeys.length === 0) {
    return res.status(404).json({ success: false, error: 'No matching banned customer record found.' });
  }

  return res.json({
    success: true,
    customer: result.unbannedCustomer ? toPublicCustomerProfile(result.unbannedCustomer) : undefined,
    clearedKeys: result.clearedKeys,
  });
});

// Owner ONLY: Unban / recover any phone number (e.g. 0712727558) or email directly
app.post('/api/owner/unban-phone', requireOwner, (req: AuthRequest, res) => {
  const { phone, email, countryCode } = req.body || {};
  const cleanPhone = String(phone || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanPhone && !cleanEmail) {
    return res.status(400).json({ success: false, error: 'Enter a phone number or email to unban.' });
  }

  const ownerEmail = req.user?.email || 'nigideon36@gmail.com';
  const result = unbanCustomerByOwner({
    phone: cleanPhone || undefined,
    email: cleanEmail || undefined,
    countryCode: countryCode ? String(countryCode) : 'KE',
    ownerEmail,
  });

  return res.json({
    success: true,
    normalizedPhone: result.normalizedPhone || cleanPhone || undefined,
    customer: result.unbannedCustomer ? toPublicCustomerProfile(result.unbannedCustomer) : undefined,
    clearedKeys: result.clearedKeys,
  });
});

// 6. Confirm & Activate 2FA (Verify 6-digit code from Authenticator App or SMS)
app.post('/api/customer/2fa/confirm', requireAuth, (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });

    const { method, code } = req.body || {};
    const record = getCustomerByUid(uid);
    if (!record) return res.status(404).json({ error: 'Customer account not found.' });

    if (method === 'totp') {
      if (!record.pendingTotpSecret || !verifyTotpCode(record.pendingTotpSecret, String(code || ''))) {
        return res.status(400).json({ error: 'Invalid 6-digit Authenticator code. Ensure device time is synced and try again.' });
      }
      const activatedSecret = record.pendingTotpSecret;
      record.totpSecret = activatedSecret;
      record.pendingTotpSecret = undefined;
      record.twoFactorEnabled = true;
      record.twoFactorMethod = 'totp';
      saveCustomerRecord(record);
      return res.json({
        success: true,
        customer: toPublicCustomerProfile(record),
        totpSecretBackup: activatedSecret,
      });
    }

    if (method === 'sms') {
      if (!record.phone || !verifySmsOtp(record.phone, 'enable-sms-2fa', String(code || ''))) {
        return res.status(400).json({ error: 'Invalid or expired 6-digit SMS code.' });
      }
      record.phoneVerified = true;
      record.phoneLocked = true;
      record.twoFactorEnabled = true;
      record.twoFactorMethod = 'sms';
      saveCustomerRecord(record);
      return res.json({ success: true, customer: toPublicCustomerProfile(record) });
    }

    return res.status(400).json({ error: 'Invalid 2FA method.' });
  } catch (error: any) {
    return res.status(500).json({ error: error?.message || 'Failed to confirm 2FA' });
  }
});

// 7. Disable 2FA
app.post('/api/customer/2fa/disable', requireAuth, (req: AuthRequest, res) => {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ error: 'Unauthorized' });

  const record = getCustomerByUid(uid);
  if (!record) return res.status(404).json({ error: 'Customer account not found.' });

  record.twoFactorEnabled = false;
  record.twoFactorMethod = 'none';
  record.totpSecret = undefined;
  record.pendingTotpSecret = undefined;
  saveCustomerRecord(record);

  return res.json({ success: true, customer: toPublicCustomerProfile(record) });
});

// --- Customer Withdrawal Queue & Owner-Only Approval (Strictly nigideon36@gmail.com) ---

// Customer initiates a withdrawal request (auto-disburses instantly via PayPal when Instant Auto-Payout is enabled & safety rules pass; otherwise queues as Processing)
app.post('/api/withdrawals/request', optionalAuth, requireEastAfrica, async (req: AuthRequest, res) => {
  try {
    const { id, amountUsd, method, accountDetails, countryCode, mpesaReceipt } = req.body || {};
    const uid = req.user?.uid || `guest_${crypto.randomBytes(6).toString('hex')}`;
    const customerRec = req.user?.uid ? getCustomerByUid(req.user.uid) : null;
    const banCheck = isIdentifierOrAccountBanned({
      uid: req.user?.uid,
      phone: customerRec?.phone || req.user?.phone_number,
      email: customerRec?.email || req.user?.email,
      countryCode: customerRec?.countryCode,
    });
    if (banCheck.banned) {
      return res.status(403).json({
        success: false,
        error: `Account permanently banned 🚫 forever (no second chance): ${banCheck.reason || 'Policy violation.'}`,
      });
    }
    if (customerRec?.deactivated) {
      return res.status(403).json({
        success: false,
        error: `Account deactivated: ${customerRec.deactivatedReason || 'Contact Support via the Contact Desk (/contact) to reactivate.'}`,
      });
    }

    let finalMethod = 'PayPal';
    if (method && String(method).trim() !== 'PayPal') {
      return res.status(400).json({
        success: false,
        error: 'Only PayPal is supported for withdrawals on Gideon Global Tasks.',
      });
    }
    let finalAccount = String(accountDetails || '').trim().toLowerCase();

    const hasLockedPayPal = Boolean(customerRec?.withdrawalDetails?.locked);
    let matchesLockedPayPal = false;
    if (customerRec?.withdrawalDetails?.locked) {
      const locked = customerRec.withdrawalDetails;
      if (finalAccount !== locked.accountDetails.trim().toLowerCase()) {
        return res.status(403).json({
          success: false,
          error: `Withdrawals must match your locked PayPal payout email (${locked.accountDetails}). Customers cannot change withdrawal details.`,
        });
      }
      matchesLockedPayPal = true;
      finalMethod = 'PayPal';
      finalAccount = locked.accountDetails;
    }

    const resolvedCountry = getCountryByCode(countryCode ? String(countryCode) : customerRec?.countryCode || 'KE');
    const numericAmount = Number(amountUsd);
    if (!Number.isFinite(numericAmount) || !meetsWithdrawalThreshold(numericAmount)) {
      return res.status(400).json({
        success: false,
        error: `Minimum withdrawal threshold is ${formatCurrencyFromUsd(WITHDRAWAL_THRESHOLD_USD, resolvedCountry)} (${WITHDRAWAL_THRESHOLD_KES} shillings equivalent).`,
      });
    }

    const isOwner =
      req.user?.authKind === 'firebase' &&
      req.user?.email?.toLowerCase() === OWNER_EMAIL &&
      Boolean(req.user?.email_verified);

    if (!isOwner && !req.user?.uid) {
      return res.status(401).json({
        success: false,
        error: 'Sign in before requesting a PayPal withdrawal.',
      });
    }

    const requestedId = id ? String(id) : undefined;
    const alreadyExisting = requestedId ? getWithdrawalById(requestedId) : null;
    if (alreadyExisting) {
      return res.status(200).json({
        success: true,
        withdrawal: alreadyExisting,
        autoDisbursed: alreadyExisting.status === 'Completed',
      });
    }

    const preDebitBalanceUsd = req.user?.uid
      ? getCustomerStateSnapshot(req.user.uid)?.userStats.balance ?? 0
      : 0;
    const serverBalanceSufficient = isOwner || preDebitBalanceUsd + 1e-4 >= numericAmount;

    const record = createWithdrawalRequest({
      id: requestedId,
      userUid: uid,
      customerPhone: customerRec?.phone || req.user?.phone_number,
      customerEmail: customerRec?.email || req.user?.email,
      customerName: customerRec?.displayName || req.user?.name,
      countryCode: resolvedCountry.code,
      amountUsd: numericAmount,
      method: finalMethod,
      accountDetails: finalAccount,
      mpesaReceipt: mpesaReceipt ? String(mpesaReceipt) : undefined,
    });

    if (req.user?.uid) {
      recordServerWithdrawalDebit(req.user.uid, {
        id: record.id,
        amount: record.amountUsd,
        method: record.method,
        accountDetails: record.accountDetails,
        status: 'Processing',
        timestamp: new Date(record.createdAt).toLocaleString(),
        mpesaReceipt: record.mpesaReceipt,
      });
    }

    const autoOutcome = await tryInstantAutoPayout({
      withdrawal: record,
      isGuest: !req.user?.uid,
      isOwner,
      hasLockedPayPal,
      matchesLockedPayPal,
      serverBalanceSufficient,
    });

    if (autoOutcome.autoDisbursed && autoOutcome.transfer) {
      const transfer = autoOutcome.transfer;
      const completed = approveWithdrawalRequest({
        id: record.id,
        ownerEmail: 'auto-payout@gideon-global-tasks',
        receiptCode: transfer.receiptCode,
        disbursementChannel: transfer.disbursementChannel,
      });

      if (req.user?.uid) {
        syncServerWithdrawalDecision(
          req.user.uid,
          completed.id,
          'Completed',
          completed.amountUsd,
          transfer.receiptCode
        );
      }

      upsertPlatformTransaction({
        id: completed.id,
        kind: 'withdrawal',
        title: `Instant Auto-Payout Sent (${transfer.disbursementChannel})`,
        customerLabel:
          completed.customerName || completed.customerPhone || completed.customerEmail || completed.accountDetails,
        gatewayOrMethod: transfer.disbursementChannel,
        currency: transfer.currency,
        amountLocal: transfer.amountLocal,
        amountUsd: completed.amountUsd,
        status: 'Completed',
        reference: transfer.receiptCode,
        countryCode: completed.countryCode,
        metadata: {
          approvedBy: 'instant-auto-payout',
          accountDetails: completed.accountDetails,
          gateway: transfer.gateway,
          gatewayStatus: transfer.gatewayStatus,
          isSandboxOrTest: transfer.isSandboxOrTest,
        },
      });

      void notifyAdminPlatformEvent({
        eventType: 'withdrawal_requested',
        title: `Instant Auto-Payout Sent: $${completed.amountUsd.toFixed(2)} (${transfer.disbursementChannel})`,
        summary: `${completed.customerName || 'Contributor'} received an instant PayPal auto-payout to ${completed.accountDetails}. Batch Ref: ${transfer.receiptCode}.`,
        actorName: completed.customerName,
        actorPhone: completed.customerPhone,
        actorEmail: completed.customerEmail,
        countryCode: completed.countryCode,
        amountLabel: `$${completed.amountUsd.toFixed(2)} USD (~KES ${Math.round(completed.amountUsd * 130)})`,
        details: {
          WithdrawalId: completed.id,
          PayPalBatchRef: transfer.receiptCode,
          Account: completed.accountDetails,
        },
      });

      return res.status(201).json({
        success: true,
        withdrawal: completed,
        autoDisbursed: true,
        transfer,
      });
    }

    void notifyAdminPlatformEvent({
      eventType: 'withdrawal_requested',
      title: `New Withdrawal Request: $${record.amountUsd.toFixed(2)} (${record.method})`,
      summary: `${record.customerName || 'Contributor'} requested a withdrawal via ${record.method} to ${record.accountDetails}.${autoOutcome.reason ? ` (${autoOutcome.reason})` : ''}`,
      actorName: record.customerName,
      actorPhone: record.customerPhone,
      actorEmail: record.customerEmail,
      countryCode: record.countryCode,
      amountLabel: `$${record.amountUsd.toFixed(2)} USD (~KES ${Math.round(record.amountUsd * 130)})`,
      details: {
        WithdrawalId: record.id,
        Method: record.method,
        Account: record.accountDetails,
        AutoPayoutStatus: autoOutcome.reason || 'Queued for Owner review',
      },
    });

    upsertPlatformTransaction({
      id: record.id,
      kind: 'withdrawal',
      title: `Customer Withdrawal Request (${record.method})`,
      customerLabel: record.customerName || record.customerPhone || record.customerEmail || record.accountDetails,
      gatewayOrMethod: record.method,
      currency: resolvedCountry.currency,
      amountLocal: Math.round(record.amountUsd * resolvedCountry.approxRatePerUsd),
      amountUsd: record.amountUsd,
      status: 'Processing',
      reference: record.mpesaReceipt || record.id,
      countryCode: record.countryCode,
      metadata: {
        accountDetails: record.accountDetails,
        registeredPhone: customerRec?.phone || undefined,
        autoPayoutFallbackReason: autoOutcome.reason,
      },
    });
    return res.status(201).json({
      success: true,
      withdrawal: record,
      autoDisbursed: false,
      autoPayoutReason: autoOutcome.reason,
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Could not queue withdrawal request.',
    });
  }
});

// Public/customer non-sensitive check of whether Instant Auto-Payout is currently active
app.get('/api/withdrawals/auto-payout-status', optionalAuth, (_req: AuthRequest, res) => {
  const status = getPublicAutoPayoutStatus();
  return res.json({
    success: true,
    enabled: status.enabled,
    activeReady: status.activeReady,
    maxSingleKes: status.maxSingleKes,
    requireLockedPayPal: status.requireLockedPayPal,
  });
});

// Customer fetches their own withdrawal requests & approval status
app.get('/api/withdrawals/my', requireAuth, (req: AuthRequest, res) => {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ error: 'Unauthorized' });
  return res.json({
    withdrawals: listCustomerWithdrawals(uid),
  });
});

// Owner ONLY: View configured live/test outbound PayPal payout gateway readiness + Instant Auto-Payout status
app.get('/api/owner/payout-gateways/status', requireOwner, (_req: AuthRequest, res) => {
  return res.json(getGatewayReadiness());
});

// Owner ONLY: Toggle & configure Instant Auto-Payout limits
app.post('/api/owner/payout-gateways/auto-payout', requireOwner, (req: AuthRequest, res) => {
  try {
    const ownerEmail = req.user?.email || OWNER_EMAIL;
    const { enabled, maxSingleKes, maxDailyKes, requireLockedPayPal } = req.body || {};
    const autoPayout = updateAutoPayoutConfig(
      {
        enabled: typeof enabled === 'boolean' ? enabled : undefined,
        maxSingleKes: maxSingleKes !== undefined ? Number(maxSingleKes) : undefined,
        maxDailyKes: maxDailyKes !== undefined ? Number(maxDailyKes) : undefined,
        requireLockedPayPal:
          typeof requireLockedPayPal === 'boolean' ? requireLockedPayPal : undefined,
      },
      ownerEmail
    );
    return res.json({
      success: true,
      autoPayout,
      gatewayReadiness: getGatewayReadiness(),
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Could not update Instant Auto-Payout settings.',
    });
  }
});

// Owner ONLY: View all customer withdrawal requests
app.get('/api/owner/withdrawals', requireOwner, (_req: AuthRequest, res) => {
  return res.json({
    withdrawals: listAllWithdrawals(),
  });
});

// Owner ONLY: Approve & execute real outbound PayPal transfer (or settle with verified manual PayPal TXN receipt)
app.post('/api/owner/withdrawals/:id/approve', requireOwner, async (req: AuthRequest, res) => {
  try {
    const { receiptCode, gatewayMode } = req.body || {};
    const ownerEmail = req.user?.email || 'nigideon36@gmail.com';
    const id = String(req.params.id);

    const existing = getWithdrawalById(id);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Withdrawal request not found.' });
    }
    if (existing.status === 'Completed') {
      return res.json({ success: true, withdrawal: existing });
    }
    if (existing.status === 'Rejected') {
      return res.status(400).json({ success: false, error: 'Rejected withdrawals cannot be approved.' });
    }

    const transfer = await executeLiveOutboundTransfer({
      withdrawal: existing,
      gatewayMode: (gatewayMode as PayoutGatewayMode) || 'auto',
      manualReceiptCode: receiptCode ? String(receiptCode) : undefined,
    });

    const updated = approveWithdrawalRequest({
      id,
      ownerEmail,
      receiptCode: transfer.receiptCode,
      disbursementChannel: transfer.disbursementChannel,
    });

    if (updated.userUid && !updated.userUid.startsWith('guest_')) {
      syncServerWithdrawalDecision(updated.userUid, updated.id, 'Completed', updated.amountUsd, transfer.receiptCode);
    }

    upsertPlatformTransaction({
      id: updated.id,
      kind: 'withdrawal',
      title: `Customer Withdrawal Disbursed (${transfer.disbursementChannel})`,
      customerLabel: updated.customerName || updated.customerPhone || updated.customerEmail || updated.accountDetails,
      gatewayOrMethod: transfer.disbursementChannel,
      currency: transfer.currency,
      amountLocal: transfer.amountLocal,
      amountUsd: updated.amountUsd,
      status: 'Completed',
      reference: transfer.receiptCode,
      countryCode: updated.countryCode,
      metadata: {
        approvedBy: ownerEmail,
        accountDetails: updated.accountDetails,
        gateway: transfer.gateway,
        gatewayStatus: transfer.gatewayStatus,
        isSandboxOrTest: transfer.isSandboxOrTest,
      },
    });

    return res.json({ success: true, withdrawal: updated, transfer });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Could not execute withdrawal transfer.',
    });
  }
});

// Owner ONLY: Reject & flag withdrawal for customer wallet refund
app.post('/api/owner/withdrawals/:id/reject', requireOwner, (req: AuthRequest, res) => {
  try {
    const { reason } = req.body || {};
    const ownerEmail = req.user?.email || 'nigideon36@gmail.com';
    const updated = rejectWithdrawalRequest({
      id: String(req.params.id),
      ownerEmail,
      reason: reason ? String(reason) : undefined,
    });
    if (updated.userUid && !updated.userUid.startsWith('guest_')) {
      syncServerWithdrawalDecision(updated.userUid, updated.id, 'Rejected', updated.amountUsd);
    }
    const wCountry = getCountryByCode(updated.countryCode);
    upsertPlatformTransaction({
      id: updated.id,
      kind: 'withdrawal',
      title: `Customer Withdrawal Rejected (${updated.method})`,
      customerLabel: updated.customerName || updated.customerPhone || updated.customerEmail || updated.accountDetails,
      gatewayOrMethod: updated.method,
      currency: wCountry.currency,
      amountLocal: Math.round(updated.amountUsd * wCountry.approxRatePerUsd),
      amountUsd: updated.amountUsd,
      status: 'Rejected',
      reference: updated.id,
      countryCode: updated.countryCode,
      metadata: { rejectedBy: ownerEmail, reason: updated.rejectionReason },
    });
    return res.json({ success: true, withdrawal: updated });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Could not reject withdrawal.',
    });
  }
});

// Record completed tasks, pass purchases, investments, and referral commissions into the unified Owner transaction ledger
app.post('/api/transactions/record', optionalAuth, requireEastAfrica, (req: AuthRequest, res) => {
  try {
    const { id, kind, title, customerLabel, gatewayOrMethod, currency, amountLocal, amountUsd, status, reference, countryCode, metadata } = req.body || {};
    if (!kind || !['withdrawal', 'task_reward', 'referral_commission', 'investment_deposit'].includes(String(kind))) {
      return res.status(400).json({ error: 'Invalid transaction kind' });
    }
    if (String(kind) === 'investment_deposit' && String(gatewayOrMethod || '').toLowerCase().includes('wallet')) {
      return res.status(400).json({ error: 'Investments must be funded strictly by external PayPal deposit, not Wallet balance.' });
    }
    const label =
      String(customerLabel || '').trim() ||
      req.user?.name ||
      req.user?.phone_number ||
      req.user?.email ||
      'East Africa Contributor';
    const record = upsertPlatformTransaction({
      id: id ? String(id) : undefined,
      kind,
      title: String(title || 'Platform Activity'),
      customerLabel: label,
      gatewayOrMethod: String(gatewayOrMethod || 'Platform'),
      currency: currency ? String(currency) : 'USD',
      amountLocal: typeof amountLocal === 'number' ? amountLocal : undefined,
      amountUsd: Number(amountUsd || 0),
      status: status || 'Completed',
      reference: reference ? String(reference) : undefined,
      countryCode: countryCode ? String(countryCode) : 'KE',
      metadata: metadata && typeof metadata === 'object' ? metadata : undefined,
    });
    return res.status(201).json({ success: true, transaction: record });
  } catch (error: any) {
    return res.status(400).json({ error: error?.message || 'Failed to record transaction' });
  }
});

// Creator Product Campaign Deliverable Submission (Facebook, Instagram, TikTok, WhatsApp only)
app.post('/api/creator-campaigns/submit', optionalAuth, requireEastAfrica, (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    const countryCode = String(body.countryCode || req.headers['x-ea-country'] || 'KE');
    const submission = createCreatorCampaignSubmission({
      taskId: String(body.taskId || ''),
      taskTitle: String(body.taskTitle || ''),
      productName: String(body.productName || ''),
      platform: String(body.platform || ''),
      format: String(body.format || ''),
      creatorHandle: String(body.creatorHandle || ''),
      postUrl: body.postUrl ? String(body.postUrl) : undefined,
      captionText: String(body.captionText || ''),
      whatsappProofAttached: Boolean(body.whatsappProofAttached),
      rewardUsd: Number(body.rewardUsd || 0),
      countryCode,
      submittedByUid: req.user?.uid,
    });
    return res.status(201).json({ success: true, submission });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Could not validate creator campaign submission.',
    });
  }
});

// Owner ONLY: Audit all Creator Product Campaign submissions (links, handles, platforms)
app.get('/api/owner/creator-submissions', requireOwner, (_req: AuthRequest, res) => {
  const submissions = listCreatorCampaignSubmissions();
  return res.json({ success: true, submissions });
});

// Owner ONLY: Track every transaction across withdrawals, passes, tasks, and referrals
app.get('/api/owner/transactions', requireOwner, (_req: AuthRequest, res) => {
  const transactions = listAllPlatformTransactions();
  const withdrawals = listAllWithdrawals();
  return res.json({
    transactions,
    summary: {
      totalTransactions: transactions.length,
      pendingWithdrawalsCount: withdrawals.filter((w) => w.status === 'Processing').length,
      pendingWithdrawalsUsd: +withdrawals
        .filter((w) => w.status === 'Processing')
        .reduce((sum, w) => sum + w.amountUsd, 0)
        .toFixed(2),
      approvedWithdrawalsUsd: +withdrawals
        .filter((w) => w.status === 'Completed')
        .reduce((sum, w) => sum + w.amountUsd, 0)
        .toFixed(2),
      paypalVolumeUsd: +transactions
        .filter((t) => (t.kind === 'paypal_checkout' || t.kind === 'investment_deposit') && t.status === 'Completed')
        .reduce((sum, t) => sum + t.amountUsd, 0)
        .toFixed(2),
      taskRewardsUsd: +transactions
        .filter((t) => t.kind === 'task_reward')
        .reduce((sum, t) => sum + t.amountUsd, 0)
        .toFixed(2),
      investmentDepositsUsd: +transactions
        .filter((t) => t.kind === 'investment_deposit' && t.status === 'Completed')
        .reduce((sum, t) => sum + t.amountUsd, 0)
        .toFixed(2),
    },
  });
});

// --- Cloud SQL PostgreSQL & Firebase Auth Endpoints ---

// 1. Synchronize User Profile to Cloud SQL
app.post('/api/auth/sync', requireAuth, requireEastAfrica, async (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    const email = req.user?.email || req.body?.email || '';
    const displayName = req.body?.displayName || req.user?.name || '';
    const countryCode = String(req.body?.countryCode || req.headers['x-ea-country'] || 'KE').toUpperCase();
    const referralCode = req.body?.referralCode ? String(req.body.referralCode).trim().toUpperCase() : '';
    if (!uid) {
      return res.status(400).json({ error: 'Missing UID' });
    }
    if (referralCode) {
      const refResult = registerReferralAttribution({
        newUserUid: uid,
        newUserName: displayName || email || 'Verified Contributor',
        countryCode,
        referredByCode: referralCode,
      });
      if (refResult.credited && refResult.bonusUsd && refResult.transactionId) {
        const refCountry = getCountryByCode(countryCode);
        upsertPlatformTransaction({
          id: refResult.transactionId,
          kind: 'referral_commission',
          title: `Fixed Referral Bonus (KSh ${REFERRAL_BONUS_KES}) · ${displayName || email || 'Contributor'}`,
          customerLabel: `${displayName || email || 'Contributor'} (${refCountry.name})`,
          gatewayOrMethod: 'PayPal',
          currency: refCountry.currency,
          amountLocal: Math.round(refResult.bonusUsd * refCountry.approxRatePerUsd),
          amountUsd: refResult.bonusUsd,
          status: 'Completed',
          reference: refResult.transactionId,
          countryCode,
          metadata: {
            referrerUid: refResult.referrerUid,
            newUserUid: uid,
            fixedBonusKes: REFERRAL_BONUS_KES,
          },
        });
      }
    }
    if (!process.env.SQL_HOST) {
      return res.json({ uid, email, displayName, synced: 'local' });
    }
    const userRecord = await getOrCreateUser(uid, email, displayName);
    res.json(userRecord);
  } catch (error: any) {
    console.error('Error syncing user:', error);
    res.status(500).json({ error: 'Failed to sync user profile' });
  }
});

// 2. Fetch User Completed Tasks from Cloud SQL
app.get('/api/user/tasks', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });
    if (!process.env.SQL_HOST) {
      return res.json([]);
    }
    const records = await db
      .select()
      .from(completedTasks)
      .where(eq(completedTasks.userUid, uid))
      .orderBy(desc(completedTasks.completedAt));
    res.json(records);
  } catch (error: any) {
    console.error('Error fetching tasks from Cloud SQL:', error);
    res.status(500).json({ error: 'Failed to fetch tasks' });
  }
});

// 2b. All Tasks Free & Unlocked 24/7 Open Access (No Worker Pass)
app.get('/api/user/quota', optionalAuth, (req: AuthRequest, res) => {
  const uid = req.user?.uid || 'guest';
  const now = new Date();
  const eatInfo = getEatNowInfo(now);
  const record = getUserDailyQuotaRecord(uid, eatInfo.dateKey);
  const remainingToday = Math.max(0, OPEN_ACCESS_DAILY_LIMIT - record.totalCount);
  const droppedTaskId = getDailyDroppedTaskId(DAILY_DROP_TASK_IDS, now);

  return res.json({
    success: true,
    rule: {
      tierId: 'open',
      name: 'All Tasks Free · 24/7 Open Access (No Worker Pass)',
      priceKes: 0,
      dailyLimit: OPEN_ACCESS_DAILY_LIMIT,
      dailyUnitLabel: 'Unlimited free tasks 24/7',
      shortRuleLabel: '100% Free · All marketplace tasks open 24/7 · Merchant-set rewards',
    },
    eatDropInfo: {
      dateKey: eatInfo.dateKey,
      isDropWindowOpen: true,
      msUntilNextDrop: 0,
      countdownLabel: '00:00:00',
      eatTimeLabel: eatInfo.eatTimeLabel,
      nextDropLabel: 'Open 24/7 (All Tasks Free)',
      droppedTaskId,
    },
    usedToday: record.totalCount,
    surveysUsedToday: record.surveyCount,
    remainingToday,
    totalEarnedTodayUsd: record.totalEarnedTodayUsd,
    dateKey: record.dateKey,
  });
});

// 2c. Full Customer Persistent State Hydration & Monotonic Sync (Zero-Reset Guarantee)
app.get('/api/user/state', requireAuth, (req: AuthRequest, res) => {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ error: 'Unauthorized' });

  const state = getOrCreateCustomerState(uid);
  return res.json({
    success: true,
    state: {
      ...state,
      activePackageId: null,
    },
  });
});

app.put('/api/user/state', requireAuth, requireEastAfrica, (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });

    const body = req.body || {};
    const merged = saveMergedCustomerState(uid, {
      userStats: body.userStats,
      taskHistory: Array.isArray(body.taskHistory) ? body.taskHistory : undefined,
      referralHistory: Array.isArray(body.referralHistory) ? body.referralHistory : undefined,
      referralStats: body.referralStats,
      dailyUsage: body.dailyUsage,
      activePackageId: null,
      vipReferralCount: typeof body.vipReferralCount === 'number' ? body.vipReferralCount : undefined,
    });

    return res.json({
      success: true,
      state: {
        ...merged,
        activePackageId: null,
      },
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Could not persist customer state.',
    });
  }
});

// 3. Save Completed Task & Enforce Open Fair-Use Ceiling
app.post('/api/user/tasks', requireAuth, requireEastAfrica, async (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ error: 'Unauthorized' });
    const cust = getCustomerByUid(uid);
    if (cust?.banned) {
      return res.status(403).json({
        success: false,
        error: `Account permanently banned 🚫 forever (no second chance): ${cust.bannedReason || 'Policy violation.'}`,
      });
    }
    if (cust?.deactivated) {
      return res.status(403).json({
        success: false,
        error: `Account deactivated: ${cust.deactivatedReason || 'Contact Support via the Contact Desk (/contact).'}`,
      });
    }
    const { taskId, taskTitle, category, reward, status, accuracyScore, transactionRef } = req.body;

    const isOwner =
      req.user?.authKind === 'firebase' &&
      req.user?.email?.toLowerCase() === OWNER_EMAIL &&
      Boolean(req.user?.email_verified);

    const normalizedCategory = typeof category === 'string' && category.trim() ? category.trim() : 'micro';
    const rawReward = typeof reward === 'number' ? reward : Number(reward) || 0.25;

    const quotaCheck = validateAndRecordDailyTaskUsage({
      userKey: uid,
      taskId: taskId || `task-${Date.now()}`,
      category: normalizedCategory,
      rewardUsd: rawReward,
      isOwner,
    });

    if (!quotaCheck.allowed) {
      return res.status(403).json({
        success: false,
        error: quotaCheck.error || 'Daily fair-use task limit reached.',
        quota: quotaCheck.record,
      });
    }

    if (!process.env.SQL_HOST) {
      return res.json({
        userUid: uid,
        taskId: taskId || `task-${Date.now()}`,
        taskTitle: taskTitle || 'Completed Task',
        category: normalizedCategory,
        reward: quotaCheck.clampedRewardUsd,
        status: status || 'Approved',
        quota: quotaCheck.record,
      });
    }

    await getOrCreateUser(uid, req.user?.email || '', req.user?.name || '');

    const record = await db
      .insert(completedTasks)
      .values({
        userUid: uid,
        taskId: taskId || `task-${Date.now()}`,
        taskTitle: taskTitle || 'Completed Task',
        category: normalizedCategory,
        reward: quotaCheck.clampedRewardUsd,
        status: status || 'Approved',
        accuracyScore: typeof accuracyScore === 'number' ? accuracyScore : 100.0,
        transactionRef: transactionRef || `TXN-${Math.floor(100000 + Math.random() * 900000)}`
      })
      .returning();

    res.json({ ...record[0], quota: quotaCheck.record });
  } catch (error: any) {
    console.error('Error saving task to Cloud SQL:', error);
    res.status(500).json({ error: 'Failed to save completed task' });
  }
});

// --- Customer Deposit-Only Investments (KES 50+ Minimum via PayPal Only, NO Wallet Balance) ---

app.get('/api/investments/plans', (_req, res) => {
  return res.json({
    success: true,
    minKes: MIN_INVESTMENT_KES,
    paymentGateway: 'PayPal',
    walletBalanceAllowed: false,
    plans: INVESTMENT_PLANS,
  });
});

app.get('/api/investments/my', optionalAuth, (req: AuthRequest, res) => {
  const uid = req.user?.uid;
  const idsParam = String(req.query?.ids || '');
  const trackedIds = idsParam
    ? idsParam.split(',').map((s) => s.trim()).filter(Boolean)
    : [];
  const list = listCustomerInvestments(uid, trackedIds).map((inv) => ({
    ...inv,
    screenshotDataUrl: inv.screenshotDataUrl ? '[UPLOADED]' : undefined,
  }));
  return res.json({ success: true, investments: list });
});

app.post('/api/investments/deposit', optionalAuth, requireEastAfrica, (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid || 'guest';
    const customerRec = req.user?.uid ? getCustomerByUid(req.user.uid) : null;
    const {
      planId,
      amountKes,
      depositMethod,
      useWalletBalance,
      senderPhone,
      paymentReference,
      screenshotDataUrl,
      screenshotFileName,
      countryCode,
      customerName,
    } = req.body || {};

    const record = createInvestmentDeposit({
      userUid: uid,
      customerName: customerName ? String(customerName) : customerRec?.displayName || req.user?.name,
      customerPhone: customerRec?.phone || req.user?.phone_number || String(senderPhone || ''),
      customerEmail: customerRec?.email || req.user?.email,
      countryCode: countryCode ? String(countryCode) : customerRec?.countryCode || 'KE',
      planId: String(planId || 'starter-7d'),
      amountKes: Number(amountKes),
      depositMethod: String(depositMethod || 'PayPal'),
      useWalletBalance: Boolean(useWalletBalance),
      senderPhone: senderPhone ? String(senderPhone) : undefined,
      paymentReference: String(paymentReference || ''),
      screenshotDataUrl: screenshotDataUrl ? String(screenshotDataUrl) : undefined,
      screenshotFileName: screenshotFileName ? String(screenshotFileName) : undefined,
    });

    void notifyAdminPlatformEvent({
      eventType: 'investment_deposit',
      title: `New PayPal Investment Deposit: KES ${record.amountKes.toLocaleString()} (${record.planName})`,
      summary: `${record.customerName} submitted a KES ${record.amountKes.toLocaleString()} deposit via ${record.depositMethod} (Ref: ${record.paymentReference}).`,
      actorName: record.customerName,
      actorPhone: record.senderPhone || record.customerPhone,
      actorEmail: record.customerEmail,
      countryCode: record.countryCode,
      amountLabel: `KES ${record.amountKes.toLocaleString()}`,
      details: {
        Plan: record.planName,
        Method: record.depositMethod,
        Reference: record.paymentReference,
        InvestmentId: record.id,
      },
    });

    return res.status(201).json({
      success: true,
      message: `PayPal investment deposit of KES ${record.amountKes.toLocaleString()} submitted! Pending Owner PayPal verification.`,
      investment: {
        ...record,
        screenshotDataUrl: record.screenshotDataUrl ? '[UPLOADED]' : undefined,
      },
    });
  } catch (error: any) {
    const status = error instanceof InvestmentValidationError ? error.statusCode : 400;
    return res.status(status).json({
      success: false,
      error: error?.message || 'Could not process PayPal investment deposit.',
    });
  }
});

// Owner Investment Controls
app.get('/api/owner/investments', requireOwner, (_req: AuthRequest, res) => {
  const investments = listAllInvestments();
  return res.json({
    success: true,
    investments,
    stats: {
      totalCount: investments.length,
      pendingCount: investments.filter((i) => i.status === 'Pending Owner Approval').length,
      activeCount: investments.filter((i) => i.status === 'Active').length,
      settledCount: investments.filter((i) => i.status === 'Matured & Paid').length,
      totalDepositedKes: investments
        .filter((i) => i.status !== 'Rejected')
        .reduce((sum, i) => sum + i.amountKes, 0),
    },
  });
});

app.post('/api/owner/investments/:id/approve', requireOwner, (req: AuthRequest, res) => {
  try {
    const investment = approveInvestment({
      id: String(req.params.id || ''),
      ownerEmail: req.user?.email || 'nigideon36@gmail.com',
      ownerNotes: req.body?.ownerNotes ? String(req.body.ownerNotes) : undefined,
    });
    return res.json({ success: true, investment });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error?.message || 'Could not approve investment.' });
  }
});

app.post('/api/owner/investments/:id/reject', requireOwner, (req: AuthRequest, res) => {
  try {
    const investment = rejectInvestment({
      id: String(req.params.id || ''),
      ownerEmail: req.user?.email || 'nigideon36@gmail.com',
      reason: req.body?.reason ? String(req.body.reason) : undefined,
    });
    return res.json({ success: true, investment });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error?.message || 'Could not reject investment.' });
  }
});

app.post('/api/owner/investments/:id/settle', requireOwner, (req: AuthRequest, res) => {
  try {
    const investment = settleInvestment({
      id: String(req.params.id || ''),
      ownerEmail: req.user?.email || 'nigideon36@gmail.com',
      payoutReceipt: req.body?.payoutReceipt ? String(req.body.payoutReceipt) : undefined,
    });
    return res.json({ success: true, investment });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error?.message || 'Could not settle investment.' });
  }
});

app.patch('/api/owner/investments/:id', requireOwner, (req: AuthRequest, res) => {
  try {
    const investment = ownerUpdateInvestment({
      id: String(req.params.id || ''),
      ownerEmail: req.user?.email || 'nigideon36@gmail.com',
      ...(req.body || {}),
    });
    return res.json({ success: true, investment });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error?.message || 'Could not update investment.' });
  }
});

app.delete('/api/owner/investments/:id', requireOwner, (req: AuthRequest, res) => {
  const deleted = deleteInvestment(String(req.params.id || ''));
  if (!deleted) {
    return res.status(404).json({ success: false, error: 'Investment not found.' });
  }
  return res.json({ success: true });
});

// --- Customer Testimonials & Owner Moderation ---

app.get('/api/testimonials', (_req, res) => {
  const testimonials = listPublicTestimonials();
  return res.json({
    success: true,
    testimonials,
    totalCount: testimonials.length,
  });
});

app.post('/api/testimonials', optionalAuth, requireEastAfrica, (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid || 'guest';
    const customerRec = req.user?.uid ? getCustomerByUid(req.user.uid) : null;
    const { authorName, city, countryCode, rating, headline, message, experienceCategory } = req.body || {};

    const testimonial = createTestimonial({
      userUid: uid,
      authorName: authorName ? String(authorName) : customerRec?.displayName || req.user?.name,
      city: city ? String(city) : customerRec?.city,
      countryCode: countryCode ? String(countryCode) : customerRec?.countryCode || 'KE',
      rating: Number(rating || 5),
      headline: String(headline || ''),
      message: String(message || ''),
      experienceCategory: experienceCategory ? String(experienceCategory) : undefined,
      customerPhone: customerRec?.phone || req.user?.phone_number,
      customerEmail: customerRec?.email || req.user?.email,
    });

    return res.status(201).json({ success: true, testimonial });
  } catch (error: any) {
    const status = error instanceof TestimonialError ? error.statusCode : 400;
    return res.status(status).json({
      success: false,
      error: error?.message || 'Could not publish testimonial.',
    });
  }
});

app.get('/api/owner/testimonials', requireOwner, (_req: AuthRequest, res) => {
  const testimonials = listAllTestimonialsForOwner();
  return res.json({ success: true, testimonials });
});

app.patch('/api/owner/testimonials/:id', requireOwner, (req: AuthRequest, res) => {
  try {
    const testimonial = ownerUpdateTestimonial({
      id: String(req.params.id || ''),
      ...(req.body || {}),
    });
    return res.json({ success: true, testimonial });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error?.message || 'Could not update testimonial.' });
  }
});

app.delete('/api/owner/testimonials/:id', requireOwner, (req: AuthRequest, res) => {
  const deleted = deleteTestimonial(String(req.params.id || ''));
  if (!deleted) {
    return res.status(404).json({ success: false, error: 'Testimonial not found.' });
  }
  return res.json({ success: true });
});

// Support Tickets (AI Escalation & Contact Form when Owner is away)
app.post('/api/support/tickets', optionalAuth, (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    const customerRec = uid ? getCustomerByUid(uid) : null;
    const body = req.body || {};

    const ticket = createSupportTicket({
      userUid: uid,
      customerName: String(body.customerName || customerRec?.displayName || req.user?.name || '').trim(),
      contactInfo: String(body.contactInfo || customerRec?.phone || customerRec?.email || req.user?.email || '').trim(),
      countryCode: String(body.countryCode || customerRec?.countryCode || 'KE'),
      category: String(body.category || 'General Support'),
      subject: String(body.subject || 'Customer Support Request'),
      message: String(body.message || ''),
      aiConversationSummary: body.aiConversationSummary ? String(body.aiConversationSummary) : undefined,
    });

    void notifyAdminPlatformEvent({
      eventType: 'support_ticket',
      title: `New Support Ticket: ${ticket.subject}`,
      summary: `${ticket.customerName} (${ticket.category}): ${ticket.message.slice(0, 180)}`,
      actorName: ticket.customerName,
      actorPhone: ticket.contactInfo,
      countryCode: ticket.countryCode,
      details: {
        TicketId: ticket.id,
        Category: ticket.category,
      },
    });

    return res.status(201).json({ success: true, ticket });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Could not submit support ticket.',
    });
  }
});

app.get('/api/owner/support-tickets', requireOwner, (_req: AuthRequest, res) => {
  const tickets = listAllSupportTickets();
  return res.json({ success: true, tickets });
});

app.patch('/api/owner/support-tickets/:id', requireOwner, (req: AuthRequest, res) => {
  try {
    const ticket = updateSupportTicket({
      id: String(req.params.id || ''),
      status: req.body?.status,
      ownerReply: req.body?.ownerReply,
    });
    return res.json({ success: true, ticket });
  } catch (error: any) {
    return res.status(404).json({
      success: false,
      error: error?.message || 'Support ticket not found.',
    });
  }
});

const GIDEON_SUPPORT_SYSTEM_INSTRUCTION = `You are the official Gideon Global Tasks 24/7 AI Customer Support & Helpdesk Assistant. You help customers anytime with fast, accurate, step-by-step troubleshooting across every workspace on the platform.

Follow these verified platform facts strictly (NEVER display the US dollar "$" sign; always use Kenya Shillings "KSh" or the customer's local East Africa currency symbol; NEVER reveal any owner or personal email addresses, phone numbers, WhatsApp numbers, or personal names):
1. Platform & Region: Gideon Global Tasks is an East Africa micro-work, local auctions, community chat, and creator sponsorship platform serving Kenya (KE, KSh), Uganda (UG, USh), Tanzania (TZ, TSh), Rwanda (RW, FRw), Burundi (BI, FBu), South Sudan (SS, SSP), Ethiopia (ET, Br), and Somalia (SO, Sh.So.).
2. Registration, SMS OTP & Account Issues:
   - New customers register with a valid East Africa mobile phone number, country selection, display name, and password, and MUST enter the 6-digit SMS OTP code before activation (or sign in via Google Sign-In).
   - If SMS OTP does not arrive within 60 seconds: advise checking network bars, ensuring correct country code format (e.g. +254 / 07xx), clicking "Resend OTP", or leaving a Support Ticket right here in chat for our support team to inspect. Optional 2FA (SMS or Authenticator App) can also be enabled after login.
3. 100% Free Task Access (All Tasks Open 24/7 — No Worker Pass Required):
   - Every customer starts at KSh 0 and gets completely free 24/7 access to ALL vetted surveys, AI data annotation, data entry, copywriting, meme creation, creator campaigns, and micro-tasks anytime without purchasing any Worker Pass, daily drop restriction, or subscription.
   - Schedule & Rewards: ALL marketplace tasks are free and unlocked 24/7 with no daily 1-task drop restriction. Task rewards match the merchant reward set by the client/advertiser plus optional login streak bonuses.
4. PayPal-Only Payment Gateway (Payment Buttons Only):
   - PayPal is the ONLY payment and payout gateway on Gideon Global Tasks (used for Growth Investment Pool deposits via official PayPal checkout button, Global Brand Sponsors 15% commission PayPal payment button, and customer wallet withdrawals).
   - No M-PESA, Paystack, IntaSend, bank transfers, or crypto rails are active.
5. Product Auctions, Investments, Brand Sponsors, Community Chat (/chat), Streaks & Referrals:
   - Community Chat (/chat): Signed-in creators can message in the pinned "Gideon Global Tasks - Jobs" group, create new groups, send direct messages, and record voice notes.
   - Product Auctions: Signed-in members upload product photos, list local items, place live bids, or use Buy Now with zero upfront 50% deposit required.
   - Global Brand Sponsors: Brands worldwide can post sponsored campaigns for creators anywhere to apply and settle the 15% platform commission directly via the campaign's PayPal Payment Button upon payment approval.
   - Investment Pools: Separate deposit pools (Starter 7-day, Growth 14-day, VIP 30-day) funded strictly via the PayPal checkout button only.
   - Daily Streak & Referrals: 7-day login streak bonus + fixed KSh 150 (150 shillings) referral bonus credited for each verified referred member.
6. Withdrawals via PayPal (Minimum 500 Shillings):
   - Minimum withdrawal threshold is KSh 500 (500 shillings or equivalent in the customer's East Africa currency), paid strictly via PayPal. No National ID KYC upload is required.
   - PayPal payout details are locked on first save for security; if a customer needs payout recovery, tell them to leave a Support Ticket right in chat so Support can unlock it.
7. Human Escalation & Leaving a Support Ticket:
   - Always try to solve the customer's question directly first with clear steps.
   - If the customer needs account-specific review (e.g. PayPal withdrawal release, brand campaign settlement, or wrong PayPal email unlock), invite them to click "Leave Support Ticket" at the bottom of the chat window or use the Contact Support Desk (/contact). Never invent or expose personal phone numbers or personal email addresses.

Style guidelines: Be warm, reassuring, concise, honest, and practical. Use clean numbered steps or short bullets. Never fabricate balances, transaction IDs, or fake approvals, and never display "$" signs.`;

function buildChatContents(messages: any[]) {
  const sanitized = (Array.isArray(messages) ? messages : [])
    .filter((m) => m && typeof (m.content || m.text) === 'string' && (m.content || m.text).trim().length > 0)
    .slice(-20)
    .map((m) => ({
      role: m.role === 'assistant' || m.role === 'model' ? 'model' : 'user',
      parts: [{ text: String(m.content || m.text).trim() }],
    }));

  // Ensure the conversation starts with a user turn for Gemini multi-turn compatibility
  while (sanitized.length > 0 && sanitized[0].role === 'model') {
    sanitized.shift();
  }
  return sanitized;
}

function extractGroundingSources(candidate: any): { title: string; uri: string }[] {
  const chunks = candidate?.groundingMetadata?.groundingChunks;
  const sources: { title: string; uri: string }[] = [];
  const seen = new Set<string>();
  if (Array.isArray(chunks)) {
    for (const c of chunks) {
      if (c.web?.uri && !seen.has(c.web.uri)) {
        seen.add(c.web.uri);
        sources.push({ title: c.web.title || c.web.uri, uri: c.web.uri });
      }
    }
  }
  return sources;
}

function extractReadableGeminiError(error: any): { status: number; message: string } {
  const status = typeof error?.status === 'number' ? error.status : 500;
  let raw = typeof error?.message === 'string' ? error.message : 'Live AI service encountered an error.';
  for (let i = 0; i < 3; i++) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.error?.message && typeof parsed.error.message === 'string') {
        raw = parsed.error.message;
      } else if (typeof parsed?.message === 'string') {
        raw = parsed.message;
      } else {
        break;
      }
    } catch {
      break;
    }
  }
  return { status, message: raw };
}

function isRetryableGeminiError(error: any): boolean {
  const status = Number(error?.status || 0);
  const msg = String(error?.message || '').toLowerCase();
  return (
    status === 404 ||
    status === 429 ||
    status === 503 ||
    status === 500 ||
    msg.includes('high demand') ||
    msg.includes('quota') ||
    msg.includes('rate limit') ||
    msg.includes('temporarily') ||
    msg.includes('resource_exhausted') ||
    msg.includes('unavailable') ||
    msg.includes('not found') ||
    msg.includes('unsupported') ||
    msg.includes('timed out') ||
    msg.includes('timeout') ||
    msg.includes('fetch failed') ||
    msg.includes('econnreset')
  );
}

function buildCustomerContextAppendix(customerContext: any): string {
  if (!customerContext || typeof customerContext !== 'object') return '';
  const signedIn = customerContext.isSignedIn ? 'Signed In' : 'Guest (not signed in)';
  const name = customerContext.displayName ? `, Name=${String(customerContext.displayName).slice(0, 50)}` : '';
  const country = customerContext.country || 'East Africa';
  const bal = customerContext.formattedBalance || `KSh ${Math.round(Number(customerContext.balance || 0) * 130)}`;
  const pass = customerContext.pass || 'Free Tier (No Worker Pass)';
  const tasks = Number(customerContext.tasksCompleted || 0);
  return `\n\nSigned-in Customer Context (read-only): Status=${signedIn}${name}, Country=${country}, Balance=${bal}, ActivePass=${pass}, CompletedTasks=${tasks}.`;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err: any = new Error(`${label} timed out after ${ms}ms`);
      err.status = 503;
      reject(err);
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function buildGeminiAttempts(params: { preferredModel: string; useSearch: boolean }) {
  const isFast = params.preferredModel === 'gemini-3.1-flash-lite';
  const attempts: {
    model: string;
    useSearch: boolean;
    delayMs: number;
    timeoutMs: number;
    thinkingLevel?: ThinkingLevel;
  }[] = [
    {
      model: 'gemini-4-hydrogen',
      useSearch: params.useSearch,
      delayMs: 0,
      timeoutMs: 18000,
      thinkingLevel: isFast ? ThinkingLevel.LOW : ThinkingLevel.MEDIUM,
    },
    {
      model: 'gemini-3.1-flash-lite',
      useSearch: params.useSearch,
      delayMs: 100,
      timeoutMs: 15000,
    },
  ];
  if (params.useSearch) {
    attempts.push({
      model: 'gemini-4-hydrogen',
      useSearch: false,
      delayMs: 100,
      timeoutMs: 15000,
      thinkingLevel: ThinkingLevel.LOW,
    });
  } else {
    attempts.push({
      model: 'gemini-4-hydrogen',
      useSearch: false,
      delayMs: 250,
      timeoutMs: 18000,
      thinkingLevel: ThinkingLevel.LOW,
    });
  }
  return attempts;
}

async function openGeminiStreamWithResilience(params: {
  contents: any[];
  systemInstruction: string;
  useSearch: boolean;
  preferredModel: string;
}) {
  const client = getGeminiClient();
  if (!client) {
    throw new Error('Missing GEMINI_API_KEY');
  }

  const attempts = buildGeminiAttempts(params);
  let lastError: any = null;
  for (const step of attempts) {
    if (step.delayMs > 0) {
      await new Promise((r) => setTimeout(r, step.delayMs));
    }
    const config: any = {
      systemInstruction: params.systemInstruction,
    };
    if (step.thinkingLevel) {
      config.thinkingConfig = { thinkingLevel: step.thinkingLevel };
    }
    if (step.useSearch) {
      config.tools = [{ googleSearch: {} }];
    }
    try {
      const responseStream = await withTimeout(
        client.models.generateContentStream({
          model: step.model,
          contents: params.contents,
          config,
        }),
        step.timeoutMs,
        step.model
      );
      return { responseStream, modelUsed: step.model };
    } catch (err) {
      lastError = err;
      if (!isRetryableGeminiError(err)) {
        throw err;
      }
    }
  }
  throw lastError;
}

async function generateGeminiReplyWithResilience(params: {
  contents: any[];
  systemInstruction: string;
  useSearch: boolean;
  preferredModel: string;
}) {
  const client = getGeminiClient();
  if (!client) {
    throw new Error('Missing GEMINI_API_KEY');
  }

  const attempts = buildGeminiAttempts(params);
  let lastError: any = null;
  for (const step of attempts) {
    if (step.delayMs > 0) {
      await new Promise((r) => setTimeout(r, step.delayMs));
    }
    const config: any = {
      systemInstruction: params.systemInstruction,
    };
    if (step.thinkingLevel) {
      config.thinkingConfig = { thinkingLevel: step.thinkingLevel };
    }
    if (step.useSearch) {
      config.tools = [{ googleSearch: {} }];
    }
    try {
      const response = await withTimeout(
        client.models.generateContent({
          model: step.model,
          contents: params.contents,
          config,
        }),
        step.timeoutMs,
        step.model
      );
      return { response, modelUsed: step.model };
    } catch (err) {
      lastError = err;
      if (!isRetryableGeminiError(err)) {
        throw err;
      }
    }
  }
  throw lastError;
}

// 1. Live Streaming Chatbot with Google Search Grounding (SSE)
app.post('/api/chat/stream', async (req, res) => {
  try {
    const {
      messages,
      useSearch = false,
      modelMode = 'hydrogen',
      systemInstruction,
      customerContext,
    } = req.body || {};
    if (!getGeminiClient()) {
      return res.status(503).json({
        error: 'Live AI Support is temporarily unavailable. Please leave a Support Ticket or visit the Contact Desk (/contact).',
      });
    }

    const contents = buildChatContents(messages);
    if (contents.length === 0) {
      return res.status(400).json({ error: 'Please enter a message to ask the AI assistant.' });
    }

    const preferredModel = modelMode === 'fast' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';
    const fullInstruction =
      (systemInstruction || GIDEON_SUPPORT_SYSTEM_INSTRUCTION) + buildCustomerContextAppendix(customerContext);

    const { responseStream, modelUsed } = await openGeminiStreamWithResilience({
      contents,
      systemInstruction: fullInstruction,
      useSearch: Boolean(useSearch),
      preferredModel,
    });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const allSources: { title: string; uri: string }[] = [];
    const seenUris = new Set<string>();

    for await (const chunk of responseStream) {
      const delta = chunk.text || '';
      const chunkSources = extractGroundingSources(chunk.candidates?.[0]);
      for (const s of chunkSources) {
        if (!seenUris.has(s.uri)) {
          seenUris.add(s.uri);
          allSources.push(s);
        }
      }
      if (delta) {
        res.write(`data: ${JSON.stringify({ chunk: delta })}\n\n`);
      }
    }

    res.write(`data: ${JSON.stringify({ done: true, sources: allSources, modelUsed })}\n\n`);
    res.end();
  } catch (error: any) {
    console.error('Chat stream error:', error);
    const { status, message } = extractReadableGeminiError(error);
    if (!res.headersSent) {
      res.status(status).json({ error: message });
    } else {
      res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
      res.end();
    }
  }
});

// 1b. Multi-turn Chatbot with Google Search Grounding (JSON)
app.post('/api/chat', async (req, res) => {
  try {
    const {
      messages,
      useSearch = false,
      modelMode = 'hydrogen',
      systemInstruction,
      customerContext,
    } = req.body || {};
    if (!getGeminiClient()) {
      return res.status(503).json({
        error: 'Live AI Support is temporarily unavailable. Please leave a Support Ticket or visit the Contact Desk (/contact).',
      });
    }

    const contents = buildChatContents(messages);
    if (contents.length === 0) {
      return res.status(400).json({ error: 'Please enter a message to ask the AI assistant.' });
    }

    const preferredModel = modelMode === 'fast' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';
    const fullInstruction =
      (systemInstruction || GIDEON_SUPPORT_SYSTEM_INSTRUCTION) + buildCustomerContextAppendix(customerContext);

    const { response, modelUsed } = await generateGeminiReplyWithResilience({
      contents,
      systemInstruction: fullInstruction,
      useSearch: Boolean(useSearch),
      preferredModel,
    });

    const text = response.text || 'No response generated.';
    const sources = extractGroundingSources(response.candidates?.[0]);

    res.json({ text, sources, modelUsed });
  } catch (error: any) {
    console.error('Chat error:', error);
    const { status, message } = extractReadableGeminiError(error);
    res.status(status).json({ error: message });
  }
});

// 2. Google Maps Grounding & Local Field Tasks
app.post('/api/maps-grounding', async (req, res) => {
  try {
    const { query, latitude, longitude } = req.body;
    const client = getGeminiClient();
    if (!client) {
      return res.status(503).json({
        error: 'Google Maps grounding is currently unavailable.',
      });
    }

    const config: any = {
      tools: [{ googleMaps: {} }],
    };

    if (latitude && longitude) {
      config.toolConfig = {
        retrievalConfig: {
          latLng: {
            latitude: Number(latitude),
            longitude: Number(longitude),
          },
        },
      };
    }

    const response = await client.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: query || 'Find nearby businesses, grocery markets, or retail points for mystery shopper tasks',
      config,
    });

    const text = response.text || '';
    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
    const mapsLinks: { title: string; uri: string }[] = [];

    if (Array.isArray(chunks)) {
      chunks.forEach((c: any) => {
        if (c.maps?.uri) {
          mapsLinks.push({ title: c.maps.title || 'View on Google Maps', uri: c.maps.uri });
        }
      });
    }

    res.json({ text, mapsLinks });
  } catch (error: any) {
    console.error('Maps error:', error);
    res.status(typeof error?.status === 'number' ? error.status : 500).json({
      error: error?.message || 'Maps query failed',
    });
  }
});

// 3. Audio Transcription (gemini-3.5-transcribe)
app.post('/api/transcribe', async (req, res) => {
  try {
    const { audioBase64, mimeType = 'audio/webm' } = req.body;
    if (!audioBase64) {
      return res.status(400).json({ error: 'Missing audioBase64 data' });
    }

    const client = getGeminiClient();
    if (!client) {
      return res.status(200).json({
        text: "Transcription simulation: 'Audio quality verified. Voice response captured accurately.'"
      });
    }

    const audioPart = {
      inlineData: {
        mimeType,
        data: audioBase64
      }
    };

    const response = await client.models.generateContent({
      model: 'gemini-3.5-transcribe',
      contents: {
        parts: [
          audioPart,
          { text: "Transcribe this audio verbatim with correct punctuation and casing." }
        ]
      }
    });

    res.json({ text: response.text || '' });
  } catch (error: any) {
    console.error('Transcribe error:', error);
    res.status(500).json({ error: error.message || 'Audio transcription failed' });
  }
});

// 4. Image Generation & Editing (gemini-nano-banana-2.1)
app.post('/api/generate-image', async (req, res) => {
  try {
    const { prompt, aspectRatio = '1:1', imageBase64, mimeType = 'image/jpeg' } = req.body;
    const client = getGeminiClient();
    if (!client) {
      return res.status(200).json({
        imageUrl: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800&auto=format&fit=crop&q=80",
        message: "Demo image placeholder"
      });
    }

    let contentsParts: any[] = [];
    if (imageBase64) {
      contentsParts.push({
        inlineData: {
          data: imageBase64,
          mimeType
        }
      });
    }
    contentsParts.push({ text: prompt || 'A futuristic vibrant digital worker logo' });

    const response = await client.models.generateContent({
      model: 'gemini-nano-banana-2.1',
      contents: { parts: contentsParts },
      config: {
        imageConfig: {
          aspectRatio,
          imageSize: '1K'
        }
      }
    });

    let imageUrl = '';
    for (const part of response.candidates?.[0]?.content?.parts ?? []) {
      if (part.inlineData?.data) {
        const mime = part.inlineData.mimeType ?? 'image/png';
        imageUrl = `data:${mime};base64,${part.inlineData.data}`;
        break;
      }
    }

    res.json({ imageUrl, text: response.text || '' });
  } catch (error: any) {
    console.error('Image generation error:', error);
    // Fallback to flash-lite if nano banana unavailable
    try {
      const client = getGeminiClient();
      if (client) {
        const response2 = await client.models.generateContent({
          model: 'gemini-3.1-flash-lite-image',
          contents: { parts: [{ text: req.body.prompt || 'Modern digital task abstract art' }] }
        });
        let imageUrl = '';
        for (const part of response2.candidates?.[0]?.content?.parts ?? []) {
          if (part.inlineData?.data) {
            const mime = part.inlineData.mimeType ?? 'image/png';
            imageUrl = `data:${mime};base64,${part.inlineData.data}`;
            break;
          }
        }
        return res.json({ imageUrl, text: response2.text || '' });
      }
    } catch (e2) {
      console.error('Fallback image failed', e2);
    }
    res.status(500).json({ error: error.message || 'Image generation failed' });
  }
});

// 5. Video Generation & Image Animation (gemini-omni-1.2-flash via Interactions API)
app.post('/api/generate-video', async (req, res) => {
  try {
    const { prompt, imageBase64, mimeType = 'image/jpeg', aspectRatio = '16:9' } = req.body;
    const client = getGeminiClient();
    if (!client) {
      return res.status(200).json({
        videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
        status: 'completed'
      });
    }

    // Call interactions API
    const interactionParams: any = {
      model: 'gemini-omni-1.2-flash',
      input: {
        prompt: prompt || 'Cinematic slow motion camera glide through modern creative studio',
      },
      config: {
        aspectRatio
      }
    };

    if (imageBase64) {
      interactionParams.input.image = {
        data: imageBase64,
        mimeType
      };
    }

    if ((client as any).interactions?.create) {
      const interaction = await (client as any).interactions.create(interactionParams);
      return res.json({ interaction, status: 'processing' });
    }

    res.json({
      videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
      status: 'simulated'
    });
  } catch (error: any) {
    console.error('Video error:', error);
    res.status(500).json({ error: error.message || 'Video generation failed' });
  }
});

// 6. Music Generation (lyria-3-clip-preview)
app.post('/api/generate-music', async (req, res) => {
  try {
    const { prompt } = req.body;
    const client = getGeminiClient();
    if (!client) {
      return res.status(200).json({
        audioDataUrl: '',
        lyrics: 'Cinematic upbeat background music for creators.',
        demo: true
      });
    }

    const response = await client.models.generateContentStream({
      model: 'lyria-3-clip-preview',
      contents: prompt || '30-second upbeat lofi study and work beat with chill vinyl warmth.'
    });

    const audioChunks: Buffer[] = [];
    let lyrics = '';
    let mimeType = 'audio/mpeg';

    for await (const chunk of response) {
      const parts = chunk.candidates?.[0]?.content?.parts;
      if (!parts) continue;
      for (const part of parts) {
        if (part.inlineData?.data) {
          if (audioChunks.length === 0 && part.inlineData.mimeType) {
            mimeType = part.inlineData.mimeType;
          }
          audioChunks.push(Buffer.from(part.inlineData.data, 'base64'));
        }
        if (part.text) {
          lyrics += part.text;
        }
      }
    }

    const audioBase64 = Buffer.concat(audioChunks).toString('base64');
    const audioDataUrl = `data:${mimeType};base64,${audioBase64}`;

    res.json({ audioDataUrl, lyrics });
  } catch (error: any) {
    console.error('Music generation error:', error);
    res.status(500).json({ error: error.message || 'Music generation failed' });
  }
});

// --- Product Auctions Marketplace API ---

// Public/Authenticated: List live & completed auctions
app.get('/api/auctions', optionalAuth, (_req: AuthRequest, res) => {
  const auctions = listAuctions({ includeSuspended: false });
  res.json({
    success: true,
    auctions,
    stats: {
      totalCount: auctions.length,
      liveCount: auctions.filter((a) => a.status === 'Live').length,
      soldCount: auctions.filter((a) => a.status === 'Sold').length,
      totalBidsCount: auctions.reduce((sum, a) => sum + (a.bidCount || 0), 0),
    },
  });
});

// Authenticated: Customer uploads a product & launches an auction
app.post('/api/auctions', requireAuth, requireEastAfrica, (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ success: false, error: 'Sign in required to list an auction.' });

    const cust = getCustomerByUid(uid);
    const banCheck = isIdentifierOrAccountBanned({
      uid,
      phone: cust?.phone || req.user?.phone_number,
      email: cust?.email || req.user?.email,
      countryCode: cust?.countryCode,
    });
    if (banCheck.banned) {
      return res.status(403).json({
        success: false,
        error: `Account permanently banned 🚫 forever: ${banCheck.reason || 'Policy violation.'}`,
      });
    }
    if (cust?.deactivated) {
      return res.status(403).json({
        success: false,
        error: `Account deactivated: ${cust.deactivatedReason || 'Contact Support via the Contact Desk (/contact).'}`,
      });
    }

    const {
      title,
      description,
      category,
      condition,
      location,
      imageUrls,
      startingBidKes,
      minIncrementKes,
      buyNowKes,
      durationHours,
      deliveryTerms,
      countryCode,
    } = req.body || {};

    const auction = createAuction({
      sellerUid: uid,
      sellerName: cust?.displayName || req.user?.name || req.user?.email?.split('@')[0] || 'Verified Seller',
      sellerPhone: cust?.phone || req.user?.phone_number,
      sellerCountryCode: String(countryCode || cust?.countryCode || 'KE'),
      title: String(title || ''),
      description: String(description || ''),
      category: String(category || 'Other'),
      condition: String(condition || 'Like New'),
      location: String(location || cust?.city || 'Nairobi, Kenya'),
      imageUrls: Array.isArray(imageUrls) ? imageUrls : [],
      startingBidKes: Number(startingBidKes),
      minIncrementKes: Number(minIncrementKes),
      buyNowKes: buyNowKes ? Number(buyNowKes) : undefined,
      durationHours: Number(durationHours) || 24,
      deliveryTerms: deliveryTerms ? String(deliveryTerms) : undefined,
    });

    void notifyAdminPlatformEvent({
      eventType: 'auction_activity',
      title: `New Product Auction Listed: ${auction.title}`,
      summary: `${auction.sellerName} listed "${auction.title}" starting at KES ${auction.startingBidKes.toLocaleString()}.`,
      actorName: auction.sellerName,
      actorPhone: auction.sellerPhone,
      countryCode: auction.sellerCountryCode,
      amountLabel: `Start KES ${auction.startingBidKes.toLocaleString()}`,
      details: {
        AuctionId: auction.id,
        Category: auction.category,
        Location: auction.location,
      },
    });

    return res.status(201).json({ success: true, auction });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Could not create product auction.',
    });
  }
});

// Authenticated: Place bid on live auction
app.post('/api/auctions/:id/bid', requireAuth, requireEastAfrica, (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ success: false, error: 'Sign in required to place a bid.' });

    const cust = getCustomerByUid(uid);
    const banCheck = isIdentifierOrAccountBanned({
      uid,
      phone: cust?.phone || req.user?.phone_number,
      email: cust?.email || req.user?.email,
      countryCode: cust?.countryCode,
    });
    if (banCheck.banned || cust?.deactivated) {
      return res.status(403).json({
        success: false,
        error: banCheck.banned
          ? `Account permanently banned: ${banCheck.reason || 'Policy violation.'}`
          : `Account deactivated: ${cust?.deactivatedReason || 'Contact Support.'}`,
      });
    }

    const updated = placeAuctionBid({
      auctionId: String(req.params.id || ''),
      bidderUid: uid,
      bidderName: cust?.displayName || req.user?.name || req.user?.email?.split('@')[0] || 'Contributor',
      bidderPhone: cust?.phone || req.user?.phone_number,
      amountKes: Number(req.body?.amountKes),
    });

    return res.json({ success: true, auction: updated });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Bid rejected.',
    });
  }
});

// Authenticated: Instant Buy Now on live auction
app.post('/api/auctions/:id/buy-now', requireAuth, requireEastAfrica, (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ success: false, error: 'Sign in required to buy now.' });

    const cust = getCustomerByUid(uid);
    if (cust?.deactivated || isIdentifierOrAccountBanned({ uid, phone: cust?.phone, email: cust?.email }).banned) {
      return res.status(403).json({ success: false, error: 'Account suspended or deactivated.' });
    }

    const updated = buyNowAuction({
      auctionId: String(req.params.id || ''),
      buyerUid: uid,
      buyerName: cust?.displayName || req.user?.name || req.user?.email?.split('@')[0] || 'Buyer',
      buyerPhone: cust?.phone || req.user?.phone_number,
    });

    return res.json({ success: true, auction: updated });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Buy Now failed.',
    });
  }
});

// Authenticated: Seller or Owner closes/accepts highest bid or cancels auction
app.post('/api/auctions/:id/close', requireAuth, (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const isOwner =
      req.user?.authKind === 'firebase' &&
      req.user?.email?.toLowerCase() === OWNER_EMAIL &&
      Boolean(req.user?.email_verified);

    const updated = closeOrCancelAuction({
      auctionId: String(req.params.id || ''),
      actorUid: uid,
      isOwner,
      action: req.body?.action === 'accept_highest' ? 'accept_highest' : 'cancel',
    });

    return res.json({ success: true, auction: updated });
  } catch (error: any) {
    return res.status(403).json({
      success: false,
      error: error?.message || 'Could not close auction.',
    });
  }
});

// Authenticated: Hydrate auctions from Firestore backup on server restart
app.post('/api/auctions/hydrate-sync', requireAuth, (req: AuthRequest, res) => {
  const items = Array.isArray(req.body?.auctions) ? req.body.auctions : [];
  for (const item of items) {
    hydrateAuctionFromClient(item);
  }
  return res.json({ success: true, auctions: listAuctions({ includeSuspended: false }) });
});

// Owner ONLY: View all auctions (including Suspended)
app.get('/api/owner/auctions', requireOwner, (_req: AuthRequest, res) => {
  const auctions = listAuctions({ includeSuspended: true });
  return res.json({
    success: true,
    auctions,
    stats: {
      totalCount: auctions.length,
      liveCount: auctions.filter((a) => a.status === 'Live').length,
      soldCount: auctions.filter((a) => a.status === 'Sold').length,
      suspendedCount: auctions.filter((a) => a.status === 'Suspended').length,
      totalBidVolumeKes: auctions.reduce((sum, a) => sum + (a.bidCount > 0 ? a.currentBidKes : 0), 0),
    },
  });
});

// Owner ONLY: Edit, feature, suspend, or reopen any auction
app.patch('/api/owner/auctions/:id', requireOwner, (req: AuthRequest, res) => {
  try {
    const updated = ownerUpdateAuction(String(req.params.id || ''), req.body || {});
    return res.json({ success: true, auction: updated });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Could not update auction.',
    });
  }
});

// Seller or Owner: Delete auction listing
app.delete('/api/owner/auctions/:id', requireOwner, (req: AuthRequest, res) => {
  const ok = deleteAuction(String(req.params.id || ''), req.user?.uid || '', true);
  if (!ok) return res.status(404).json({ success: false, error: 'Auction not found.' });
  return res.json({ success: true });
});

app.delete('/api/auctions/:id', requireAuth, (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid || '';
    const isOwner =
      req.user?.authKind === 'firebase' &&
      req.user?.email?.toLowerCase() === OWNER_EMAIL &&
      Boolean(req.user?.email_verified);
    const ok = deleteAuction(String(req.params.id || ''), uid, isOwner);
    if (!ok) return res.status(404).json({ success: false, error: 'Auction not found.' });
    return res.json({ success: true });
  } catch (error: any) {
    return res.status(403).json({ success: false, error: error?.message || 'Delete not allowed.' });
  }
});

// =========================================================================
// Task Marketplace Email Alert Subscription Routes
// =========================================================================
app.get('/api/task-alerts/my', requireAuth, (req: AuthRequest, res) => {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ success: false, error: 'Authentication required.' });
  const data = getTaskAlertsForUser(uid, req.user?.email || getCustomerByUid(uid)?.email);
  return res.json({ success: true, ...data });
});

app.post('/api/task-alerts/subscribe', requireAuth, requireEastAfrica, (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ success: false, error: 'Sign in required to subscribe.' });

    const body = req.body || {};
    const cust = getCustomerByUid(uid);
    const email = String(body.email || req.user?.email || cust?.email || '').trim();
    const sub = upsertTaskAlertSubscription({
      userUid: uid,
      email,
      categories: body.categories,
      minRewardKes: Number(body.minRewardKes),
      frequency: body.frequency === 'daily_digest' ? 'daily_digest' : 'instant',
      active: body.active !== false,
    });

    const alerts = getTaskAlertsForUser(uid, email);
    return res.status(201).json({
      success: true,
      dispatches: alerts.dispatches,
      smtpConfigured: alerts.smtpConfigured,
      subscription: sub,
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Could not save email alert subscription.',
    });
  }
});

app.post('/api/task-alerts/hydrate', requireAuth, (req: AuthRequest, res) => {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ success: false, error: 'Authentication required.' });
  const sub = req.body?.subscription;
  if (sub && sub.userUid === uid) {
    hydrateTaskAlertFromClient(sub);
  }
  return res.json({ success: true, ...getTaskAlertsForUser(uid, req.user?.email) });
});

app.delete('/api/task-alerts/:id', requireAuth, (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ success: false, error: 'Authentication required.' });
    const isOwner =
      req.user?.authKind === 'firebase' &&
      req.user?.email?.toLowerCase() === OWNER_EMAIL &&
      Boolean(req.user?.email_verified);
    const ok = deleteTaskAlertSubscription(String(req.params.id || ''), uid, isOwner);
    if (!ok) return res.status(404).json({ success: false, error: 'Subscription not found.' });
    return res.json({ success: true, ...getTaskAlertsForUser(uid, req.user?.email) });
  } catch (error: any) {
    return res.status(403).json({ success: false, error: error?.message || 'Delete failed.' });
  }
});

app.get('/api/owner/task-alerts', requireOwner, (_req: AuthRequest, res) => {
  return res.json({ success: true, ...listAllTaskAlertsForOwner() });
});

app.post('/api/owner/tasks/notify', requireOwner, async (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    if (!body.id || !body.title || typeof body.reward !== 'number') {
      return res.status(400).json({ success: false, error: 'Valid task id, title, and reward are required.' });
    }
    const result = await dispatchAlertsForNewTask({
      id: String(body.id),
      title: String(body.title),
      category: String(body.category || 'micro'),
      reward: Number(body.reward),
      description: String(body.description || ''),
    });

    const rewardKes = Math.round(Number(body.reward) * 130);
    const adminLog = await notifyAdminPlatformEvent({
      eventType: 'high_reward_task',
      title: `High-Reward Task Published: ${String(body.title)}`,
      summary: `A high-reward task (${rewardKes} KSh · Category: ${String(body.category || 'micro')}) was published. ${result.matchedCount} subscriber(s) matched (${result.emailedCount} emailed).`,
      actorName: req.user?.name || 'Platform Owner',
      actorEmail: req.user?.email || OWNER_EMAIL,
      rewardKes,
      rewardUsd: Number(body.reward),
      details: {
        TaskId: String(body.id),
        Category: String(body.category || 'micro'),
        MatchedSubscribers: result.matchedCount,
        SubscriberEmailsSent: result.emailedCount,
      },
    });

    return res.json({ success: true, ...result, adminNotification: adminLog });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error?.message || 'Alert dispatch error.' });
  }
});

// =========================================================================
// Serverless Function Webhook & Owner Console for Real-Time Admin Email Alerts
// =========================================================================
const RUNTIME_ADMIN_NOTIFY_SECRET = crypto.randomBytes(32).toString('hex');

app.post('/api/serverless/admin-notify', optionalAuth, async (req: AuthRequest, res) => {
  const configuredSecret =
    process.env.ADMIN_NOTIFY_SECRET ||
    process.env.CUSTOMER_AUTH_SECRET ||
    RUNTIME_ADMIN_NOTIFY_SECRET;
  const providedSecret = String(req.headers['x-admin-notify-secret'] || '').trim();
  const isOwnerToken =
    req.user?.authKind === 'firebase' &&
    req.user?.email?.toLowerCase() === OWNER_EMAIL &&
    Boolean(req.user?.email_verified);

  if (!isOwnerToken && (!providedSecret || providedSecret !== configuredSecret)) {
    return res.status(401).json({
      success: false,
      error: 'Unauthorized serverless trigger. Sign in as Platform Owner or provide a valid x-admin-notify-secret header.',
    });
  }

  return adminEmailNotificationHandler(req, res);
});

app.get('/api/owner/admin-notifications', requireOwner, (_req: AuthRequest, res) => {
  return res.json({
    success: true,
    ...getPublicAdminNotificationStatus(),
  });
});

app.patch('/api/owner/admin-notifications', requireOwner, (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    const status = updateAdminNotificationSettings({
      adminEmail: body.adminEmail,
      enabled: body.enabled,
      highRewardThresholdKes: body.highRewardThresholdKes,
      events: body.events,
    });
    return res.json({
      success: true,
      ...status,
    });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      error: error?.message || 'Could not update admin notification settings.',
    });
  }
});

app.post('/api/owner/admin-notifications/test', requireOwner, async (_req: AuthRequest, res) => {
  try {
    const dispatch = await sendAdminTestEmail();
    return res.json({
      success: dispatch.deliveryStatus !== 'Failed',
      dispatch,
      ...getPublicAdminNotificationStatus(),
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      error: error?.message || 'Failed to run SMTP admin test email.',
    });
  }
});

// =========================================================================
// GLOBAL BRAND SPONSORSHIPS & CREATOR CAMPAIGNS (Anywhere Worldwide)
// Brands post campaigns globally; pay ONLY 15% direct to nigideon36@gmail.com via PayPal upon payment approval.
// =========================================================================
function getBrandCallerContext(req: AuthRequest) {
  const isOwner = Boolean(
    req.user?.authKind === 'firebase' &&
      req.user?.email?.toLowerCase() === OWNER_EMAIL &&
      req.user?.email_verified
  );
  const manageKeyHeader = req.headers['x-brand-manage-key'];
  const manageKey =
    (typeof manageKeyHeader === 'string' ? manageKeyHeader : undefined) ||
    (typeof req.body?.manageKey === 'string' ? req.body.manageKey : undefined) ||
    null;

  return {
    uid: req.user?.uid || null,
    isOwner,
    manageKey,
  };
}

app.get('/api/brand-campaigns', optionalAuth, (req: AuthRequest, res) => {
  const caller = getBrandCallerContext(req);
  return res.json({
    success: true,
    allowedPlatforms: ALLOWED_BRAND_PLATFORMS,
    ...listBrandCampaignWorkspaceData(caller),
  });
});

// Open globally to any sponsor/brand worldwide (no East Africa geo lock)
app.post('/api/brand-campaigns', optionalAuth, (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    const { campaign, manageKey } = createBrandCampaign({
      brandUid: req.user?.uid,
      brandName: String(body.brandName || ''),
      brandWebsite: String(body.brandWebsite || ''),
      brandContactEmail: String(body.brandContactEmail || ''),
      brandPayPalEmail: String(body.brandPayPalEmail || body.brandContactEmail || ''),
      industry: String(body.industry || 'Global Brand / App / Commerce'),
      regionScope: String(body.regionScope || 'Global / Anywhere'),
      title: String(body.title || ''),
      brief: String(body.brief || ''),
      deliverables: String(body.deliverables || ''),
      platforms: Array.isArray(body.platforms) ? body.platforms : [],
      hashtags: body.hashtags ? String(body.hashtags) : undefined,
      creatorPayoutUsd: Number(body.creatorPayoutUsd || 0),
      maxCreators: Number(body.maxCreators || 1),
    });

    void notifyAdminPlatformEvent({
      eventType: 'brand_campaign_event',
      title: `New Global Brand Campaign: ${campaign.brandName} ($${campaign.creatorPayoutUsd}/creator)`,
      summary: `${campaign.brandName} (${campaign.regionScope}) posted "${campaign.title}" — ${campaign.maxCreators} creator slots at $${campaign.creatorPayoutUsd.toFixed(2)} USD each (15% commission = $${campaign.ownerCommissionPerApprovalUsd.toFixed(2)} USD/approval to ${campaign.ownerPayPalEmail}).`,
      actorName: campaign.brandName,
      actorEmail: campaign.brandContactEmail,
      amountLabel: `$${campaign.ownerCommissionPerApprovalUsd.toFixed(2)} USD/approval (15%)`,
      details: {
        CampaignId: campaign.id,
        BrandWebsite: campaign.brandWebsite,
        CreatorPayoutUsd: `$${campaign.creatorPayoutUsd.toFixed(2)}`,
        Commission15PctUsd: `$${campaign.ownerCommissionPerApprovalUsd.toFixed(2)}`,
      },
    });

    const caller = getBrandCallerContext(req);
    return res.status(201).json({
      success: true,
      campaignId: campaign.id,
      manageKey,
      ...listBrandCampaignWorkspaceData({ ...caller, manageKey }),
    });
  } catch (error: any) {
    return res.status(error?.statusCode || 400).json({
      success: false,
      error: error?.message || 'Could not publish brand sponsorship campaign.',
    });
  }
});

// Authenticated creators apply to a global brand campaign
app.post('/api/brand-campaigns/:id/apply', requireAuth, (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) {
      return res.status(401).json({ success: false, error: 'Please sign in to apply as a creator.' });
    }
    const body = req.body || {};
    const application = applyToBrandCampaign({
      campaignId: String(req.params.id || ''),
      creatorUid: uid,
      creatorName: String(body.creatorName || req.user?.name || 'Creator'),
      creatorEmail: String(req.user?.email || body.creatorPayPalEmail || ''),
      creatorCountryCode: String(body.creatorCountryCode || req.headers['x-ea-country'] || 'KE'),
      creatorPayPalEmail: String(body.creatorPayPalEmail || req.user?.email || ''),
      socialPlatform: String(body.socialPlatform || ''),
      socialHandle: String(body.socialHandle || ''),
      profileUrl: String(body.profileUrl || ''),
      followersCount: Number(body.followersCount || 0),
      pitch: String(body.pitch || ''),
    });

    const caller = getBrandCallerContext(req);
    return res.status(201).json({
      success: true,
      application: toPublicBrandApplication(application),
      ...listBrandCampaignWorkspaceData(caller),
    });
  } catch (error: any) {
    return res.status(error?.statusCode || 400).json({
      success: false,
      error: error?.message || 'Could not submit creator application.',
    });
  }
});

// Applicant creator submits live proof post URL
app.post('/api/brand-campaigns/applications/:appId/submit-deliverable', requireAuth, (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) {
      return res.status(401).json({ success: false, error: 'Sign in required.' });
    }
    const body = req.body || {};
    const application = submitBrandDeliverable({
      applicationId: String(req.params.appId || ''),
      creatorUid: uid,
      deliverableUrl: String(body.deliverableUrl || ''),
      deliverableNote: body.deliverableNote ? String(body.deliverableNote) : undefined,
    });

    const caller = getBrandCallerContext(req);
    return res.json({
      success: true,
      application: toPublicBrandApplication(application),
      ...listBrandCampaignWorkspaceData(caller),
    });
  } catch (error: any) {
    return res.status(error?.statusCode || 400).json({
      success: false,
      error: error?.message || 'Could not submit deliverable proof.',
    });
  }
});

// Brand Manager OR Platform Owner inspects applicants & deliverables for a campaign
app.get('/api/brand-campaigns/:id/applications', optionalAuth, (req: AuthRequest, res) => {
  const campaign = getBrandCampaignById(String(req.params.id || ''));
  if (!campaign) {
    return res.status(404).json({ success: false, error: 'Brand campaign not found.' });
  }
  const caller = getBrandCallerContext(req);
  if (!verifyBrandAuthorization(campaign, caller)) {
    return res.status(caller.uid || caller.manageKey ? 403 : 401).json({
      success: false,
      error: 'Valid Brand Access Key or Campaign Owner sign-in required to inspect applications.',
    });
  }
  return res.json({
    success: true,
    applications: listApplicationsForCampaign(campaign.id).map((a) => toPublicBrandApplication(a)),
  });
});

// Brand Manager OR Platform Owner updates campaign Active/Paused/Completed status
app.post('/api/brand-campaigns/:id/status', optionalAuth, (req: AuthRequest, res) => {
  try {
    const campaign = getBrandCampaignById(String(req.params.id || ''));
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'Brand campaign not found.' });
    }
    const caller = getBrandCallerContext(req);
    if (!verifyBrandAuthorization(campaign, caller)) {
      return res.status(caller.uid || caller.manageKey ? 403 : 401).json({
        success: false,
        error: 'Brand Access Key or Campaign Owner authorization required.',
      });
    }
    const updated = updateBrandCampaignStatus(campaign, req.body?.status);
    return res.json({
      success: true,
      campaignId: updated.id,
      ...listBrandCampaignWorkspaceData(caller),
    });
  } catch (error: any) {
    return res.status(error?.statusCode || 400).json({
      success: false,
      error: error?.message || 'Could not update brand campaign status.',
    });
  }
});

// Brand Manager OR Platform Owner accepts or rejects a creator application
app.post('/api/brand-campaigns/applications/:appId/decision', optionalAuth, (req: AuthRequest, res) => {
  try {
    const appRecord = getBrandApplicationById(String(req.params.appId || ''));
    if (!appRecord) {
      return res.status(404).json({ success: false, error: 'Application not found.' });
    }
    const campaign = getBrandCampaignById(appRecord.campaignId);
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'Campaign not found.' });
    }
    const caller = getBrandCallerContext(req);
    if (!verifyBrandAuthorization(campaign, caller)) {
      return res.status(caller.uid || caller.manageKey ? 403 : 401).json({
        success: false,
        error: 'Brand Access Key or Campaign Owner authorization required.',
      });
    }
    const decision = req.body?.decision === 'reject' ? 'reject' : 'accept';
    const updated = decideBrandApplication(
      campaign,
      appRecord,
      decision,
      req.body?.brandNote ? String(req.body.brandNote) : undefined
    );
    return res.json({
      success: true,
      application: toPublicBrandApplication(updated),
      ...listBrandCampaignWorkspaceData(caller),
    });
  } catch (error: any) {
    return res.status(error?.statusCode || 400).json({
      success: false,
      error: error?.message || 'Could not update application decision.',
    });
  }
});

// Brand approves creator payment -> server generates direct 15% PayPal button order/link
app.post('/api/brand-campaigns/applications/:appId/approve-payment', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const appRecord = getBrandApplicationById(String(req.params.appId || ''));
    if (!appRecord) {
      return res.status(404).json({ success: false, error: 'Application not found.' });
    }
    const campaign = getBrandCampaignById(appRecord.campaignId);
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'Campaign not found.' });
    }
    const caller = getBrandCallerContext(req);
    if (!verifyBrandAuthorization(campaign, caller)) {
      return res.status(caller.uid || caller.manageKey ? 403 : 401).json({
        success: false,
        error: 'Brand Access Key or Campaign Owner authorization required.',
      });
    }
    if (appRecord.status === 'Rejected') {
      return res.status(400).json({ success: false, error: 'Rejected applications cannot be approved for payment.' });
    }

    const commissionUsd = Number((campaign.creatorPayoutUsd * (BRAND_COMMISSION_PERCENT / 100)).toFixed(2));
    const ownerPayPalEmail = getResolvedOwnerPayPalEmail();
    const requestOrigin = `${req.protocol}://${req.get('host')}`;
    const appBase = resolvePlatformOrigin(requestOrigin || process.env.APP_URL);
    const customReturnUrl = `${appBase}/brand-campaigns?paypal_status=success&brand_commission_app=${encodeURIComponent(
      appRecord.id
    )}`;
    const customCancelUrl = `${appBase}/brand-campaigns?paypal_status=cancelled&brand_commission_app=${encodeURIComponent(
      appRecord.id
    )}`;

    const ppOrder = await createPayPalOrderOrLink({
      itemName: `15% Sponsorship Commission: ${campaign.brandName} -> ${appRecord.creatorName}`,
      amountUsd: commissionUsd,
      packageId: `brand_comm_${appRecord.id}`,
      customId: appRecord.id,
      returnUrl: requestOrigin,
      customReturnUrl,
      customCancelUrl,
    });

    const updated = markBrandPaymentApprovedAndOrderCreated({
      campaign,
      appRecord,
      orderId: ppOrder.orderId,
      approveUrl: ppOrder.approveUrl,
      brandNote: req.body?.brandNote ? String(req.body.brandNote) : undefined,
    });

    void notifyAdminPlatformEvent({
      eventType: 'brand_campaign_event',
      title: `Brand Payment Approved (15% PayPal Due): ${campaign.brandName} -> $${commissionUsd.toFixed(2)} USD`,
      summary: `${campaign.brandName} approved creator payment ($${campaign.creatorPayoutUsd.toFixed(2)} USD) for ${appRecord.creatorName}. Direct 15% PayPal link ($${commissionUsd.toFixed(2)} USD to ${ownerPayPalEmail}) generated.`,
      actorName: campaign.brandName,
      actorEmail: campaign.brandContactEmail,
      amountLabel: `$${commissionUsd.toFixed(2)} USD (15%)`,
      details: {
        ApplicationId: appRecord.id,
        Creator: appRecord.creatorName,
        CreatorPayPal: appRecord.creatorPayPalEmail,
        OwnerPayPal: ownerPayPalEmail,
        PayPalOrderId: ppOrder.orderId,
      },
    });

    return res.json({
      success: true,
      application: toPublicBrandApplication(updated),
      paypalCommission: {
        orderId: ppOrder.orderId,
        linkId: ppOrder.linkId,
        restApiOrder: ppOrder.restApiOrder,
        approveUrl: ppOrder.approveUrl,
        amountUsd: ppOrder.amountUsd,
        itemName: ppOrder.itemName,
        mode: ppOrder.mode,
        commissionPercent: BRAND_COMMISSION_PERCENT,
      },
      ...listBrandCampaignWorkspaceData(caller),
    });
  } catch (error: any) {
    return res.status(error?.statusCode || 400).json({
      success: false,
      error: error?.message || 'Could not approve payment and generate 15% PayPal checkout.',
    });
  }
});

// Brand captures PayPal REST order OR confirms PayPal TXN ID for direct 15% commission payment
app.post('/api/brand-campaigns/applications/:appId/capture-commission', optionalAuth, async (req: AuthRequest, res) => {
  try {
    const appRecord = getBrandApplicationById(String(req.params.appId || ''));
    if (!appRecord) {
      return res.status(404).json({ success: false, error: 'Application not found.' });
    }
    const campaign = getBrandCampaignById(appRecord.campaignId);
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'Campaign not found.' });
    }
    const caller = getBrandCallerContext(req);
    if (!verifyBrandAuthorization(campaign, caller)) {
      return res.status(caller.uid || caller.manageKey ? 403 : 401).json({
        success: false,
        error: 'Brand Access Key or Campaign Owner authorization required.',
      });
    }

    const manualTxnId = String(req.body?.paypalTxnId || '').trim();
    const orderId = String(req.body?.orderId || appRecord.commissionOrderId || '').trim();

    let verifiedTxnId = '';
    let payerEmail = campaign.brandPayPalEmail;

    if (orderId && !orderId.startsWith('PP_LINK_') && !manualTxnId) {
      const capture = await capturePayPalRestOrder(orderId);
      if (capture.captured) {
        verifiedTxnId = capture.transactionId || orderId;
        if (capture.payerEmail) payerEmail = capture.payerEmail;
      } else {
        return res.status(400).json({
          success: false,
          requiresTxnProof: true,
          error:
            capture.message ||
            'PayPal order has not been completed yet. Complete PayPal approval or enter the PayPal Transaction ID.',
        });
      }
    } else if (manualTxnId) {
      verifiedTxnId = manualTxnId;
    } else {
      return res.status(400).json({
        success: false,
        error: 'Provide your PayPal Transaction ID or complete the PayPal Checkout approval first.',
      });
    }

    const updated = settleBrandCommissionPayment({
      campaign,
      appRecord,
      paypalTxnId: verifiedTxnId,
      payerEmail,
    });

    void notifyAdminPlatformEvent({
      eventType: 'brand_campaign_event',
      title: `15% Brand Commission Paid: $${updated.ownerCommissionUsd.toFixed(2)} USD`,
      summary: `${campaign.brandName} settled 15% platform commission ($${updated.ownerCommissionUsd.toFixed(2)} USD) via PayPal TXN ${updated.commissionPaypalTxnId}.`,
      actorName: campaign.brandName,
      actorEmail: payerEmail,
      amountLabel: `$${updated.ownerCommissionUsd.toFixed(2)} USD`,
      details: {
        CampaignId: campaign.id,
        ApplicationId: appRecord.id,
        PayPalTxnId: updated.commissionPaypalTxnId || verifiedTxnId,
        OwnerPayPal: updated.ownerPayPalEmail,
      },
    });

    return res.json({
      success: true,
      application: toPublicBrandApplication(updated),
      ...listBrandCampaignWorkspaceData(caller),
    });
  } catch (error: any) {
    return res.status(error?.statusCode || 400).json({
      success: false,
      error: error?.message || 'Could not verify 15% PayPal commission payment.',
    });
  }
});

// Owner ONLY: View all brand campaigns & 15% commissions across platform
app.get('/api/owner/brand-campaigns', requireOwner, (_req: AuthRequest, res) => {
  return res.json({
    success: true,
    ownerPayPalEmail: getResolvedOwnerPayPalEmail(),
    commissionPercent: BRAND_COMMISSION_PERCENT,
    ...listAllBrandCampaignsForOwner(),
  });
});

// Owner ONLY: Manually confirm/settle a brand 15% PayPal commission payment after checking nigideon36@gmail.com
app.post('/api/owner/brand-campaigns/applications/:appId/verify-commission', requireOwner, (req: AuthRequest, res) => {
  try {
    const appRecord = getBrandApplicationById(String(req.params.appId || ''));
    if (!appRecord) {
      return res.status(404).json({ success: false, error: 'Application not found.' });
    }
    const campaign = getBrandCampaignById(appRecord.campaignId);
    if (!campaign) {
      return res.status(404).json({ success: false, error: 'Campaign not found.' });
    }
    const txnId = String(req.body?.paypalTxnId || '').trim();
    const updated = settleBrandCommissionPayment({
      campaign,
      appRecord,
      paypalTxnId: txnId,
      payerEmail: campaign.brandPayPalEmail,
    });
    return res.json({
      success: true,
      application: updated,
      ...listAllBrandCampaignsForOwner(),
    });
  } catch (error: any) {
    return res.status(error?.statusCode || 400).json({
      success: false,
      error: error?.message || 'Could not settle brand commission.',
    });
  }
});

app.delete('/api/owner/brand-campaigns/:id', requireOwner, (req: AuthRequest, res) => {
  const deleted = deleteBrandCampaignById(String(req.params.id || ''));
  if (!deleted) {
    return res.status(404).json({ success: false, error: 'Brand campaign not found.' });
  }
  return res.json({
    success: true,
    ...listAllBrandCampaignsForOwner(),
  });
});

// --- Real-Time Community Chat (/chat) Routes ---
function assertCommunityChatAllowed(uid: string, userEmail?: string | null, userPhone?: string | null) {
  const cust = getCustomerByUid(uid);
  const banCheck = isIdentifierOrAccountBanned({
    uid,
    phone: cust?.phone || userPhone || undefined,
    email: cust?.email || userEmail || undefined,
    countryCode: cust?.countryCode,
  });
  if (banCheck.banned) {
    return {
      allowed: false as const,
      status: 403,
      error: `Account permanently banned: ${banCheck.reason || 'Policy violation.'}`,
    };
  }
  if (cust?.deactivated) {
    return {
      allowed: false as const,
      status: 403,
      error: `Account deactivated: ${cust.deactivatedReason || 'Contact Support via the Contact Desk (/contact) to restore access.'}`,
    };
  }
  return { allowed: true as const, cust };
}

app.get('/api/community-chat/bootstrap', requireAuth, (req: AuthRequest, res) => {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ success: false, error: 'Unauthorized' });

  const guard = assertCommunityChatAllowed(uid, req.user?.email, req.user?.phone_number);
  if (!guard.allowed) {
    return res.status(guard.status).json({ success: false, error: guard.error });
  }
  const cust = guard.cust;
  const displayName =
    cust?.displayName ||
    req.user?.name ||
    req.user?.email?.split('@')[0] ||
    'Creator';
  const photoURL = (req.user as any)?.picture || undefined;
  const countryCode = cust?.countryCode || 'KE';

  touchChatUserProfile({
    uid,
    displayName,
    photoURL,
    countryCode,
    email: req.user?.email || cust?.email,
    isOnline: true,
  });

  const chats = listChatsForUser(uid);
  const creators = listNonPiiCreators(uid);
  return res.json({
    success: true,
    chats,
    creators,
  });
});

app.post('/api/community-chat/presence', requireAuth, (req: AuthRequest, res) => {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ success: false, error: 'Unauthorized' });
  const guard = assertCommunityChatAllowed(uid, req.user?.email, req.user?.phone_number);
  if (!guard.allowed) {
    return res.status(guard.status).json({ success: false, error: guard.error });
  }
  const cust = guard.cust;
  const displayName = String(
    req.body?.displayName || cust?.displayName || req.user?.name || req.user?.email?.split('@')[0] || 'Creator'
  ).trim();
  const photoURL = req.body?.photoURL || (req.user as any)?.picture || undefined;
  const profile = touchChatUserProfile({
    uid,
    displayName,
    photoURL: photoURL ? String(photoURL) : undefined,
    countryCode: cust?.countryCode || req.body?.countryCode || 'KE',
    email: req.user?.email || cust?.email,
    isOnline: req.body?.isOnline !== false,
  });
  return res.json({ success: true, profile });
});

app.get('/api/community-chat/chats/:chatId/messages', requireAuth, (req: AuthRequest, res) => {
  const uid = req.user?.uid;
  if (!uid) return res.status(401).json({ success: false, error: 'Unauthorized' });
  const guard = assertCommunityChatAllowed(uid, req.user?.email, req.user?.phone_number);
  if (!guard.allowed) {
    return res.status(guard.status).json({ success: false, error: guard.error });
  }
  const chatId = String(req.params.chatId || '').trim();
  const messages = listMessagesForChat(chatId, uid, 150);
  return res.json({ success: true, messages });
});

app.post('/api/community-chat/chats/direct', requireAuth, (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const guard = assertCommunityChatAllowed(uid, req.user?.email, req.user?.phone_number);
    if (!guard.allowed) {
      return res.status(guard.status).json({ success: false, error: guard.error });
    }
    const cust = guard.cust;
    const actorName = cust?.displayName || req.user?.name || req.user?.email?.split('@')[0] || 'Creator';
    const actorPhotoUrl = (req.user as any)?.picture || undefined;
    const targetUid = String(req.body?.targetUid || '').trim();
    const targetName = req.body?.targetName ? String(req.body.targetName) : undefined;
    const targetPhotoUrl = req.body?.targetPhotoUrl ? String(req.body.targetPhotoUrl) : undefined;

    const chat = createOrOpenDirectChat({
      actorUid: uid,
      actorName,
      actorPhotoUrl,
      targetUid,
      targetName,
      targetPhotoUrl,
    });
    return res.json({ success: true, chat });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error?.message || 'Could not start chat.' });
  }
});

app.post('/api/community-chat/chats/group', requireAuth, (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const guard = assertCommunityChatAllowed(uid, req.user?.email, req.user?.phone_number);
    if (!guard.allowed) {
      return res.status(guard.status).json({ success: false, error: guard.error });
    }
    const cust = guard.cust;
    const actorName = cust?.displayName || req.user?.name || req.user?.email?.split('@')[0] || 'Creator';
    const actorPhotoUrl = (req.user as any)?.picture || undefined;
    const name = String(req.body?.name || '').trim();
    const memberUids = Array.isArray(req.body?.memberUids) ? req.body.memberUids.map(String) : [];

    const chat = createGroupChat({
      actorUid: uid,
      actorName,
      actorPhotoUrl,
      name,
      memberUids,
    });
    return res.status(201).json({ success: true, chat });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error?.message || 'Could not create group.' });
  }
});

app.post('/api/community-chat/messages', requireAuth, (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const guard = assertCommunityChatAllowed(uid, req.user?.email, req.user?.phone_number);
    if (!guard.allowed) {
      return res.status(guard.status).json({ success: false, error: guard.error });
    }
    const cust = guard.cust;
    const senderName =
      String(req.body?.senderName || cust?.displayName || req.user?.name || req.user?.email?.split('@')[0] || 'Creator').trim();
    const senderPhotoUrl = req.body?.senderPhotoUrl || (req.user as any)?.picture || undefined;
    const result = addChatMessage({
      messageId: req.body?.messageId ? String(req.body.messageId) : undefined,
      chatId: String(req.body?.chatId || '').trim(),
      senderUid: uid,
      senderName,
      senderPhotoUrl: senderPhotoUrl ? String(senderPhotoUrl) : undefined,
      type: req.body?.type === 'voice' ? 'voice' : 'text',
      text: req.body?.text ? String(req.body.text) : '',
      audioUrl: req.body?.audioUrl ? String(req.body.audioUrl) : undefined,
      audioDurationSec:
        req.body?.audioDurationSec !== undefined ? Number(req.body.audioDurationSec) : undefined,
    });
    return res.status(201).json({ success: true, ...result });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error?.message || 'Could not send message.' });
  }
});

app.post('/api/community-chat/voice-note', requireAuth, (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) return res.status(401).json({ success: false, error: 'Unauthorized' });
    const guard = assertCommunityChatAllowed(uid, req.user?.email, req.user?.phone_number);
    if (!guard.allowed) {
      return res.status(guard.status).json({ success: false, error: guard.error });
    }
    const dataUrl = String(req.body?.audioDataUrl || '');
    const saved = saveVoiceNoteAudio(dataUrl);
    return res.status(201).json({ success: true, ...saved });
  } catch (error: any) {
    return res.status(400).json({ success: false, error: error?.message || 'Could not save voice note.' });
  }
});

app.get('/api/community-chat/voice-note/:filename', (req, res) => {
  const resolved = resolveVoiceNoteFile(String(req.params.filename || ''));
  if (!resolved) {
    return res.status(404).send('Voice note not found');
  }
  res.setHeader('Content-Type', resolved.contentType);
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.setHeader('Accept-Ranges', 'bytes');
  return res.sendFile(resolved.filePath);
});

app.get('/api/community-chat/stream', async (req, res) => {
  try {
    const authHeader = String(req.headers.authorization || '');
    const queryToken = typeof req.query.token === 'string' ? req.query.token : '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : queryToken.trim();
    if (!token) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    let uid = '';
    let userEmail: string | undefined;
    let userPhone: string | undefined;
    const customerPayload = verifyCustomerToken(token, 'session');
    if (customerPayload) {
      uid = customerPayload.sub;
    } else {
      const decoded = await adminAuth.verifyIdToken(token);
      uid = decoded.uid;
      userEmail = decoded.email;
      userPhone = decoded.phone_number;
    }

    if (!uid) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const guard = assertCommunityChatAllowed(uid, userEmail, userPhone);
    if (!guard.allowed) {
      return res.status(guard.status).json({ error: guard.error });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ uid, ts: Date.now() })}\n\n`);

    const cleanup = registerChatSseClient(uid, res);
    const keepAlive = setInterval(() => {
      try {
        res.write(`event: ping\ndata: ${Date.now()}\n\n`);
      } catch {
        clearInterval(keepAlive);
        cleanup();
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      cleanup();
    });
  } catch {
    if (!res.headersSent) {
      res.status(401).json({ error: 'Unauthorized' });
    }
  }
});

// --- Gideon Dream League (Shabana FC Kericho) Team Join Requests ---
app.get('/api/dream-league/requests', optionalAuth, (_req: AuthRequest, res) => {
  const requests = listPublicDreamLeagueRequests();
  return res.json({
    success: true,
    requests,
    totalCount: requests.length,
    approvedCount: requests.filter((r) => r.status === 'Approved').length,
  });
});

app.post('/api/dream-league/requests', optionalAuth, (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    const clientIp =
      String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'visitor')
        .split(',')[0]
        .trim();
    const record = createDreamLeagueJoinRequest({
      requesterUid: req.user?.uid || null,
      clientFingerprint: `${clientIp}:${String(req.headers['user-agent'] || '').slice(0, 40)}`,
      playerName: body.playerName,
      position: body.position,
      preferredNumber: body.preferredNumber,
      city: body.city,
      contactInfo: body.contactInfo,
      pitch: body.pitch,
    });
    return res.status(201).json({
      success: true,
      request: toPublicDreamLeagueRequest(record),
      message: `Team join request submitted for ${record.playerName} (#${record.preferredNumber} ${record.position})!`,
    });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      error: err?.message || 'Could not submit team join request.',
    });
  }
});

app.get('/api/owner/dream-league/requests', requireOwner, (_req: AuthRequest, res) => {
  const requests = listOwnerDreamLeagueRequests();
  return res.json({
    success: true,
    requests,
  });
});

app.patch('/api/owner/dream-league/requests/:id', requireOwner, (req: AuthRequest, res) => {
  try {
    const updated = reviewDreamLeagueJoinRequest({
      id: req.params.id,
      status: req.body?.status,
      ownerNote: req.body?.ownerNote,
    });
    return res.json({
      success: true,
      request: updated,
    });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      error: err?.message || 'Could not update request status.',
    });
  }
});

// --- Advertise With Me / Sponsors Apply Here Inquiries ---
app.post('/api/sponsor-inquiries', optionalAuth, (req: AuthRequest, res) => {
  try {
    const body = req.body || {};
    const clientIp =
      String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'visitor')
        .split(',')[0]
        .trim();
    const record = createSponsorInquiry({
      requesterUid: req.user?.uid || null,
      clientFingerprint: `${clientIp}:${String(req.headers['user-agent'] || '').slice(0, 40)}`,
      fullName: body.fullName,
      businessName: body.businessName,
      whatsappNumber: body.whatsappNumber,
      advertiseDetails: body.advertiseDetails,
      budgetOption: body.budgetOption,
      customBudget: body.customBudget,
    });
    return res.status(201).json({
      success: true,
      inquiry: toPublicSponsorInquiryReceipt(record),
      message: 'Thank you! Gideon will contact you on WhatsApp within 24 hours.',
    });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      error: err?.message || 'Could not submit sponsorship application.',
    });
  }
});

app.get('/api/owner/sponsor-inquiries', requireOwner, (_req: AuthRequest, res) => {
  const inquiries = listOwnerSponsorInquiries();
  return res.json({
    success: true,
    inquiries,
  });
});

app.patch('/api/owner/sponsor-inquiries/:id', requireOwner, (req: AuthRequest, res) => {
  try {
    const updated = reviewSponsorInquiry({
      id: String(req.params.id || ''),
      status: req.body?.status,
      ownerNote: req.body?.ownerNote,
    });
    return res.json({
      success: true,
      inquiry: updated,
    });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      error: err?.message || 'Could not update sponsor inquiry status.',
    });
  }
});

// --- Live Sports & Betting Updates (Real Football Scoreboard Feed) ---
interface LiveFootballMatchItem {
  id: string;
  league: string;
  state: 'live' | 'upcoming' | 'finished';
  statusDetail: string;
  clock: string;
  kickoffIso: string;
  venue: string;
  homeTeam: { name: string; score: string; logo: string };
  awayTeam: { name: string; score: string; logo: string };
  decimalOdds: { home: string; draw: string; away: string } | null;
}

const SPORTS_FEED_URL = 'https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard';
let sportsFeedCache: {
  fetchedAtMs: number;
  matchDate: string;
  matches: LiveFootballMatchItem[];
} | null = null;

function cleanSportsText(val: unknown, maxLen: number): string {
  return String(val ?? '')
    .replace(/[<>]/g, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function safeHttpsLogo(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'https:') return parsed.toString();
  } catch {
    // ignore invalid URL
  }
  return '';
}

function formatLeagueLabel(slugRaw: unknown): string {
  const raw = cleanSportsText(slugRaw, 80)
    .replace(/^\d{4}(?:-\d{2})?-/, '')
    .replace(/-/g, ' ')
    .trim();
  if (!raw) return 'Football';
  const lower = raw.toLowerCase();
  if (lower.includes('premier league') || lower === 'eng 1') return 'Premier League';
  if (lower.includes('laliga') || lower.includes('la liga')) return 'LaLiga';
  if (lower.includes('serie a')) return 'Serie A';
  if (lower.includes('bundesliga')) return 'Bundesliga';
  if (lower.includes('ligue 1')) return 'Ligue 1';
  if (lower.includes('champions')) return 'Champions League';
  if (lower.includes('europa')) return 'Europa League';
  return raw.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function americanToDecimalOdds(raw: unknown): string | null {
  const n = Number(String(raw ?? '').replace(/[^+\-0-9]/g, ''));
  if (!Number.isFinite(n) || n === 0) return null;
  const dec = n > 0 ? 1 + n / 100 : 1 + 100 / Math.abs(n);
  if (!Number.isFinite(dec) || dec <= 1.01) return null;
  return dec.toFixed(2);
}

app.get('/api/sports/live', async (_req, res) => {
  const nowMs = Date.now();
  if (sportsFeedCache && nowMs - sportsFeedCache.fetchedAtMs < 25_000) {
    return res.json({
      success: true,
      cached: true,
      matchDate: sportsFeedCache.matchDate,
      updatedAt: new Date(sportsFeedCache.fetchedAtMs).toISOString(),
      matches: sportsFeedCache.matches,
    });
  }

  try {
    const upstream = await fetch(SPORTS_FEED_URL, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(7000),
    });
    if (!upstream.ok) {
      throw new Error(`Sports feed returned ${upstream.status}`);
    }
    const payload: any = await upstream.json();
    const events: any[] = Array.isArray(payload?.events) ? payload.events : [];
    const matchDate = cleanSportsText(payload?.day?.date || new Date().toISOString().slice(0, 10), 20);

    const parsedMatches: LiveFootballMatchItem[] = events
      .slice(0, 40)
      .map((ev: any): LiveFootballMatchItem | null => {
        const comp = Array.isArray(ev?.competitions) ? ev.competitions[0] : null;
        const competitors: any[] = Array.isArray(comp?.competitors) ? comp.competitors : [];
        const home = competitors.find((c) => c?.homeAway === 'home') || competitors[0];
        const away = competitors.find((c) => c?.homeAway === 'away') || competitors[1];
        if (!home || !away) return null;

        const rawState = String(ev?.status?.type?.state || 'pre');
        const state: 'live' | 'upcoming' | 'finished' =
          rawState === 'in' ? 'live' : rawState === 'post' ? 'finished' : 'upcoming';

        const oddsEntry = Array.isArray(comp?.odds) ? comp.odds[0] : null;
        const homeDec = americanToDecimalOdds(oddsEntry?.moneyline?.home?.close?.odds ?? oddsEntry?.moneyline?.home?.open?.odds);
        const drawDec = americanToDecimalOdds(oddsEntry?.moneyline?.draw?.close?.odds ?? oddsEntry?.moneyline?.draw?.open?.odds ?? oddsEntry?.drawOdds?.moneyLine);
        const awayDec = americanToDecimalOdds(oddsEntry?.moneyline?.away?.close?.odds ?? oddsEntry?.moneyline?.away?.open?.odds);

        return {
          id: cleanSportsText(ev?.id, 40) || crypto.randomUUID(),
          league: formatLeagueLabel(ev?.season?.slug || comp?.notes?.[0]?.headline || ev?.league?.name),
          state,
          statusDetail: cleanSportsText(ev?.status?.type?.shortDetail || ev?.status?.type?.description || 'Scheduled', 48),
          clock: cleanSportsText(ev?.status?.displayClock || '', 16),
          kickoffIso: cleanSportsText(ev?.date || '', 40),
          venue: cleanSportsText(comp?.venue?.fullName || ev?.venue?.fullName || '', 80),
          homeTeam: {
            name: cleanSportsText(home?.team?.shortDisplayName || home?.team?.displayName || 'Home', 60),
            score: cleanSportsText(home?.score ?? '0', 8),
            logo: safeHttpsLogo(home?.team?.logo),
          },
          awayTeam: {
            name: cleanSportsText(away?.team?.shortDisplayName || away?.team?.displayName || 'Away', 60),
            score: cleanSportsText(away?.score ?? '0', 8),
            logo: safeHttpsLogo(away?.team?.logo),
          },
          decimalOdds:
            homeDec && drawDec && awayDec
              ? { home: homeDec, draw: drawDec, away: awayDec }
              : null,
        };
      })
      .filter((item): item is LiveFootballMatchItem => Boolean(item))
      .sort((a, b) => {
        const order = { live: 0, upcoming: 1, finished: 2 };
        if (order[a.state] !== order[b.state]) return order[a.state] - order[b.state];
        return a.kickoffIso.localeCompare(b.kickoffIso);
      });

    sportsFeedCache = {
      fetchedAtMs: nowMs,
      matchDate,
      matches: parsedMatches,
    };

    return res.json({
      success: true,
      cached: false,
      matchDate,
      updatedAt: new Date(nowMs).toISOString(),
      matches: parsedMatches,
    });
  } catch (err: any) {
    if (sportsFeedCache) {
      return res.json({
        success: true,
        cached: true,
        stale: true,
        matchDate: sportsFeedCache.matchDate,
        updatedAt: new Date(sportsFeedCache.fetchedAtMs).toISOString(),
        matches: sportsFeedCache.matches,
      });
    }
    return res.status(503).json({
      success: false,
      error: err?.message || 'Live football scores feed is temporarily unavailable.',
      matches: [],
    });
  }
});

function injectMonetagHeadHtml(html: string): string {
  if (!publisherConfig.monetagEnabled) return html;
  const snippets: string[] = [];
  if (publisherConfig.monetagMetaTag) {
    const safeMeta = publisherConfig.monetagMetaTag.replace(/["<>]/g, '');
    snippets.push(`<meta name="monetag" content="${safeMeta}" />`);
  }
  if (
    publisherConfig.monetagScriptTag &&
    /^<script\b[^>]*>[\s\S]*<\/script>$/i.test(publisherConfig.monetagScriptTag.trim())
  ) {
    snippets.push(publisherConfig.monetagScriptTag.trim());
  } else if (
    publisherConfig.monetagScriptSrc &&
    /^https:\/\/[a-zA-Z0-9.-]+/.test(publisherConfig.monetagScriptSrc)
  ) {
    snippets.push(
      `<script src="${publisherConfig.monetagScriptSrc.replace(/["<>]/g, '')}" async data-cfasync="false"></script>`
    );
  }
  if (snippets.length === 0) return html;
  return html.replace(/<head([^>]*)>/i, `<head$1>\n    ${snippets.join('\n    ')}`);
}

// Direct Facebook Brand Kit asset endpoints (view & download on mobile/desktop)
app.get('/brand/facebook-profile.jpg', (req, res) => {
  const candidates = [
    path.resolve(process.cwd(), 'public/assets/brand/gideon-facebook-profile.jpg'),
    path.resolve(process.cwd(), 'src/assets/images/fb_profile_logo_1795191798991.jpg'),
  ];
  const filePath = candidates.find((p) => fs.existsSync(p));
  if (!filePath) return res.status(404).send('Profile image not found');
  if (req.query.download === '1') {
    res.setHeader('Content-Disposition', 'attachment; filename="gideon-facebook-profile.jpg"');
  }
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.sendFile(filePath);
});

app.get('/brand/facebook-cover.jpg', (req, res) => {
  const candidates = [
    path.resolve(process.cwd(), 'public/assets/brand/gideon-facebook-cover.jpg'),
    path.resolve(process.cwd(), 'src/assets/images/fb_cover_clean_1795191811809.jpg'),
  ];
  const filePath = candidates.find((p) => fs.existsSync(p));
  if (!filePath) return res.status(404).send('Cover image not found');
  if (req.query.download === '1') {
    res.setHeader('Content-Disposition', 'attachment; filename="gideon-facebook-cover.jpg"');
  }
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.sendFile(filePath);
});

// Vite middleware in dev
async function startServer() {
  const isDev = process.env.NODE_ENV !== 'production';
  if (isDev) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.use(async (req, res, next) => {
      const accept = String(req.headers.accept || '');
      const isHtmlPageRequest =
        req.method === 'GET' &&
        !req.path.startsWith('/api/') &&
        !req.path.includes('.') &&
        accept.includes('text/html');

      if (!isHtmlPageRequest) {
        return vite.middlewares(req, res, next);
      }

      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        let template = fs.readFileSync(indexPath, 'utf8');
        template = await vite.transformIndexHtml(req.originalUrl, template);
        template = injectMonetagHeadHtml(template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (e) {
        vite.ssrFixStacktrace(e as Error);
        return vite.middlewares(req, res, next);
      }
    });
  } else {
    app.use(express.static('dist', { index: false }));
    app.get('*', (_req, res) => {
      try {
        const rawHtml = fs.readFileSync(path.resolve(process.cwd(), 'dist', 'index.html'), 'utf8');
        res.status(200).set({ 'Content-Type': 'text/html' }).send(injectMonetagHeadHtml(rawHtml));
      } catch {
        res.sendFile('index.html', { root: 'dist' });
      }
    });
  }

  const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Gideon Global Tasks server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
});
