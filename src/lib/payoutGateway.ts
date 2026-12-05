import fs from 'fs';
import path from 'path';
import { adminDb } from './firebase-admin.ts';
import { EAST_AFRICA_COUNTRIES, KES_PER_USD, WITHDRAWAL_THRESHOLD_KES } from './eastAfrica.ts';
import type { WithdrawalRecord } from './withdrawalsStore.ts';

export type PayoutGatewayMode = 'auto' | 'paypal' | 'manual';

export interface LiveTransferOutcome {
  gateway: 'paypal' | 'manual';
  receiptCode: string;
  disbursementChannel: string;
  currency: string;
  amountLocal: number;
  gatewayStatus: string;
  isSandboxOrTest: boolean;
}

export interface AutoPayoutConfig {
  enabled: boolean;
  maxSingleKes: number;
  maxDailyKes: number;
  requireLockedPayPal: boolean;
  updatedBy?: string;
  updatedAt: string;
}

export interface PublicAutoPayoutStatus {
  enabled: boolean;
  activeReady: boolean;
  paypalConfigured: boolean;
  paypalMode: 'live' | 'sandbox' | 'manual_ready';
  maxSingleKes: number;
  maxDailyKes: number;
  requireLockedPayPal: boolean;
  todayDateKey: string;
  todayCount: number;
  todayAmountKes: number;
  todayRemainingKes: number;
  updatedBy?: string;
  updatedAt: string;
}

interface DailyAutoPayoutLedger {
  dateKey: string;
  count: number;
  amountKes: number;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const AUTO_PAYOUT_CONFIG_FILE = path.join(DATA_DIR, 'auto-payout-config.json');
const AUTO_PAYOUT_DAILY_FILE = path.join(DATA_DIR, 'auto-payout-daily.json');
const FIRESTORE_SETTINGS_COLLECTION = 'platform_settings';
const FIRESTORE_AUTO_PAYOUT_DOC = 'auto_payout';

function getEatDateKey(now = new Date()): string {
  const eatMs = now.getTime() + 3 * 60 * 60 * 1000;
  return new Date(eatMs).toISOString().slice(0, 10);
}

function clampSingleKes(val: unknown, fallback = 6500): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(WITHDRAWAL_THRESHOLD_KES, Math.min(250000, Math.round(n)));
}

function clampDailyKes(val: unknown, minSingle: number, fallback = 25000): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return Math.max(minSingle, fallback);
  return Math.max(minSingle, Math.min(1000000, Math.round(n)));
}

let autoPayoutConfig: AutoPayoutConfig = {
  enabled: String(process.env.PAYPAL_AUTO_DISBURSE || '').trim().toLowerCase() === 'true',
  maxSingleKes: 6500,
  maxDailyKes: 25000,
  requireLockedPayPal: true,
  updatedBy: 'system',
  updatedAt: new Date().toISOString(),
};

let dailyLedger: DailyAutoPayoutLedger = {
  dateKey: getEatDateKey(),
  count: 0,
  amountKes: 0,
};

function ensureFreshDailyLedger() {
  const today = getEatDateKey();
  if (dailyLedger.dateKey !== today) {
    dailyLedger = {
      dateKey: today,
      count: 0,
      amountKes: 0,
    };
    persistDailyLedgerToDisk();
  }
}

