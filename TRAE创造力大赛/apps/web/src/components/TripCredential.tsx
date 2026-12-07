import { Link } from 'react-router-dom';
import type { TripRecord } from '../lib/types';
import { LUGGAGE_LABEL, fullDateLabel, remainSeats, timeRange } from '../lib/format';
import { tripStatusMeta } from './StatusTag';
import SeatRail from './SeatRail';

interface TripCredentialProps {
  trip: TripRecord;
  serial?: string;
  compact?: boolean;
}

export default function TripCredential({ trip, serial = '同行计划', compact = false }: TripCredentialProps) {
  const remain = remainSeats(trip.capacity, trip.members.length);
  const status = tripStatusMeta(trip);

  return (
    <Link
      to={`/trips/${trip.id}`}
      className="credential"
      aria-label={`查看${fullDateLabel(trip.date)}${timeRange(trip.startTime, trip.endTime)}，${trip.pickupPointName}前往${trip.destinationName}，${status.text}`}
    >
      <span className="credential-top">
        <span className="credential-meta">
          {serial} · {fullDateLabel(trip.date)}
        </span>
        <span className={`status-tag ${status.tone}`}>{status.text}</span>
      </span>
      <span className="time-window">{timeRange(trip.startTime, trip.endTime)}</span>
      <span className="trip-route">
        {trip.pickupPointName} <span aria-hidden="true">→</span> {trip.destinationName}
      </span>
      <span className="trip-facts">
        {trip.latestArrival && <span>最晚 {trip.latestArrival} 到达</span>}
        <span>{LUGGAGE_LABEL[trip.luggage]}</span>
        <span>发起人 {trip.ownerName}</span>
      </span>
      {!compact && (
        <>
          <hr className="credential-rule" />
          <span className="seat-caption">
            <span>同行席位</span>
            <strong>
              已占 {trip.members.length} 席 · 还差 {remain} 人
            </strong>
          </span>
          <SeatRail members={trip.members} capacity={trip.capacity} />
        </>
      )}
    </Link>
  );
}