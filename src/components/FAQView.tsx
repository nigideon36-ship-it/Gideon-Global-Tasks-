import React, { useMemo, useState } from 'react';
import { useTasks } from '../context/TaskContext';
import { useRegion } from '../context/RegionContext';
import {
  formatCurrencyFromKes,
  formatCurrencyFromUsd,
  REFERRAL_BONUS_KES,
  WITHDRAWAL_THRESHOLD_KES,
  WITHDRAWAL_THRESHOLD_USD,
} from '../lib/eastAfrica';
import { HelpCircle, ChevronDown, ChevronUp, Sparkles, ArrowRight, ShieldCheck, Mail } from 'lucide-react';

interface FAQItem {
  question: string;
  category: 'general' | 'payouts' | 'daily' | 'quality';
  answer: string;
}

export const FAQView: React.FC = () => {
  const { setActiveTab } = useTasks();
  const { selectedCountry } = useRegion();
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const [filter, setFilter] = useState<'all' | 'general' | 'payouts' | 'daily' | 'quality'>('all');

  const faqs = useMemo<FAQItem[]>(() => {
    const threshold = formatCurrencyFromUsd(WITHDRAWAL_THRESHOLD_USD, selectedCountry);
    const streakBonus = formatCurrencyFromUsd(5, selectedCountry);

    return [
      {
        category: 'general',
        question: 'What is Gideon Global Tasks and who can use the platform?',
        answer: `Gideon Global Tasks is an East Africa & global digital work platform built for residents in Kenya, Uganda, Tanzania, Rwanda, Burundi, South Sudan, Ethiopia, and Somalia—plus global brand sponsors worldwide. Members earn through consumer surveys, image labeling, document verification, Global Brand Sponsors collaborations, and live Product Auctions.`
      },
      {
        category: 'daily',
        question: 'Are all tasks free and available 24/7 without a daily limit?',
        answer: `Yes! All marketplace tasks are 100% free and unlocked 24/7 with zero Worker Pass required and no single daily drop cap. Complete as many open tasks as you qualify for—rewards depend on the specific task type and the budget set by the sponsoring merchant.`
      },
      {
        category: 'payouts',
        question: `How does the ${threshold} PayPal cash-out threshold work?`,
        answer: `Withdrawals start at ${threshold} (${WITHDRAWAL_THRESHOLD_KES} Kenyan Shillings converted accurately across East Africa currencies) and are paid exclusively via PayPal. Once your approved balance reaches ${threshold} and your PayPal email is verified in My Account, you can request a PayPal withdrawal immediately with zero ID KYC waiting period.`
      },
      {
        category: 'payouts',
        question: 'Which payment gateway is supported for deposits and withdrawals?',
        answer: 'PayPal is the sole supported payment gateway platform-wide for contributor withdrawals, KES 50+ investment pool deposits, and the 15% global brand sponsorship commission paid via our secure PayPal payment button. No M-PESA, Paystack, IntaSend, bank transfers, or crypto rails are used.'
      },
      {
        category: 'daily',
        question: 'How does the Daily Contributor Streak bonus work?',
        answer: `Completing verified tasks on consecutive days builds your streak counter. Reaching Day 7 awards a ${streakBonus} milestone bonus to your wallet alongside a +20% earnings multiplier. Days 1 through 6 carry a +10% streak boost.`
      },
      {
        category: 'general',
        question: 'How do local Product Auctions and Global Brand Sponsors work?',
        answer: `In Product Auctions, verified sellers upload item photos and buyers place live bids or click Buy Now directly without any mandatory upfront deposit. In Global Brand Sponsors, brands anywhere in the world post creator campaigns and pay a 15% platform fee via the official PayPal payment button when approving creator payment.`
      },
      {
        category: 'general',
        question: `How does the Fixed ${formatCurrencyFromKes(REFERRAL_BONUS_KES, selectedCountry)} Referral Program work?`,
        answer: `Every account receives a personal invite link. When someone registers using your referral link and verifies their account, you receive a fixed ${formatCurrencyFromKes(REFERRAL_BONUS_KES, selectedCountry)} (${REFERRAL_BONUS_KES} Shillings equivalent) bonus tracked transparently in your contributor wallet.`
      },
      {
        category: 'quality',
        question: 'How are task submissions, auctions, and brand applications checked?',
        answer: 'Task submissions go through reading-speed audits, attention checks, and moderator review. Live auction listings and creator campaign applications are tied to verified member UIDs and moderated directly by the Platform Owner to keep the marketplace clean and authentic.'
      },
      {
        category: 'quality',
        question: 'How are advertising privacy and editorial standards handled?',
        answer: 'Our platform follows Google Publisher Policies, GDPR, and CCPA guidelines. We never sell personal data, clearly separate editorial handbooks from paid ads (Google AdSense and Monetag), and maintain direct human support through our Support Desk ticket queue and 24/7 Live AI Helpdesk.'
      }
    ];
  }, [selectedCountry]);

  const filteredFaqs = faqs.filter((f) => filter === 'all' || f.category === filter);

  const toggle = (idx: number) => {
    setOpenIndex((curr) => (curr === idx ? null : idx));
  };

  return (
    <div className="space-y-10 animate-in fade-in duration-200">
      {/* Header */}
      <div className="text-center max-w-2xl mx-auto space-y-3">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-brand-600 bg-brand-50 border border-brand-100 px-3 py-1 rounded-full">
          <HelpCircle className="w-3.5 h-3.5" />
          <span>Frequently Asked Questions</span>
        </div>
        <h1 className="text-3xl md:text-4xl font-bold text-slate-900 tracking-tight">
          Everything You Need to Know
        </h1>
        <p className="text-xs md:text-sm text-slate-500 leading-relaxed">
          Detailed explanations of our free 24/7 tasks, merchant-set rewards, PayPal-only withdrawals from {WITHDRAWAL_THRESHOLD_KES} shillings, live product auctions, and global brand sponsorships.
        </p>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-medium">
        <button
          onClick={() => setFilter('all')}
          className={`px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
            filter === 'all' ? 'bg-slate-900 text-white font-semibold' : 'bg-slate-100 text-slate-600 hover:text-slate-900'
          }`}
        >
          All Questions ({faqs.length})
        </button>
        <button
          onClick={() => setFilter('general')}
          className={`px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
            filter === 'general' ? 'bg-slate-900 text-white font-semibold' : 'bg-slate-100 text-slate-600 hover:text-slate-900'
          }`}
        >
          Platform Overview
        </button>
        <button
          onClick={() => setFilter('daily')}
          className={`px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
            filter === 'daily' ? 'bg-slate-900 text-white font-semibold' : 'bg-slate-100 text-slate-600 hover:text-slate-900'
          }`}
        >
          Free 24/7 Tasks &amp; Streaks
        </button>
        <button
          onClick={() => setFilter('payouts')}
          className={`px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
            filter === 'payouts' ? 'bg-slate-900 text-white font-semibold' : 'bg-slate-100 text-slate-600 hover:text-slate-900'
          }`}
        >
          PayPal Payouts ({formatCurrencyFromUsd(WITHDRAWAL_THRESHOLD_USD, selectedCountry)}+)
        </button>
        <button
          onClick={() => setFilter('quality')}
          className={`px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
            filter === 'quality' ? 'bg-slate-900 text-white font-semibold' : 'bg-slate-100 text-slate-600 hover:text-slate-900'
          }`}
        >
          Quality &amp; Compliance
        </button>
      </div>

      {/* FAQ Accordion List */}
      <div className="max-w-3xl mx-auto space-y-3">
        {filteredFaqs.map((faq, idx) => {
          const isOpen = openIndex === idx;
          return (
            <div
              key={idx}
              className={`rounded-2xl border transition-all overflow-hidden ${
                isOpen ? 'bg-white border-brand-300 shadow-sm' : 'bg-slate-50/70 border-slate-200 hover:border-slate-300'
              }`}
            >
              <button
                type="button"
                onClick={() => toggle(idx)}
                className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 cursor-pointer"
              >
                <span className="font-bold text-xs md:text-sm text-slate-900">
                  {faq.question}
                </span>
                <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-colors ${isOpen ? 'bg-brand-50 text-brand-600' : 'text-slate-400'}`}>
                  {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </div>
              </button>

              {isOpen && (
                <div className="px-6 pb-5 pt-1 text-xs md:text-sm text-slate-600 leading-relaxed border-t border-slate-100 animate-in fade-in">
                  <p>{faq.answer}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Help Banner */}
      <div className="max-w-3xl mx-auto p-6 bg-slate-100 rounded-3xl border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
        <div className="space-y-1 text-center sm:text-left">
          <span className="font-bold text-slate-900 text-sm">Have a Question Not Answered Here?</span>
          <p className="text-slate-500 text-[11px]">
            Our Support Desk and 24/7 AI Helpdesk are available anytime. Submit an inquiry below.
          </p>
        </div>
        <button
          onClick={() => setActiveTab('contact')}
          className="px-4 py-2 bg-slate-900 text-white rounded-xl font-semibold hover:bg-slate-800 transition-colors shrink-0 cursor-pointer shadow-sm"
        >
          Open Support Ticket
        </button>
      </div>
    </div>
  );
};
