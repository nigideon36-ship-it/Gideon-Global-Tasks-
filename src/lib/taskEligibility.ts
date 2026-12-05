import type { EastAfricaCountry } from './eastAfrica';
import type { TaskCategory } from '../types/tasks';

export type QuotaTierId = 'open';

export const OPEN_ACCESS_DAILY_LIMIT = 999;
export const IS_UNLIMITED_FREE_TASKS = true;
export const DAILY_DROP_HOUR_EAT = 0;
export const EAT_OFFSET_MS = 3 * 60 * 60 * 1000; // East Africa Time (Africa/Nairobi UTC+3, no DST)

export const DAILY_DROP_TASK_IDS: string[] = [
  'task-anno-101',
  'task-entry-201',
  'task-surv-301',
  'task-meme-401',
  'task-write-501',
  'task-micro-601',
  'task-surv-302',
  'task-anno-102',
  'task-micro-602',
  'task-creator-701',
  'task-creator-702',
  'task-creator-703',
  'task-creator-704',
  'task-surv-300',
  'task-surv-303',
  'task-micro-603',
  'task-surv-304',
];

export interface QuotaRule {
  tierId: QuotaTierId;
  name: string;
  priceKes: number;
  dailyLimit: number;
  dailyUnitLabel: string;
  shortRuleLabel: string;
}

export const OPEN_ACCESS_QUOTA_RULE: QuotaRule = {
  tierId: 'open',
  name: 'All Tasks Free · 24/7 Open Access (No Worker Pass)',
  priceKes: 0,
  dailyLimit: OPEN_ACCESS_DAILY_LIMIT,
  dailyUnitLabel: 'Unlimited free tasks 24/7',
  shortRuleLabel: '100% Free · All marketplace tasks open 24/7 · Merchant-set rewards',
};

export interface EatNowInfo {
  year: number;
  month: number;
  day: number;
  dateKey: string;
  hour: number;
  minute: number;
  second: number;
  isDropWindowOpen: boolean;
  msUntilNextDrop: number;
  nextDropLabel: string;
  eatTimeLabel: string;
  epochDay: number;
}

export function getEatNowInfo(now: Date = new Date()): EatNowInfo {
  const eatMs = now.getTime() + EAT_OFFSET_MS;
  const eatDate = new Date(eatMs);
  const year = eatDate.getUTCFullYear();
  const month = eatDate.getUTCMonth() + 1;
  const day = eatDate.getUTCDate();
  const hour = eatDate.getUTCHours();
  const minute = eatDate.getUTCMinutes();
  const second = eatDate.getUTCSeconds();

  const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const isDropWindowOpen = true;
  const epochDay = Math.floor(eatMs / 86400000);
  const msUntilNextDrop = 0;
  const eatTimeLabel = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')} EAT`;

  return {
    year,
    month,
    day,
    dateKey,
    hour,
    minute,
    second,
    isDropWindowOpen,
    msUntilNextDrop,
    nextDropLabel: 'Open 24/7 (All Tasks Free)',
    eatTimeLabel,
    epochDay,
  };
}

export function formatCountdownHms(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getTodayDateKey(date: Date = new Date()): string {
  return getEatNowInfo(date).dateKey;
}

export function getDailyDroppedTaskId(
  tasksOrIds: Array<{ id: string; spotsRemaining?: number } | string>,
  date: Date = new Date()
): string | null {
  if (!Array.isArray(tasksOrIds) || tasksOrIds.length === 0) return null;

  const normalized = tasksOrIds.map((item) =>
    typeof item === 'string' ? { id: item, spotsRemaining: 1 } : item
  );
  const withSpots = normalized.filter((t) => t.id && (t.spotsRemaining ?? 1) > 0);
  const pool = (withSpots.length > 0 ? withSpots : normalized).map((t) => t.id).filter(Boolean);
  if (pool.length === 0) return null;

  const { epochDay } = getEatNowInfo(date);
  const idx = ((epochDay % pool.length) + pool.length) % pool.length;
  return pool[idx];
}

export interface TaskEligibilityResult {
  allowed: boolean;
  rule: QuotaRule;
  reasonCode?: 'BEFORE_8AM_DROP' | 'NOT_TODAY_DROP' | 'DAILY_LIMIT_REACHED';
  reason?: string;
}

export function evaluateTaskEligibility(_params: {
  taskId?: string;
  droppedTaskId?: string | null;
  now?: Date;
  taskReward: number;
  taskCategory?: TaskCategory;
  completedTodayCount: number;
  isOwner?: boolean;
  country?: EastAfricaCountry;
}): TaskEligibilityResult {
  return { allowed: true, rule: OPEN_ACCESS_QUOTA_RULE };
}