function loadAutoPayoutStateFromDisk() {
  try {
    if (fs.existsSync(AUTO_PAYOUT_CONFIG_FILE)) {
      const raw = JSON.parse(fs.readFileSync(AUTO_PAYOUT_CONFIG_FILE, 'utf8'));
      if (raw && typeof raw === 'object') {
        const maxSingleKes = clampSingleKes(raw.maxSingleKes, autoPayoutConfig.maxSingleKes);
        const maxDailyKes = clampDailyKes(raw.maxDailyKes, maxSingleKes, autoPayoutConfig.maxDailyKes);
        autoPayoutConfig = {
          enabled: typeof raw.enabled === 'boolean' ? raw.enabled : autoPayoutConfig.enabled,
          maxSingleKes,
          maxDailyKes,
          requireLockedPayPal:
            typeof raw.requireLockedPayPal === 'boolean'
              ? raw.requireLockedPayPal
              : autoPayoutConfig.requireLockedPayPal,
          updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : autoPayoutConfig.updatedBy,
          updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : autoPayoutConfig.updatedAt,
        };
      }
    }
  } catch (err) {
    console.warn('Could not load auto-payout config:', (err as Error)?.message || err);
  }

  try {
    if (fs.existsSync(AUTO_PAYOUT_DAILY_FILE)) {
      const raw = JSON.parse(fs.readFileSync(AUTO_PAYOUT_DAILY_FILE, 'utf8'));
      const today = getEatDateKey();
      if (raw && typeof raw === 'object' && raw.dateKey === today) {
        dailyLedger = {
          dateKey: today,
          count: Math.max(0, Math.floor(Number(raw.count) || 0)),
          amountKes: Math.max(0, Number(raw.amountKes) || 0),
        };
      }
    }
  } catch (err) {
    console.warn('Could not load daily auto-payout ledger:', (err as Error)?.message || err);
  }
}

function persistAutoPayoutConfigToDisk() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(AUTO_PAYOUT_CONFIG_FILE, JSON.stringify(autoPayoutConfig, null, 2), 'utf8');
  } catch (err) {
    console.warn('Could not persist auto-payout config:', (err as Error)?.message || err);
  }
}

function persistDailyLedgerToDisk() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(AUTO_PAYOUT_DAILY_FILE, JSON.stringify(dailyLedger, null, 2), 'utf8');
  } catch (err) {
    console.warn('Could not persist daily auto-payout ledger:', (err as Error)?.message || err);
  }
}

function syncAutoPayoutConfigToFirestore() {
  if (!adminDb) return;
  try {
    adminDb
      .collection(FIRESTORE_SETTINGS_COLLECTION)
      .doc(FIRESTORE_AUTO_PAYOUT_DOC)
      .set(JSON.parse(JSON.stringify(autoPayoutConfig)), { merge: true })
      .catch(() => {});
  } catch {
    // non-blocking
  }
}

export async function hydrateAutoPayoutFromFirestore(): Promise<void> {
  if (!adminDb) return;
  try {
    const snap = await adminDb
      .collection(FIRESTORE_SETTINGS_COLLECTION)
      .doc(FIRESTORE_AUTO_PAYOUT_DOC)
      .get();
    if (!snap.exists) return;
    const remote = snap.data() as Partial<AutoPayoutConfig> | undefined;
    if (!remote) return;
    const remoteMs = Date.parse(remote.updatedAt || '') || 0;
    const localMs = Date.parse(autoPayoutConfig.updatedAt || '') || 0;
    if (remoteMs > localMs || autoPayoutConfig.updatedBy === 'system') {
      const maxSingleKes = clampSingleKes(remote.maxSingleKes, autoPayoutConfig.maxSingleKes);
      const maxDailyKes = clampDailyKes(remote.maxDailyKes, maxSingleKes, autoPayoutConfig.maxDailyKes);
      autoPayoutConfig = {
        enabled: typeof remote.enabled === 'boolean' ? remote.enabled : autoPayoutConfig.enabled,
        maxSingleKes,
        maxDailyKes,
        requireLockedPayPal:
          typeof remote.requireLockedPayPal === 'boolean'
            ? remote.requireLockedPayPal
            : autoPayoutConfig.requireLockedPayPal,
        updatedBy: typeof remote.updatedBy === 'string' ? remote.updatedBy : autoPayoutConfig.updatedBy,
        updatedAt: typeof remote.updatedAt === 'string' ? remote.updatedAt : autoPayoutConfig.updatedAt,
      };
      persistAutoPayoutConfigToDisk();
    }
  } catch {
    // non-blocking
  }
}

