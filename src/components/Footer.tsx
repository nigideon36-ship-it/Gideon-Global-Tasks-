import React from 'react';
import { useTasks } from '../context/TaskContext';
import { useAuth } from '../context/AuthContext';
import { useRegion } from '../context/RegionContext';
import { formatCurrencyFromKes, formatCurrencyFromUsd, REFERRAL_BONUS_KES, WITHDRAWAL_THRESHOLD_USD } from '../lib/eastAfrica';
import { Globe, ShieldCheck, Mail, BookOpen, HelpCircle, CheckCircle2, ArrowRight, FileText, Cookie } from 'lucide-react';

export const Footer: React.FC = () => {
  const { setActiveTab, setWalletOpen, setPublisherModalOpen, openPrivacyTerms } = useTasks();
  const { isOwner } = useAuth();
  const { selectedCountry } = useRegion();

  return (
    <footer className="mt-20 border-t border-blue-400/40 bg-blue-900 text-blue-100 py-12 text-xs">
      <div className="max-w-7xl mx-auto px-6">
        {/* Main 4-Column Layout */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 pb-10 border-b border-blue-700/70">
          {/* Column 1: Brand & Operational Mission */}
          <div className="space-y-3">
            <div className="flex items-center gap-2 font-bold text-white text-sm">
              <img
                src="/images/gideon-logo.svg"
                alt="Gideon Global Tasks official verified emblem and platform logo"
                className="w-6 h-6 rounded-md shadow-2xs"
                width="24"
                height="24"
              />
              <span>Gideon Global Tasks</span>
            </div>
            <p className="text-blue-100/90 text-xs leading-relaxed">
              East Africa exclusive crowdsourcing and artificial intelligence data annotation platform across Kenya, Uganda, Tanzania, Rwanda, Burundi, South Sudan, Ethiopia, and Somalia.
            </p>
            <div className="space-y-1.5 pt-1 text-[11px] text-blue-100">
              <div className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                <a
                  href="/contact"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('contact');
                  }}
                  className="hover:text-white font-semibold underline"
                >
                  Official Support Desk (/contact)
                </a>
              </div>
              <div className="text-blue-100 leading-relaxed">
                <span>Need instant help? </span>
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('gideon:open-ai-chat'))}
                  className="font-bold text-white hover:underline cursor-pointer"
                >
                  Ask 24/7 AI Support
                </button>
                <span aria-hidden="true"> · </span>
                <a
                  href="/contact"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('contact');
                  }}
                  className="font-bold text-emerald-300 hover:underline"
                >
                  Submit Support Ticket
                </a>
              </div>
              <div className="flex items-center gap-2 text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                <span>PayPal Payouts Active · Fast East Africa Access</span>
              </div>
            </div>

            {/* Social Trust Links */}
            <div className="pt-2 flex items-center gap-3 text-blue-200">
              <a
                href="https://twitter.com/gideonglobal"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="X / Twitter"
                className="hover:text-white transition-colors"
                title="Follow Gideon Global on X"
              >
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                </svg>
              </a>
              <a
                href="https://linkedin.com/company/gideon-global-tasks"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="LinkedIn"
                className="hover:text-white transition-colors"
                title="LinkedIn Enterprise Profile"
              >
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                  <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 8.76a1.49 1.49 0 1 0-.01-2.98 1.49 1.49 0 0 0 .01 2.98M5.07 18.5h2.79v-8.37H5.07v8.37z"/>
                </svg>
              </a>
            </div>
          </div>

          {/* Column 2: Platform Workspaces & Passes */}
          <div className="space-y-3">
            <h4 className="font-bold text-white text-xs uppercase tracking-wider">
              Platform & Workspaces
            </h4>
            <ul className="space-y-2 text-blue-100">
              <li>
                <a
                  href="/"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('tasks');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Tasks Marketplace
                </a>
              </li>
              <li>
                <a
                  href="/dashboard"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('dashboard');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Customer Dashboard
                </a>
              </li>
              <li>
                <a
                  href="/investments"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('investments');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Investments ({formatCurrencyFromKes(50, selectedCountry)}+ PayPal Deposit)
                </a>
              </li>
              <li>
                <a
                  href="/auctions"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('auctions');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Product Auctions
                </a>
              </li>
              <li>
                <a
                  href="/brand-campaigns"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('brand-campaigns');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Global Brand Sponsors (15% PayPal Fee)
                </a>
              </li>
              <li>
                <a
                  href="/#advertise-sponsors"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('tasks');
                    window.setTimeout(() => {
                      document
                        .getElementById('advertise-sponsors')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 120);
                  }}
                  className="hover:text-white text-emerald-300 font-semibold transition-colors"
                >
                  Advertise With Me / Sponsors Apply Here
                </a>
              </li>
              <li>
                <a
                  href="/#live-sports-betting"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('tasks');
                    window.setTimeout(() => {
                      document
                        .getElementById('live-sports-betting')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 120);
                  }}
                  className="hover:text-white text-emerald-300 font-semibold transition-colors"
                >
                  Live Sports &amp; Betting Updates
                </a>
              </li>
              <li>
                <a
                  href="/#earn-free-cash-referrals"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('tasks');
                    window.setTimeout(() => {
                      document
                        .getElementById('earn-free-cash-referrals')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }, 120);
                  }}
                  className="hover:text-white text-emerald-300 font-semibold transition-colors"
                >
                  Earn Free Cash - My Referral Links
                </a>
              </li>
              <li>
                <a
                  href="/chat"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('chat');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Creator Chat &amp; Jobs Group (/chat)
                </a>
              </li>
              <li>
                <a
                  href="/testimonials"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('testimonials');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Customer Testimonials &amp; Reviews
                </a>
              </li>
              <li>
                <a
                  href="/referrals"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('referrals');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Referral Partner Program ({REFERRAL_BONUS_KES} KSh Bonus)
                </a>
              </li>
              <li>
                <a
                  href="/task-history"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('task-history');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Task History Ledger
                </a>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setWalletOpen(true)}
                  className="hover:text-white transition-colors cursor-pointer text-left"
                >
                  Wallet & Cash Out ({formatCurrencyFromUsd(WITHDRAWAL_THRESHOLD_USD, selectedCountry)} Min)
                </button>
              </li>
              {isOwner && (
                <li>
                  <a
                    href="/employer"
                    onClick={(e) => {
                      e.preventDefault();
                      setActiveTab('employer');
                    }}
                    className="hover:text-white transition-colors"
                  >
                    Owner &amp; Requester Portal
                  </a>
                </li>
              )}
            </ul>
          </div>

          {/* Column 3: Knowledge Base & Editorial Guides */}
          <div className="space-y-3">
            <h4 className="font-bold text-white text-xs uppercase tracking-wider">
              Guides & Education
            </h4>
            <ul className="space-y-2 text-blue-100">
              <li>
                <a
                  href="/guides"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('guides');
                  }}
                  className="hover:text-white transition-colors flex items-center gap-1.5"
                >
                  <BookOpen className="w-3 h-3 text-sky-300" />
                  <span>Contributor Training Guides</span>
                </a>
              </li>
              <li>
                <a
                  href="/guides?guide=ai-data-annotation-manual"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('guides');
                    window.history.replaceState({ tab: 'guides' }, '', '/guides?guide=ai-data-annotation-manual');
                    window.dispatchEvent(new CustomEvent('gideon:select-guide', { detail: 'ai-data-annotation-manual' }));
                  }}
                  className="hover:text-white transition-colors"
                >
                  Labeling Street Scenes Guide
                </a>
              </li>
              <li>
                <a
                  href="/guides?guide=consumer-surveys-guide"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('guides');
                    window.history.replaceState({ tab: 'guides' }, '', '/guides?guide=consumer-surveys-guide');
                    window.dispatchEvent(new CustomEvent('gideon:select-guide', { detail: 'consumer-surveys-guide' }));
                  }}
                  className="hover:text-white transition-colors"
                >
                  Passing East African Surveys
                </a>
              </li>
              <li>
                <a
                  href="/guides?guide=local-auctions-handbook"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('guides');
                    window.history.replaceState({ tab: 'guides' }, '', '/guides?guide=local-auctions-handbook');
                    window.dispatchEvent(new CustomEvent('gideon:select-guide', { detail: 'local-auctions-handbook' }));
                  }}
                  className="hover:text-white transition-colors"
                >
                  Product Auctions Safety Guide
                </a>
              </li>
              <li>
                <a
                  href="/faq"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('faq');
                  }}
                  className="hover:text-white transition-colors flex items-center gap-1.5"
                >
                  <HelpCircle className="w-3 h-3 text-sky-300" />
                  <span>Platform FAQ &amp; Answers</span>
                </a>
              </li>
            </ul>
          </div>

          {/* Column 4: Mandatory Compliance & Corporate Governance */}
          <div className="space-y-3">
            <h4 className="font-bold text-white text-xs uppercase tracking-wider">
              Company & Compliance
            </h4>
            <ul className="space-y-2 text-blue-100">
              <li>
                <a
                  href="/about"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('about');
                  }}
                  className="hover:text-white font-medium transition-colors"
                >
                  About Us & Governance
                </a>
              </li>
              <li>
                <a
                  href="/contact"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('contact');
                  }}
                  className="hover:text-white font-medium transition-colors"
                >
                  Contact Support Desk
                </a>
              </li>
              <li>
                <a
                  href="/privacy"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('privacy');
                  }}
                  className="hover:text-white font-medium transition-colors"
                >
                  Privacy Policy (AdSense & GDPR)
                </a>
              </li>
              <li>
                <a
                  href="/terms"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('terms');
                  }}
                  className="hover:text-white font-medium transition-colors"
                >
                  Terms of Service & Rules
                </a>
              </li>
              <li>
                <a
                  href="/disclaimer"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('disclaimer');
                  }}
                  className="hover:text-white font-medium transition-colors"
                >
                  Earnings & Legal Disclaimer
                </a>
              </li>
              <li>
                <a
                  href="/sitemap"
                  onClick={(e) => {
                    e.preventDefault();
                    setActiveTab('sitemap');
                  }}
                  className="hover:text-white font-medium transition-colors flex items-center gap-1"
                >
                  <FileText className="w-3 h-3" />
                  <span>HTML Sitemap Directory</span>
                </a>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      localStorage.removeItem('gideon_cookie_consent');
                      window.location.reload();
                    } catch {}
                  }}
                  className="text-blue-200 hover:text-white transition-colors flex items-center gap-1 text-[11px] cursor-pointer"
                >
                  <Cookie className="w-3 h-3" />
                  <span>Reset Cookie Preferences</span>
                </button>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar: Copyright & Verified Files */}
        <div className="pt-6 flex flex-col md:flex-row items-center justify-between gap-4 text-[11px] text-blue-200">
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
            <span>© {new Date().getFullYear()} Gideon Global Tasks (East Africa). All rights reserved.</span>
            <span aria-hidden="true" className="text-blue-400">·</span>
            <a href="/google2d71976008fafb8e.html" target="_blank" className="hover:text-white underline">Search Console Verification</a>
            <span aria-hidden="true" className="text-blue-400">·</span>
            <a href="/ads.txt" target="_blank" className="hover:text-white underline">ads.txt</a>
            <span aria-hidden="true" className="text-blue-400">·</span>
            <a href="/sitemap.xml" target="_blank" className="hover:text-white underline">sitemap.xml</a>
            <span aria-hidden="true" className="text-blue-400">·</span>
            <a href="/robots.txt" target="_blank" className="hover:text-white underline">robots.txt</a>
          </div>

          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5 text-white font-medium">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
              <span>256-Bit TLS Security</span>
            </span>
            <span aria-hidden="true" className="text-blue-400">·</span>
            <span className="text-blue-200 font-mono">Domain: gideon-global-tasks.ai.studio</span>
          </div>
        </div>
      </div>
    </footer>
  );
};
