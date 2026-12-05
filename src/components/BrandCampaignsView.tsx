import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '../context/AuthContext';
import { useRegion } from '../context/RegionContext';
import { useTasks } from '../context/TaskContext';
import { formatCurrencyFromUsd } from '../lib/eastAfrica';
import { CANONICAL_PLATFORM_ORIGIN } from '../utils/platformUrl';
import {
  Globe,
  Plus,
  CheckCircle2,
  ExternalLink,
  Copy,
  Check,
  Search,
  KeyRound,
  Send,
  AlertCircle,
  Lock,
  Sparkles,
  FileCheck2,
  CreditCard,
  Briefcase,
  X,
} from 'lucide-react';

type BrandCampaignPlatform =
  | 'YouTube'
  | 'TikTok'
  | 'Instagram'
  | 'X / Twitter'
  | 'Facebook'
  | 'WhatsApp'
  | 'Blog / UGC';

const ALL_PLATFORMS: BrandCampaignPlatform[] = [
  'YouTube',
  'TikTok',
  'Instagram',
  'X / Twitter',
  'Facebook',
  'WhatsApp',
  'Blog / UGC',
];

const REGION_OPTIONS = [
  'Global / Anywhere',
  'North America & Europe',
  'East Africa',
  'Pan-Africa',
  'Asia-Pacific',
  'Latin America & Middle East',
];

interface PublicBrandCampaign {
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
  status: 'Active' | 'Paused' | 'Completed';
  hasApplied?: boolean;
  isManageableByCaller?: boolean;
  createdAt: string;
  updatedAt: string;
}

interface BrandApplicationItem {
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
  status:
    | 'Applied'
    | 'Accepted'
    | 'Deliverable Submitted'
    | 'Payment Approved (15% Fee Pending)'
    | 'Paid & Commission Settled'
    | 'Rejected';
  creatorPayoutUsd: number;
  ownerCommissionUsd: number;
  commissionStatus: 'Unpaid' | 'Order Created' | 'Paid to Platform' | 'Paid to nigideon36@gmail.com';
  commissionOrderId?: string;
  commissionApproveUrl?: string;
  commissionPaypalTxnId?: string;
  commissionPaidAt?: string;
  brandApprovedPaymentAt?: string;
  brandNote?: string;
  createdAt: string;
  updatedAt: string;
}

const BRAND_KEYS_STORAGE = 'gideon_brand_manage_keys_v1';

function loadSavedBrandKeys(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(BRAND_KEYS_STORAGE) || '[]');
    return Array.isArray(raw) ? raw.filter((k) => typeof k === 'string' && k.trim()) : [];
  } catch {
    return [];
  }
}

function saveBrandKeyLocally(key: string) {
  const clean = key.trim();
  if (!clean) return;
  try {
    const current = loadSavedBrandKeys();
    const next = Array.from(new Set([clean, ...current])).slice(0, 10);
    localStorage.setItem(BRAND_KEYS_STORAGE, JSON.stringify(next));
  } catch {}
}

