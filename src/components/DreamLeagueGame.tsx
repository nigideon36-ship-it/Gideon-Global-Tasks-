import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  Play,
  RotateCcw,
  Trophy,
  Coins,
  Shield,
  Zap,
  Volume2,
  VolumeX,
  Star,
  MapPin,
  Users,
  Timer,
  Flame,
  ArrowLeft,
  UserPlus,
  CheckCircle2,
  Clock,
  XCircle,
  Send,
  Lock,
} from 'lucide-react';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import {
  auth,
  db,
  OperationType,
  handleFirestoreError,
  isPermissionError,
} from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useTasks } from '../context/TaskContext';
import { useRegion } from '../context/RegionContext';
import { formatCurrencyFromUsd } from '../lib/eastAfrica';

export type PlayerRole = 'GK' | 'Defender' | 'Midfielder' | 'Striker';

export interface ShabanaPlayer {
  id: string;
  name: string;
  number: number;
  position: PlayerRole;
  speed: number;
  power: number;
  badge?: 'CAPTAIN' | 'STAR PLAYER';
  pitchCoords: { x: number; y: number }; // percentage on home pitch
}

export interface OpponentClub {
  id: string;
  name: string;
  city: string;
  rating: number;
  jerseyHex: string;
  jerseyTrimHex: string;
  shortsHex: string;
  shortCode: string;
}

interface MatchHighlight {
  id: string;
  second: number;
  type: 'goal' | 'opponent_goal' | 'assist' | 'tackle' | 'save' | 'play';
  headline: string;
  detail: string;
  bannerText?: string;
}

interface ActiveBanner {
  id: number;
  kind: 'goal' | 'assist' | 'tackle' | 'opponent_goal';
  title: string;
  subtitle: string;
}

interface PitchDot {
  id: string;
  number: number;
  name: string;
  team: 'shabana' | 'opponent';
  role: PlayerRole;
  baseX: number;
  baseY: number;
  x: number;
  y: number;
}

type JoinRequestStatus = 'Pending Review' | 'Tryout Invited' | 'Approved' | 'Declined';

interface TeamJoinRequestItem {
  id: string;
  requesterUid?: string;
  playerName: string;
  position: PlayerRole;
  preferredNumber: number;
  city: string;
  contactInfo?: string;
  pitch: string;
  status: JoinRequestStatus;
  ownerNote?: string;
  createdAt: string;
  updatedAt: string;
}

const MATCH_DURATION_SECONDS = 30;
const WIN_COINS = 50;
const DRAW_COINS = 20;
const LOSE_COINS = 10;

export const SHABANA_TEAM_INFO = {
  name: 'Shabana FC',
  city: 'Kericho',
  kit: 'Red Jersey, White Shorts',
  stadium: 'Kericho Green Stadium',
  rating: 82,
};

export const SHABANA_STARTING_11: ShabanaPlayer[] = [
  {
    id: 'p-1',
    name: 'Kiprono',
    number: 1,
    position: 'GK',
    speed: 65,
    power: 80,
    pitchCoords: { x: 50, y: 89 },
  },
  {
    id: 'p-3',
    name: 'Echaa',
    number: 3,
    position: 'Defender',
    speed: 78,
    power: 85,
    badge: 'CAPTAIN',
    pitchCoords: { x: 16, y: 71 },
  },
  {
    id: 'p-4',
    name: 'Otieno',
    number: 4,
    position: 'Defender',
    speed: 75,
    power: 82,
    pitchCoords: { x: 38, y: 73 },
  },
  {
    id: 'p-5',
    name: 'Kipchoge',
    number: 5,
    position: 'Defender',
    speed: 72,
    power: 80,
    pitchCoords: { x: 62, y: 73 },
  },
  {
    id: 'p-2',
    name: 'Wanjiru',
    number: 2,
    position: 'Defender',
    speed: 80,
    power: 75,
    pitchCoords: { x: 84, y: 71 },
  },
  {
    id: 'p-7',
    name: 'Yoyo',
    number: 7,
    position: 'Midfielder',
    speed: 90,
    power: 78,
    pitchCoords: { x: 16, y: 47 },
  },
  {
    id: 'p-8',
    name: 'Kamau',
    number: 8,
    position: 'Midfielder',
    speed: 82,
    power: 80,
    pitchCoords: { x: 38, y: 50 },
  },
  {
    id: 'p-6',
    name: 'Barasa',
    number: 6,
    position: 'Midfielder',
    speed: 77,
    power: 79,
    pitchCoords: { x: 62, y: 50 },
  },
  {
    id: 'p-10',
    name: 'Chebet',
    number: 10,
    position: 'Midfielder',
    speed: 88,
    power: 84,
    pitchCoords: { x: 84, y: 47 },
  },
  {
    id: 'p-9',
    name: 'Øçs Gîdêøñ',
    number: 9,
    position: 'Striker',
    speed: 95,
    power: 92,
    badge: 'STAR PLAYER',
    pitchCoords: { x: 37, y: 22 },
  },
  {
    id: 'p-11',
    name: 'Kiprop',
    number: 11,
    position: 'Striker',
    speed: 89,
    power: 86,
    pitchCoords: { x: 63, y: 22 },
  },
];

export const DREAM_LEAGUE_OPPONENTS: OpponentClub[] = [
  {
    id: 'gor-mahia',
    name: 'Gor Mahia',
    city: 'Nairobi',
    rating: 81,
    jerseyHex: '#15803D',
    jerseyTrimHex: '#FFFFFF',
    shortsHex: '#14532D',
    shortCode: 'GOR',
  },
  {
    id: 'afc-leopards',
    name: 'AFC Leopards',
    city: 'Nairobi',
    rating: 79,
    jerseyHex: '#1D4ED8',
    jerseyTrimHex: '#FFFFFF',
    shortsHex: '#1E3A8A',
    shortCode: 'AFC',
  },
  {
    id: 'tusker-fc',
    name: 'Tusker FC',
    city: 'Ruaraka',
    rating: 80,
    jerseyHex: '#D97706',
    jerseyTrimHex: '#111827',
    shortsHex: '#111827',
    shortCode: 'TSK',
  },
  {
    id: 'eldoret-stars',
    name: 'Eldoret Stars',
    city: 'Eldoret',
    rating: 77,
    jerseyHex: '#0F766E',
    jerseyTrimHex: '#FDE047',
    shortsHex: '#134E4A',
    shortCode: 'ELD',
  },
  {
    id: 'nairobi-city-stars',
    name: 'Nairobi City Stars',
    city: 'Kawangware',
    rating: 78,
    jerseyHex: '#4338CA',
    jerseyTrimHex: '#FACC15',
    shortsHex: '#1E1B4B',
    shortCode: 'NCS',
  },
];

// Inline crisp SVG football kit: Shabana FC Red Jersey + White Shorts with clear player number
const JerseyKitSvg: React.FC<{
  number: number;
  jerseyHex?: string;
  shortsHex?: string;
  highlight?: boolean;
  size?: 'sm' | 'md' | 'lg';
}> = ({
  number,
  jerseyHex = '#DC2626',
  shortsHex = '#FFFFFF',
  highlight = false,
  size = 'md',
}) => {
  const dim =
    size === 'sm' ? 'w-12 h-14' : size === 'lg' ? 'w-20 h-24' : 'w-16 h-20';
  return (
    <svg
      viewBox="0 0 80 96"
      className={`${dim} shrink-0 drop-shadow-md select-none`}
      aria-label={`Jersey number ${number}`}
    >
      {/* Jersey body & sleeves */}
      <path
        d="M24 10 L10 20 L16 34 L24 29 L24 58 L56 58 L56 29 L64 34 L70 20 L56 10 L47 14 C43 17 37 17 33 14 Z"
        fill={jerseyHex}
        stroke={highlight ? '#FDE047' : '#991B1B'}
        strokeWidth={highlight ? '2.5' : '1.8'}
        strokeLinejoin="round"
      />
      {/* White collar & shoulder stripe */}
      <path
        d="M32 12 C36 18 44 18 48 12"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {/* Green Kericho trim on cuffs */}
      <line x1="11" y1="22" x2="17" y2="33" stroke="#16A34A" strokeWidth="2.2" />
      <line x1="69" y1="22" x2="63" y2="33" stroke="#16A34A" strokeWidth="2.2" />
      {/* Bold visible jersey number */}
      <text
        x="40"
        y="46"
        textAnchor="middle"
        fill="#FFFFFF"
        fontWeight="900"
        fontSize="22"
        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
        style={{ paintOrder: 'stroke', stroke: '#7F1D1D', strokeWidth: '2px' }}
      >
        {number}
      </text>
      {/* White shorts */}
      <path
        d="M24 61 L56 61 L60 88 L43 88 L40 73 L37 88 L20 88 Z"
        fill={shortsHex}
        stroke="#0F172A"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Red side stripe on white shorts */}
      <line x1="23" y1="64" x2="21" y2="85" stroke="#DC2626" strokeWidth="2" />
      <line x1="57" y1="64" x2="59" y2="85" stroke="#DC2626" strokeWidth="2" />
    </svg>
  );
};

interface DreamLeagueStats {
  coins: number;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  gideonGoals: number;
}

const DEFAULT_LEAGUE_STATS: DreamLeagueStats = {
  coins: 0,
  matchesPlayed: 0,
  wins: 0,
  draws: 0,
  losses: 0,
  gideonGoals: 0,
};