loadAutoPayoutStateFromDisk();

function getLocalConversion(countryCode: string, amountUsd: number): { currency: string; amountLocal: number } {
  const match = EAST_AFRICA_COUNTRIES.find((c) => c.code === countryCode.toUpperCase()) || EAST_AFRICA_COUNTRIES[0];
  const rate = match.approxRatePerUsd || 130;
  return {
    currency: match.currency,
    amountLocal: Math.max(1, Math.round(amountUsd * rate)),
  };
}

function getPayPalApiConfig(): {
  clientId: string;
  clientSecret: string;
  mode: 'live' | 'sandbox';
  configured: boolean;
} {
  const clientId = (process.env.PAYPAL_CLIENT_ID || '').trim();
  const clientSecret = (process.env.PAYPAL_CLIENT_SECRET || '').trim();
  const mode: 'live' | 'sandbox' =
    (process.env.PAYPAL_MODE || 'live').trim().toLowerCase() === 'sandbox' ? 'sandbox' : 'live';
  return {
    clientId,
    clientSecret,
    mode,
    configured: Boolean(clientId && clientSecret),
  };
}

export function getPublicAutoPayoutStatus(): PublicAutoPayoutStatus {
  ensureFreshDailyLedger();
  const pp = getPayPalApiConfig();
  return {
    enabled: autoPayoutConfig.enabled,
    activeReady: autoPayoutConfig.enabled && pp.configured,
    paypalConfigured: pp.configured,
    paypalMode: !pp.configured ? 'manual_ready' : pp.mode,
    maxSingleKes: autoPayoutConfig.maxSingleKes,
    maxDailyKes: autoPayoutConfig.maxDailyKes,
    requireLockedPayPal: autoPayoutConfig.requireLockedPayPal,
    todayDateKey: dailyLedger.dateKey,
    todayCount: dailyLedger.count,
    todayAmountKes: Math.round(dailyLedger.amountKes),
    todayRemainingKes: Math.max(0, Math.round(autoPayoutConfig.maxDailyKes - dailyLedger.amountKes)),
    updatedBy: autoPayoutConfig.updatedBy,
    updatedAt: autoPayoutConfig.updatedAt,
  };
}

export function updateAutoPayoutConfig(
  patch: {
    enabled?: boolean;
    maxSingleKes?: number;
    maxDailyKes?: number;
    requireLockedPayPal?: boolean;
  },
  ownerEmail: string
): PublicAutoPayoutStatus {
  const nextSingle =
    patch.maxSingleKes !== undefined
      ? clampSingleKes(patch.maxSingleKes, autoPayoutConfig.maxSingleKes)
      : autoPayoutConfig.maxSingleKes;
  const nextDaily =
    patch.maxDailyKes !== undefined
      ? clampDailyKes(patch.maxDailyKes, nextSingle, autoPayoutConfig.maxDailyKes)
      : Math.max(nextSingle, autoPayoutConfig.maxDailyKes);

  autoPayoutConfig = {
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : autoPayoutConfig.enabled,
    maxSingleKes: nextSingle,
    maxDailyKes: nextDaily,
    requireLockedPayPal:
      typeof patch.requireLockedPayPal === 'boolean'
        ? patch.requireLockedPayPal
        : autoPayoutConfig.requireLockedPayPal,
    updatedBy: ownerEmail,
    updatedAt: new Date().toISOString(),
  };

  persistAutoPayoutConfigToDisk();
  syncAutoPayoutConfigToFirestore();
  return getPublicAutoPayoutStatus();
}

export function getGatewayReadiness() {
  const pp = getPayPalApiConfig();
  return {
    paypal: {
      configured: pp.configured,
      live: pp.configured && pp.mode === 'live',
      mode: !pp.configured ? 'manual_ready' : pp.mode,
    },
    anyLiveGatewayConfigured: pp.configured,
    autoPayout: getPublicAutoPayoutStatus(),
  };
}

