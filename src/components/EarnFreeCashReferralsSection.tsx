import React, { useState } from 'react';
import { Banknote, CheckCircle2, ExternalLink, Gift, Info } from 'lucide-react';

const PAWNS_REFERRAL_URL = 'https://pawns.app/?r=21026750';
const PAWNS_BANNER_IMAGE = 'https://cdn.pawns.app/images/b/160.jpg';

export const EarnFreeCashReferralsSection: React.FC = () => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <section
      id="earn-free-cash-referrals"
      aria-labelledby="earn-free-cash-referrals-heading"
      className="mt-10 rounded-3xl bg-white border-2 border-emerald-600/30 shadow-lg overflow-hidden text-slate-900"
    >
      {/* Green and White Header Banner */}
      <div className="bg-emerald-700 bg-gradient-to-r from-emerald-800 via-emerald-700 to-emerald-600 text-white px-6 py-6 md:px-10 md:py-7">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-100">
              <Gift className="w-4 h-4 text-white shrink-0" />
              <span>Trusted Partner Bonus</span>
            </div>
            <h2
              id="earn-free-cash-referrals-heading"
              className="text-2xl md:text-3xl font-extrabold tracking-tight text-white"
            >
              Earn Free Cash - My Referral Links
            </h2>
            <p className="text-xs md:text-sm text-emerald-50 leading-relaxed">
              Join verified global passive income and survey platforms recommended on Gideon Global Tasks.
            </p>
          </div>

          <div className="bg-white text-emerald-950 rounded-2xl px-4 py-3 shadow-sm border border-emerald-200 shrink-0">
            <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
              Referral Reward
            </div>
            <div className="font-mono text-lg font-extrabold tabular-nums text-emerald-950">
              $3 (~KSh 390)
            </div>
          </div>
        </div>
      </div>

      {/* White Body with Big Featured Referral Box */}
      <div className="p-6 md:p-10 bg-white">
        <div className="rounded-2xl border-2 border-emerald-600/35 bg-emerald-50/40 p-5 sm:p-7 md:p-8 shadow-sm">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-8 items-center">
            {/* Banner Image from https://cdn.pawns.app/images/b/160.jpg */}
            <div className="md:col-span-4 flex justify-center">
              <a
                href={PAWNS_REFERRAL_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open Pawns.app referral signup"
                className="block rounded-2xl bg-white border border-emerald-200 p-3 shadow-xs hover:border-emerald-500 transition-colors"
              >
                {!imgFailed ? (
                  <img
                    src={PAWNS_BANNER_IMAGE}
                    alt="Pawns.app — Earn $3 per referral, about KSh 390"
                    className="max-h-[340px] w-auto object-contain rounded-xl mx-auto"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                  />
                ) : (
                  <div className="w-40 h-56 rounded-xl bg-emerald-700 text-white flex flex-col items-center justify-center text-center p-4 space-y-2">
                    <Banknote className="w-8 h-8 text-white" />
                    <span className="font-extrabold text-base">Pawns.app</span>
                    <span className="text-xs text-emerald-100 font-mono">
                      Earn $3 (~KSh 390)
                    </span>
                  </div>
                )}
              </a>
            </div>

            {/* Big Box Content, Join Here Button, and Affiliate Note */}
            <div className="md:col-span-8 space-y-5">
              <div className="space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-700">
                  Featured Referral Partner · Pawns.app
                </div>
                <h3 className="text-xl sm:text-2xl md:text-3xl font-black text-emerald-950 tracking-tight leading-snug">
                  Pawns.app - Earn $3 per referral, about KSh 390
                </h3>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  Share unused internet bandwidth and complete quick surveys worldwide to earn real USD payouts straight to PayPal or gift cards.
                </p>
              </div>

              <ul className="space-y-2 text-xs sm:text-sm text-emerald-950">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Free to join on Android, iPhone, Windows, and Mac</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Earn $3 (about KSh 390) per active referral</span>
                </li>
              </ul>

              <div className="pt-1 space-y-3">
                <a
                  href={PAWNS_REFERRAL_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full sm:w-auto min-h-[54px] px-8 py-3.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-black text-base shadow-md inline-flex items-center justify-center gap-2.5 transition-colors"
                >
                  <span>Join Here</span>
                  <ExternalLink className="w-5 h-5 shrink-0" />
                </a>

                <div className="rounded-xl bg-white border border-emerald-200 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-emerald-950 font-semibold">
                  <Info className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <p>
                    Click Join Here, sign up, I earn a small commission at no extra cost to you.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