export const DreamLeagueGame: React.FC = () => {
  const { user, customerProfile, isOwner, getFreshToken } = useAuth();
  const { userStats } = useTasks();
  const { selectedCountry } = useRegion();

  const storageKey = useMemo(() => {
    const uid = user?.uid || customerProfile?.uid || 'guest';
    return `gideon_dream_league_shabana_v1_${uid}`;
  }, [user?.uid, customerProfile?.uid]);

  const [leagueStats, setLeagueStats] = useState<DreamLeagueStats>(() => {
    if (typeof window === 'undefined') return DEFAULT_LEAGUE_STATS;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) return { ...DEFAULT_LEAGUE_STATS, ...JSON.parse(raw) };
    } catch {
      // ignore storage errors
    }
    return DEFAULT_LEAGUE_STATS;
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        setLeagueStats({ ...DEFAULT_LEAGUE_STATS, ...JSON.parse(raw) });
      }
    } catch {
      // ignore
    }
  }, [storageKey]);

  const saveLeagueStats = (next: DreamLeagueStats) => {
    setLeagueStats(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const [screen, setScreen] = useState<'HOME' | 'PLAYING' | 'FULL_TIME'>('HOME');
  const [selectedOpponent, setSelectedOpponent] = useState<OpponentClub>(
    DREAM_LEAGUE_OPPONENTS[0]
  );
  const [roleFilter, setRoleFilter] = useState<'ALL' | PlayerRole>('ALL');
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>('p-9');
  const [isMuted, setIsMuted] = useState(false);

  // Match live state
  const [secondsLeft, setSecondsLeft] = useState<number>(MATCH_DURATION_SECONDS);
  const [shabanaScore, setShabanaScore] = useState<number>(0);
  const [opponentScore, setOpponentScore] = useState<number>(0);
  const [highlights, setHighlights] = useState<MatchHighlight[]>([]);
  const [activeBanner, setActiveBanner] = useState<ActiveBanner | null>(null);
  const [lastCoinsEarned, setLastCoinsEarned] = useState<number>(0);
  const [actionCooldownMs, setActionCooldownMs] = useState<number>(0);
  const [matchStats, setMatchStats] = useState({
    possession: 58,
    shots: 0,
    assistsByYoyo: 0,
    tacklesByEchaa: 0,
    goalsByGideon: 0,
  });

  // Team Join Request state
  const joinSectionRef = useRef<HTMLDivElement | null>(null);
  const [joinRequests, setJoinRequests] = useState<TeamJoinRequestItem[]>([]);
  const [ownerRequests, setOwnerRequests] = useState<TeamJoinRequestItem[]>([]);
  const [requestsLoading, setRequestsLoading] = useState<boolean>(true);
  const [requestStatusFilter, setRequestStatusFilter] = useState<'ALL' | JoinRequestStatus>('ALL');
  const [reqPlayerName, setReqPlayerName] = useState<string>('');
  const [reqPosition, setReqPosition] = useState<PlayerRole>('Midfielder');
  const [reqPreferredNumber, setReqPreferredNumber] = useState<string>('14');
  const [reqCity, setReqCity] = useState<string>('Kericho');
  const [reqContactInfo, setReqContactInfo] = useState<string>('');
  const [reqPitch, setReqPitch] = useState<string>('');
  const [submittingJoinRequest, setSubmittingJoinRequest] = useState<boolean>(false);
  const [joinSubmitMessage, setJoinSubmitMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [ownerNotesById, setOwnerNotesById] = useState<Record<string, string>>({});
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [ownerActionError, setOwnerActionError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const matchActiveRef = useRef<boolean>(false);
  const scoreRef = useRef({ shabana: 0, opponent: 0, gideonGoals: 0 });
  const resultAwardedRef = useRef<boolean>(false);
  const bannerTimerRef = useRef<number | null>(null);
  const lastActionRef = useRef<number>(0);

  // Canvas ball & players animation state
  const simRef = useRef<{
    ballX: number;
    ballY: number;
    targetX: number;
    targetY: number;
    shabanaDots: PitchDot[];
    opponentDots: PitchDot[];
    goalFlashAlpha: number;
    goalFlashColor: string;
  }>({
    ballX: 50,
    ballY: 50,
    targetX: 50,
    targetY: 50,
    shabanaDots: SHABANA_STARTING_11.map((p) => ({
      id: p.id,
      number: p.number,
      name: p.name,
      team: 'shabana',
      role: p.position,
      baseX: Math.max(12, Math.min(88, 100 - p.pitchCoords.y)),
      baseY: p.pitchCoords.x,
      x: Math.max(12, Math.min(88, 100 - p.pitchCoords.y)),
      y: p.pitchCoords.x,
    })),
    opponentDots: [
      { id: 'o1', number: 1, name: 'GK', team: 'opponent', role: 'GK', baseX: 92, baseY: 50, x: 92, y: 50 },
      { id: 'o2', number: 2, name: 'RB', team: 'opponent', role: 'Defender', baseX: 76, baseY: 20, x: 76, y: 20 },
      { id: 'o3', number: 4, name: 'CB', team: 'opponent', role: 'Defender', baseX: 78, baseY: 42, x: 78, y: 42 },
      { id: 'o4', number: 5, name: 'CB', team: 'opponent', role: 'Defender', baseX: 78, baseY: 60, x: 78, y: 60 },
      { id: 'o5', number: 3, name: 'LB', team: 'opponent', role: 'Defender', baseX: 76, baseY: 82, x: 76, y: 82 },
      { id: 'o6', number: 6, name: 'CM', team: 'opponent', role: 'Midfielder', baseX: 60, baseY: 36, x: 60, y: 36 },
      { id: 'o7', number: 8, name: 'CM', team: 'opponent', role: 'Midfielder', baseX: 60, baseY: 64, x: 60, y: 64 },
      { id: 'o8', number: 7, name: 'RW', team: 'opponent', role: 'Midfielder', baseX: 54, baseY: 16, x: 54, y: 16 },
      { id: 'o9', number: 10, name: 'LW', team: 'opponent', role: 'Midfielder', baseX: 54, baseY: 84, x: 54, y: 84 },
      { id: 'o10', number: 9, name: 'ST', team: 'opponent', role: 'Striker', baseX: 40, baseY: 42, x: 40, y: 42 },
      { id: 'o11', number: 11, name: 'ST', team: 'opponent', role: 'Striker', baseX: 40, baseY: 60, x: 40, y: 60 },
    ],
    goalFlashAlpha: 0,
    goalFlashColor: '#DC2626',
  });

  // Pre-fill applicant defaults from signed-in profile if empty
  useEffect(() => {
    const profileName = (customerProfile?.displayName || user?.displayName || '').trim();
    const profileCity = (customerProfile?.city || '').trim();
    const profileContact = (
      customerProfile?.phone ||
      customerProfile?.email ||
      user?.email ||
      ''
    ).trim();

    if (profileName && !reqPlayerName) setReqPlayerName(profileName);
    if (profileCity && reqCity === 'Kericho') setReqCity(profileCity);
    if (profileContact && !reqContactInfo) setReqContactInfo(profileContact);
  }, [customerProfile, user, reqPlayerName, reqCity, reqContactInfo]);

  const loadJoinRequests = useCallback(async () => {
    setRequestsLoading(true);
    try {
      const res = await fetch('/api/dream-league/requests');
      const data = await res.json();
      if (res.ok && data?.success && Array.isArray(data.requests)) {
        setJoinRequests(data.requests);
      }
    } catch {
      // keep existing state on transient offline fetch
    } finally {
      setRequestsLoading(false);
    }

    if (isOwner) {
      try {
        const token = await getFreshToken({ firebaseOnly: true });
        if (!token) return;
        const ownerRes = await fetch('/api/owner/dream-league/requests', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const ownerData = await ownerRes.json();
        if (ownerRes.ok && ownerData?.success && Array.isArray(ownerData.requests)) {
          setOwnerRequests(ownerData.requests);
        }
      } catch {
        // non-fatal
      }
    }
  }, [isOwner, getFreshToken]);

  useEffect(() => {
    void loadJoinRequests();
  }, [loadJoinRequests]);

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinSubmitMessage(null);

    const trimmedName = reqPlayerName.trim();
    const trimmedCity = reqCity.trim();
    const trimmedContact = reqContactInfo.trim();
    const trimmedPitch = reqPitch.trim();
    const numVal = Math.floor(Number(reqPreferredNumber));

    if (trimmedName.length < 2) {
      setJoinSubmitMessage({ type: 'error', text: 'Enter your player name (at least 2 characters).' });
      return;
    }
    if (!Number.isFinite(numVal) || numVal < 1 || numVal > 99) {
      setJoinSubmitMessage({ type: 'error', text: 'Choose a preferred jersey number from 1 to 99.' });
      return;
    }
    if (trimmedCity.length < 2) {
      setJoinSubmitMessage({ type: 'error', text: 'Enter your town or city (e.g. Kericho, Eldoret, Nairobi).' });
      return;
    }
    if (trimmedContact.length < 5) {
      setJoinSubmitMessage({
        type: 'error',
        text: 'Enter a phone number or email (kept private for team management).',
      });
      return;
    }
    if (trimmedPitch.length < 10) {
      setJoinSubmitMessage({
        type: 'error',
        text: 'Describe your football skills and playing experience (at least 10 characters).',
      });
      return;
    }

    setSubmittingJoinRequest(true);
    try {
      const token = await getFreshToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch('/api/dream-league/requests', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          playerName: trimmedName,
          position: reqPosition,
          preferredNumber: numVal,
          city: trimmedCity,
          contactInfo: trimmedContact,
          pitch: trimmedPitch,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'Could not submit team join request.');
      }

      const created: TeamJoinRequestItem = data.request;

      // Also persist directly to Firestore when signed in with verified Firebase account
      if (auth.currentUser?.uid && auth.currentUser.emailVerified) {
        const fsPath = `dream_league_requests/${created.id}`;
        try {
          await setDoc(doc(db, 'dream_league_requests', created.id), {
            id: created.id,
            requesterUid: auth.currentUser.uid,
            playerName: created.playerName,
            position: created.position,
            preferredNumber: created.preferredNumber,
            city: created.city,
            contactInfo: trimmedContact,
            pitch: created.pitch,
            status: 'Pending Review',
            createdAt: created.createdAt,
            updatedAt: created.updatedAt,
          });
        } catch (fsErr) {
          if (isPermissionError(fsErr)) {
            try {
              handleFirestoreError(fsErr, OperationType.CREATE, fsPath);
            } catch {
              // Server store succeeded; avoid breaking UI after valid API persistence
            }
          }
        }
      }

      setJoinRequests((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);
      if (isOwner) {
        setOwnerRequests((prev) => [
          { ...created, contactInfo: trimmedContact },
          ...prev.filter((item) => item.id !== created.id),
        ]);
      }

      setReqPitch('');
      setJoinSubmitMessage({
        type: 'success',
        text:
          data.message ||
          `Request submitted for ${created.playerName} (#${created.preferredNumber} ${created.position}). Shabana FC management will review it!`,
      });
    } catch (err: any) {
      setJoinSubmitMessage({
        type: 'error',
        text: err?.message || 'Could not submit team join request right now.',
      });
    } finally {
      setSubmittingJoinRequest(false);
    }
  };

  const handleOwnerReview = async (
    requestId: string,
    nextStatus: 'Tryout Invited' | 'Approved' | 'Declined'
  ) => {
    setOwnerActionError(null);
    setReviewingId(requestId);
    try {
      const token = await getFreshToken({ firebaseOnly: true, forceRefresh: true });
      if (!token) {
        throw new Error('Sign in with the Platform Owner Google account to review team requests.');
      }

      const ownerNote = (ownerNotesById[requestId] || '').trim();
      const res = await fetch(`/api/owner/dream-league/requests/${encodeURIComponent(requestId)}`, {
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
        throw new Error(data?.error || 'Could not update team join request.');
      }

      const updated: TeamJoinRequestItem = data.request;

      if (auth.currentUser?.uid && auth.currentUser.emailVerified) {
        const fsPath = `dream_league_requests/${requestId}`;
        try {
          await updateDoc(doc(db, 'dream_league_requests', requestId), {
            status: updated.status,
            ...(updated.ownerNote ? { ownerNote: updated.ownerNote } : {}),
            updatedAt: updated.updatedAt,
          });
        } catch (fsErr) {
          if (isPermissionError(fsErr)) {
            try {
              handleFirestoreError(fsErr, OperationType.UPDATE, fsPath);
            } catch {
              // ignore non-fatal sync error when backend already persisted
            }
          }
        }
      }

      setOwnerRequests((prev) => prev.map((r) => (r.id === requestId ? updated : r)));
      setJoinRequests((prev) =>
        prev.map((r) =>
          r.id === requestId
            ? {
                id: updated.id,
                playerName: updated.playerName,
                position: updated.position,
                preferredNumber: updated.preferredNumber,
                city: updated.city,
                pitch: updated.pitch,
                status: updated.status,
                ...(updated.ownerNote ? { ownerNote: updated.ownerNote } : {}),
                createdAt: updated.createdAt,
                updatedAt: updated.updatedAt,
              }
            : r
        )
      );
    } catch (err: any) {
      setOwnerActionError(err?.message || 'Failed to update request status.');
    } finally {
      setReviewingId(null);
    }
  };

  const scrollToJoinForm = () => {
    joinSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const playSound = (kind: 'whistle' | 'goal' | 'assist' | 'tackle' | 'fulltime') => {
    if (isMuted || typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx();
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (kind === 'goal') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(523.25, now);
        osc.frequency.setValueAtTime(659.25, now + 0.08);
        osc.frequency.setValueAtTime(783.99, now + 0.16);
        osc.frequency.setValueAtTime(1046.5, now + 0.24);
        gain.gain.setValueAtTime(0.2, now);
        gain.gain.linearRampToValueAtTime(0.001, now + 0.48);
        osc.start(now);
        osc.stop(now + 0.5);
      } else if (kind === 'assist') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(580, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.15);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.linearRampToValueAtTime(0.001, now + 0.18);
        osc.start(now);
        osc.stop(now + 0.19);
      } else if (kind === 'tackle') {
        osc.type = 'square';
        osc.frequency.setValueAtTime(190, now);
        osc.frequency.exponentialRampToValueAtTime(95, now + 0.12);
        gain.gain.setValueAtTime(0.13, now);
        gain.gain.linearRampToValueAtTime(0.001, now + 0.14);
        osc.start(now);
        osc.stop(now + 0.15);
      } else {
        // Referee whistle / kickoff / fulltime
        osc.type = 'sine';
        osc.frequency.setValueAtTime(2400, now);
        osc.frequency.setValueAtTime(2700, now + 0.06);
        osc.frequency.setValueAtTime(2400, now + 0.14);
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.linearRampToValueAtTime(0.001, now + 0.3);
        osc.start(now);
        osc.stop(now + 0.32);
      }
    } catch {
      // Ignore Web Audio failures
    }
  };

  const triggerBanner = (banner: Omit<ActiveBanner, 'id'>, durationMs = 2400) => {
    if (bannerTimerRef.current) {
      window.clearTimeout(bannerTimerRef.current);
    }
    setActiveBanner({ ...banner, id: Date.now() + Math.random() });
    bannerTimerRef.current = window.setTimeout(() => {
      setActiveBanner(null);
    }, durationMs);
  };

  const pushHighlight = (entry: Omit<MatchHighlight, 'id'>) => {
    setHighlights((prev) => [
      { ...entry, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}` },
      ...prev.slice(0, 14),
    ]);
  };

  const triggerGideonGoal = (elapsedSec: number, assistedByYoyo = false) => {
    if (!matchActiveRef.current) return;
    scoreRef.current.shabana += 1;
    scoreRef.current.gideonGoals += 1;
    setShabanaScore(scoreRef.current.shabana);

    simRef.current.targetX = 95;
    simRef.current.targetY = 50;
    simRef.current.goalFlashAlpha = 0.85;
    simRef.current.goalFlashColor = '#DC2626';

    setMatchStats((prev) => ({
      ...prev,
      shots: prev.shots + 1,
      goalsByGideon: prev.goalsByGideon + 1,
      assistsByYoyo: assistedByYoyo ? prev.assistsByYoyo + 1 : prev.assistsByYoyo,
      possession: Math.min(72, prev.possession + 2),
    }));

    playSound('goal');
    try {
      confetti({
        particleCount: 55,
        spread: 70,
        origin: { y: 0.55 },
        colors: ['#DC2626', '#16A34A', '#FFFFFF'],
      });
    } catch {
      // ignore confetti errors
    }

    triggerBanner(
      {
        kind: 'goal',
        title: 'GOAL! Øçs Gîdêøñ Number 9 SCORES FOR SHABANA!',
        subtitle: assistedByYoyo
          ? 'Amazing assist by Yoyo Number 7! Kericho Green Stadium erupts!'
          : 'Unstoppable finish (Speed 95 · Power 92) into the top corner!',
      },
      2800
    );

    pushHighlight({
      second: elapsedSec,
      type: 'goal',
      headline: 'GOAL! Øçs Gîdêøñ Number 9 SCORES FOR SHABANA!',
      detail: assistedByYoyo
        ? 'Clinical strike after an amazing assist by Yoyo Number 7.'
        : 'Electric pace and rocket shot past the keeper.',
      bannerText: 'GOAL! #9 Øçs Gîdêøñ',
    });
  };

  const triggerYoyoAssist = (elapsedSec: number) => {
    if (!matchActiveRef.current) return;
    simRef.current.targetX = 78;
    simRef.current.targetY = 24;
    setMatchStats((prev) => ({
      ...prev,
      assistsByYoyo: prev.assistsByYoyo + 1,
      shots: prev.shots + 1,
      possession: Math.min(70, prev.possession + 2),
    }));
    playSound('assist');
    triggerBanner(
      {
        kind: 'assist',
        title: 'Amazing assist by Yoyo Number 7!',
        subtitle: 'Speed 90 wing run splits the defence right into Øçs Gîdêøñ #9 & Kiprop #11!',
      },
      2300
    );
    pushHighlight({
      second: elapsedSec,
      type: 'assist',
      headline: 'Amazing assist by Yoyo Number 7!',
      detail: 'Pinpoint cross from the wing creates a clear chance in the box.',
    });
  };

  const triggerEchaaTackle = (elapsedSec: number) => {
    if (!matchActiveRef.current) return;
    simRef.current.targetX = 32;
    simRef.current.targetY = 48;
    setMatchStats((prev) => ({
      ...prev,
      tacklesByEchaa: prev.tacklesByEchaa + 1,
      possession: Math.min(70, prev.possession + 1),
    }));
    playSound('tackle');
    triggerBanner(
      {
        kind: 'tackle',
        title: 'Great tackle by Captain Echaa Number 3!',
        subtitle: 'Captain Echaa (#3 · Power 85) shuts down the counter-attack for Shabana FC!',
      },
      2300
    );
    pushHighlight({
      second: elapsedSec,
      type: 'tackle',
      headline: 'Great tackle by Captain Echaa Number 3!',
      detail: 'Clean sliding challenge wins possession cleanly at Kericho Green Stadium.',
    });
  };

  const triggerOpponentScore = (elapsedSec: number) => {
    if (!matchActiveRef.current) return;
    scoreRef.current.opponent += 1;
    setOpponentScore(scoreRef.current.opponent);
    simRef.current.targetX = 6;
    simRef.current.targetY = 50;
    simRef.current.goalFlashAlpha = 0.6;
    simRef.current.goalFlashColor = selectedOpponent.jerseyHex;

    playSound('tackle');
    triggerBanner(
      {
        kind: 'opponent_goal',
        title: `${selectedOpponent.name} Pulls One Back!`,
        subtitle: 'Rally with Yoyo #7 and Øçs Gîdêøñ #9 right now!',
      },
      2000
    );
    pushHighlight({
      second: elapsedSec,
      type: 'opponent_goal',
      headline: `${selectedOpponent.name} scores on the break`,
      detail: 'Kiprono (#1) almost reached it — Shabana FC resets quickly.',
    });
  };

  const triggerSupportingPlay = (elapsedSec: number) => {
    if (!matchActiveRef.current) return;
    const roll = Math.random();
    if (roll < 0.28) {
      simRef.current.targetX = 12;
      simRef.current.targetY = 50;
      pushHighlight({
        second: elapsedSec,
        type: 'save',
        headline: 'Strong save by Kiprono Number 1!',
        detail: 'Shabana GK Kiprono (Power 80) tips a fierce shot over the bar.',
      });
    } else if (roll < 0.56) {
      simRef.current.targetX = 64;
      simRef.current.targetY = 44;
      pushHighlight({
        second: elapsedSec,
        type: 'play',
        headline: 'Chebet (#10) & Kamau (#8) dictate midfield',
        detail: 'Crisp one-touch passing backed by Barasa (#6) opens space ahead.',
      });
    } else if (roll < 0.8) {
      simRef.current.targetX = 40;
      simRef.current.targetY = 66;
      pushHighlight({
        second: elapsedSec,
        type: 'play',
        headline: 'Solid backline block by Otieno (#4), Kipchoge (#5) & Wanjiru (#2)',
        detail: 'Shabana defenders close all passing lanes inside Kericho Green Stadium.',
      });
    } else {
      simRef.current.targetX = 85;
      simRef.current.targetY = 62;
      setMatchStats((prev) => ({ ...prev, shots: prev.shots + 1 }));
      pushHighlight({
        second: elapsedSec,
        type: 'play',
        headline: 'Kiprop Number 11 tests the keeper!',
        detail: 'Striker Kiprop (Speed 89, Power 86) drills a low volley just wide.',
      });
    }
  };

  const finishMatch = () => {
    if (resultAwardedRef.current) return;
    resultAwardedRef.current = true;
    matchActiveRef.current = false;
    playSound('fulltime');

    const sGoals = scoreRef.current.shabana;
    const oGoals = scoreRef.current.opponent;
    const earned =
      sGoals > oGoals ? WIN_COINS : sGoals === oGoals ? DRAW_COINS : LOSE_COINS;

    setLastCoinsEarned(earned);
    const updated: DreamLeagueStats = {
      coins: leagueStats.coins + earned,
      matchesPlayed: leagueStats.matchesPlayed + 1,
      wins: leagueStats.wins + (sGoals > oGoals ? 1 : 0),
      draws: leagueStats.draws + (sGoals === oGoals ? 1 : 0),
      losses: leagueStats.losses + (sGoals < oGoals ? 1 : 0),
      gideonGoals: leagueStats.gideonGoals + scoreRef.current.gideonGoals,
    };
    saveLeagueStats(updated);
    setScreen('FULL_TIME');
  };

  const startMatch = () => {
    if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    setActiveBanner(null);
    scoreRef.current = { shabana: 0, opponent: 0, gideonGoals: 0 };
    resultAwardedRef.current = false;
    matchActiveRef.current = true;
    lastActionRef.current = 0;

    setShabanaScore(0);
    setOpponentScore(0);
    setSecondsLeft(MATCH_DURATION_SECONDS);
    setLastCoinsEarned(0);
    setActionCooldownMs(0);
    setMatchStats({
      possession: 58,
      shots: 0,
      assistsByYoyo: 0,
      tacklesByEchaa: 0,
      goalsByGideon: 0,
    });
    setHighlights([
      {
        id: 'kickoff',
        second: 0,
        type: 'play',
        headline: `Kickoff at ${SHABANA_TEAM_INFO.stadium}!`,
        detail: `Shabana FC (Kericho) [82] vs ${selectedOpponent.name} [${selectedOpponent.rating}]`,
      },
    ]);

    simRef.current.ballX = 50;
    simRef.current.ballY = 50;
    simRef.current.targetX = 55;
    simRef.current.targetY = 50;
    simRef.current.goalFlashAlpha = 0;

    playSound('whistle');
    setScreen('PLAYING');
  };

  // Match 30-second loop + automatic scripted/probabilistic football events
  useEffect(() => {
    if (screen !== 'PLAYING') return;

    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          window.setTimeout(() => finishMatch(), 50);
          return 0;
        }
        const nextSecLeft = prev - 1;
        const elapsed = MATCH_DURATION_SECONDS - nextSecLeft;

        // Ensure signature moments happen cleanly during a 30s match
        if (elapsed === 4) {
          triggerEchaaTackle(elapsed);
        } else if (elapsed === 9) {
          triggerYoyoAssist(elapsed);
        } else if (elapsed === 12) {
          triggerGideonGoal(elapsed, true);
        } else if (elapsed === 16) {
          triggerSupportingPlay(elapsed);
        } else if (elapsed === 20) {
          if (Math.random() < 0.45) {
            triggerOpponentScore(elapsed);
          } else {
            triggerEchaaTackle(elapsed);
          }
        } else if (elapsed === 24) {
          triggerYoyoAssist(elapsed);
        } else if (elapsed === 27) {
          if (Math.random() < 0.72) {
            triggerGideonGoal(elapsed, true);
          } else {
            triggerSupportingPlay(elapsed);
          }
        } else if (elapsed % 3 === 0) {
          const r = Math.random();
          if (r < 0.16 && elapsed > 6) {
            triggerOpponentScore(elapsed);
          } else {
            triggerSupportingPlay(elapsed);
          }
        }

        return nextSecLeft;
      });
    }, 1000);

    return () => {
      window.clearInterval(timer);
    };
  }, [screen, selectedOpponent.id]);

  // Cooldown ticker for tactical touch buttons
  useEffect(() => {
    if (actionCooldownMs <= 0) return;
    const t = window.setInterval(() => {
      setActionCooldownMs((c) => Math.max(0, c - 150));
    }, 150);
    return () => window.clearInterval(t);
  }, [actionCooldownMs > 0]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      matchActiveRef.current = false;
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    };
  }, []);

  // Live 2D Pitch Canvas Animation (only runs while screen === 'PLAYING')
  useEffect(() => {
    if (screen !== 'PLAYING') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();

    const drawPitch = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const w = canvas.width;
      const h = canvas.height;
      const sim = simRef.current;

      // Striped green turf (Kericho Green Stadium)
      const stripeCount = 8;
      const stripeW = w / stripeCount;
      for (let i = 0; i < stripeCount; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#15803D' : '#166534';
        ctx.fillRect(i * stripeW, 0, stripeW + 1, h);
      }

      // White pitch lines
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(14, 14, w - 28, h - 28);
      // Center line + circle
      ctx.beginPath();
      ctx.moveTo(w / 2, 14);
      ctx.lineTo(w / 2, h - 14);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 48, 0, Math.PI * 2);
      ctx.stroke();
      // Left penalty box (Shabana)
      ctx.strokeRect(14, h * 0.25, 68, h * 0.5);
      // Right penalty box (Opponent)
      ctx.strokeRect(w - 82, h * 0.25, 68, h * 0.5);
      // Goals
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3;
      ctx.strokeRect(4, h * 0.39, 10, h * 0.22);
      ctx.strokeRect(w - 14, h * 0.39, 10, h * 0.22);

      // Move ball smoothly toward target
      sim.ballX += (sim.targetX - sim.ballX) * Math.min(1, dt * 4.5);
      sim.ballY += (sim.targetY - sim.ballY) * Math.min(1, dt * 4.5);

      const t = now * 0.002;

      // Draw Shabana players (Red Jersey + White Shorts trim + clear number)
      sim.shabanaDots.forEach((dot, idx) => {
        const waveX = dot.role === 'GK' ? 1.5 : Math.sin(t + idx) * 3.5;
        const waveY = Math.cos(t * 1.15 + idx * 1.7) * 3;
        const pullFactor = dot.role === 'Striker' ? 0.14 : dot.role === 'Midfielder' ? 0.1 : 0.04;
        const px = ((dot.baseX + waveX + (sim.ballX - 50) * pullFactor) / 100) * w;
        const py = ((dot.baseY + waveY + (sim.ballY - 50) * pullFactor * 0.6) / 100) * h;

        // White shorts lower arc
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(px, py + 4, 11, 0, Math.PI);
        ctx.fill();

        // Red Jersey circle
        ctx.fillStyle = '#DC2626';
        ctx.beginPath();
        ctx.arc(px, py - 1, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = dot.number === 9 || dot.number === 3 || dot.number === 7 ? 2.5 : 1.5;
        ctx.strokeStyle =
          dot.number === 9 ? '#FDE047' : dot.number === 3 ? '#FFFFFF' : '#7F1D1D';
        ctx.stroke();

        // Player number clearly visible
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 11px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(dot.number), px, py - 1);

        if (dot.number === 9 || dot.number === 7 || dot.number === 3) {
          ctx.fillStyle = 'rgba(255,255,255,0.92)';
          ctx.font = 'bold 9px sans-serif';
          ctx.fillText(
            dot.number === 9 ? 'Øçs #9' : dot.number === 7 ? 'Yoyo #7' : 'Echaa #3 (C)',
            px,
            py + 21
          );
        }
      });

      // Draw Opponent players
      sim.opponentDots.forEach((dot, idx) => {
        const waveX = dot.role === 'GK' ? 1 : Math.cos(t * 1.1 + idx) * 3;
        const waveY = Math.sin(t + idx * 1.3) * 3;
        const px = ((dot.baseX + waveX) / 100) * w;
        const py = ((dot.baseY + waveY) / 100) * h;

        ctx.fillStyle = selectedOpponent.jerseyHex;
        ctx.beginPath();
        ctx.arc(px, py, 10.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = selectedOpponent.jerseyTrimHex;
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 10px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(dot.number), px, py);
      });

      // Draw Football
      const bx = (sim.ballX / 100) * w;
      const by = (sim.ballY / 100) * h;
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(bx + 2, by + 5, 7, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(bx, by, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Goal Flash overlay
      if (sim.goalFlashAlpha > 0.01) {
        ctx.fillStyle = sim.goalFlashColor;
        ctx.globalAlpha = sim.goalFlashAlpha * 0.35;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = 1;
        sim.goalFlashAlpha *= 0.93;
      }

      rafId = requestAnimationFrame(drawPitch);
    };

    rafId = requestAnimationFrame(drawPitch);
    return () => cancelAnimationFrame(rafId);
  }, [screen, selectedOpponent]);

  const handleManualAction = (action: 'attack' | 'assist' | 'tackle') => {
    if (!matchActiveRef.current) return;
    const now = Date.now();
    if (now - lastActionRef.current < 1600) return;
    lastActionRef.current = now;
    setActionCooldownMs(1600);

    const elapsed = Math.max(1, MATCH_DURATION_SECONDS - secondsLeft);
    if (action === 'attack') {
      if (Math.random() < 0.72) {
        triggerGideonGoal(elapsed, false);
      } else {
        simRef.current.targetX = 91;
        simRef.current.targetY = 44;
        setMatchStats((prev) => ({ ...prev, shots: prev.shots + 1 }));
        playSound('assist');
        pushHighlight({
          second: elapsed,
          type: 'play',
          headline: 'Øçs Gîdêøñ (#9) shoots just past the post!',
          detail: 'Keeper scrambles as Shabana Star Player unleashes a 92-Power strike.',
        });
      }
    } else if (action === 'assist') {
      triggerYoyoAssist(elapsed);
    } else {
      triggerEchaaTackle(elapsed);
    }
  };

  const filteredPlayers = useMemo(() => {
    if (roleFilter === 'ALL') return SHABANA_STARTING_11;
    return SHABANA_STARTING_11.filter((p) => p.position === roleFilter);
  }, [roleFilter]);

  const highlightedPlayer =
    SHABANA_STARTING_11.find((p) => p.id === selectedPlayerId) || SHABANA_STARTING_11[9];

  const filteredJoinRequests = useMemo(() => {
    if (requestStatusFilter === 'ALL') return joinRequests;
    return joinRequests.filter((r) => r.status === requestStatusFilter);
  }, [joinRequests, requestStatusFilter]);

  const approvedCallUpsCount = useMemo(
    () => joinRequests.filter((r) => r.status === 'Approved').length,
    [joinRequests]
  );

  const tryoutInvitedCount = useMemo(
    () => joinRequests.filter((r) => r.status === 'Tryout Invited').length,
    [joinRequests]
  );

  const takenStarterNumbers = useMemo(
    () => new Set(SHABANA_STARTING_11.map((p) => p.number)),
    []
  );

  const matchOutcome =
    shabanaScore > opponentScore
      ? 'VICTORY'
      : shabanaScore === opponentScore
      ? 'DRAW'
      : 'DEFEAT';

  return (
    <div className="w-full max-w-6xl mx-auto space-y-5 text-slate-900 overflow-x-hidden">
      {/* Top Shabana FC Kericho Club Bar & Dream League Coins Wallet */}
      <div className="rounded-2xl bg-gradient-to-r from-emerald-900 via-emerald-800 to-red-700 text-white p-4 sm:p-6 shadow-lg border border-emerald-700/60">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-14 h-14 rounded-2xl bg-red-600 border-2 border-white flex flex-col items-center justify-center shadow-md shrink-0">
              <span className="text-[10px] font-extrabold tracking-wider uppercase leading-none">
                SFC
              </span>
              <span className="text-xl font-black font-mono tabular-nums leading-tight">
                82
              </span>
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-black tracking-tight truncate">
                Gideon Dream League — {SHABANA_TEAM_INFO.name}
              </h1>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-emerald-100 mt-1">
                <span className="inline-flex items-center gap-1 font-semibold">
                  <MapPin className="w-3.5 h-3.5 text-red-300 shrink-0" />
                  {SHABANA_TEAM_INFO.stadium}, {SHABANA_TEAM_INFO.city}
                </span>
                <span aria-hidden="true">·</span>
                <span>{SHABANA_TEAM_INFO.kit}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono font-bold text-white">
                  Rating {SHABANA_TEAM_INFO.rating}
                </span>
              </div>
            </div>
          </div>

          {/* Dream League Coins Wallet + Sound Toggle */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-2.5 bg-slate-950/55 border border-white/20 rounded-xl px-3.5 py-2">
              <Coins className="w-5 h-5 text-amber-400 shrink-0" />
              <div>
                <div className="text-[10px] uppercase font-bold text-emerald-200 leading-none">
                  League Coins
                </div>
                <div className="text-lg font-black font-mono tabular-nums text-amber-300 leading-tight">
                  {leagueStats.coins} Coins
                </div>
              </div>
            </div>

            <div className="hidden sm:flex flex-col text-right bg-slate-950/35 border border-white/15 rounded-xl px-3 py-2">
              <span className="text-[10px] uppercase font-bold text-emerald-200 leading-none">
                Gideon Wallet
              </span>
              <span className="text-sm font-bold font-mono tabular-nums text-white leading-tight mt-0.5">
                {formatCurrencyFromUsd(userStats.balance, selectedCountry)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setIsMuted(!isMuted)}
              aria-label={isMuted ? 'Unmute stadium sound' : 'Mute stadium sound'}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-950/45 hover:bg-slate-950/70 border border-white/20 text-white transition-colors cursor-pointer"
            >
              {isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* SCREEN 1: DREAM LEAGUE HOME (SHABANA FC FORMATION + OPPONENT SELECT + STARTING 11 CARDS) */}
      {screen === 'HOME' && (
        <div className="space-y-6">
          {/* Play Match Control Card (Mobile-First Big Controls) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Left/Top: Shabana FC Pitch Formation Preview */}
            <div className="lg:col-span-7 rounded-2xl overflow-hidden border-2 border-emerald-800 shadow-md bg-gradient-to-b from-emerald-800 via-emerald-700 to-emerald-800 text-white p-4 flex flex-col justify-between">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/15">
                <div>
                  <h2 className="text-base sm:text-lg font-extrabold flex items-center gap-2">
                    <Users className="w-4 h-4 text-red-300" />
                    Shabana FC Starting 11 ({SHABANA_TEAM_INFO.city})
                  </h2>
                  <p className="text-xs text-emerald-100">
                    Formation 4-4-2 · Tap any red jersey to inspect player stats
                  </p>
                </div>
                <span className="text-xs font-mono font-bold text-amber-300">
                  W {leagueStats.wins} · D {leagueStats.draws} · L {leagueStats.losses}
                </span>
              </div>

              {/* Interactive Football Pitch with 11 Red-Jersey Players */}
              <div className="relative my-3 rounded-xl border-2 border-white/65 bg-emerald-700/80 overflow-hidden min-h-[360px] sm:min-h-[390px]">
                {/* Pitch markings */}
                <div className="absolute inset-x-0 top-1/2 border-t-2 border-white/40 pointer-events-none" />
                <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-24 h-24 rounded-full border-2 border-white/40 pointer-events-none" />
                <div className="absolute left-1/2 top-0 -translate-x-1/2 w-36 h-12 border-x-2 border-b-2 border-white/40 pointer-events-none" />
                <div className="absolute left-1/2 bottom-0 -translate-x-1/2 w-36 h-12 border-x-2 border-t-2 border-white/40 pointer-events-none" />

                {SHABANA_STARTING_11.map((player) => {
                  const isSelected = player.id === highlightedPlayer.id;
                  const isCaptain = player.badge === 'CAPTAIN';
                  const isStar = player.badge === 'STAR PLAYER';
                  return (
                    <button
                      key={player.id}
                      type="button"
                      onClick={() => setSelectedPlayerId(player.id)}
                      style={{
                        left: `${player.pitchCoords.x}%`,
                        top: `${player.pitchCoords.y}%`,
                      }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center group cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-300"
                    >
                      <div
                        className={`relative w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-red-600 border-2 flex items-center justify-center shadow-lg transition-transform ${
                          isSelected
                            ? 'scale-115 border-amber-300 ring-2 ring-white'
                            : 'border-white group-hover:scale-105'
                        }`}
                      >
                        <span className="font-mono font-black text-sm sm:text-base text-white tabular-nums">
                          {player.number}
                        </span>
                        {/* White Shorts base marker */}
                        <span className="absolute -bottom-1 w-5 h-1.5 rounded-sm bg-white border border-slate-900/40" />
                        {isCaptain && (
                          <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-amber-400 text-slate-950 font-black text-[9px] flex items-center justify-center border border-white">
                            C
                          </span>
                        )}
                        {isStar && (
                          <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center border border-white">
                            <Star className="w-2.5 h-2.5 fill-slate-950" />
                          </span>
                        )}
                      </div>
                      <span className="mt-1.5 px-1.5 py-0.5 rounded bg-slate-950/75 text-[10px] sm:text-[11px] font-bold text-white whitespace-nowrap shadow-xs">
                        {player.name}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Inspected Player Bar */}
              <div className="rounded-xl bg-slate-950/45 border border-white/15 p-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <JerseyKitSvg
                    number={highlightedPlayer.number}
                    highlight={Boolean(highlightedPlayer.badge)}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="font-extrabold text-sm sm:text-base text-white truncate">
                      #{highlightedPlayer.number} {highlightedPlayer.name}
                      {highlightedPlayer.badge ? ` · ${highlightedPlayer.badge}` : ''}
                    </div>
                    <div className="text-xs text-emerald-200">
                      {highlightedPlayer.position} · Shabana FC Kericho
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3 font-mono text-xs sm:text-sm font-bold shrink-0">
                  <div className="text-center">
                    <span className="block text-[10px] text-emerald-200 font-sans">SPD</span>
                    <span className="text-white tabular-nums">{highlightedPlayer.speed}</span>
                  </div>
                  <div className="text-center">
                    <span className="block text-[10px] text-emerald-200 font-sans">PWR</span>
                    <span className="text-amber-300 tabular-nums">{highlightedPlayer.power}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right/Bottom: Match Setup, Opponent Picker & Big PLAY MATCH Button */}
            <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-md flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-black text-slate-900">
                    Select Match Opponent
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5">
                    30-second live fixture at {SHABANA_TEAM_INFO.stadium}
                  </p>
                </div>

                {/* Opponent Selection Buttons */}
                <div className="space-y-2">
                  {DREAM_LEAGUE_OPPONENTS.map((club) => {
                    const active = selectedOpponent.id === club.id;
                    return (
                      <button
                        key={club.id}
                        type="button"
                        onClick={() => setSelectedOpponent(club)}
                        className={`w-full min-h-[52px] px-3.5 py-2.5 rounded-xl border-2 text-left flex items-center justify-between gap-3 transition-all cursor-pointer ${
                          active
                            ? 'border-red-600 bg-red-50/70 shadow-sm'
                            : 'border-slate-200 bg-slate-50 hover:border-emerald-500 hover:bg-emerald-50/40'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="w-9 h-9 rounded-lg border border-white shadow-xs flex items-center justify-center font-mono font-black text-xs text-white shrink-0"
                            style={{ backgroundColor: club.jerseyHex }}
                          >
                            {club.shortCode}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-slate-900 truncate">
                              {club.name}
                            </div>
                            <div className="text-xs text-slate-500">
                              {club.city} · Team Rating {club.rating}
                            </div>
                          </div>
                        </div>
                        <span
                          className={`text-xs font-extrabold whitespace-nowrap ${
                            active ? 'text-red-700' : 'text-slate-400'
                          }`}
                        >
                          {active ? 'Selected' : 'Select'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Matchup Preview & Coin Rewards */}
                <div className="rounded-xl bg-emerald-950 text-white p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-red-300">Shabana FC (Kericho)</span>
                    <span className="text-slate-400 font-mono">VS</span>
                    <span className="text-emerald-300">{selectedOpponent.name}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/15 text-center text-xs">
                    <div>
                      <div className="text-[10px] text-emerald-200">WIN</div>
                      <div className="font-mono font-black text-amber-300">+{WIN_COINS} Coins</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-emerald-200">DRAW</div>
                      <div className="font-mono font-black text-white">+{DRAW_COINS} Coins</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-emerald-200">LOSE</div>
                      <div className="font-mono font-black text-red-300">+{LOSE_COINS} Coins</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Big Mobile-First PLAY MATCH + Join Team Buttons */}
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={startMatch}
                  className="w-full min-h-[58px] px-6 py-4 rounded-2xl bg-gradient-to-r from-red-600 via-red-600 to-emerald-700 hover:from-red-700 hover:to-emerald-800 text-white font-black text-lg tracking-wide shadow-xl flex items-center justify-center gap-3 active:scale-[0.98] transition-all cursor-pointer"
                >
                  <Play className="w-6 h-6 fill-white shrink-0" />
                  <span>PLAY MATCH</span>
                </button>

                <button
                  type="button"
                  onClick={scrollToJoinForm}
                  className="w-full min-h-[48px] px-5 py-3 rounded-2xl border-2 border-emerald-700 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-extrabold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <UserPlus className="w-4 h-4 text-red-600 shrink-0" />
                  <span>Join League — Submit Team Request ({joinRequests.length})</span>
                </button>
              </div>
            </div>
          </div>

          {/* Starting 11 Player Cards Grid (Red Jersey + White Shorts + Clear Jersey Numbers 3, 9, 7, etc.) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg sm:text-xl font-black text-slate-900">
                  Shabana FC Starting 11 Squad Cards
                </h2>
                <p className="text-xs text-slate-600">
                  Red Jersey &amp; White Shorts · Key numbers #3 Captain Echaa, #7 Yoyo, and #9 Star Player Øçs Gîdêøñ
                </p>
              </div>

              {/* Position filter buttons */}
              <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
                {(['ALL', 'GK', 'Defender', 'Midfielder', 'Striker'] as const).map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => setRoleFilter(pos)}
                    className={`min-h-[38px] px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      roleFilter === pos
                        ? 'bg-red-600 text-white shadow-xs'
                        : 'text-slate-700 hover:text-slate-950'
                    }`}
                  >
                    {pos === 'ALL' ? 'All 11' : pos}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {filteredPlayers.map((player) => {
                const isKeyPlayer =
                  player.number === 9 || player.number === 3 || player.number === 7;
                return (
                  <div
                    key={player.id}
                    onClick={() => setSelectedPlayerId(player.id)}
                    className={`rounded-2xl p-4 border transition-all cursor-pointer flex items-center gap-3.5 ${
                      player.badge === 'STAR PLAYER'
                        ? 'bg-gradient-to-br from-red-50 via-white to-amber-50 border-red-400 shadow-sm'
                        : player.badge === 'CAPTAIN'
                        ? 'bg-gradient-to-br from-emerald-50 via-white to-red-50 border-emerald-400 shadow-sm'
                        : 'bg-slate-50/70 border-slate-200 hover:border-red-300'
                    }`}
                  >
                    {/* Red Jersey & White Shorts SVG with large visible jersey number */}
                    <JerseyKitSvg
                      number={player.number}
                      highlight={isKeyPlayer}
                      size="md"
                    />

                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono font-black text-red-700 text-sm tabular-nums">
                            #{player.number}
                          </span>
                          {player.badge && (
                            <span
                              className={`text-[10px] font-black tracking-wide uppercase ${
                                player.badge === 'STAR PLAYER'
                                  ? 'text-red-700'
                                  : 'text-emerald-800'
                              }`}
                            >
                              {player.badge}
                            </span>
                          )}
                        </div>
                        <h3 className="font-black text-base text-slate-950 truncate">
                          {player.name}
                        </h3>
                        <p className="text-xs font-medium text-slate-600">
                          {player.position}
                        </p>
                      </div>

                      {/* Speed & Power bars */}
                      <div className="space-y-1 pt-1 border-t border-slate-200/80 text-xs">
                        <div className="flex items-center justify-between font-mono">
                          <span className="text-slate-600">Speed</span>
                          <span className="font-bold text-slate-900 tabular-nums">
                            {player.speed}
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-600 rounded-full"
                            style={{ width: `${player.speed}%` }}
                          />
                        </div>

                        <div className="flex items-center justify-between font-mono pt-0.5">
                          <span className="text-slate-600">Power</span>
                          <span className="font-bold text-red-700 tabular-nums">
                            {player.power}
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-red-600 rounded-full"
                            style={{ width: `${player.power}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* OPEN LEAGUE TRYOUTS: Anyone can submit a request to join Shabana FC */}
          <div
            ref={joinSectionRef}
            id="join-shabana-team"
            className="rounded-2xl border-2 border-emerald-700 bg-white p-4 sm:p-6 shadow-md space-y-5"
          >
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-200">
              <div>
                <h2 className="text-lg sm:text-xl font-black text-slate-950 flex items-center gap-2">
                  <UserPlus className="w-5 h-5 text-red-600 shrink-0" />
                  <span>Request to Join Shabana FC — Gideon Dream League</span>
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-1">
                  Open to everyone! Submit your position, preferred shirt number, and football skills to apply for the {SHABANA_TEAM_INFO.city} squad or reserve bench.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2 sm:gap-3 shrink-0 bg-emerald-950 text-white rounded-xl px-3.5 py-2.5 text-center">
                <div>
                  <div className="text-[10px] uppercase font-bold text-emerald-200">Requests</div>
                  <div className="font-mono font-black text-base tabular-nums">{joinRequests.length}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold text-amber-200">Tryouts</div>
                  <div className="font-mono font-black text-base text-amber-300 tabular-nums">{tryoutInvitedCount}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase font-bold text-red-200">Approved</div>
                  <div className="font-mono font-black text-base text-red-300 tabular-nums">{approvedCallUpsCount}</div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Mobile-First Join Request Form */}
              <form
                onSubmit={handleJoinSubmit}
                className="lg:col-span-5 rounded-2xl border border-slate-200 bg-slate-50/75 p-4 sm:p-5 space-y-4"
              >
                <div className="space-y-1">
                  <h3 className="text-base font-black text-slate-900">
                    Player Application Form
                  </h3>
                  <p className="text-xs text-slate-600 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    <span>Your phone or email stays private with team management only.</span>
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="dl-player-name" className="block text-xs font-bold text-slate-800">
                    Player Name *
                  </label>
                  <input
                    id="dl-player-name"
                    type="text"
                    required
                    maxLength={80}
                    value={reqPlayerName}
                    onChange={(e) => setReqPlayerName(e.target.value)}
                    placeholder="e.g. Brian Kiptoo"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-bold text-slate-800">
                    Preferred Position *
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {(['GK', 'Defender', 'Midfielder', 'Striker'] as const).map((pos) => {
                      const active = reqPosition === pos;
                      return (
                        <button
                          key={pos}
                          type="button"
                          onClick={() => setReqPosition(pos)}
                          className={`min-h-[44px] px-3 py-2 rounded-xl border-2 text-xs font-extrabold transition-all cursor-pointer ${
                            active
                              ? 'border-red-600 bg-red-600 text-white shadow-xs'
                              : 'border-slate-300 bg-white text-slate-800 hover:border-emerald-600'
                          }`}
                        >
                          {pos}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label htmlFor="dl-jersey-num" className="block text-xs font-bold text-slate-800">
                      Jersey Number (1–99) *
                    </label>
                    <input
                      id="dl-jersey-num"
                      type="number"
                      min={1}
                      max={99}
                      required
                      value={reqPreferredNumber}
                      onChange={(e) => setReqPreferredNumber(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-mono font-bold text-slate-900 focus:border-emerald-700 focus:outline-none"
                    />
                    {takenStarterNumbers.has(Number(reqPreferredNumber)) && (
                      <p className="text-[11px] font-semibold text-amber-700">
                        Starting 11 wears #1–#11; you can still request it as backup or pick #12–#99.
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="dl-city" className="block text-xs font-bold text-slate-800">
                      City / Town *
                    </label>
                    <input
                      id="dl-city"
                      type="text"
                      required
                      maxLength={60}
                      value={reqCity}
                      onChange={(e) => setReqCity(e.target.value)}
                      placeholder="e.g. Kericho"
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="dl-contact" className="block text-xs font-bold text-slate-800">
                    Phone Number or Email (Private) *
                  </label>
                  <input
                    id="dl-contact"
                    type="text"
                    required
                    maxLength={160}
                    value={reqContactInfo}
                    onChange={(e) => setReqContactInfo(e.target.value)}
                    placeholder="e.g. +254 712 345 678 or player@email.com"
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="dl-pitch" className="block text-xs font-bold text-slate-800">
                    Your Football Skills &amp; Experience *
                  </label>
                  <textarea
                    id="dl-pitch"
                    required
                    rows={3}
                    maxLength={500}
                    value={reqPitch}
                    onChange={(e) => setReqPitch(e.target.value)}
                    placeholder="Tell Coach & Captain Echaa about your speed, finishing, passing, or past local clubs..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none resize-y"
                  />
                </div>

                {joinSubmitMessage && (
                  <div
                    role="status"
                    className={`rounded-xl p-3 text-xs font-bold border ${
                      joinSubmitMessage.type === 'success'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                        : 'bg-red-50 border-red-300 text-red-900'
                    }`}
                  >
                    {joinSubmitMessage.text}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submittingJoinRequest}
                  className="w-full min-h-[52px] px-5 py-3 rounded-2xl bg-gradient-to-r from-emerald-700 to-red-600 hover:from-emerald-800 hover:to-red-700 disabled:opacity-60 text-white font-black text-sm sm:text-base shadow-lg flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <Send className="w-4 h-4 shrink-0" />
                  <span>
                    {submittingJoinRequest ? 'Submitting Request...' : 'Submit Team Join Request'}
                  </span>
                </button>
              </form>

              {/* Right: Public Requests & Squad Call-Ups + Owner Moderation */}
              <div className="lg:col-span-7 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <h3 className="text-base font-black text-slate-900">
                    Recent League Join Requests &amp; Call-Ups
                  </h3>
                  <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
                    {(['ALL', 'Approved', 'Tryout Invited', 'Pending Review'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setRequestStatusFilter(st)}
                        className={`min-h-[36px] px-2.5 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                          requestStatusFilter === st
                            ? 'bg-emerald-700 text-white'
                            : 'text-slate-700 hover:text-slate-950'
                        }`}
                      >
                        {st === 'ALL' ? 'All' : st}
                      </button>
                    ))}
                  </div>
                </div>

                {requestsLoading ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-600">
                    Loading Shabana FC team requests...
                  </div>
                ) : filteredJoinRequests.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-6 text-center space-y-1.5">
                    <p className="text-sm font-bold text-slate-800">
                      No team join requests in this filter yet.
                    </p>
                    <p className="text-xs text-slate-600">
                      Be the first player to apply to join Shabana FC (Kericho) in the Gideon Dream League!
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
                    {filteredJoinRequests.map((reqItem) => {
                      const statusColor =
                        reqItem.status === 'Approved'
                          ? 'text-emerald-800'
                          : reqItem.status === 'Tryout Invited'
                          ? 'text-amber-700'
                          : reqItem.status === 'Declined'
                          ? 'text-red-700'
                          : 'text-slate-600';
                      return (
                        <div
                          key={reqItem.id}
                          className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 flex items-start gap-3.5"
                        >
                          <div className="w-11 h-11 rounded-xl bg-red-600 border-2 border-slate-900/15 text-white font-mono font-black text-sm flex items-center justify-center shrink-0 tabular-nums shadow-xs">
                            #{reqItem.preferredNumber}
                          </div>

                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="font-black text-sm text-slate-950 truncate">
                                {reqItem.playerName}
                                <span className="font-semibold text-slate-600 ml-2 text-xs">
                                  {reqItem.position} · {reqItem.city}
                                </span>
                              </div>
                              <span className={`inline-flex items-center gap-1 text-xs font-extrabold ${statusColor}`}>
                                {reqItem.status === 'Approved' && <CheckCircle2 className="w-3.5 h-3.5" />}
                                {reqItem.status === 'Tryout Invited' && <Star className="w-3.5 h-3.5" />}
                                {reqItem.status === 'Pending Review' && <Clock className="w-3.5 h-3.5" />}
                                {reqItem.status === 'Declined' && <XCircle className="w-3.5 h-3.5" />}
                                <span>{reqItem.status}</span>
                              </span>
                            </div>

                            <p className="text-xs text-slate-700 leading-relaxed break-words">
                              {reqItem.pitch}
                            </p>

                            {reqItem.ownerNote && (
                              <p className="text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 mt-1">
                                Coach Note: {reqItem.ownerNote}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Platform Owner Team Management Controls */}
                {isOwner && (
                  <div className="rounded-2xl border-2 border-slate-900 bg-slate-950 text-white p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-black text-amber-300">
                          Team Owner Review Desk (Private Contact View)
                        </h4>
                        <p className="text-[11px] text-slate-300">
                          Review applicants, view private phone/email, and send Shabana FC call-ups.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void loadJoinRequests()}
                        className="min-h-[36px] px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold cursor-pointer"
                      >
                        Refresh
                      </button>
                    </div>

                    {ownerActionError && (
                      <div className="rounded-lg bg-red-900/60 border border-red-400 p-2.5 text-xs text-red-100 font-semibold">
                        {ownerActionError}
                      </div>
                    )}

                    {ownerRequests.length === 0 ? (
                      <p className="text-xs text-slate-400">No applications awaiting owner review yet.</p>
                    ) : (
                      <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                        {ownerRequests.map((item) => (
                          <div
                            key={item.id}
                            className="rounded-xl bg-slate-900 border border-slate-800 p-3 space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="font-black text-white">
                                #{item.preferredNumber} {item.playerName} ({item.position} · {item.city})
                              </span>
                              <span className="font-bold text-amber-300">{item.status}</span>
                            </div>

                            <div className="text-xs text-emerald-300 font-mono break-all">
                              Private Contact: {item.contactInfo || 'Not provided'}
                            </div>

                            <input
                              type="text"
                              maxLength={300}
                              value={ownerNotesById[item.id] ?? item.ownerNote ?? ''}
                              onChange={(e) =>
                                setOwnerNotesById((prev) => ({
                                  ...prev,
                                  [item.id]: e.target.value,
                                }))
                              }
                              placeholder="Optional coach note (e.g. Report to Kericho Green Stadium Saturday 9am)"
                              className="w-full min-h-[38px] rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
                            />

                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                disabled={reviewingId === item.id}
                                onClick={() => void handleOwnerReview(item.id, 'Approved')}
                                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-xs font-extrabold text-white cursor-pointer"
                              >
                                Approve Squad
                              </button>
                              <button
                                type="button"
                                disabled={reviewingId === item.id}
                                onClick={() => void handleOwnerReview(item.id, 'Tryout Invited')}
                                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-60 text-xs font-extrabold text-slate-950 cursor-pointer"
                              >
                                Invite Tryout
                              </button>
                              <button
                                type="button"
                                disabled={reviewingId === item.id}
                                onClick={() => void handleOwnerReview(item.id, 'Declined')}
                                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-xs font-extrabold text-white cursor-pointer"
                              >
                                Decline
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SCREEN 2: LIVE 30-SECOND MATCH ARENA */}
      {screen === 'PLAYING' && (
        <div className="space-y-4">
          {/* Live Scoreboard */}
          <div className="rounded-2xl bg-slate-950 text-white p-4 sm:p-5 shadow-xl border-2 border-emerald-600">
            <div className="flex items-center justify-between text-xs text-emerald-300 pb-3 border-b border-white/10">
              <span className="font-semibold flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-red-400" />
                {SHABANA_TEAM_INFO.stadium}
              </span>
              <span className="font-mono font-black text-amber-300 flex items-center gap-1.5 text-sm">
                <Timer className="w-4 h-4" />
                {String(secondsLeft).padStart(2, '0')}s
              </span>
            </div>

            <div className="grid grid-cols-3 items-center gap-2 pt-3 text-center">
              <div className="flex flex-col items-center gap-1">
                <div className="w-10 h-10 rounded-full bg-red-600 border-2 border-white flex items-center justify-center font-black text-xs">
                  SFC
                </div>
                <span className="font-black text-sm sm:text-base leading-tight">
                  Shabana FC
                </span>
                <span className="text-[11px] text-red-300">Kericho</span>
              </div>

              <div className="flex flex-col items-center">
                <div className="text-3xl sm:text-5xl font-black font-mono tabular-nums tracking-tight">
                  <span className="text-red-400">{shabanaScore}</span>
                  <span className="mx-2 text-slate-500">-</span>
                  <span className="text-emerald-300">{opponentScore}</span>
                </div>
                <span className="text-[11px] font-bold text-slate-400 mt-1">
                  30s LIVE MATCH
                </span>
              </div>

              <div className="flex flex-col items-center gap-1">
                <div
                  className="w-10 h-10 rounded-full border-2 border-white flex items-center justify-center font-black text-xs"
                  style={{ backgroundColor: selectedOpponent.jerseyHex }}
                >
                  {selectedOpponent.shortCode}
                </div>
                <span className="font-black text-sm sm:text-base leading-tight">
                  {selectedOpponent.name}
                </span>
                <span className="text-[11px] text-emerald-200">
                  Rating {selectedOpponent.rating}
                </span>
              </div>
            </div>
          </div>

          {/* Pitch Canvas + Big Goal/Assist/Tackle Celebration Animation */}
          <div className="relative rounded-2xl overflow-hidden border-2 border-emerald-800 bg-emerald-900 shadow-lg">
            <canvas
              ref={canvasRef}
              width={720}
              height={380}
              className="w-full h-[250px] sm:h-[340px] block"
            />

            {/* Big Animated Celebration / Highlight Overlay */}
            {activeBanner && (
              <div
                key={activeBanner.id}
                className="pointer-events-none absolute inset-x-3 sm:inset-x-8 top-1/2 -translate-y-1/2 z-20 animate-in zoom-in-95 fade-in duration-200"
              >
                <div
                  className={`rounded-2xl p-4 sm:p-6 text-center text-white shadow-2xl border-2 ${
                    activeBanner.kind === 'goal'
                      ? 'bg-gradient-to-r from-red-700 via-red-600 to-emerald-700 border-amber-300 scale-105'
                      : activeBanner.kind === 'assist'
                      ? 'bg-gradient-to-r from-emerald-800 to-emerald-600 border-amber-300'
                      : activeBanner.kind === 'tackle'
                      ? 'bg-gradient-to-r from-slate-900 via-emerald-900 to-red-800 border-white'
                      : 'bg-slate-900/95 border-slate-400'
                  }`}
                >
                  <div className="text-lg sm:text-2xl font-black tracking-tight drop-shadow">
                    {activeBanner.title}
                  </div>
                  <div className="text-xs sm:text-sm font-semibold text-amber-100 mt-1">
                    {activeBanner.subtitle}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Mobile-First Big Tactical Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              disabled={actionCooldownMs > 0}
              onClick={() => handleManualAction('attack')}
              className="min-h-[56px] px-4 py-3 rounded-2xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-black text-sm shadow-md flex items-center justify-center gap-2.5 active:scale-95 transition-all cursor-pointer"
            >
              <Flame className="w-5 h-5 shrink-0 text-amber-300" />
              <div className="text-left">
                <div className="leading-tight">Attack: Øçs Gîdêøñ #9</div>
                <div className="text-[11px] font-semibold text-red-100">
                  Star Striker Shoot (SPD 95 · PWR 92)
                </div>
              </div>
            </button>

            <button
              type="button"
              disabled={actionCooldownMs > 0}
              onClick={() => handleManualAction('assist')}
              className="min-h-[56px] px-4 py-3 rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-black text-sm shadow-md flex items-center justify-center gap-2.5 active:scale-95 transition-all cursor-pointer"
            >
              <Zap className="w-5 h-5 shrink-0 text-amber-300" />
              <div className="text-left">
                <div className="leading-tight">Assist: Yoyo #7</div>
                <div className="text-[11px] font-semibold text-emerald-100">
                  Wing Cross (Speed 90)
                </div>
              </div>
            </button>

            <button
              type="button"
              disabled={actionCooldownMs > 0}
              onClick={() => handleManualAction('tackle')}
              className="min-h-[56px] px-4 py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-black text-sm shadow-md flex items-center justify-center gap-2.5 border-2 border-red-500 active:scale-95 transition-all cursor-pointer"
            >
              <Shield className="w-5 h-5 shrink-0 text-red-400" />
              <div className="text-left">
                <div className="leading-tight">Tackle: Capt. Echaa #3</div>
                <div className="text-[11px] font-semibold text-slate-300">
                  Captain Block (Power 85)
                </div>
              </div>
            </button>
          </div>

          {/* Live Commentary Feed */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-slate-700">
              <span>Live Kericho Green Stadium Commentary</span>
              <span className="font-mono text-emerald-700 tabular-nums">
                Possession {matchStats.possession}% · Shots {matchStats.shots}
              </span>
            </div>
            <div className="max-h-48 overflow-y-auto space-y-2">
              {highlights.map((item) => (
                <div
                  key={item.id}
                  className={`rounded-xl p-2.5 border text-xs ${
                    item.type === 'goal'
                      ? 'bg-red-50 border-red-300 text-red-950'
                      : item.type === 'assist'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                      : item.type === 'tackle'
                      ? 'bg-slate-100 border-slate-300 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-bold">
                    <span>{item.headline}</span>
                    <span className="font-mono text-[11px] shrink-0">{item.second}s</span>
                  </div>
                  <p className="text-[11px] opacity-85 mt-0.5">{item.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SCREEN 3: FULL TIME & COIN REWARD */}
      {screen === 'FULL_TIME' && (
        <div className="rounded-2xl border-2 border-emerald-700 bg-white p-5 sm:p-8 shadow-xl space-y-6">
          <div className="text-center space-y-2">
            <div
              className={`w-16 h-16 mx-auto rounded-2xl flex items-center justify-center shadow-md ${
                matchOutcome === 'VICTORY'
                  ? 'bg-emerald-700 text-amber-300'
                  : matchOutcome === 'DRAW'
                  ? 'bg-amber-500 text-white'
                  : 'bg-red-600 text-white'
              }`}
            >
              <Trophy className="w-8 h-8" />
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-slate-950">
              {matchOutcome === 'VICTORY'
                ? 'Full Time! Shabana FC Wins!'
                : matchOutcome === 'DRAW'
                ? 'Full Time! Hard-Fought Draw'
                : 'Full Time! Keep Pushing Shabana!'}
            </h2>
            <p className="text-sm text-slate-600">
              {SHABANA_TEAM_INFO.stadium} · {SHABANA_TEAM_INFO.city}
            </p>
          </div>

          {/* Final Scoreboard */}
          <div className="max-w-lg mx-auto rounded-2xl bg-slate-950 text-white p-5 flex items-center justify-between text-center">
            <div className="flex-1">
              <div className="font-black text-red-400 text-base">Shabana FC</div>
              <div className="text-xs text-slate-400">Kericho</div>
            </div>
            <div className="text-4xl sm:text-5xl font-black font-mono tabular-nums px-4">
              {shabanaScore} - {opponentScore}
            </div>
            <div className="flex-1">
              <div className="font-black text-emerald-300 text-base">
                {selectedOpponent.name}
              </div>
              <div className="text-xs text-slate-400">{selectedOpponent.city}</div>
            </div>
          </div>

          {/* Reward Banner */}
          <div className="max-w-lg mx-auto rounded-2xl bg-gradient-to-r from-emerald-800 to-red-700 text-white p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Coins className="w-8 h-8 text-amber-300 shrink-0" />
              <div>
                <div className="text-xs font-bold text-emerald-100">
                  Match Coins Rewarded
                </div>
                <div className="text-2xl font-black font-mono tabular-nums text-amber-300">
                  +{lastCoinsEarned} Coins
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs text-emerald-100">Total League Coins</div>
              <div className="text-lg font-black font-mono tabular-nums">
                {leagueStats.coins} Coins
              </div>
            </div>
          </div>

          {/* Key Trio Stat Cards (#3, #9, #7) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-3xl mx-auto">
            <div className="rounded-xl border border-red-200 bg-red-50/70 p-3.5 flex items-center gap-3">
              <JerseyKitSvg number={9} highlight size="sm" />
              <div>
                <div className="font-black text-sm text-slate-900">
                  #9 Øçs Gîdêøñ
                </div>
                <div className="text-xs text-red-800 font-semibold">
                  {matchStats.goalsByGideon} Goal(s) · Star Player
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 flex items-center gap-3">
              <JerseyKitSvg number={7} highlight size="sm" />
              <div>
                <div className="font-black text-sm text-slate-900">#7 Yoyo</div>
                <div className="text-xs text-emerald-800 font-semibold">
                  {matchStats.assistsByYoyo} Assist(s) · Speed 90
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-300 bg-slate-50 p-3.5 flex items-center gap-3">
              <JerseyKitSvg number={3} highlight size="sm" />
              <div>
                <div className="font-black text-sm text-slate-900">#3 Echaa</div>
                <div className="text-xs text-slate-700 font-semibold">
                  {matchStats.tacklesByEchaa} Tackle(s) · Captain
                </div>
              </div>
            </div>
          </div>

          {/* Big Mobile-First Replay / Change Opponent Actions */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={startMatch}
              className="w-full sm:w-auto min-h-[52px] px-8 py-3 rounded-2xl bg-red-600 hover:bg-red-700 text-white font-black text-base shadow-lg flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-5 h-5" />
              <span>Play Again</span>
            </button>

            <button
              type="button"
              onClick={() => setScreen('HOME')}
              className="w-full sm:w-auto min-h-[52px] px-7 py-3 rounded-2xl bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-base shadow-md flex items-center justify-center gap-2 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
              <span>Shabana FC Home &amp; Opponents</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
