import type { MeetingCardDto, RideState, TripStatus } from '@sameplace/contracts';

const RIDE_LABEL: Record<RideState, string> = {
  NOT_BOOKED: '未叫车',
  BOOKED: '已叫车',
  ARRIVED: '已到达上车点',
  DEPARTED: '已出发',
};

const RIDE_TONE: Record<RideState, string> = {
  NOT_BOOKED: 'muted',
  BOOKED: 'warning',
  ARRIVED: 'success',
  DEPARTED: 'success',
};

const STATUS_LABEL: Record<TripStatus, string> = {
  RECRUITING: '招募中',
  LOCKED: '已锁定',
  IN_PROGRESS: '进行中',
  COMPLETED: '已完成',
  CANCELED: '已取消',
  EXPIRED: '已过期',
};

const RIDE_ORDER: RideState[] = ['NOT_BOOKED', 'BOOKED', 'ARRIVED', 'DEPARTED'];

function shanghaiTime(iso: string | null): string {
  if (!iso) return '待确认';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '待确认';
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

interface MeetingCardProps {
  card: MeetingCardDto | null;
  canEdit: boolean;
  busy?: boolean;
  error?: string;
  onUpdate: (state: RideState) => void;
}

/** 集合卡:聚合集合点、时间窗、同行者与叫车进度,不展示同行码/车牌/定位 */
export default function MeetingCard({ card, canEdit, busy, error, onUpdate }: MeetingCardProps) {
  if (!card) return null;

  const ride = card.rideStatus?.state ?? 'NOT_BOOKED';
  const updatedAt = card.rideStatus ? shanghaiTime(card.rideStatus.updatedAt) : '';
  const tripTone = card.status === 'IN_PROGRESS' ? 'success' : card.status === 'RECRUITING' || card.status === 'LOCKED' ? 'warning' : 'muted';

  return (
    <section className="chat-credential" aria-label="集合卡">
      <div className="od-row">
        <strong>集合卡</strong>
        <span className="od-fill" />
        <span className={`status-tag ${tripTone}`}>{STATUS_LABEL[card.status]}</span>
      </div>
      <p>集合点：{card.pickupPointName}</p>
      <p>
        出发时间窗：{shanghaiTime(card.windowStart)}–{shanghaiTime(card.windowEnd)}
        {card.latestArrival ? ` · 最晚 ${shanghaiTime(card.latestArrival)} 到达` : ''}
      </p>
      <p>
        {card.members.length} 位有效同行者：{card.members.map((member) => member.name).join('、')}
      </p>

      <div className="od-row" style={{ marginTop: 8 }}>
        <span className="od-fill">
          叫车进度：<strong>{RIDE_LABEL[ride]}</strong>
          {updatedAt ? ` · ${updatedAt} 更新` : ''}
        </span>
        <span className={`status-tag ${RIDE_TONE[ride]}`}>{RIDE_LABEL[ride]}</span>
      </div>

      {canEdit && (
        <div className="od-row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
          {RIDE_ORDER.map((state) => (
            <button
              key={state}
              className="inline-action"
              type="button"
              aria-pressed={state === ride}
              disabled={busy || state === ride}
              onClick={() => onUpdate(state)}
            >
              {state === ride ? `当前：${RIDE_LABEL[state]}` : RIDE_LABEL[state]}
            </button>
          ))}
        </div>
      )}

      {error && <p className="field-error" style={{ marginTop: 8 }}>{error}</p>}

      <p className="form-help">
        叫车由同行者在第三方平台自行完成，平台只同步进度，不显示车牌、手机号或实时位置。
      </p>
    </section>
  );
}