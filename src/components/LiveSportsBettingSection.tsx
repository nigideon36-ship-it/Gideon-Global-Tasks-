import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Calendar,
  ExternalLink,
  RefreshCw,
  Search,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';

interface LiveFootballMatch {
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

interface PartnerSportsbook {
  name: string;
  url: string;
  highlight: string;
}

const PARTNER_SPORTSBOOKS: PartnerSportsbook[] = [
  {
    name: 'Betika Kenya',
    url: 'https://www.betika.com',
    highlight: 'Boosted Kenyan & European football odds',
  },
  {
    name: 'SportPesa',
    url: 'https://www.ke.sportpesa.com',
    highlight: 'Mega Jackpot & live Premier League markets',
  },
  {
    name: 'Odibets',
    url: 'https://odibets.com',
    highlight: 'Fast mobile-first markets & cashout',
  },
  {
    name: 'MozzartBet Kenya',
    url: 'https://www.mozzartbet.co.ke',
    highlight: 'Competitive multi-bet odds & specials',
  },
  {
    name: '22Bet Kenya',
    url: 'https://22bet.co.ke',
    highlight: 'Wide international match coverage',
  },
  {
    name: 'Betway Kenya',
    url: 'https://www.betway.co.ke',
    highlight: 'Live in-play match odds & stats',
  },
];

function formatKickoffLocal(iso: string): string {
  if (!iso) return 'Today';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Today';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const LiveSportsBettingSection: React.FC = () => {
  const [matches, setMatches] = useState<LiveFootballMatch[]>([]);
  const [matchDate, setMatchDate] = useState<string>('');
  const [updatedAt, setUpdatedAt] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [stateFilter, setStateFilter] = useState<'all' | 'live' | 'upcoming' | 'finished'>('all');
  const [teamQuery, setTeamQuery] = useState<string>('');
  const [showOddsSites, setShowOddsSites] = useState<boolean>(false);

  const fetchLiveScores = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const res = await fetch('/api/sports/live');
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Could not load live football matches.');
      }
      setMatches(Array.isArray(data.matches) ? data.matches : []);
      setMatchDate(String(data.matchDate || ''));
      setUpdatedAt(String(data.updatedAt || new Date().toISOString()));
      setFeedError(null);
    } catch (err: any) {
      setFeedError(err?.message || 'Unable to load live matches right now.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchLiveScores(false);
    const intervalId = window.setInterval(() => {
      void fetchLiveScores(false);
    }, 30_000);
    return () => window.clearInterval(intervalId);
  }, [fetchLiveScores]);

  const counts = useMemo(() => {
    return {
      all: matches.length,
      live: matches.filter((m) => m.state === 'live').length,
      upcoming: matches.filter((m) => m.state === 'upcoming').length,
      finished: matches.filter((m) => m.state === 'finished').length,
    };
  }, [matches]);

  const filteredMatches = useMemo(() => {
    const q = teamQuery.trim().toLowerCase();
    return matches.filter((m) => {
      if (stateFilter !== 'all' && m.state !== stateFilter) return false;
      if (q) {
        const hay = `${m.homeTeam.name} ${m.awayTeam.name} ${m.league}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [matches, stateFilter, teamQuery]);

  const lastUpdatedLabel = useMemo(() => {
    if (!updatedAt) return 'Updating...';
    const d = new Date(updatedAt);
    if (Number.isNaN(d.getTime())) return 'Live';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }, [updatedAt]);

  return (
    <section
      id="live-sports-betting"
      aria-labelledby="live-sports-betting-heading"
      className="mt-10 rounded-3xl bg-white border-2 border-emerald-600/30 shadow-lg overflow-hidden text-slate-900"
    >
      {/* Green and White Header Banner */}
      <div className="bg-emerald-700 bg-gradient-to-r from-emerald-800 via-emerald-700 to-emerald-600 text-white px-6 py-6 md:px-10 md:py-7">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-100">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-white animate-pulse" />
              <span>Auto-Updating Every 30 Seconds · Real Today&apos;s Fixtures</span>
            </div>
            <h2
              id="live-sports-betting-heading"
              className="text-2xl md:text-3xl font-extrabold tracking-tight text-white"
            >
              Live Sports &amp; Betting Updates
            </h2>
            <p className="text-xs md:text-sm text-emerald-50 leading-relaxed">
              Follow real-time football scores, today&apos;s kickoffs, and match odds across top global and European leagues, then compare odds on Kenya&apos;s leading sportsbooks.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="bg-white text-emerald-950 rounded-2xl px-4 py-2.5 shadow-sm border border-emerald-200">
              <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                Last Updated ({matchDate || 'Today'})
              </div>
              <div className="font-mono text-sm font-extrabold tabular-nums text-emerald-950">
                {lastUpdatedLabel}
              </div>
            </div>

            <button
              type="button"
              onClick={() => void fetchLiveScores(true)}
              disabled={refreshing}
              className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-white hover:bg-emerald-50 text-emerald-900 font-extrabold text-xs shadow-sm flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 text-emerald-700 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Updating...' : 'Refresh Scores'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* White Main Content */}
      <div className="p-6 md:p-10 bg-white space-y-6">
        {/* Controls Row: Filter Tabs & Team Search */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5 pb-4 border-b border-emerald-100">
          <div className="flex flex-wrap items-center gap-1.5 bg-emerald-50 p-1 rounded-xl border border-emerald-200">
            {(
              [
                { id: 'all', label: `Today's Matches (${counts.all})` },
                { id: 'live', label: `Live Now (${counts.live})` },
                { id: 'upcoming', label: `Upcoming (${counts.upcoming})` },
                { id: 'finished', label: `Finished (${counts.finished})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStateFilter(tab.id)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  stateFilter === tab.id
                    ? 'bg-emerald-700 text-white shadow-xs'
                    : 'text-emerald-900 hover:bg-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-emerald-700 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={teamQuery}
              onChange={(e) => setTeamQuery(e.target.value)}
              placeholder="Search team or league..."
              aria-label="Search team or league"
              className="w-full min-h-[42px] pl-10 pr-3.5 py-2 rounded-xl border border-emerald-200 bg-white text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
            />
          </div>
        </div>

        {/* Live & Today's Matches Grid */}
        {loading ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-8 text-center text-sm font-semibold text-emerald-900">
            Loading today&apos;s live football scores and fixtures...
          </div>
        ) : feedError && matches.length === 0 ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-6 text-center space-y-3">
            <p className="text-sm font-bold text-slate-900">{feedError}</p>
            <button
              type="button"
              onClick={() => void fetchLiveScores(true)}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer"
            >
              Try Again
            </button>
          </div>
        ) : filteredMatches.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-emerald-300 bg-emerald-50/30 p-8 text-center space-y-2">
            <Calendar className="w-6 h-6 text-emerald-700 mx-auto" />
            <p className="text-sm font-bold text-slate-900">
              No matches in this filter right now.
            </p>
            <p className="text-xs text-slate-600">
              Switch to &ldquo;Today&apos;s Matches&rdquo; or clear your search filter to see all fixtures.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredMatches.slice(0, 12).map((match) => {
              const isLive = match.state === 'live';
              const isFinished = match.state === 'finished';
              return (
                <div
                  key={match.id}
                  className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                    isLive
                      ? 'border-emerald-600 bg-emerald-50/70 shadow-sm'
                      : 'border-emerald-200 bg-white hover:border-emerald-400'
                  }`}
                >
                  {/* Top Meta Row (No Pill Clutter) */}
                  <div className="flex items-center justify-between gap-2 text-[11px] font-bold pb-2 border-b border-emerald-100">
                    <span className="text-emerald-800 truncate">{match.league}</span>
                    <span
                      className={`inline-flex items-center gap-1.5 font-mono shrink-0 ${
                        isLive
                          ? 'text-red-600 font-extrabold'
                          : isFinished
                          ? 'text-slate-600'
                          : 'text-emerald-700'
                      }`}
                    >
                      {isLive && (
                        <span className="inline-block w-2 h-2 rounded-full bg-red-600 animate-pulse" />
                      )}
                      {isLive
                        ? `LIVE ${match.clock || match.statusDetail}`
                        : isFinished
                        ? match.statusDetail || 'FT'
                        : formatKickoffLocal(match.kickoffIso)}
                    </span>
                  </div>

                  {/* Teams & Live Scoreboard */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {match.homeTeam.logo ? (
                          <img
                            src={match.homeTeam.logo}
                            alt=""
                            className="w-5 h-5 object-contain shrink-0"
                            loading="lazy"
                          />
                        ) : (
                          <Activity className="w-4 h-4 text-emerald-700 shrink-0" />
                        )}
                        <span className="font-bold text-sm text-slate-950 truncate">
                          {match.homeTeam.name}
                        </span>
                      </div>
                      <span className="font-mono font-black text-base tabular-nums text-emerald-950 shrink-0">
                        {match.state === 'upcoming' ? '–' : match.homeTeam.score}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {match.awayTeam.logo ? (
                          <img
                            src={match.awayTeam.logo}
                            alt=""
                            className="w-5 h-5 object-contain shrink-0"
                            loading="lazy"
                          />
                        ) : (
                          <Activity className="w-4 h-4 text-emerald-700 shrink-0" />
                        )}
                        <span className="font-bold text-sm text-slate-950 truncate">
                          {match.awayTeam.name}
                        </span>
                      </div>
                      <span className="font-mono font-black text-base tabular-nums text-emerald-950 shrink-0">
                        {match.state === 'upcoming' ? '–' : match.awayTeam.score}
                      </span>
                    </div>
                  </div>

                  {/* Match Market Decimal Odds Row (1 / X / 2) */}
                  <div className="pt-2 border-t border-emerald-100 flex items-center justify-between text-[11px] text-slate-600">
                    {match.decimalOdds ? (
                      <>
                        <span className="font-semibold text-emerald-900">Market Odds (1X2):</span>
                        <span className="font-mono font-bold tabular-nums text-slate-900">
                          1: {match.decimalOdds.home} · X: {match.decimalOdds.draw} · 2:{' '}
                          {match.decimalOdds.away}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="truncate">{match.venue || 'Official Fixture'}</span>
                        <span className="font-mono font-semibold text-emerald-800 shrink-0">
                          {match.statusDetail}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Best Odds CTA Button */}
        <div className="pt-2 space-y-4">
          <button
            type="button"
            onClick={() => setShowOddsSites((prev) => !prev)}
            className="w-full min-h-[54px] px-6 py-3.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-sm md:text-base shadow-md flex items-center justify-center gap-2.5 transition-colors cursor-pointer text-center"
          >
            <TrendingUp className="w-5 h-5 shrink-0" />
            <span>See Best Odds on Betika / SportPesa and more other sites</span>
          </button>

          {showOddsSites && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 md:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-emerald-950">
                  Compare Live Football Odds on Official Sportsbooks
                </h3>
                <span className="text-[11px] font-semibold text-emerald-800">
                  Opens external partner site
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {PARTNER_SPORTSBOOKS.map((site) => (
                  <a
                    key={site.name}
                    href={site.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-xl bg-white border border-emerald-200 hover:border-emerald-600 p-3.5 flex items-center justify-between gap-3 transition-colors group"
                  >
                    <div className="min-w-0">
                      <div className="font-extrabold text-sm text-emerald-950 group-hover:text-emerald-700 truncate">
                        {site.name}
                      </div>
                      <div className="text-[11px] text-slate-600 truncate">
                        {site.highlight}
                      </div>
                    </div>
                    <ExternalLink className="w-4 h-4 text-emerald-700 shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Exact Responsible Betting Disclaimer */}
        <div className="rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3.5 flex items-center justify-center gap-2.5 text-center">
          <ShieldAlert className="w-4 h-4 text-emerald-800 shrink-0" />
          <p className="text-xs md:text-sm font-extrabold text-emerald-950">
            18+ Only. Bet Responsibly. Gideon Global Tasks does not handle betting money.
          </p>
        </div>
      </div>
    </section>
  );
};
