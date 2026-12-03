import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import ApiStatusBanner from '../components/ApiStatusBanner';
import TripCredential from '../components/TripCredential';
import { addDaysISO, dayLabel, fullDateLabel } from '../lib/format';
import { useDemo } from '../lib/store';

type DateFilter = 'tomorrow' | 'after' | 'all';
type TimeFilter = 'all' | 'morning' | 'noon' | 'afternoon';

const TIME_OPTIONS: Array<{ value: TimeFilter; label: string }> = [
  { value: 'all', label: '全部时间' },
  { value: 'morning', label: '11:00–12:00' },
  { value: 'noon', label: '12:00–13:00' },
  { value: 'afternoon', label: '13:00 以后' },
];

/** 位置匹配:忽略空白、大小写和常见标点,支持双向包含 */
function placeMatches(query: string, ...targets: Array<string | undefined>): boolean {
  const normalize = (value: string) =>
    value
      .toLocaleLowerCase()
      .replace(/[\s,，。.、·\-—_\/\\()（）【】[\]]/g, '');
  const normalizedQuery = normalize(query);
  if (!normalizedQuery) return true;
  return targets.some((target) => {
    const normalizedTarget = normalize(target ?? '');
    return (
      normalizedTarget.length > 0 &&
      (normalizedTarget.includes(normalizedQuery) || normalizedQuery.includes(normalizedTarget))
    );
  });
}

function timeMatches(start: string, filter: TimeFilter): boolean {
  if (filter === 'all') return true;
  const minutes = Number(start.slice(0, 2)) * 60 + Number(start.slice(3, 5));
  if (filter === 'morning') return minutes < 720;
  if (filter === 'noon') return minutes >= 720 && minutes < 780;
  return minutes >= 780;
}

export default function HomePage() {
  const { user, trips } = useDemo();
  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [keyword, setKeyword] = useState('');
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('all');
  const [meetupQuery, setMeetupQuery] = useState('');

  const visibleTrips = useMemo(() => {
    const targetDate = dateFilter === 'after' ? addDaysISO(2) : addDaysISO(1);
    return trips
      .filter((trip) => trip.status === 'RECRUITING' || trip.status === 'LOCKED')
      .filter((trip) => (dateFilter === 'all' ? true : trip.date === targetDate))
      .filter((trip) => placeMatches(keyword, trip.destinationName, trip.destinationDetail))
      .filter((trip) => timeMatches(trip.startTime, timeFilter))
      .filter((trip) => placeMatches(meetupQuery, trip.pickupPointName))
      .sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`));
  }, [trips, dateFilter, keyword, timeFilter, meetupQuery]);

  const clearFilters = () => {
    setDateFilter('all');
    setKeyword('');
    setTimeFilter('all');
    setMeetupQuery('');
  };

  const scope = dateFilter === 'all' ? '全部日期' : fullDateLabel(dateFilter === 'after' ? addDaysISO(2) : addDaysISO(1));
  const title = dateFilter === 'all' ? '最近，同路找同行' : `${dayLabel(addDaysISO(dateFilter === 'after' ? 2 : 1))}，同路找同行`;

  return (
    <section className="page hall-page" aria-label="同行大厅">
      <header>
        <div className="masthead">
          <div>
            <span className="wordmark">同站走</span>
            <span className="masthead-sub">同校同行 · 自行叫车</span>
          </div>
          <span className="campus-mark">
            {user ? user.campusName ?? user.schoolName ?? '校园用户' : '校园同行'}
          </span>
        </div>
        <ApiStatusBanner />
      </header>

      <div className="hall-scroll">
        <div className="hall-content">
          <p className="eyebrow">把时间与同行条件先核对清楚</p>
          <h1 className="page-title">{title}</h1>
          <p className="page-subtitle">同校学生发起 · 通过后再站内沟通</p>

          <div className="filters" aria-label="筛选同行计划">
            <label className="od-field">
              <span className="filter-label" hidden>
                出发日期
              </span>
              <select
                className="filter-control"
                aria-label="出发日期"
                value={dateFilter}
                onChange={(event) => setDateFilter(event.target.value as DateFilter)}
              >
                <option value="tomorrow">{fullDateLabel(addDaysISO(1))}</option>
                <option value="after">{fullDateLabel(addDaysISO(2))}</option>
                <option value="all">全部日期</option>
              </select>
            </label>
            <label className="od-field">
              <span className="filter-label" hidden>
                目的地
              </span>
              <input
                className="filter-control"
                type="search"
                autoComplete="off"
                aria-label="目的地，可自由输入"
                placeholder="任意目的地"
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
              />
            </label>
            <label className="od-field">
              <span className="filter-label" hidden>
                时间范围
              </span>
              <select
                className="filter-control"
                aria-label="出发时间范围"
                value={timeFilter}
                onChange={(event) => setTimeFilter(event.target.value as TimeFilter)}
              >
                {TIME_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="od-field">
              <span className="filter-label" hidden>
                集合点
              </span>
              <input
                className="filter-control"
                type="search"
                autoComplete="off"
                aria-label="集合点，可自由输入"
                placeholder="集合点，如：东门"
                value={meetupQuery}
                onChange={(event) => setMeetupQuery(event.target.value)}
              />
            </label>
          </div>

          <div className="results-head">
            <p className="results-count" aria-live="polite">
              {scope}符合条件的 <strong>{visibleTrips.length}</strong> 条计划
            </p>
            <button className="clear-filters" type="button" onClick={clearFilters}>
              清除筛选
            </button>
          </div>

          {visibleTrips.length > 0 ? (
            <>
              <div className="credential-list">
                {visibleTrips.map((trip, index) => (
                  <TripCredential
                    key={trip.id}
                    trip={trip}
                    serial={`同行计划 ${String(index + 1).padStart(2, '0')}`}
                  />
                ))}
              </div>
              <p className="list-endnote">计划由同校用户发起，出行安排由同行者自行确认</p>
            </>
          ) : (
            <section className="empty-state">
              <h2>{scope}没有匹配的同行计划</h2>
              <p>可以换个时间窗，或先发布自己的计划。</p>
              <div className="empty-actions">
                <Link className="primary-button" to="/trips/new">
                  发布我的计划
                </Link>
                <button className="secondary-button" type="button" onClick={clearFilters}>
                  清除筛选
                </button>
              </div>
            </section>
          )}
        </div>
      </div>
    </section>
  );
}