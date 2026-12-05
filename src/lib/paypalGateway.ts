import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { adminDb } from './firebase-admin.ts';
import { resolvePlatformOrigin } from '../utils/platformUrl.ts';

export interface GeneratedPayPalLink {
  id: string;
  itemName: string;
  amountUsd: number;
  packageId?: string;
  checkoutUrl: string;
  payPalMeUrl: string;
  htmlButtonSnippet: string;
  createdAt: string;
}

export interface PublicPayPalLink {
  id: string;
  itemName: string;
  amountUsd: number;
  packageId?: string;
  checkoutUrl: string;
  createdAt: string;
}

export interface PayPalWebhookLog {
  id: string;
  direction: 'inbound';
  event: string;
  status: 'Received' | 'Failed';
  detail: string;
  amountUsd?: number;
  transactionId?: string;
  createdAt: string;
}

interface PersistedPayPalState {
  enabled: boolean;
  primaryEmail: string;
  payPalMeHandle: string;
  mode: 'sandbox' | 'live';
  currency: 'USD';
  generatedLinks: GeneratedPayPalLink[];
  webhookLogs: PayPalWebhookLog[];
  updatedAt: string;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STATE_FILE = path.join(DATA_DIR, 'paypal-config.json');

let state: PersistedPayPalState = {
  enabled: true,
  primaryEmail: (process.env.PAYPAL_PRIMARY_EMAIL || 'nigideon36@gmail.com').trim(),
  payPalMeHandle: (process.env.PAYPAL_ME_HANDLE || 'nigideon36')
    .trim()
    .replace(/^https?:\/\/(www\.)?paypal\.me\//i, '')
    .replace(/^@/, ''),
  mode: process.env.PAYPAL_MODE === 'sandbox' ? 'sandbox' : 'live',
  currency: 'USD',
  generatedLinks: [],
  webhookLogs: [],
  updatedAt: new Date().toISOString(),
};

function loadStateFromDisk() {
  try {
    if (!fs.existsSync(STATE_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    if (raw && typeof raw === 'object') {
      state = {
        enabled: raw.enabled !== false,
        primaryEmail:
          typeof raw.primaryEmail === 'string' && raw.primaryEmail.includes('@')
            ? raw.primaryEmail.trim()
            : state.primaryEmail,
        payPalMeHandle:
          typeof raw.payPalMeHandle === 'string' && raw.payPalMeHandle.trim()
            ? raw.payPalMeHandle.trim().replace(/^https?:\/\/(www\.)?paypal\.me\//i, '').replace(/^@/, '')
            : state.payPalMeHandle,
        mode: raw.mode === 'sandbox' ? 'sandbox' : 'live',
        currency: 'USD',
        generatedLinks: Array.isArray(raw.generatedLinks) ? raw.generatedLinks.slice(0, 50) : [],
        webhookLogs: Array.isArray(raw.webhookLogs) ? raw.webhookLogs.slice(0, 60) : [],
        updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
      };
    }
  } catch (err) {
    console.warn('Could not load PayPal state:', (err as Error)?.message || err);
  }
}

function persistStateToDisk() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(
      STATE_FILE,
      JSON.stringify(
        {
          ...state,
          generatedLinks: state.generatedLinks.slice(0, 50),
          webhookLogs: state.webhookLogs.slice(0, 60),
        },
        null,
        2
      ),
      'utf8'
    );
  } catch (err) {
    console.warn('Could not persist PayPal state:', (err as Error)?.message || err);
  }
}

function syncConfigToFirestore() {
  if (!adminDb) return;
  try {
    adminDb
      .collection('platform_settings')
      .doc('paypal_config')
      .set(
        JSON.parse(
          JSON.stringify({
            enabled: state.enabled,
            primaryEmail: state.primaryEmail,
            payPalMeHandle: state.payPalMeHandle,
            mode: state.mode,
            currency: state.currency,
            updatedAt: state.updatedAt,
          })
        ),
        { merge: true }
      )
      .catch(() => {});
  } catch {}
}

loadStateFromDisk();

function hasRestCredentials(): boolean {
  return Boolean((process.env.PAYPAL_CLIENT_ID || '').trim() && (process.env.PAYPAL_CLIENT_SECRET || '').trim());
}

const orderRedirectUrls = new Map<string, string>();

export function getResolvedPayPalPrimaryEmail(): string {
  return state.primaryEmail;
}

export function getPublicPayPalStatus() {
  return {
    enabled: state.enabled,
    disabled: !state.enabled,
    eastAfricaOnly: false,
    internationalBuyersEnabled: state.enabled,
    mode: state.mode,
    currency: state.currency,
    isConfigured: Boolean(state.primaryEmail || state.payPalMeHandle || hasRestCredentials()),
    restApiConfigured: hasRestCredentials(),
    updatedAt: state.updatedAt,
  };
}

export function getOwnerPayPalStatus() {
  const basePayPalMe = state.payPalMeHandle ? `https://www.paypal.com/paypalme/${state.payPalMeHandle}` : '';

  return {
    ...getPublicPayPalStatus(),
    primaryEmail: state.primaryEmail,
    payPalMeHandle: state.payPalMeHandle,
    payPalMeUrl: basePayPalMe,
    generatedLinks: state.generatedLinks.slice(0, 20),
    webhookLogs: state.webhookLogs.slice(0, 30),
  };
}

export function toPublicPayPalLink(entry: GeneratedPayPalLink): PublicPayPalLink {
  return {
    id: entry.id,
    itemName: entry.itemName,
    amountUsd: entry.amountUsd,
    packageId: entry.packageId,
    checkoutUrl: `/api/paypal/pay/${encodeURIComponent(entry.id)}`,
    createdAt: entry.createdAt,
  };
}

export function resolvePayPalCheckoutRedirect(refId: string): string | null {
  if (!state.enabled) return null;
  const cleanId = String(refId || '').trim();
  if (!cleanId) return null;

  const fromOrderMap = orderRedirectUrls.get(cleanId);
  if (fromOrderMap) return fromOrderMap;

  const foundLink = state.generatedLinks.find((l) => l.id === cleanId);
  if (foundLink?.checkoutUrl) {
    return foundLink.checkoutUrl;
  }
  return null;
}

export function updatePayPalConfig(patch: {
  enabled?: boolean;
  primaryEmail?: string;
  payPalMeHandle?: string;
  mode?: 'sandbox' | 'live';
}) {
  if (patch.enabled !== undefined) {
    state.enabled = Boolean(patch.enabled);
  }
  if (patch.primaryEmail !== undefined) {
    const email = String(patch.primaryEmail || '').trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      throw new Error('Enter a valid PayPal business email address.');
    }
    state.primaryEmail = email || 'nigideon36@gmail.com';
  }
  if (patch.payPalMeHandle !== undefined) {
    state.payPalMeHandle = String(patch.payPalMeHandle || '')
      .trim()
      .replace(/^https?:\/\/(www\.)?paypal\.me\//i, '')
      .replace(/^https?:\/\/(www\.)?paypal\.com\/paypalme\//i, '')
      .replace(/^@/, '')
      .replace(/[^a-zA-Z0-9._-]/g, '');
  }
  if (patch.mode !== undefined) {
    state.mode = patch.mode === 'sandbox' ? 'sandbox' : 'live';
  }

  state.updatedAt = new Date().toISOString();
  persistStateToDisk();
  syncConfigToFirestore();
  return getOwnerPayPalStatus();
}

function sanitizeAmountUsd(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) {
    return 1.0;
  }
  return Math.max(0.5, Math.min(25000, +num.toFixed(2)));
}

function escapeHtmlAttr(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildPayPalCheckoutLinks(params: {
  itemName: string;
  amountUsd: number;
  packageId?: string;
  customId?: string;
  returnUrl?: string;
}): GeneratedPayPalLink {
  const cleanItem = String(params.itemName || 'Gideon Global Tasks Order').trim().slice(0, 120);
  const amountUsd = sanitizeAmountUsd(params.amountUsd);
  const appBase = resolvePlatformOrigin(params.returnUrl || process.env.APP_URL);
  const webscrHost =
    state.mode === 'sandbox' ? 'https://www.sandbox.paypal.com' : 'https://www.paypal.com';

  const query = new URLSearchParams({
    cmd: '_xclick',
    business: state.primaryEmail,
    item_name: cleanItem,
    amount: amountUsd.toFixed(2),
    currency_code: 'USD',
    no_shipping: '1',
    return: `${appBase}/?paypal_status=success&pkg=${encodeURIComponent(params.packageId || 'custom')}`,
    cancel_return: `${appBase}/?paypal_status=cancelled`,
    notify_url: `${appBase}/api/paypal/webhook`,
  });
  if (params.customId) {
    query.set('custom', String(params.customId).slice(0, 120));
  }

  const checkoutUrl = `${webscrHost}/cgi-bin/webscr?${query.toString()}`;
  const payPalMeUrl = state.payPalMeHandle
    ? `https://www.paypal.com/paypalme/${state.payPalMeHandle}/${amountUsd.toFixed(2)}`
    : checkoutUrl;

  const htmlButtonSnippet = `<form action="${webscrHost}/cgi-bin/webscr" method="post" target="_blank">
  <input type="hidden" name="cmd" value="_xclick" />
  <input type="hidden" name="business" value="${escapeHtmlAttr(state.primaryEmail)}" />
  <input type="hidden" name="item_name" value="${escapeHtmlAttr(cleanItem)}" />
  <input type="hidden" name="amount" value="${amountUsd.toFixed(2)}" />
  <input type="hidden" name="currency_code" value="USD" />
  <input type="hidden" name="no_shipping" value="1" />
  <button type="submit" style="background:#0070ba;color:#fff;border:none;padding:12px 22px;border-radius:8px;font-weight:700;cursor:pointer;">
    Pay $${amountUsd.toFixed(2)} USD with PayPal
  </button>
</form>`;

  const entry: GeneratedPayPalLink = {
    id: `PPLNK-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    itemName: cleanItem,
    amountUsd,
    packageId: params.packageId,
    checkoutUrl,
    payPalMeUrl,
    htmlButtonSnippet,
    createdAt: new Date().toISOString(),
  };

  state.generatedLinks.unshift(entry);
  if (state.generatedLinks.length > 50) {
    state.generatedLinks.length = 50;
  }
  persistStateToDisk();
  return entry;
}

async function getPayPalRestAccessToken(): Promise<string | null> {
  const clientId = (process.env.PAYPAL_CLIENT_ID || '').trim();
  const clientSecret = (process.env.PAYPAL_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) return null;

  const base =
    state.mode === 'sandbox' ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com';
  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const res = await fetch(`${base}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) return null;
  const json: any = await res.json();
  return json?.access_token ? String(json.access_token) : null;
}

export async function createPayPalOrderOrLink(params: {
  itemName: string;
  amountUsd: number;
  packageId?: string;
  customId?: string;
  returnUrl?: string;
  customReturnUrl?: string;
  customCancelUrl?: string;
}) {
  if (!state.enabled) {
    throw new Error('PayPal checkout is currently paused by the Platform Owner.');
  }

  const linkData = buildPayPalCheckoutLinks(params);
  const opaqueCheckoutUrl = `/api/paypal/pay/${encodeURIComponent(linkData.id)}`;
  const accessToken = await getPayPalRestAccessToken().catch(() => null);

  if (!accessToken) {
    const orderId = `PP_LINK_${Date.now()}_${crypto.randomInt(1000, 9999)}`;
    orderRedirectUrls.set(orderId, linkData.checkoutUrl);
    return {
      orderId,
      linkId: linkData.id,
      restApiOrder: false,
      approveUrl: opaqueCheckoutUrl,
      amountUsd: linkData.amountUsd,
      itemName: linkData.itemName,
      mode: state.mode,
    };
  }

  const base =
    state.mode === 'sandbox' ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com';
  const appBase = resolvePlatformOrigin(params.returnUrl || process.env.APP_URL);
  const safeSuccessUrl =
    params.customReturnUrl && params.customReturnUrl.startsWith(appBase)
      ? params.customReturnUrl
      : `${appBase}/?paypal_status=success&pkg=${encodeURIComponent(params.packageId || 'custom')}`;
  const safeCancelUrl =
    params.customCancelUrl && params.customCancelUrl.startsWith(appBase)
      ? params.customCancelUrl
      : `${appBase}/?paypal_status=cancelled`;

  const orderRes = await fetch(`${base}/v2/checkout/orders`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [
        {
          description: linkData.itemName,
          custom_id: params.customId || params.packageId || 'custom',
          amount: {
            currency_code: 'USD',
            value: linkData.amountUsd.toFixed(2),
          },
        },
      ],
      application_context: {
        brand_name: 'Gideon Global Tasks',
        user_action: 'PAY_NOW',
        return_url: safeSuccessUrl,
        cancel_url: safeCancelUrl,
      },
    }),
  });

  const orderJson: any = await orderRes.json();
  if (!orderRes.ok || !orderJson?.id) {
    const orderId = `PP_LINK_${Date.now()}`;
    orderRedirectUrls.set(orderId, linkData.checkoutUrl);
    return {
      orderId,
      linkId: linkData.id,
      restApiOrder: false,
      approveUrl: opaqueCheckoutUrl,
      amountUsd: linkData.amountUsd,
      itemName: linkData.itemName,
      mode: state.mode,
    };
  }

  const approveLink = Array.isArray(orderJson.links)
    ? orderJson.links.find((l: any) => l.rel === 'approve')?.href
    : undefined;
  const orderId = String(orderJson.id);
  orderRedirectUrls.set(orderId, approveLink || linkData.checkoutUrl);

  return {
    orderId,
    linkId: linkData.id,
    restApiOrder: true,
    approveUrl: approveLink || opaqueCheckoutUrl,
    amountUsd: linkData.amountUsd,
    itemName: linkData.itemName,
    mode: state.mode,
  };
}

export async function capturePayPalRestOrder(orderId: string) {
  const accessToken = await getPayPalRestAccessToken().catch(() => null);
  if (!accessToken) {
    return {
      captured: false,
      requiresManualVerification: true,
      orderId,
      message: 'PayPal REST API secret not set; submit your PayPal Transaction ID for verification.',
    };
  }

  const base =
    state.mode === 'sandbox' ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com';
  const res = await fetch(`${base}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
  });
  const data: any = await res.json();
  const status = String(data?.status || '');
  const captureUnit = data?.purchase_units?.[0]?.payments?.captures?.[0];
  return {
    captured: res.ok && status === 'COMPLETED',
    requiresManualVerification: false,
    orderId: String(data?.id || orderId),
    status,
    transactionId: String(captureUnit?.id || data?.id || orderId),
    payerEmail: data?.payer?.email_address ? String(data.payer.email_address) : undefined,
    amountUsd: captureUnit?.amount?.value ? Number(captureUnit.amount.value) : undefined,
  };
}

export function recordPayPalWebhookLog(entry: Omit<PayPalWebhookLog, 'id' | 'createdAt'>): PayPalWebhookLog {
  const log: PayPalWebhookLog = {
    id: `PPWH-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    createdAt: new Date().toISOString(),
    ...entry,
  };
  state.webhookLogs.unshift(log);
  if (state.webhookLogs.length > 60) {
    state.webhookLogs.length = 60;
  }
  persistStateToDisk();
  return log;
}
