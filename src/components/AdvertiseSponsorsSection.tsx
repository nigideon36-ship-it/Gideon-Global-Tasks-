import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import {
  Megaphone,
  CheckCircle2,
  MessageCircle,
  Send,
  Lock,
  Building2,
  User,
  Phone,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import {
  auth,
  db,
  OperationType,
  handleFirestoreError,
  isPermissionError,
} from '../lib/firebase';
import { useAuth } from '../context/AuthContext';

type SponsorBudgetOption = 'KSh 500/week' | 'KSh 1,500/month' | 'Custom';
type SponsorInquiryStatus = 'New Inquiry' | 'Contacted' | 'Active Sponsor' | 'Archived';

interface OwnerSponsorInquiryItem {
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

const BUDGET_CHOICES: {
  value: SponsorBudgetOption;
  label: string;
  note: string;
}[] = [
  {
    value: 'KSh 500/week',
    label: 'KSh 500/week',
    note: '7-day homepage & feed spotlight',
  },
  {
    value: 'KSh 1,500/month',
    label: 'KSh 1,500/month',
    note: 'Best value · Full 30-day sponsor placement',
  },
  {
    value: 'Custom',
    label: 'Custom',
    note: 'Tailored campaign or multi-channel package',
  },
];

const WHATSAPP_LOCAL_DISPLAY = '0785909543';
const WHATSAPP_E164_DIGITS = '254785909543';

function toWhatsAppDigits(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('0') && digits.length === 10) {
    return `254${digits.slice(1)}`;
  }
  return digits;
}

export const AdvertiseSponsorsSection: React.FC = () => {
  const { user, customerProfile, isOwner, getFreshToken } = useAuth();

  const [fullName, setFullName] = useState<string>('');
  const [businessName, setBusinessName] = useState<string>('');
  const [whatsappNumber, setWhatsappNumber] = useState<string>('');
  const [advertiseDetails, setAdvertiseDetails] = useState<string>('');
  const [budgetOption, setBudgetOption] = useState<SponsorBudgetOption>('KSh 500/week');
  const [customBudget, setCustomBudget] = useState<string>('');

  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitFeedback, setSubmitFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Owner-only management state
  const [ownerInquiries, setOwnerInquiries] = useState<OwnerSponsorInquiryItem[]>([]);
  const [ownerLoading, setOwnerLoading] = useState<boolean>(false);
  const [ownerError, setOwnerError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [ownerNotesById, setOwnerNotesById] = useState<Record<string, string>>({});

  useEffect(() => {
    const profileName = (customerProfile?.displayName || user?.displayName || '').trim();
    const profilePhone = (customerProfile?.phone || '').trim();
    if (profileName && !fullName) setFullName(profileName);
    if (profilePhone && !whatsappNumber) setWhatsappNumber(profilePhone);
  }, [customerProfile, user, fullName, whatsappNumber]);

  const loadOwnerInquiries = useCallback(async () => {
    if (!isOwner) return;
    setOwnerLoading(true);
    setOwnerError(null);
    try {
      const token = await getFreshToken({ firebaseOnly: true });
      if (!token) return;
      const res = await fetch('/api/owner/sponsor-inquiries', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && data?.success && Array.isArray(data.inquiries)) {
        setOwnerInquiries(data.inquiries);
      } else if (!res.ok) {
        setOwnerError(data?.error || 'Could not load sponsor inquiries.');
      }
    } catch {
      setOwnerError('Unable to load sponsor inquiries right now.');
    } finally {
      setOwnerLoading(false);
    }
  }, [isOwner, getFreshToken]);

  useEffect(() => {
    if (isOwner) {
      void loadOwnerInquiries();
    }
  }, [isOwner, loadOwnerInquiries]);

  const directWhatsAppUrl = useMemo(() => {
    const chosenBudget =
      budgetOption === 'Custom'
        ? customBudget.trim() || 'Custom Budget'
        : budgetOption;
    const lines = [
      'Hello Gideon, I want to advertise / apply as a sponsor on Gideon Global Tasks.',
      fullName.trim() ? `Full Name: ${fullName.trim()}` : '',
      businessName.trim() ? `Business Name: ${businessName.trim()}` : '',
      whatsappNumber.trim() ? `WhatsApp Number: ${whatsappNumber.trim()}` : '',
      `Budget: ${chosenBudget}`,
      advertiseDetails.trim()
        ? `What I want to advertise: ${advertiseDetails.trim()}`
        : '',
    ].filter(Boolean);
    return `https://wa.me/${WHATSAPP_E164_DIGITS}?text=${encodeURIComponent(
      lines.join('\n')
    )}`;
  }, [fullName, businessName, whatsappNumber, budgetOption, customBudget, advertiseDetails]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitFeedback(null);

    const cleanName = fullName.trim();
    const cleanBusiness = businessName.trim();
    const cleanWhatsapp = whatsappNumber.trim();
    const cleanDetails = advertiseDetails.trim();
    const cleanCustomBudget = customBudget.trim();

    if (cleanName.length < 2) {
      setSubmitFeedback({ type: 'error', text: 'Please enter your Full Name.' });
      return;
    }
    if (cleanBusiness.length < 2) {
      setSubmitFeedback({ type: 'error', text: 'Please enter your Business Name.' });
      return;
    }
    if (cleanWhatsapp.replace(/\D/g, '').length < 7) {
      setSubmitFeedback({ type: 'error', text: 'Please enter a valid WhatsApp Number.' });
      return;
    }
    if (cleanDetails.length < 5) {
      setSubmitFeedback({
        type: 'error',
        text: 'Please describe what you want to advertise.',
      });
      return;
    }
    if (budgetOption === 'Custom' && cleanCustomBudget.length < 2) {
      setSubmitFeedback({
        type: 'error',
        text: 'Please enter your custom budget amount.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const token = await getFreshToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch('/api/sponsor-inquiries', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          fullName: cleanName,
          businessName: cleanBusiness,
          whatsappNumber: cleanWhatsapp,
          advertiseDetails: cleanDetails,
          budgetOption,
          ...(budgetOption === 'Custom' ? { customBudget: cleanCustomBudget } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Could not submit sponsorship application.');
      }

      const created = data.inquiry as {
        id: string;
        createdAt: string;
        updatedAt: string;
      };

      // Also mirror directly to Firestore when signed in with verified Firebase account
      if (auth.currentUser?.uid && auth.currentUser.emailVerified && created?.id) {
        const fsPath = `sponsor_inquiries/${created.id}`;
        try {
          await setDoc(doc(db, 'sponsor_inquiries', created.id), {
            id: created.id,
            requesterUid: auth.currentUser.uid,
            fullName: cleanName,
            businessName: cleanBusiness,
            whatsappNumber: cleanWhatsapp,
            advertiseDetails: cleanDetails,
            budgetOption,
            ...(budgetOption === 'Custom' ? { customBudget: cleanCustomBudget } : {}),
            status: 'New Inquiry',
            createdAt: created.createdAt,
            updatedAt: created.updatedAt,
          });
        } catch (fsErr) {
          if (isPermissionError(fsErr)) {
            try {
              handleFirestoreError(fsErr, OperationType.CREATE, fsPath);
            } catch {
              // Server submission succeeded; keep user confirmation intact
            }
          }
        }
      }

      setAdvertiseDetails('');
      setCustomBudget('');
      setSubmitFeedback({
        type: 'success',
        text: 'Thank you! Gideon will contact you on WhatsApp within 24 hours.',
      });

      if (isOwner) {
        void loadOwnerInquiries();
      }
    } catch (err: any) {
      setSubmitFeedback({
        type: 'error',
        text: err?.message || 'Could not submit right now. Please try again or apply via WhatsApp.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleOwnerStatusChange = async (
    inquiryId: string,
    nextStatus: SponsorInquiryStatus
  ) => {
    setUpdatingId(inquiryId);
    setOwnerError(null);
    try {
      const token = await getFreshToken({ firebaseOnly: true, forceRefresh: true });
      if (!token) {
        throw new Error('Sign in with the Platform Owner Google account to update status.');
      }
      const ownerNote = (ownerNotesById[inquiryId] || '').trim();
      const res = await fetch(`/api/owner/sponsor-inquiries/${encodeURIComponent(inquiryId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          status: nextStatus,
          ...(ownerNote ? { ownerNote } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Could not update sponsor inquiry status.');
      }
      const updated = data.inquiry as OwnerSponsorInquiryItem;

      if (auth.currentUser?.uid && auth.currentUser.emailVerified) {
        const fsPath = `sponsor_inquiries/${inquiryId}`;
        try {
          await updateDoc(doc(db, 'sponsor_inquiries', inquiryId), {
            status: updated.status,
            ...(updated.ownerNote ? { ownerNote: updated.ownerNote } : {}),
            updatedAt: updated.updatedAt,
          });
        } catch (fsErr) {
          if (isPermissionError(fsErr)) {
            try {
              handleFirestoreError(fsErr, OperationType.UPDATE, fsPath);
            } catch {
              // Server update succeeded
            }
          }
        }
      }

      setOwnerInquiries((prev) =>
        prev.map((item) => (item.id === inquiryId ? updated : item))
      );
    } catch (err: any) {
      setOwnerError(err?.message || 'Failed to update inquiry status.');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <section
      id="advertise-sponsors"
      aria-labelledby="advertise-sponsors-heading"
      className="mt-10 rounded-3xl bg-white border-2 border-emerald-600/30 shadow-lg overflow-hidden text-slate-900"
    >
      {/* Green and White Header Banner */}
      <div className="bg-emerald-700 bg-gradient-to-r from-emerald-800 via-emerald-700 to-emerald-600 text-white px-6 py-6 md:px-10 md:py-8">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-100">
              <Megaphone className="w-4 h-4 text-white shrink-0" />
              <span>Promote Your Brand Across East Africa</span>
            </div>
            <h2
              id="advertise-sponsors-heading"
              className="text-2xl md:text-3xl font-extrabold tracking-tight text-white"
            >
              Advertise With Me / Sponsors Apply Here
            </h2>
            <p className="text-xs md:text-sm text-emerald-50 leading-relaxed">
              Reach active earners, creators, and shoppers across Kenya and East Africa every day. Submit your business details below or message Gideon directly on WhatsApp.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 shrink-0 bg-white text-emerald-950 rounded-2xl p-3.5 md:p-4 shadow-sm border border-emerald-200">
            <div className="pr-3 border-r border-emerald-100">
              <div className="text-[11px] font-semibold text-emerald-700">Weekly Spot</div>
              <div className="font-mono text-base md:text-lg font-extrabold tabular-nums text-emerald-950">
                KSh 500/week
              </div>
            </div>
            <div className="pl-1">
              <div className="text-[11px] font-semibold text-emerald-700">Monthly Partner</div>
              <div className="font-mono text-base md:text-lg font-extrabold tabular-nums text-emerald-950">
                KSh 1,500/month
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* White Main Content Grid */}
      <div className="p-6 md:p-10 bg-white space-y-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Info Column (Green & White Value Props) */}
          <div className="lg:col-span-5 space-y-5">
            <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-5 md:p-6 space-y-4">
              <h3 className="text-base md:text-lg font-extrabold text-emerald-950 flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-emerald-700 shrink-0" />
                <span>Why Sponsor on Gideon Global Tasks?</span>
              </h3>
              <ul className="space-y-3 text-xs md:text-sm text-emerald-950">
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Daily Engaged Audience:</strong> Featured directly to East African creators, freelancers, and online shoppers.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Affordable Flexible Plans:</strong> Start from just <strong>KSh 500/week</strong> or <strong>KSh 1,500/month</strong>, or request a custom package.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Fast Personal Onboarding:</strong> Gideon replies personally on WhatsApp within 24 hours to launch your advert.
                  </span>
                </li>
              </ul>
              <div className="pt-2 border-t border-emerald-200/80 flex items-center gap-2 text-xs text-emerald-800 font-medium">
                <Lock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span>Your WhatsApp number stays private and is never shown publicly.</span>
              </div>
            </div>
          </div>

          {/* Right Form Column */}
          <div className="lg:col-span-7 space-y-4">
            <form
              onSubmit={handleSubmit}
              className="rounded-2xl bg-white border border-emerald-200 p-5 md:p-7 shadow-xs space-y-5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="adv-full-name"
                    className="flex items-center gap-1.5 text-xs font-bold text-emerald-950"
                  >
                    <User className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Full Name *</span>
                  </label>
                  <input
                    id="adv-full-name"
                    name="fullName"
                    type="text"
                    required
                    maxLength={80}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Mary Wanjiku"
                    className="w-full min-h-[44px] rounded-xl border border-emerald-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="adv-business-name"
                    className="flex items-center gap-1.5 text-xs font-bold text-emerald-950"
                  >
                    <Building2 className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Business Name *</span>
                  </label>
                  <input
                    id="adv-business-name"
                    name="businessName"
                    type="text"
                    required
                    maxLength={100}
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="e.g. Rift Valley Styles Ltd"
                    className="w-full min-h-[44px] rounded-xl border border-emerald-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="adv-whatsapp-number"
                  className="flex items-center gap-1.5 text-xs font-bold text-emerald-950"
                >
                  <Phone className="w-3.5 h-3.5 text-emerald-700" />
                  <span>WhatsApp Number *</span>
                </label>
                <input
                  id="adv-whatsapp-number"
                  name="whatsappNumber"
                  type="tel"
                  required
                  maxLength={40}
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value)}
                  placeholder="e.g. 0712 345 678 or +254 712 345 678"
                  className="w-full min-h-[44px] rounded-xl border border-emerald-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="adv-details"
                  className="block text-xs font-bold text-emerald-950"
                >
                  What do you want to advertise? *
                </label>
                <textarea
                  id="adv-details"
                  name="advertiseDetails"
                  required
                  rows={3}
                  maxLength={1000}
                  value={advertiseDetails}
                  onChange={(e) => setAdvertiseDetails(e.target.value)}
                  placeholder="Describe your product, service, shop, YouTube channel, app, or event you want promoted..."
                  className="w-full rounded-xl border border-emerald-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none resize-y"
                />
              </div>

              {/* Your Budget Selection */}
              <div className="space-y-2">
                <span className="block text-xs font-bold text-emerald-950">
                  Your Budget *
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {BUDGET_CHOICES.map((choice) => {
                    const active = budgetOption === choice.value;
                    return (
                      <button
                        key={choice.value}
                        type="button"
                        onClick={() => setBudgetOption(choice.value)}
                        aria-pressed={active}
                        className={`min-h-[56px] p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                          active
                            ? 'border-emerald-700 bg-emerald-700 text-white shadow-sm'
                            : 'border-emerald-200 bg-white text-emerald-950 hover:border-emerald-500 hover:bg-emerald-50/50'
                        }`}
                      >
                        <div className="font-extrabold text-sm font-mono tabular-nums">
                          {choice.label}
                        </div>
                        <div
                          className={`text-[11px] mt-0.5 ${
                            active ? 'text-emerald-100' : 'text-slate-600'
                          }`}
                        >
                          {choice.note}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {budgetOption === 'Custom' && (
                  <div className="pt-1.5">
                    <label
                      htmlFor="adv-custom-budget"
                      className="block text-xs font-semibold text-emerald-900 mb-1"
                    >
                      Specify Your Custom Budget *
                    </label>
                    <input
                      id="adv-custom-budget"
                      name="customBudget"
                      type="text"
                      required
                      maxLength={80}
                      value={customBudget}
                      onChange={(e) => setCustomBudget(e.target.value)}
                      placeholder="e.g. KSh 5,000/month or $50 campaign"
                      className="w-full min-h-[44px] rounded-xl border border-emerald-300 bg-emerald-50/40 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {submitFeedback && (
                <div
                  role="status"
                  className={`rounded-xl p-3.5 text-sm font-bold border flex items-start gap-2.5 ${
                    submitFeedback.type === 'success'
                      ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                      : 'bg-red-50 border-red-300 text-red-900'
                  }`}
                >
                  {submitFeedback.type === 'success' && (
                    <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                  )}
                  <span>{submitFeedback.text}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[50px] px-6 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-extrabold text-sm md:text-base shadow-md flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Send className="w-4 h-4 shrink-0" />
                <span>{submitting ? 'Submitting...' : 'Submit'}</span>
              </button>
            </form>

            {/* Direct WhatsApp Button Below the Form */}
            <a
              href={directWhatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[52px] px-6 py-3 rounded-xl bg-white hover:bg-emerald-50 text-emerald-800 border-2 border-emerald-600 font-extrabold text-sm md:text-base shadow-xs flex items-center justify-center gap-2.5 transition-colors"
            >
              <MessageCircle className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>Apply via WhatsApp - {WHATSAPP_LOCAL_DISPLAY}</span>
            </a>
          </div>
        </div>

        {/* Owner-Only Sponsor Applications Inbox */}
        {isOwner && (
          <div className="rounded-2xl border-2 border-emerald-700 bg-emerald-950 text-white p-5 md:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-emerald-300">
                  Sponsor &amp; Ad Applications Inbox (Owner Only)
                </h3>
                <p className="text-xs text-emerald-100/80">
                  Private sponsor WhatsApp numbers and campaign briefs submitted via the website.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadOwnerInquiries()}
                disabled={ownerLoading}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${ownerLoading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>

            {ownerError && (
              <div className="rounded-xl bg-red-950 border border-red-400 p-3 text-xs text-red-100 font-semibold">
                {ownerError}
              </div>
            )}

            {ownerLoading && ownerInquiries.length === 0 ? (
              <p className="text-xs text-emerald-200">Loading sponsor applications...</p>
            ) : ownerInquiries.length === 0 ? (
              <p className="text-xs text-emerald-200/80">
                No sponsor applications received yet.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-96 overflow-y-auto pr-1">
                {ownerInquiries.map((inq) => {
                  const waDigits = toWhatsAppDigits(inq.whatsappNumber);
                  const replyHref = `https://wa.me/${waDigits}?text=${encodeURIComponent(
                    `Hello ${inq.fullName}, this is Gideon from Gideon Global Tasks following up on ${inq.businessName}'s sponsorship application (${inq.budgetOption === 'Custom' ? inq.customBudget || 'Custom' : inq.budgetOption}).`
                  )}`;
                  return (
                    <div
                      key={inq.id}
                      className="rounded-xl bg-emerald-900/60 border border-emerald-700/60 p-4 space-y-2.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-black text-sm text-white">
                            {inq.businessName}
                          </div>
                          <div className="text-emerald-200">
                            {inq.fullName} ·{' '}
                            <span className="font-mono font-bold text-white">
                              {inq.budgetOption === 'Custom'
                                ? inq.customBudget || 'Custom'
                                : inq.budgetOption}
                            </span>
                          </div>
                        </div>
                        <span className="font-bold text-emerald-300 shrink-0">
                          {inq.status}
                        </span>
                      </div>

                      <p className="text-emerald-50 leading-relaxed break-words">
                        {inq.advertiseDetails}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="font-mono text-emerald-300">
                          WhatsApp: {inq.whatsappNumber}
                        </span>
                        {waDigits.length >= 7 && (
                          <a
                            href={replyHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>Chat on WhatsApp</span>
                          </a>
                        )}
                      </div>

                      <input
                        type="text"
                        maxLength={300}
                        value={ownerNotesById[inq.id] ?? inq.ownerNote ?? ''}
                        onChange={(e) =>
                          setOwnerNotesById((prev) => ({
                            ...prev,
                            [inq.id]: e.target.value,
                          }))
                        }
                        placeholder="Optional owner note (e.g. Sent invoice / active banner)"
                        className="w-full min-h-[36px] rounded-lg bg-emerald-950 border border-emerald-700 px-3 py-1.5 text-xs text-white placeholder:text-emerald-400/60 focus:border-emerald-400 focus:outline-none"
                      />

                      <div className="flex flex-wrap gap-2">
                        {(['Contacted', 'Active Sponsor', 'Archived'] as const).map(
                          (st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={updatingId === inq.id}
                              onClick={() => void handleOwnerStatusChange(inq.id, st)}
                              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white text-emerald-950 hover:bg-emerald-100 disabled:opacity-60 font-bold text-[11px] cursor-pointer"
                            >
                              {st}
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
