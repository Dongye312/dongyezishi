import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import BottomSheet from '../components/BottomSheet';
import PageHeader from '../components/PageHeader';
import { fullDateLabel, relativeTime, remainSeats, timeRange } from '../lib/format';
import { useDemo } from '../lib/store';

export default function RequestsPage() {
  const { tripId } = useParams();
  const { user, trips, requests, decide } = useDemo();
  const [tab, setTab] = useState<'pending' | 'accepted'>('pending');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  const trip = trips.find((item) => item.id === tripId);

  if (!trip) {
    return (
      <section className="page route-page" aria-label="申请审批">
        <PageHeader title="申请审批" backTo="/me" />
        <div className="route-content">
          <div className="empty-route">
            <h2>页面不存在或已结束</h2>
            <p>该行程可能已失效，或链接地址不正确。</p>
            <Link className="primary-button" to="/me">
              返回我的
            </Link>
          </div>
        </div>
      </section>
    );
  }

  if (!user || trip.ownerId !== user.id) {
    return (
      <section className="page route-page" aria-label="申请审批">
        <PageHeader title="申请审批" backTo={`/trips/${trip.id}`} />
        <div className="route-content">
          <div className="notice-block">
            只有这条计划的发起人可以查看申请。为保护隐私，此页面不显示申请人信息。
          </div>
          <Link className="primary-button" to={`/trips/${trip.id}`} style={{ width: '100%' }}>
            返回行程
          </Link>
        </div>
      </section>
    );
  }

  const remain = remainSeats(trip.capacity, trip.members.length);
  const pending = requests.filter((request) => request.tripId === trip.id && request.status === 'PENDING');
  const accepted = requests.filter((request) => request.tripId === trip.id && request.status === 'ACCEPTED');
  const shown = tab === 'pending' ? pending : accepted;
  const confirmRequest = confirmId ? requests.find((request) => request.id === confirmId) : undefined;
  const startAt = new Date(`${trip.date}T${trip.startTime}:00+08:00`).getTime();
  const windowStarted = Number.isFinite(startAt) && startAt <= Date.now();
  const canDecide = trip.status === 'RECRUITING' && !windowStarted;
  const statusLabel =
    {
      RECRUITING: '招募中',
      LOCKED: '已锁定',
      IN_PROGRESS: '进行中',
      COMPLETED: '已完成',
      CANCELED: '已取消',
      EXPIRED: '已过期',
    }[trip.status] ?? trip.status;

  const accept = async (requestId: string) => {
    const result = await decide(requestId, 'ACCEPTED');
    if (!result.ok) {
      setActionError(
        result.error === 'FULL'
          ? '就在刚才，这趟同行已满员。当前申请没有通过。'
          : result.message ?? '操作没有完成，请稍后重试。',
      );
      setConfirmId(null);
      return;
    }
    setActionError('');
    setConfirmId(null);
  };

  return (
    <section className="page route-page" aria-label="申请审批">
      <PageHeader title="申请审批" backTo={`/trips/${trip.id}`} />

      <div className="route-content">
        <p className="route-lead">查看申请留言并核对剩余席位。接受后才会开放行程群。</p>

        <div className="chat-credential">
          <strong>
            {trip.pickupPointName} → {trip.destinationName}
          </strong>
          <p>
            {fullDateLabel(trip.date)} · {timeRange(trip.startTime, trip.endTime)}
            {trip.latestArrival ? ` · 最晚 ${trip.latestArrival} 到达` : ''}
          </p>
          <p>开放 {remain} 个席位 · {trip.capacity} 人计划</p>
        </div>

        <div className="segmented" style={{ marginTop: 16 }}>
          <button
            className="segment"
            type="button"
            data-request-tab="pending"
            aria-pressed={tab === 'pending'}
            onClick={() => setTab('pending')}
          >
            待处理 <span className="tab-count">{pending.length}</span>
          </button>
          <button
            className="segment"
            type="button"
            data-request-tab="accepted"
            aria-pressed={tab === 'accepted'}
            onClick={() => setTab('accepted')}
          >
            已通过 <span className="tab-count">{accepted.length}</span>
          </button>
        </div>

        {!canDecide && (
          <div className="notice-block warning" style={{ marginTop: 12 }}>
            {windowStarted && trip.status === 'RECRUITING'
              ? '出发时间窗已开始，不能再处理新的申请。'
              : `行程当前状态为「${statusLabel}」，不能再处理新的申请。`}
          </div>
        )}

        {actionError && (
          <div className="notice-block error" style={{ marginTop: 12 }} role="alert">
            {actionError}
          </div>
        )}

        <section className="route-section">
          <h2 className="route-heading">{tab === 'accepted' ? '已通过的同行者' : '待确认申请'}</h2>
          {shown.length > 0 ? (
            <div className="plain-list">
              {shown.map((request) => (
                <article className="plain-row" style={{ display: 'block' }} key={request.id}>
                  <div className="od-row">
                    <span className="member-initial">{request.applicantName.slice(0, 1)}</span>
                    <span className="od-fill">
                      <span className="member-name">{request.applicantName}</span>
                      <span className="member-role">
                        同行申请人 · {relativeTime(request.createdAt)}
                      </span>
                    </span>
                    <span className={`status-tag ${request.status === 'ACCEPTED' ? 'success' : 'warning'}`}>
                      {request.status === 'ACCEPTED' ? '已通过' : '待处理'}
                    </span>
                  </div>
                  {request.message && <p className="plain-row-copy">{request.message}</p>}
                  {request.status === 'PENDING' ? (
                    <div className="request-actions">
                      <button
                        className="primary-button"
                        type="button"
                        disabled={!canDecide}
                        onClick={() => {
                          setActionError('');
                          setConfirmId(request.id);
                        }}
                      >
                        接受申请
                      </button>
                      <button
                        className="inline-action danger"
                        type="button"
                        disabled={!canDecide}
                        onClick={() => void decide(request.id, 'DECLINED')}
                      >
                        拒绝
                      </button>
                    </div>
                  ) : (
                    <div style={{ marginTop: 10 }}>
                      <Link className="secondary-button" to={`/trips/${trip.id}/chat`}>
                        进入行程群
                      </Link>
                    </div>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-route">
              <h2>{tab === 'accepted' ? '还没有已通过的申请' : '还没有新的申请'}</h2>
              <p>新的申请会显示在这里。</p>
              <Link className="secondary-button" to={`/trips/${trip.id}`}>
                返回行程
              </Link>
            </div>
          )}
        </section>
      </div>

      <BottomSheet open={confirmId !== null} title="确认接受申请" onClose={() => setConfirmId(null)}>
        {confirmRequest && (
          <div>
            <div className="notice-block">
              接受 {confirmRequest.applicantName} 后，剩余席位将变为 {Math.max(remain - 1, 0)} 个。
              确认后双方才可进入行程群。
            </div>
            <div className="plain-list" style={{ marginTop: 16 }}>
              <button className="primary-button" type="button" onClick={() => accept(confirmRequest.id)}>
                确认接受
              </button>
              <button className="secondary-button" type="button" onClick={() => setConfirmId(null)}>
                再想想
              </button>
            </div>
          </div>
        )}
      </BottomSheet>
    </section>
  );
}