import type { LuggageLevel } from './types';

/** YYYY-MM-DD */
export function addDaysISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function dayLabel(iso: string): string {
  if (iso === addDaysISO(0)) return '今天';
  if (iso === addDaysISO(1)) return '明天';
  if (iso === addDaysISO(2)) return '后天';
  const parts = iso.split('-');
  const month = Number(parts[1] ?? 0);
  const day = Number(parts[2] ?? 0);
  return `${month} 月 ${day} 日`;
}

export function dateTime(date: string, time: string): Date {
  return new Date(`${date}T${time}:00`);
}

export function timeRange(start: string, end: string): string {
  return `${start}—${end}`;
}

/** 明天 · 12月1日 */
export function fullDateLabel(iso: string): string {
  const parts = iso.split('-');
  const month = Number(parts[1] ?? 0);
  const day = Number(parts[2] ?? 0);
  return `${dayLabel(iso)} · ${month}月${day}日`;
}

export function money(cents?: number): string {
  if (!cents) return '未填写';
  return `约 ¥${Math.round(cents / 100)}`;
}

export const LUGGAGE_LABEL: Record<LuggageLevel, string> = {
  NONE: '无行李',
  NORMAL: '普通行李',
  LARGE: '大件较多',
};

export function remainSeats(capacity: number, memberCount: number): number {
  return Math.max(capacity - memberCount, 0);
}

/** 相对时间:刚刚 / 5 分钟前 / 2 小时前 */
export function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  return `${Math.floor(hours / 24)} 天前`;
}