async function executePayPalPayout(
  withdrawal: WithdrawalRecord,
  channelLabelOverride?: string
): Promise<LiveTransferOutcome> {
  const pp = getPayPalApiConfig();
  if (!pp.configured) {
    throw new Error(
      'PayPal Payouts REST API keys (PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET) are not configured. Send the payout directly from your PayPal Business account and enter the PayPal Transaction ID to approve.'
    );
  }

  const recipientEmail = String(withdrawal.accountDetails || '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(recipientEmail)) {
    throw new Error(
      `Invalid PayPal recipient email "${withdrawal.accountDetails}". A valid PayPal email address is required for PayPal Payouts.`
    );
  }

  const baseUrl = pp.mode === 'sandbox' ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com';
  const authHeader = Buffer.from(`${pp.clientId}:${pp.clientSecret}`).toString('base64');

  const tokenRes = await fetch(`${baseUrl}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authHeader}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  const tokenData: any = await tokenRes.json().catch(() => null);
  if (!tokenRes.ok || !tokenData?.access_token) {
    throw new Error(tokenData?.error_description || 'Could not authenticate with PayPal REST API.');
  }

  const amountUsd = Math.max(0.5, Number(withdrawal.amountUsd || 0)).toFixed(2);
  const senderBatchId = `GGT_${withdrawal.id.replace(/[^A-Za-z0-9_-]/g, '')}_${Date.now()}`;

  const payoutRes = await fetch(`${baseUrl}/v1/payments/payouts`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${tokenData.access_token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sender_batch_header: {
        sender_batch_id: senderBatchId,
        email_subject: 'You received a payout from Gideon Global Tasks',
        email_message: `Your withdrawal (${withdrawal.id}) has been disbursed via PayPal.`,
      },
      items: [
        {
          recipient_type: 'EMAIL',
          amount: {
            value: amountUsd,
            currency: 'USD',
          },
          note: `Gideon Global Tasks Payout (${withdrawal.id})`,
          sender_item_id: withdrawal.id,
          receiver: recipientEmail,
        },
      ],
    }),
  });

  const payoutData: any = await payoutRes.json().catch(() => null);
  if (!payoutRes.ok) {
    throw new Error(
      payoutData?.message ||
        payoutData?.details?.[0]?.issue ||
        'PayPal Payouts API rejected transfer. Ensure PayPal Payouts is enabled or enter a manual PayPal Transaction ID.'
    );
  }

  const batchId = payoutData?.batch_header?.payout_batch_id || senderBatchId;
  const local = getLocalConversion(withdrawal.countryCode || 'KE', withdrawal.amountUsd);

  return {
    gateway: 'paypal',
    receiptCode: String(batchId),
    disbursementChannel:
      channelLabelOverride ||
      (pp.mode === 'sandbox' ? 'PayPal Payouts API (Sandbox)' : 'PayPal Live Payout'),
    currency: 'USD',
    amountLocal: Number(amountUsd) || local.amountLocal,
    gatewayStatus: String(payoutData?.batch_header?.batch_status || 'PENDING'),
    isSandboxOrTest: pp.mode === 'sandbox',
  };
}

export async function tryInstantAutoPayout(params: {
  withdrawal: WithdrawalRecord;
  isGuest: boolean;
  isOwner: boolean;
  hasLockedPayPal: boolean;
  matchesLockedPayPal: boolean;
  serverBalanceSufficient: boolean;
}): Promise<{ autoDisbursed: boolean; transfer?: LiveTransferOutcome; reason?: string }> {
  if (!autoPayoutConfig.enabled) {
    return { autoDisbursed: false, reason: 'Instant Auto-Payout is currently disabled by Platform Owner.' };
  }

  const pp = getPayPalApiConfig();
  if (!pp.configured) {
    return {
      autoDisbursed: false,
      reason: 'PayPal REST API keys (PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET) are not configured yet.',
    };
  }

  if (params.isGuest) {
    return { autoDisbursed: false, reason: 'Guest requests require manual Owner review.' };
  }

  if (autoPayoutConfig.requireLockedPayPal && (!params.hasLockedPayPal || !params.matchesLockedPayPal)) {
    return {
      autoDisbursed: false,
      reason: 'Instant Auto-Payout requires a locked PayPal payout email matching the request.',
    };
  }

  if (!params.serverBalanceSufficient) {
    return {
      autoDisbursed: false,
      reason: 'Server-verified wallet balance is lower than requested amount; queued for Owner audit.',
    };
  }

  const amountKes = Math.round(Number(params.withdrawal.amountUsd || 0) * KES_PER_USD);
  if (amountKes > autoPayoutConfig.maxSingleKes) {
    return {
      autoDisbursed: false,
      reason: `Amount (~KES ${amountKes}) exceeds the single Instant Auto-Payout limit (KES ${autoPayoutConfig.maxSingleKes}). Queued for Owner approval.`,
    };
  }

  ensureFreshDailyLedger();
  if (dailyLedger.amountKes + amountKes > autoPayoutConfig.maxDailyKes) {
    return {
      autoDisbursed: false,
      reason: `Daily Instant Auto-Payout cap (KES ${autoPayoutConfig.maxDailyKes}) reached for today. Queued for Owner approval.`,
    };
  }

  // Reserve daily cap synchronously before awaiting PayPal API to prevent concurrent overspend
  dailyLedger.count += 1;
  dailyLedger.amountKes += amountKes;
  persistDailyLedgerToDisk();

  try {
    const channelLabel =
      pp.mode === 'sandbox'
        ? 'PayPal Instant Auto-Payout (Sandbox)'
        : 'PayPal Instant Auto-Payout';
    const transfer = await executePayPalPayout(params.withdrawal, channelLabel);
    return { autoDisbursed: true, transfer };
  } catch (err: any) {
    // Rollback reservation so failed PayPal transfer does not consume daily quota
    dailyLedger.count = Math.max(0, dailyLedger.count - 1);
    dailyLedger.amountKes = Math.max(0, dailyLedger.amountKes - amountKes);
    persistDailyLedgerToDisk();
    return {
      autoDisbursed: false,
      reason: err?.message || 'PayPal Payouts API temporarily unavailable; queued for Owner approval.',
    };
  }
}

export async function executeLiveOutboundTransfer(params: {
  withdrawal: WithdrawalRecord;
  gatewayMode?: PayoutGatewayMode;
  manualReceiptCode?: string;
}): Promise<LiveTransferOutcome> {
  const mode: PayoutGatewayMode = params.gatewayMode || 'auto';
  const trimmedReceipt = (params.manualReceiptCode || '').trim();

  if (mode === 'manual' || trimmedReceipt) {
    if (trimmedReceipt.length < 4) {
      throw new Error(
        'Enter the real PayPal Transaction ID or batch receipt code (min 4 characters) when settling manually.'
      );
    }
    const local = getLocalConversion(params.withdrawal.countryCode || 'KE', params.withdrawal.amountUsd);
    return {
      gateway: 'manual',
      receiptCode: trimmedReceipt,
      disbursementChannel: 'PayPal (Owner Verified Transfer)',
      currency: local.currency,
      amountLocal: local.amountLocal,
      gatewayStatus: 'paypal_manual_verified',
      isSandboxOrTest: false,
    };
  }

  if (mode === 'paypal' || mode === 'auto') {
    const pp = getPayPalApiConfig();
    if (pp.configured) {
      return executePayPalPayout(params.withdrawal);
    }
  }

  throw new Error(
    'PayPal Payouts API credentials are not configured yet. Send the funds to the customer PayPal email in PayPal and paste the PayPal Transaction ID to complete approval.'
  );
}
