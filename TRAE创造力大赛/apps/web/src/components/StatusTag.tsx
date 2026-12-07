import type { TripRecord } from '../lib/types';
import { remainSeats } from '../lib/format';

export type StatusTone = 'warning' | 'success' | 'error' | 'muted';

export function tripStatusMeta(trip: TripRecord): { text: string; tone: StatusTone } {
  const remain = remainSeats(trip.capacity, trip.members.length);
  if (trip.status === 'CANCELED') return { text: '已取消', tone: 'error' };
  if (trip.status === 'EXPIRED') return { text: '已过期', tone: 'muted' };
  if (trip.status === 'COMPLETED') return { text: '已完成', tone: 'muted' };
  if (trip.status === 'IN_PROGRESS') return { text: '进行中', tone: 'success' };
  if (trip.status === 'LOCKED' || remain === 0) return { text: '已满员', tone: 'success' };
  return { text: `还差 ${remain} 人`, tone: 'warning' };
}

export default function StatusTag({ trip }: { trip: TripRecord }) {
  const meta = tripStatusMeta(trip);
  return <span className={`status-tag ${meta.tone}`}>{meta.text}</span>;
}