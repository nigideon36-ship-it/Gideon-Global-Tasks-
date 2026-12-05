import React from 'react';
import { useTasks } from '../context/TaskContext';
import { useRegion } from '../context/RegionContext';
import {
  formatCurrencyFromKes,
  formatCurrencyFromUsd,
  REFERRAL_BONUS_KES,
  WITHDRAWAL_THRESHOLD_USD,
} from '../lib/eastAfrica';
import { ShieldCheck, Users, Award, CheckCircle2, ArrowRight, Mail, Lock } from 'lucide-react';

export const AboutUsView: React.FC = () => {
  const { setActiveTab } = useTasks();
  const { selectedCountry } = useRegion();

  return (
    <div className="space-y-12 animate-in fade-in duration-200">
      {/* Editorial Hero Header */}
      <div className="bg-slate-900 text-white rounded-3xl p-8 md:p-12 shadow-lg border border-slate-800">
        <div className="max-w-3xl space-y-4">
          <div className="text-xs font-medium text-emerald-400">
            About Gideon Global Tasks · Founded in Kenya for East Africa
          </div>
          <h1 className="text-3xl md:text-5xl font-bold tracking-tight text-white leading-tight text-balance">
            Built for Practical Digital Work, Brand Sponsorships &amp; Local Auctions in East Africa.
          </h1>
          <p className="text-slate-300 text-sm md:text-base leading-relaxed">
            Gideon Global Tasks was built to provide reliable digital work, global brand sponsorships, and peer commerce across Kenya, Uganda, Tanzania, Rwanda, Burundi, South Sudan, Ethiopia, and Somalia—with 100% free contributor access, PayPal-only cash-outs from {formatCurrencyFromUsd(WITHDRAWAL_THRESHOLD_USD, selectedCountry)}, and direct live product auctions.
          </p>
          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('guides')}
              className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-bold rounded-xl text-xs transition-colors shadow-sm cursor-pointer inline-flex items-center gap-2"
            >
              <span>Read Our Contributor Handbooks</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('contact')}
              className="px-5 py-2.5 bg-white/10 hover:bg-white/15 text-white font-semibold rounded-xl text-xs transition-colors border border-white/20 cursor-pointer inline-flex items-center gap-2"
            >
              <Mail className="w-4 h-4" />
              <span>Contact Support Desk</span>
            </button>
          </div>
        </div>
      </div>

      {/* The Story & Practical Pillars */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
        <div className="space-y-4">
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
            Focused Across Eight East African Nations on One Trusted PayPal Rail
          </h2>
          <p className="text-xs md:text-sm text-slate-600 leading-relaxed">
            Every vetted task in our marketplace is unlocked 24/7 with rewards determined by the sponsoring merchant and task scope—100% free for every contributor with zero Worker Passes and no daily drop limits.
          </p>
          <p className="text-xs md:text-sm text-slate-600 leading-relaxed">
            Whether you are verifying a receipt, completing a research survey, listing a real product in our live Community Auctions, or applying to Global Brand Sponsors campaigns, all contributor cash-outs settle exclusively via <strong>PayPal</strong> starting from <strong>{formatCurrencyFromUsd(WITHDRAWAL_THRESHOLD_USD, selectedCountry)}</strong>.
          </p>
          <div className="grid grid-cols-2 gap-4 pt-2">
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl">
              <span className="text-2xl font-bold text-brand-600 font-mono tabular-nums">8 Nations</span>
              <p className="text-xs font-semibold text-slate-900 mt-1">Regional Access</p>
              <p className="text-[11px] text-slate-500">KE, UG, TZ, RW, BI, SS, ET &amp; SO.</p>
            </div>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl">
              <span className="text-2xl font-bold text-emerald-600 font-mono tabular-nums">
                {formatCurrencyFromUsd(WITHDRAWAL_THRESHOLD_USD, selectedCountry)}
              </span>
              <p className="text-xs font-semibold text-slate-900 mt-1">PayPal Cash-Out Floor</p>
              <p className="text-[11px] text-slate-500">PayPal-only · Fast direct payouts.</p>
            </div>
          </div>
        </div>

        {/* Values Bento */}
        <div className="space-y-4">
          <div className="p-5 bg-white rounded-2xl border border-slate-200 shadow-xs space-y-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center font-bold">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-slate-900 text-sm">Separated Wallets &amp; Honest Expectations</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Your earned task wallet is never auto-debited for Investment Pools. Micro-tasks provide supplemental side income—rewards depend on each task scope and merchant budget.
            </p>
          </div>

          <div className="p-5 bg-white rounded-2xl border border-slate-200 shadow-xs space-y-2">
            <div className="w-8 h-8 rounded-lg bg-brand-50 text-brand-700 flex items-center justify-center font-bold">
              <Award className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-slate-900 text-sm">Global Brand Sponsors &amp; Live Auctions</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Brands worldwide post paid creator sponsorship campaigns directly, while local sellers and buyers trade physical items in live Product Auctions with zero deposit lockups.
            </p>
          </div>

          <div className="p-5 bg-white rounded-2xl border border-slate-200 shadow-xs space-y-2">
            <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-700 flex items-center justify-center font-bold">
              <Users className="w-4 h-4" />
            </div>
            <h3 className="font-bold text-slate-900 text-sm">Fixed {formatCurrencyFromKes(REFERRAL_BONUS_KES, selectedCountry)} Referral Bonus</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Members earn a transparent fixed {formatCurrencyFromKes(REFERRAL_BONUS_KES, selectedCountry)} ({REFERRAL_BONUS_KES} Shillings equivalent) bonus tracked directly in their contributor ledger for every verified user joining via their invite link.
            </p>
          </div>
        </div>
      </div>

      {/* Editorial Standards & Operations */}
      <div className="p-8 bg-white rounded-3xl border border-slate-200 shadow-xs space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-emerald-700">
              Platform Governance &amp; Editorial Accountability
            </div>
            <h2 className="text-xl font-bold text-slate-900">Operated by Gideon Global Tasks (Kenya &amp; East Africa)</h2>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('contact')}
            className="text-xs font-semibold text-brand-600 hover:text-brand-700 underline cursor-pointer self-start md:self-auto"
          >
            Open Support Desk →
          </button>
        </div>
        <p className="text-xs md:text-sm text-slate-600 leading-relaxed max-w-3xl">
          Gideon Global Tasks is independently built and operated from Kenya. Support tickets, PayPal withdrawal verifications, auction moderation, and editorial guides are reviewed directly in-house so contributors can reach our support team anytime through the Support Desk or 24/7 Live AI Helpdesk.
        </p>

        {/* Publisher & Editorial Standards */}
        <div className="pt-4 border-t border-slate-100 space-y-3">
          <p className="text-xs font-semibold text-slate-800">
            Editorial Standards, Privacy &amp; Reference Policies:
          </p>
          <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
            Our educational handbooks are drafted and periodically updated from real quality audits and support feedback—not spun from external blogs. Advertising networks (Google AdSense and Monetag) operate strictly under clear disclosures and never influence task approvals, auction winners, or brand campaign selections.
          </p>
          <div className="flex flex-wrap items-center gap-4 text-xs pt-1">
            <a
              href="https://support.google.com/adsense/answer/48182"
              target="_blank"
              rel="noopener noreferrer"
              className="text-brand-600 hover:text-brand-700 underline font-medium"
            >
              Google AdSense Program Policies ↗
            </a>
            <span className="text-slate-300">·</span>
            <a
              href="https://www.w3.org/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-brand-600 hover:text-brand-700 underline font-medium"
            >
              W3C Accessibility Standards ↗
            </a>
            <span className="text-slate-300">·</span>
            <a
              href="https://gdpr.eu/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-brand-600 hover:text-brand-700 underline font-medium"
            >
              EU Data Protection Reference ↗
            </a>
          </div>
        </div>
      </div>

      {/* Operational & Data Safety */}
      <div className="p-8 bg-slate-100/80 rounded-3xl border border-slate-200 space-y-6">
        <div className="max-w-2xl space-y-1">
          <h2 className="text-xl font-bold text-slate-900">Platform Moderation &amp; Data Protection</h2>
          <p className="text-xs text-slate-600">
            Clear rules protect contributors, marketplace buyers, and advertising partners alike.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs text-slate-600">
          <div className="space-y-1.5">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Human-Only Submissions</span>
            </h3>
            <p className="text-slate-600 text-[11px] leading-relaxed">
              Timing checks, attention traps, and duplicate detection prevent automated scripts from flooding surveys or annotation queues.
            </p>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>PII Minimization</span>
            </h3>
            <p className="text-slate-600 text-[11px] leading-relaxed">
              Survey replies and task work product stay separated from personal payout numbers and login credentials, and public leaderboards never expose private emails or phone numbers.
            </p>
          </div>

          <div className="space-y-1.5">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>100% Free Task Access</span>
            </h3>
            <p className="text-slate-600 text-[11px] leading-relaxed">
              Every member accesses all vetted marketplace tasks free 24/7 with zero Worker Pass required—and locked PayPal payout emails keep every cash-out protected.
            </p>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2 text-slate-600">
            <Lock className="w-4 h-4 text-slate-400" />
            <span>Private Operator Support Desk: <strong className="text-slate-900">24/7 Verified Ticket Queue</strong></span>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('contact')}
            className="text-brand-600 hover:text-brand-700 font-semibold cursor-pointer underline text-xs"
          >
            Contact Support &amp; Corrections Desk →
          </button>
        </div>
      </div>
    </div>
  );
};