export const BrandCampaignsView: React.FC = () => {
  const { user, customerProfile, isAuthenticated, isOwner, getFreshToken, setAuthModalOpen } = useAuth();
  const { selectedCountry } = useRegion();
  const { showNotification } = useTasks();

  const [roleMode, setRoleMode] = useState<'browse' | 'post' | 'manage' | 'outreach'>(() => {
    if (typeof window === 'undefined') return 'browse';
    const m = new URLSearchParams(window.location.search).get('mode');
    if (m === 'post' || m === 'manage' || m === 'outreach') return m;
    const ppApp = new URLSearchParams(window.location.search).get('brand_commission_app');
    if (ppApp) return 'manage';
    return 'browse';
  });

  const [campaigns, setCampaigns] = useState<PublicBrandCampaign[]>([]);
  const [myApplications, setMyApplications] = useState<BrandApplicationItem[]>([]);
  const [manageableApplications, setManageableApplications] = useState<BrandApplicationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState('all');
  const [platformFilter, setPlatformFilter] = useState('all');

  // Brand Access Key management
  const [savedKeys, setSavedKeys] = useState<string[]>(() => loadSavedBrandKeys());
  const [activeManageKey, setActiveManageKey] = useState<string>(() => loadSavedBrandKeys()[0] || '');
  const [keyInput, setKeyInput] = useState('');
  const [newlyCreatedKeyInfo, setNewlyCreatedKeyInfo] = useState<{ campaignId: string; manageKey: string } | null>(null);

  // Post Campaign Form
  const [brandName, setBrandName] = useState('');
  const [brandWebsite, setBrandWebsite] = useState('');
  const [brandContactEmail, setBrandContactEmail] = useState('');
  const [brandPayPalEmail, setBrandPayPalEmail] = useState('');
  const [industry, setIndustry] = useState('SaaS / Mobile App');
  const [regionScope, setRegionScope] = useState('Global / Anywhere');
  const [title, setTitle] = useState('');
  const [brief, setBrief] = useState('');
  const [deliverables, setDeliverables] = useState('');
  const [selectedPlatforms, setSelectedPlatforms] = useState<BrandCampaignPlatform[]>(['TikTok', 'Instagram']);
  const [hashtags, setHashtags] = useState('');
  const [creatorPayoutUsd, setCreatorPayoutUsd] = useState('50');
  const [maxCreators, setMaxCreators] = useState('10');
  const [submittingCampaign, setSubmittingCampaign] = useState(false);

  // Creator Apply Modal
  const [applyTarget, setApplyTarget] = useState<PublicBrandCampaign | null>(null);
  const [applyPlatform, setApplyPlatform] = useState<BrandCampaignPlatform>('TikTok');
  const [applyHandle, setApplyHandle] = useState('');
  const [applyProfileUrl, setApplyProfileUrl] = useState('');
  const [applyFollowers, setApplyFollowers] = useState('5000');
  const [applyPayPalEmail, setApplyPayPalEmail] = useState('');
  const [applyPitch, setApplyPitch] = useState('');
  const [submittingApply, setSubmittingApply] = useState(false);

  // Creator Deliverable Submission Modal
  const [deliverableTarget, setDeliverableTarget] = useState<BrandApplicationItem | null>(null);
  const [deliverableUrl, setDeliverableUrl] = useState('');
  const [deliverableNote, setDeliverableNote] = useState('');
  const [submittingDeliverable, setSubmittingDeliverable] = useState(false);

  // Brand Manager TXN settlement inputs by application ID
  const [txnInputByApp, setTxnInputByApp] = useState<Record<string, string>>({});
  const [busyAppId, setBusyAppId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const parsedPayout = Math.max(0, Number(creatorPayoutUsd) || 0);
  const previewCommissionUsd = +(parsedPayout * 0.15).toFixed(2);
  const previewSlots = Math.max(1, Math.round(Number(maxCreators) || 1));

  const sponsorInviteUrl = useMemo(() => {
    const base = typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : CANONICAL_PLATFORM_ORIGIN;
    return `${base}/brand-campaigns?mode=post`;
  }, []);

  const outreachPitchText = useMemo(
    () =>
      `Subject: Creator Sponsorship Opportunity — Global Verified Creators (0% Upfront Platform Fee)\n\nHi [Marketing / Partnerships Team],\n\nWe invite [Brand Name] to launch a sponsored creator campaign directly on Gideon Global Tasks.\n\nWhy brands sponsor on our hub:\n1. Creators Worldwide Apply Directly: Review verified channels, audience sizes, and pitches on YouTube, TikTok, Instagram, X, Facebook, WhatsApp, and UGC blogs.\n2. Pay Only Upon Approval: Zero listing fee and zero upfront platform subscription. You pay creators their agreed payout and settle only a flat 15% platform commission via the official PayPal payment button when you approve a creator's payment.\n3. Live Deliverable Verification: Creators submit direct live post/video links before payment approval.\n\nPost your campaign in 2 minutes (no regional restriction):\n${sponsorInviteUrl}\n\nBest regards,\nGideon Global Tasks Partnerships`,
    [sponsorInviteUrl]
  );

  const buildHeaders = useCallback(
    async (extra?: Record<string, string>) => {
      const headers: Record<string, string> = { ...(extra || {}) };
      const token = await getFreshToken().catch(() => null);
      if (token) headers.Authorization = `Bearer ${token}`;
      if (activeManageKey.trim()) headers['x-brand-manage-key'] = activeManageKey.trim();
      return headers;
    },
    [getFreshToken, activeManageKey]
  );

  const applyWorkspacePayload = useCallback((data: any) => {
    if (Array.isArray(data?.campaigns)) setCampaigns(data.campaigns);
    if (Array.isArray(data?.myApplications)) setMyApplications(data.myApplications);
    if (Array.isArray(data?.manageableApplications)) setManageableApplications(data.manageableApplications);
  }, []);

  const fetchBrandCampaigns = useCallback(async () => {
    try {
      const headers = await buildHeaders();
      const res = await fetch('/api/brand-campaigns', { headers });
      const data = await res.json();
      if (res.ok && data?.success) {
        applyWorkspacePayload(data);
      }
    } catch {
      // ignore transient error
    } finally {
      setLoading(false);
    }
  }, [buildHeaders, applyWorkspacePayload]);

  useEffect(() => {
    void fetchBrandCampaigns();
  }, [fetchBrandCampaigns, isAuthenticated, user?.uid, isOwner]);

  // Handle return from PayPal checkout for 15% commission capture
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const paypalStatus = params.get('paypal_status');
    const appId = params.get('brand_commission_app');
    const paypalToken = params.get('token');
    if (!paypalStatus || !appId) return;

    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete('paypal_status');
    cleanUrl.searchParams.delete('brand_commission_app');
    cleanUrl.searchParams.delete('token');
    cleanUrl.searchParams.delete('PayerID');
    window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search);

    if (paypalStatus === 'cancelled') {
      setFeedback({ type: 'error', text: 'PayPal 15% commission checkout was cancelled. You can retry below.' });
      setRoleMode('manage');
      return;
    }

    if (paypalStatus === 'success') {
      setRoleMode('manage');
      (async () => {
        try {
          const headers = await buildHeaders({ 'Content-Type': 'application/json' });
          const res = await fetch(`/api/brand-campaigns/applications/${encodeURIComponent(appId)}/capture-commission`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ orderId: paypalToken || undefined }),
          });
          const data = await res.json();
          if (res.ok && data?.success) {
            applyWorkspacePayload(data);
            setFeedback({
              type: 'success',
              text: '15% platform commission confirmed and settled via PayPal!',
            });
            showNotification('15% PayPal brand commission verified and settled!');
          } else {
            setFeedback({
              type: 'error',
              text: data?.error || 'Complete PayPal confirmation or paste your PayPal Transaction ID below.',
            });
          }
        } catch {
          setFeedback({
            type: 'error',
            text: 'Returned from PayPal. Click "Capture / Confirm 15%" on the approved creator row.',
          });
        }
      })();
    }
  }, [buildHeaders, applyWorkspacePayload, showNotification]);

  const handleCopy = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(id);
      setTimeout(() => setCopiedKey((curr) => (curr === id ? null : curr)), 2000);
    } catch {}
  };

  const handleFillSampleTemplate = () => {
    setBrandName('Sample Global App (Edit With Your Real Brand)');
    setBrandWebsite('https://example.com');
    setIndustry('SaaS / Fintech App');
    setRegionScope('Global / Anywhere');
    setTitle('60-Second Product Walkthrough & Honest Creator Review');
    setBrief(
      'Show real viewers how your audience can save time using our mobile/web product. Include an authentic voiceover, highlight 2 core features, and pin our official tracking link in your bio or video description.'
    );
    setDeliverables(
      '1 vertical video (45–60s) on TikTok or Instagram Reels OR 1 dedicated YouTube integration + pinned link in description.'
    );
    setSelectedPlatforms(['TikTok', 'Instagram', 'YouTube']);
    setHashtags('#Sponsored #ProductReview');
    setCreatorPayoutUsd('100');
    setMaxCreators('15');
    setFeedback({
      type: 'success',
      text: 'Sample campaign brief structure inserted. Replace with your real company website, email, and payout budget before publishing.',
    });
  };

  const togglePlatform = (plat: BrandCampaignPlatform) => {
    setSelectedPlatforms((prev) =>
      prev.includes(plat) ? (prev.length > 1 ? prev.filter((p) => p !== plat) : prev) : [...prev, plat]
    );
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingCampaign(true);
    setFeedback(null);
    try {
      const headers = await buildHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/brand-campaigns', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          brandName,
          brandWebsite,
          brandContactEmail,
          brandPayPalEmail: brandPayPalEmail || brandContactEmail,
          industry,
          regionScope,
          title,
          brief,
          deliverables,
          platforms: selectedPlatforms,
          hashtags,
          creatorPayoutUsd: Number(creatorPayoutUsd),
          maxCreators: Number(maxCreators),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setFeedback({ type: 'error', text: data?.error || 'Could not publish brand campaign.' });
        return;
      }

      if (data.manageKey) {
        saveBrandKeyLocally(data.manageKey);
        setSavedKeys(loadSavedBrandKeys());
        setActiveManageKey(data.manageKey);
        setNewlyCreatedKeyInfo({ campaignId: data.campaignId, manageKey: data.manageKey });
      }
      applyWorkspacePayload(data);
      setFeedback({
        type: 'success',
        text: `Campaign published globally! Save your Brand Access Key (${data.manageKey}) to review creators and approve payments.`,
      });
      showNotification('Global Brand Sponsorship Campaign published!');
      setTitle('');
      setBrief('');
      setDeliverables('');
      setHashtags('');
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Network error publishing brand campaign.' });
    } finally {
      setSubmittingCampaign(false);
    }
  };

  const openApplyModal = (c: PublicBrandCampaign) => {
    if (!isAuthenticated) {
      setAuthModalOpen(true);
      showNotification('Sign in or register as a creator to apply to brand sponsorships.');
      return;
    }
    setApplyTarget(c);
    setApplyPlatform(c.platforms[0] || 'TikTok');
    setApplyPayPalEmail(user?.email || customerProfile?.email || '');
    setApplyHandle('');
    setApplyProfileUrl('');
    setApplyPitch('');
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyTarget) return;
    setSubmittingApply(true);
    setFeedback(null);
    try {
      const headers = await buildHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/brand-campaigns/${encodeURIComponent(applyTarget.id)}/apply`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          creatorName: customerProfile?.displayName || user?.displayName || 'Creator',
          creatorCountryCode: selectedCountry.code,
          creatorPayPalEmail: applyPayPalEmail,
          socialPlatform: applyPlatform,
          socialHandle: applyHandle,
          profileUrl: applyProfileUrl,
          followersCount: Number(applyFollowers) || 0,
          pitch: applyPitch,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setFeedback({ type: 'error', text: data?.error || 'Could not submit creator application.' });
        return;
      }
      applyWorkspacePayload(data);
      setApplyTarget(null);
      setFeedback({
        type: 'success',
        text: `Application sent to ${applyTarget.brandName}! Track status & submit your published post link under My Applications.`,
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Network error submitting application.' });
    } finally {
      setSubmittingApply(false);
    }
  };

  const handleSubmitDeliverable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deliverableTarget) return;
    setSubmittingDeliverable(true);
    setFeedback(null);
    try {
      const headers = await buildHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(
        `/api/brand-campaigns/applications/${encodeURIComponent(deliverableTarget.id)}/submit-deliverable`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ deliverableUrl, deliverableNote }),
        }
      );
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setFeedback({ type: 'error', text: data?.error || 'Could not submit deliverable link.' });
        return;
      }
      applyWorkspacePayload(data);
      setDeliverableTarget(null);
      setDeliverableUrl('');
      setDeliverableNote('');
      setFeedback({
        type: 'success',
        text: 'Live deliverable proof submitted! Once the brand approves payment, creator payout is cleared and the 15% fee routes via PayPal.',
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Network error submitting deliverable.' });
    } finally {
      setSubmittingDeliverable(false);
    }
  };

  const handleBrandDecision = async (appId: string, decision: 'accept' | 'reject') => {
    setBusyAppId(appId);
    setFeedback(null);
    try {
      const headers = await buildHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/brand-campaigns/applications/${encodeURIComponent(appId)}/decision`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ decision }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setFeedback({ type: 'error', text: data?.error || 'Could not update applicant decision.' });
        return;
      }
      applyWorkspacePayload(data);
      setFeedback({
        type: 'success',
        text: decision === 'accept' ? 'Creator accepted into sponsorship campaign.' : 'Application declined.',
      });
    } finally {
      setBusyAppId(null);
    }
  };

  const handleBrandApprovePayment = async (appId: string) => {
    setBusyAppId(appId);
    setFeedback(null);
    try {
      const headers = await buildHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/brand-campaigns/applications/${encodeURIComponent(appId)}/approve-payment`, {
        method: 'POST',
        headers,
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setFeedback({ type: 'error', text: data?.error || 'Could not approve payment.' });
        return;
      }
      applyWorkspacePayload(data);
      const commissionUsd = Number(data?.application?.ownerCommissionUsd || 0).toFixed(2);
      setFeedback({
        type: 'success',
        text: `Creator payment approved! Use the PayPal payment button below to pay the $${commissionUsd} USD (15%) platform fee.`,
      });
    } finally {
      setBusyAppId(null);
    }
  };

  const handleCaptureOrConfirmCommission = async (appItem: BrandApplicationItem, useTxnInput: boolean) => {
    setBusyAppId(appItem.id);
    setFeedback(null);
    try {
      const headers = await buildHeaders({ 'Content-Type': 'application/json' });
      const manualTxn = (txnInputByApp[appItem.id] || '').trim();
      const res = await fetch(`/api/brand-campaigns/applications/${encodeURIComponent(appItem.id)}/capture-commission`, {
        method: 'POST',
        headers,
        body: JSON.stringify(
          useTxnInput
            ? { paypalTxnId: manualTxn }
            : { orderId: appItem.commissionOrderId }
        ),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setFeedback({ type: 'error', text: data?.error || 'Could not confirm 15% PayPal payment yet.' });
        return;
      }
      applyWorkspacePayload(data);
      setFeedback({
        type: 'success',
        text: `15% Commission ($${appItem.ownerCommissionUsd.toFixed(2)} USD) settled via PayPal!`,
      });
      showNotification('15% Brand Commission settled via PayPal!');
    } finally {
      setBusyAppId(null);
    }
  };

  const handleToggleCampaignStatus = async (campaignId: string, nextStatus: 'Active' | 'Paused' | 'Completed') => {
    try {
      const headers = await buildHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch(`/api/brand-campaigns/${encodeURIComponent(campaignId)}/status`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        applyWorkspacePayload(data);
        setFeedback({ type: 'success', text: `Campaign status updated to ${nextStatus}.` });
      }
    } catch {}
  };

  const handleUnlockWithKey = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = keyInput.trim();
    if (!clean) return;
    saveBrandKeyLocally(clean);
    setSavedKeys(loadSavedBrandKeys());
    setActiveManageKey(clean);
    setKeyInput('');
    setFeedback({ type: 'success', text: 'Brand Access Key applied. Loading managed campaigns...' });
  };

  const filteredCampaigns = useMemo(() => {
    return campaigns.filter((c) => {
      if (regionFilter !== 'all' && c.regionScope !== regionFilter) return false;
      if (platformFilter !== 'all' && !c.platforms.includes(platformFilter as BrandCampaignPlatform)) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        if (
          !c.brandName.toLowerCase().includes(q) &&
          !c.title.toLowerCase().includes(q) &&
          !c.industry.toLowerCase().includes(q) &&
          !c.brief.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [campaigns, regionFilter, platformFilter, searchQuery]);

  const manageableCampaigns = useMemo(
    () => campaigns.filter((c) => c.isManageableByCaller),
    [campaigns]
  );

  const campaignTitleById = useMemo(() => {
    const map = new Map<string, PublicBrandCampaign>();
    for (const c of campaigns) map.set(c.id, c);
    return map;
  }, [campaigns]);

  return (
    <div className="space-y-6 text-slate-900">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-blue-700">
            <Globe className="w-4 h-4 shrink-0" />
            <span>Global Brand Sponsorships &amp; Creator Campaigns</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="text-slate-600">Open Worldwide (Any Country)</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-slate-950">
            Sponsored Brand Campaigns Hub
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Brands from anywhere worldwide post sponsored creator campaigns for free. Creators apply and submit verified post links. Upon approving payment, brands send <strong>100% of the creator payout</strong> directly to the creator and pay <strong>only a 15% platform commission via the PayPal payment button</strong>.
          </p>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-3 gap-3 shrink-0 border border-slate-200 rounded-xl p-3 bg-slate-50">
          <div className="px-2">
            <div className="text-[11px] font-medium text-slate-500">Live Campaigns</div>
            <div className="text-lg font-extrabold font-mono tabular-nums text-slate-950">
              {campaigns.filter((c) => c.status === 'Active').length}
            </div>
          </div>
          <div className="px-2 border-l border-slate-200">
            <div className="text-[11px] font-medium text-slate-500">Platform Fee</div>
            <div className="text-lg font-extrabold font-mono tabular-nums text-emerald-700">15%</div>
          </div>
          <div className="px-2 border-l border-slate-200">
            <div className="text-[11px] font-medium text-slate-500">Listing Cost</div>
            <div className="text-lg font-extrabold font-mono tabular-nums text-slate-950">$0</div>
          </div>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setRoleMode('browse')}
          className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2 ${
            roleMode === 'browse'
              ? 'bg-slate-950 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Briefcase className="w-3.5 h-3.5" />
          <span>Browse Campaigns ({campaigns.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setRoleMode('post')}
          className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2 ${
            roleMode === 'post'
              ? 'bg-blue-700 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Post Brand Campaign</span>
        </button>

        <button
          type="button"
          onClick={() => setRoleMode('manage')}
          className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2 ${
            roleMode === 'manage'
              ? 'bg-slate-950 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <KeyRound className="w-3.5 h-3.5" />
          <span>Brand Manager Desk ({manageableApplications.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setRoleMode('outreach')}
          className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2 ${
            roleMode === 'outreach'
              ? 'bg-emerald-700 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Get Real Sponsors Kit</span>
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-rose-50 border-rose-200 text-rose-950'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 hover:bg-black/5 rounded cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* TAB 1: BROWSE CAMPAIGNS & CREATOR APPLICATIONS */}
      {roleMode === 'browse' && (
        <div className="space-y-6">
          {/* Filters */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search brand, product, or niche..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <select
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">All Regions (Anywhere Worldwide)</option>
              {REGION_OPTIONS.map((reg) => (
                <option key={reg} value={reg}>
                  {reg}
                </option>
              ))}
            </select>

            <select
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">All Creator Platforms</option>
              {ALL_PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          {/* Live Campaigns List */}
          {loading ? (
            <div className="py-12 text-center bg-white border border-slate-200 rounded-2xl text-xs text-slate-500">
              Loading sponsored brand campaigns...
            </div>
          ) : filteredCampaigns.length === 0 ? (
            <div className="py-12 px-6 text-center bg-white border border-slate-200 rounded-2xl space-y-4">
              <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
                <Globe className="w-6 h-6" />
              </div>
              <div className="space-y-1.5 max-w-lg mx-auto">
                <h2 className="text-base font-bold text-slate-900">
                  No Live Global Brand Campaigns Posted Yet
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Only authentic campaigns submitted by real sponsors appear here. Use the <strong>Get Real Sponsors Kit</strong> to invite international brands with your direct campaign posting link, or post your own sponsored campaign now.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setRoleMode('post')}
                  className="px-4 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  Post a Brand Campaign →
                </button>
                <button
                  type="button"
                  onClick={() => setRoleMode('outreach')}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-900 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  Copy Sponsor Invite Link &amp; Pitch
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {filteredCampaigns.map((c) => (
                <div
                  key={c.id}
                  className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                          <span className="font-bold text-slate-900">{c.brandName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{c.industry}</span>
                          <span aria-hidden="true">·</span>
                          <span>{c.regionScope}</span>
                        </div>
                        <h3 className="text-base font-extrabold text-slate-950">{c.title}</h3>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-lg font-extrabold font-mono tabular-nums text-emerald-700">
                          ${c.creatorPayoutUsd.toFixed(2)} USD
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500">
                          {formatCurrencyFromUsd(c.creatorPayoutUsd, selectedCountry)} / creator
                        </div>
                      </div>
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed">{c.brief}</p>

                    <div className="pt-2 border-t border-slate-100 space-y-1.5 text-xs">
                      <div>
                        <span className="font-semibold text-slate-900">Deliverables: </span>
                        <span className="text-slate-600">{c.deliverables}</span>
                      </div>
                      <div className="text-slate-500">
                        <span className="font-semibold text-slate-800">Platforms: </span>
                        <span>{c.platforms.join(' · ')}</span>
                        {c.hashtags ? ` · ${c.hashtags}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5">
                      <div className="font-mono tabular-nums text-slate-800 font-semibold">
                        {c.spotsRemaining} of {c.maxCreators} slots open · {c.applicationsCount} applied
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                        Brand 15% fee on approval: ${c.ownerCommissionPerApprovalUsd.toFixed(2)} USD (PayPal Checkout)
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <a
                        href={c.brandWebsite}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-2 border border-slate-200 hover:bg-slate-50 rounded-lg font-semibold text-slate-700 flex items-center gap-1 whitespace-nowrap"
                      >
                        <span>Brand Site</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>

                      {c.hasApplied ? (
                        <span className="px-3 py-2 border border-emerald-300 bg-emerald-50 text-emerald-900 rounded-lg font-bold whitespace-nowrap">
                          Applied
                        </span>
                      ) : c.status !== 'Active' || c.spotsRemaining <= 0 ? (
                        <span className="px-3 py-2 border border-slate-200 bg-slate-100 text-slate-600 rounded-lg font-bold whitespace-nowrap">
                          {c.status}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openApplyModal(c)}
                          className="px-4 py-2 bg-slate-950 hover:bg-slate-800 text-white rounded-lg font-bold cursor-pointer whitespace-nowrap"
                        >
                          Apply to Sponsor →
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* My Creator Applications */}
          {myApplications.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold text-slate-950">My Creator Applications &amp; Deliverables</h2>
                <span className="text-xs font-mono text-slate-500">{myApplications.length} total</span>
              </div>
              <div className="divide-y divide-slate-200">
                {myApplications.map((app) => {
                  const camp = campaignTitleById.get(app.campaignId);
                  return (
                    <div
                      key={app.id}
                      className="py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="font-bold text-slate-950">
                          {camp?.brandName || app.campaignId} — {camp?.title || 'Sponsored Campaign'}
                        </div>
                        <div className="text-slate-600 font-mono tabular-nums">
                          {app.socialPlatform} ({app.socialHandle}) · Payout: ${app.creatorPayoutUsd.toFixed(2)} USD · Status: <strong className="text-slate-950">{app.status}</strong>
                        </div>
                        {app.deliverableUrl && (
                          <div className="text-blue-700">
                            Submitted proof:{' '}
                            <a
                              href={app.deliverableUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="underline font-mono"
                            >
                              {app.deliverableUrl}
                            </a>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {app.status !== 'Rejected' && app.status !== 'Paid & Commission Settled' && (
                          <button
                            type="button"
                            onClick={() => {
                              setDeliverableTarget(app);
                              setDeliverableUrl(app.deliverableUrl || '');
                              setDeliverableNote(app.deliverableNote || '');
                            }}
                            className="px-3.5 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-lg font-bold cursor-pointer whitespace-nowrap"
                          >
                            {app.deliverableUrl ? 'Update Proof Link' : 'Submit Post / Video Link'}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: POST GLOBAL BRAND CAMPAIGN */}
      {roleMode === 'post' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          <form
            onSubmit={handleCreateCampaign}
            className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <div>
                <h2 className="text-lg font-extrabold text-slate-950">Post a Global Brand Sponsorship</h2>
                <p className="text-xs text-slate-500">
                  Any company worldwide can publish for free. Only 15% PayPal commission applies when you approve a payment.
                </p>
              </div>
              <button
                type="button"
                onClick={handleFillSampleTemplate}
                className="px-3 py-1.5 border border-slate-200 hover:bg-slate-50 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
              >
                Insert Sample Brief Format
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block font-bold text-slate-800 mb-1">Brand / Company Name *</label>
                <input
                  type="text"
                  required
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  placeholder="e.g. Acme Pay Global"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">Official Brand Website *</label>
                <input
                  type="url"
                  required
                  value={brandWebsite}
                  onChange={(e) => setBrandWebsite(e.target.value)}
                  placeholder="https://yourbrand.com"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">Brand Contact Email *</label>
                <input
                  type="email"
                  required
                  value={brandContactEmail}
                  onChange={(e) => setBrandContactEmail(e.target.value)}
                  placeholder="partnerships@yourbrand.com"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">Brand PayPal Email (for billing receipts) *</label>
                <input
                  type="email"
                  required
                  value={brandPayPalEmail}
                  onChange={(e) => setBrandPayPalEmail(e.target.value)}
                  placeholder="finance@yourbrand.com"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">Industry / Category</label>
                <input
                  type="text"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  placeholder="SaaS, Fintech, E-commerce, Gaming..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">Target Creator Region</label>
                <select
                  value={regionScope}
                  onChange={(e) => setRegionScope(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {REGION_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-800 mb-1">Campaign Headline *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Sponsoring 20 Creators for Global App Launch Video"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">Campaign Brief &amp; Key Talking Points *</label>
                <textarea
                  rows={3}
                  required
                  value={brief}
                  onChange={(e) => setBrief(e.target.value)}
                  placeholder="Describe your product, ideal creator voice, key benefits to show, and call-to-action..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">Required Deliverables *</label>
                <input
                  type="text"
                  required
                  value={deliverables}
                  onChange={(e) => setDeliverables(e.target.value)}
                  placeholder="e.g. 1 TikTok/Reel (45s+) with pinned tracking link + story mention"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-2">Allowed Creator Platforms *</label>
                <div className="flex flex-wrap gap-2">
                  {ALL_PLATFORMS.map((plat) => {
                    const active = selectedPlatforms.includes(plat);
                    return (
                      <button
                        key={plat}
                        type="button"
                        onClick={() => togglePlatform(plat)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-slate-950 border-slate-950 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {plat}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block font-bold text-slate-800 mb-1">Creator Payout (USD) *</label>
                  <input
                    type="number"
                    min="2"
                    max="25000"
                    step="0.5"
                    required
                    value={creatorPayoutUsd}
                    onChange={(e) => setCreatorPayoutUsd(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">Creator Slots *</label>
                  <input
                    type="number"
                    min="1"
                    max="500"
                    required
                    value={maxCreators}
                    onChange={(e) => setMaxCreators(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-800 mb-1">Required Hashtags (optional)</label>
                  <input
                    type="text"
                    value={hashtags}
                    onChange={(e) => setHashtags(e.target.value)}
                    placeholder="#YourBrand #Ad"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={submittingCampaign}
              className="w-full py-3 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white rounded-xl text-xs font-extrabold cursor-pointer"
            >
              {submittingCampaign ? 'Publishing Global Campaign...' : 'Publish Sponsored Campaign Now (Free Listing) →'}
            </button>
          </form>

          {/* Right Live Fee & Commission Calculator + Access Key Box */}
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 text-xs">
              <h3 className="text-sm font-extrabold text-slate-950">Transparent 15% PayPal Commission Model</h3>
              <div className="space-y-2 border-t border-slate-200 pt-3 font-mono tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-600">Creator Receives (100%):</span>
                  <strong className="text-slate-950">${parsedPayout.toFixed(2)} USD</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Platform Commission (15%):</span>
                  <strong className="text-emerald-700">${previewCommissionUsd.toFixed(2)} USD</strong>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2">
                  <span className="text-slate-600">Upfront Posting Fee:</span>
                  <strong className="text-slate-950">$0.00 USD</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Max Potential Commissions ({previewSlots} slots):</span>
                  <strong className="text-slate-950">${(previewCommissionUsd * previewSlots).toFixed(2)} USD</strong>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 leading-relaxed border-t border-slate-200 pt-3">
                You only pay the 15% platform commission via the PayPal payment button when you click <strong>Approve Payment</strong> on a creator&apos;s deliverable.
              </p>
            </div>

            {newlyCreatedKeyInfo && (
              <div className="bg-emerald-50 border border-emerald-300 rounded-2xl p-5 space-y-2.5 text-xs">
                <div className="font-extrabold text-emerald-950 flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-emerald-700" />
                  <span>Save Your Brand Access Key</span>
                </div>
                <p className="text-emerald-900">
                  Keep this secret key to accept creators and approve payouts under the <strong>Brand Manager Desk</strong>:
                </p>
                <div className="p-2.5 bg-white border border-emerald-300 rounded-lg font-mono font-bold text-slate-950 flex items-center justify-between gap-2">
                  <span className="truncate">{newlyCreatedKeyInfo.manageKey}</span>
                  <button
                    type="button"
                    onClick={() => void handleCopy('new-brand-key', newlyCreatedKeyInfo.manageKey)}
                    className="px-2 py-1 bg-emerald-700 text-white rounded text-[11px] font-bold cursor-pointer shrink-0 flex items-center gap-1"
                  >
                    {copiedKey === 'new-brand-key' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedKey === 'new-brand-key' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setRoleMode('manage')}
                  className="w-full py-2 bg-slate-950 text-white rounded-lg font-bold cursor-pointer"
                >
                  Open Brand Manager Desk →
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: BRAND MANAGER DESK (APPROVE CREATORS & PAY 15% DIRECT TO OWNER PAYPAL) */}
      {roleMode === 'manage' && (
        <div className="space-y-5">
          {/* Brand Access Key Unlock Bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base font-extrabold text-slate-950">Brand Campaign Manager &amp; 15% PayPal Checkout</h2>
              <p className="text-xs text-slate-600">
                Review applicants, verify live post links, approve creator payouts, and pay only 15% via the official PayPal payment button.
              </p>
            </div>

            <form onSubmit={handleUnlockWithKey} className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                type="text"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="Paste Brand Access Key (BRM-...)"
                className="px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono w-64 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="submit"
                className="px-4 py-2 bg-slate-950 hover:bg-slate-800 text-white rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                Unlock Campaign
              </button>
              {savedKeys.length > 0 && (
                <select
                  value={activeManageKey}
                  onChange={(e) => setActiveManageKey(e.target.value)}
                  className="px-2.5 py-2 border border-slate-200 rounded-lg text-xs font-mono bg-white"
                >
                  {savedKeys.map((k) => (
                    <option key={k} value={k}>
                      Saved Key: {k.slice(0, 12)}...
                    </option>
                  ))}
                </select>
              )}
            </form>
          </div>

          {manageableCampaigns.length === 0 ? (
            <div className="py-12 text-center bg-white border border-slate-200 rounded-2xl space-y-2">
              <p className="text-sm font-bold text-slate-800">No unlocked brand campaigns in this session</p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Post a campaign or paste your Brand Access Key (<span className="font-mono">BRM-...</span>) above, or sign in with the same account you used to create the campaign.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {manageableCampaigns.map((camp) => {
                const campApps = manageableApplications.filter((a) => a.campaignId === camp.id);
                return (
                  <div key={camp.id} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                      <div>
                        <div className="text-xs font-mono text-slate-500">
                          {camp.id} · {camp.brandName} · Status: <strong className="text-slate-900">{camp.status}</strong>
                        </div>
                        <h3 className="text-base font-extrabold text-slate-950">{camp.title}</h3>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono tabular-nums text-slate-700 mr-2">
                          Payout: <strong>${camp.creatorPayoutUsd.toFixed(2)}</strong> · 15% Fee: <strong>${camp.ownerCommissionPerApprovalUsd.toFixed(2)}</strong>
                        </span>
                        {camp.status !== 'Paused' && (
                          <button
                            type="button"
                            onClick={() => void handleToggleCampaignStatus(camp.id, 'Paused')}
                            className="px-3 py-1.5 border border-slate-200 hover:bg-slate-50 rounded-lg font-semibold cursor-pointer"
                          >
                            Pause
                          </button>
                        )}
                        {camp.status !== 'Active' && (
                          <button
                            type="button"
                            onClick={() => void handleToggleCampaignStatus(camp.id, 'Active')}
                            className="px-3 py-1.5 border border-slate-200 hover:bg-slate-50 rounded-lg font-semibold cursor-pointer"
                          >
                            Activate
                          </button>
                        )}
                      </div>
                    </div>

                    {campApps.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-500">
                        No creator applications yet for this campaign. Share the campaign link with creators!
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-200">
                        {campApps.map((app) => {
                          const isBusy = busyAppId === app.id;
                          const isPaid =
                            app.commissionStatus === 'Paid to Platform' ||
                            app.commissionStatus === 'Paid to nigideon36@gmail.com';
                          const awaitingPayPal = app.status === 'Payment Approved (15% Fee Pending)' && !isPaid;

                          return (
                            <div key={app.id} className="py-4 space-y-3 text-xs">
                              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                                <div className="space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-sm font-extrabold text-slate-950">{app.creatorName}</span>
                                    <span className="font-mono text-slate-600">
                                      {app.socialPlatform} · {app.socialHandle} ({app.followersCount.toLocaleString()} followers)
                                    </span>
                                    <span className="font-mono text-slate-500">· {app.status}</span>
                                  </div>
                                  <div className="text-slate-600">{app.pitch}</div>
                                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-700">
                                    <a
                                      href={app.profileUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-blue-700 underline inline-flex items-center gap-1"
                                    >
                                      <span>Channel Link</span>
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                    <span>Creator PayPal: <strong>{app.creatorPayPalEmail}</strong></span>
                                    {app.deliverableUrl && (
                                      <a
                                        href={app.deliverableUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-emerald-700 font-bold underline inline-flex items-center gap-1"
                                      >
                                        <FileCheck2 className="w-3.5 h-3.5" />
                                        <span>Inspect Deliverable Post</span>
                                      </a>
                                    )}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  {app.status === 'Applied' && (
                                    <>
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => void handleBrandDecision(app.id, 'accept')}
                                        className="px-3 py-2 bg-slate-950 hover:bg-slate-800 text-white rounded-lg font-bold cursor-pointer"
                                      >
                                        Accept Creator
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => void handleBrandDecision(app.id, 'reject')}
                                        className="px-3 py-2 border border-rose-200 text-rose-700 hover:bg-rose-50 rounded-lg font-bold cursor-pointer"
                                      >
                                        Decline
                                      </button>
                                    </>
                                  )}

                                  {!isPaid && app.status !== 'Rejected' && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleBrandApprovePayment(app.id)}
                                      className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-bold cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
                                    >
                                      <CreditCard className="w-3.5 h-3.5" />
                                      <span>
                                        {awaitingPayPal
                                          ? `Refresh 15% PayPal Link ($${app.ownerCommissionUsd.toFixed(2)})`
                                          : `Approve Payment & Pay 15% ($${app.ownerCommissionUsd.toFixed(2)})`}
                                      </span>
                                    </button>
                                  )}

                                  {isPaid && (
                                    <span className="px-3 py-2 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg font-bold font-mono">
                                      15% Paid · TXN {app.commissionPaypalTxnId}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* Direct 15% PayPal Settlement Panel */}
                              {awaitingPayPal && (
                                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
                                  <div className="space-y-1">
                                    <div className="font-bold text-slate-950">
                                      Pay Exact 15% Platform Commission (${app.ownerCommissionUsd.toFixed(2)} USD) via PayPal
                                    </div>
                                    <div className="text-[11px] text-slate-600">
                                      1) Click the PayPal payment button to pay ${app.ownerCommissionUsd.toFixed(2)} USD, then 2) click Capture Order or enter your PayPal TXN ID.
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2">
                                    {app.commissionApproveUrl && (
                                      <a
                                        href={app.commissionApproveUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="px-4 py-2 bg-[#0070ba] hover:bg-[#005ea6] text-white rounded-lg font-bold inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs"
                                      >
                                        <span>Pay ${app.ownerCommissionUsd.toFixed(2)} via PayPal</span>
                                        <ExternalLink className="w-3 h-3" />
                                      </a>
                                    )}
                                    {app.commissionOrderId && !app.commissionOrderId.startsWith('PP_LINK_') && (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => void handleCaptureOrConfirmCommission(app, false)}
                                        className="px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-bold cursor-pointer whitespace-nowrap"
                                      >
                                        Capture Approved Order
                                      </button>
                                    )}
                                    <input
                                      type="text"
                                      value={txnInputByApp[app.id] || ''}
                                      onChange={(e) =>
                                        setTxnInputByApp((prev) => ({ ...prev, [app.id]: e.target.value }))
                                      }
                                      placeholder="Or PayPal TXN ID"
                                      className="px-2.5 py-2 border border-slate-300 bg-white rounded-lg font-mono w-36"
                                    />
                                    <button
                                      type="button"
                                      disabled={isBusy || !(txnInputByApp[app.id] || '').trim()}
                                      onClick={() => void handleCaptureOrConfirmCommission(app, true)}
                                      className="px-3 py-2 bg-slate-950 hover:bg-slate-800 disabled:opacity-50 text-white rounded-lg font-bold cursor-pointer whitespace-nowrap"
                                    >
                                      Confirm TXN
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: HOW TO GET REAL SPONSORS & SHAREABLE OUTREACH KIT */}
      {roleMode === 'outreach' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 text-xs">
            <h2 className="text-base font-extrabold text-slate-950">How to Attract Real Global Sponsors (Actionable Playbook)</h2>
            <p className="text-slate-600 leading-relaxed">
              Real brand sponsorships come directly from marketing teams, indie SaaS founders, app studios, fintech wallets, and e-commerce stores — never from fake pre-listed logos. Here is the exact workflow to bring paying brands onto your portal:
            </p>
            <ol className="space-y-3 list-decimal list-inside text-slate-700 leading-relaxed">
              <li>
                <strong>Target High-Margin Digital &amp; Global Brands:</strong> Contact SaaS apps, AI tools, VPN/software products, mobile games, fintech apps, and Shopify/Amazon sellers on LinkedIn, X, Product Hunt, and affiliate networks (PartnerStack, Impact, CJ).
              </li>
              <li>
                <strong>Pitch Zero Risk (Pay Only 15% Upon Approval):</strong> Brands hate paying upfront agency retainers. Offer them <strong>$0 campaign listing</strong> and <strong>only 15% platform commission via the PayPal payment button when they approve a finished creator deliverable</strong>.
              </li>
              <li>
                <strong>Send Your Direct Brand Portal Link:</strong> Include the invite URL below in cold emails and creator media kits so sponsors post their brief in 2 minutes.
              </li>
              <li>
                <strong>Show Verified Creator Metrics:</strong> Highlight your registered creator network across YouTube, TikTok, Instagram, Facebook, and WhatsApp statuses.
              </li>
            </ol>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 text-xs">
            <div className="space-y-2">
              <label className="block font-extrabold text-slate-950">Direct Brand Campaign Posting Link (Share Anywhere Globally)</label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={sponsorInviteUrl}
                  className="flex-1 px-3 py-2 border border-slate-200 bg-slate-50 rounded-lg font-mono text-slate-900"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy('invite-link', sponsorInviteUrl)}
                  className="px-3.5 py-2 bg-slate-950 hover:bg-slate-800 text-white rounded-lg font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  {copiedKey === 'invite-link' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'invite-link' ? 'Copied' : 'Copy Link'}</span>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-extrabold text-slate-950">Ready-to-Send Sponsor Outreach Email / DM</label>
                <button
                  type="button"
                  onClick={() => void handleCopy('pitch-email', outreachPitchText)}
                  className="text-blue-700 hover:underline font-bold flex items-center gap-1 cursor-pointer"
                >
                  {copiedKey === 'pitch-email' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedKey === 'pitch-email' ? 'Copied Pitch' : 'Copy Email Pitch'}</span>
                </button>
              </div>
              <pre className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] font-sans whitespace-pre-wrap leading-relaxed text-slate-800 max-h-72 overflow-y-auto">
                {outreachPitchText}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* CREATOR APPLY MODAL */}
      {applyTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setApplyTarget(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <div className="text-xs font-semibold text-blue-700">{applyTarget.brandName}</div>
                <h3 className="text-base font-extrabold text-slate-950">Apply: {applyTarget.title}</h3>
              </div>
              <button type="button" onClick={() => setApplyTarget(null)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitApplication} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-800 mb-1">Channel Platform *</label>
                  <select
                    value={applyPlatform}
                    onChange={(e) => setApplyPlatform(e.target.value as BrandCampaignPlatform)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    {applyTarget.platforms.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-800 mb-1">Followers / Subscribers *</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={applyFollowers}
                    onChange={(e) => setApplyFollowers(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">Social Handle / Channel Name *</label>
                <input
                  type="text"
                  required
                  value={applyHandle}
                  onChange={(e) => setApplyHandle(e.target.value)}
                  placeholder="@yourcreatorhandle"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">Channel / Portfolio URL (https://) *</label>
                <input
                  type="url"
                  required
                  value={applyProfileUrl}
                  onChange={(e) => setApplyProfileUrl(e.target.value)}
                  placeholder="https://tiktok.com/@yourhandle"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">Your PayPal Email (to receive ${applyTarget.creatorPayoutUsd.toFixed(2)} USD) *</label>
                <input
                  type="email"
                  required
                  value={applyPayPalEmail}
                  onChange={(e) => setApplyPayPalEmail(e.target.value)}
                  placeholder="creator@paypal.com"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">Short Pitch to Brand *</label>
                <textarea
                  rows={3}
                  required
                  value={applyPitch}
                  onChange={(e) => setApplyPitch(e.target.value)}
                  placeholder="Explain your audience niche, engagement, and content angle for this sponsorship..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <button
                type="submit"
                disabled={submittingApply}
                className="w-full py-2.5 bg-slate-950 hover:bg-slate-800 text-white rounded-xl font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submittingApply ? 'Submitting Application...' : 'Submit Creator Application →'}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* DELIVERABLE SUBMISSION MODAL */}
      {deliverableTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDeliverableTarget(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-base font-extrabold text-slate-950">Submit Live Deliverable Link</h3>
              <button type="button" onClick={() => setDeliverableTarget(null)} className="p-1 text-slate-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitDeliverable} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-800 mb-1">Published Post / Video URL (https://) *</label>
                <input
                  type="url"
                  required
                  value={deliverableUrl}
                  onChange={(e) => setDeliverableUrl(e.target.value)}
                  placeholder="https://youtube.com/watch?v=..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-800 mb-1">Performance / Analytics Notes (optional)</label>
                <textarea
                  rows={2}
                  value={deliverableNote}
                  onChange={(e) => setDeliverableNote(e.target.value)}
                  placeholder="Any caption details or view stats..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={submittingDeliverable}
                className="w-full py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-bold cursor-pointer"
              >
                {submittingDeliverable ? 'Submitting Link...' : 'Submit Deliverable Proof →'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
