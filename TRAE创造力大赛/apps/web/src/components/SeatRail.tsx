import type { TripMember } from '../lib/types';

interface SeatRailProps {
  members: TripMember[];
  capacity: number;
}

/** 席位轨道:发起人蓝色、成员绿色、开放席位虚线 */
export default function SeatRail({ members, capacity }: SeatRailProps) {
  const filled = members.slice(0, capacity);
  const openCount = Math.max(capacity - filled.length, 0);

  return (
    <div
      className="seat-rail"
      role="img"
      aria-label={`席位情况：已占 ${filled.length} 席，剩余 ${openCount} 席`}
    >
      {filled.map((member) => (
        <span className="seat-unit" key={member.userId}>
          <span className={`seat-node ${member.role === 'OWNER' ? 'owner' : 'member'}`}>
            {member.name.slice(0, 1)}
          </span>
          <span className="seat-link" />
        </span>
      ))}
      {Array.from({ length: openCount }, (_, index) => (
        <span className="seat-unit" key={`open-${index}`}>
          <span className="seat-node open">+</span>
          <span className="seat-link" />
        </span>
      ))}
    </div>
  );
}