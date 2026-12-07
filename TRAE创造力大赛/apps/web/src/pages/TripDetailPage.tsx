import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import type { MeetingCardDto, RideState } from '@sameplace/contracts';
import BottomSheet from '../components/BottomSheet';
import MeetingCard from '../components/MeetingCard';
import PageHeader from '../components/PageHeader';
import SeatRail from '../components/SeatRail';
import ServiceNote from '../components/ServiceNote';
import StatusTag, { tripStatusMeta } from '../components/StatusTag';
import {
  LUGGAGE_LABEL,
  fullDateLabel,
  remainSeats,
  timeRange,
} from '../lib/format';
import { adaptTrip, apiRequest } from '../lib/api';
import { useApp } from '../lib/store';
import type { ApplyResult } from '../lib/store';
import type { TripRecord } from '../lib/types';

export default function TripDetailPage() {
  const { tripId } = useParams();
  const {
    user,
    trips,
    requests,
    api,
    apply,
    withdraw,
    pickupPoints,
    leaveTrip,
    cancelTrip,
    startTrip,
    completeTrip,
    loadMeetingCard,
    updateRideStatus,
  } = useApp();
  const navigate = useNavigate();
  const location = useLocation();

  const [sheetOpen, setSheetOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [formError, setFormError] = useState('');
  const [result, setResult] = useState<ApplyResult | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [actionError, setActionError] = useState('');
  const [confirmAction, setConfirmAction] = useState<'leave' | 'cancel' | null>(null);
  const [meetingCard, setMeetingCard] = useState<MeetingCardDto | null>(null);
  const [rideBusy, setRideBusy] = useState(false);
  const [rideError, setRideError] = useState('');
  const [detailTrip, setDetailTrip] = useState<TripRecord | null>(null);

  // 集合卡:仅成员可获取,非成员接口返回 404 时保持为空
  useEffect(() => {
    if (!tripId) return;
    let cancelled = false;
    const load = async () => {
      const card = await loadMeetingCard(tripId);
      if (!cancelled) setMeetingCard(card);
    };
    void load();
    const timer = api.datasetReady ? window.setInterval(() => void load(), 10000) : undefined;
    return () => {
      cancelled = true;
      if (timer) window.clearInterval(timer);
    };
  }, [api.datasetReady, tripId, loadMeetingCard]);

  // 详情按身份分级:未登录返回 401,访客只拿到脱敏成员信息
  useEffect(() => {
    if (!user || !tripId) {
      setDetailTrip(null);
      return;
    }
    let cancelled = false;
    apiRequest<{ trip: unknown }>(`/trips/${tripId}`)
      .then((body) => {
        if (!cancelled) setDetailTrip(adaptTrip(body.trip));
      })
      .catch(() => {
        if (!cancelled) setDetailTrip(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user, tripId]);

  const handleRideUpdate = async (state: RideState) => {
    if (!tripId) return;
    setRideError('');
    setRideBusy(true);
    const outcome = await updateRideStatus(tripId, state);
    setRideBusy(false);
    if (!outcome.ok) {
      setRideError(outcome.error ?? '叫车进度没有更新成功，请稍后重试。');
      return;
    }
    setMeetingCard(await loadMeetingCard(tripId));
  };

  const trip = detailTrip ?? trips.find((item) => item.id === tripId);

  if (!user) {
    return (
      <section className="page route-page" aria-label="行程详情">
        <PageHeader title="行程详情" backTo="/" />
        <div className="route-content">
          <div className="notice-block warning">
            <strong>登录后可查看同行详情</strong>
            <p>详情仅向同校用户展示路线、时间、人数与申请入口，不会展示手机号或微信。</p>
          </div>
          <div className="empty-route">
            <h2>需要登录</h2>
            <p>使用校园账号登录后即可查看这趟同行的完整信息。</p>
            <Link
              className="primary-button"
              to={`/login?returnTo=${encodeURIComponent(location.pathname)}`}
            >
              登录后查看
            </Link>
            <Link className="inline-action" to="/">
              返回同行大厅
            </Link>
          </div>
        </div>
      </section>
    );
  }

  if (!trip) {
    return (
      <section className="page route-page" aria-label="行程详情">
        <PageHeader title="行程详情" backTo="/" />
        <div className="route-content">
          <div className="empty-route">
            <h2>页面不存在或已结束</h2>
            <p>该行程可能已失效，或链接地址不正确。不会显示其他成员的私人信息。</p>
            <Link className="primary-button" to="/">
              返回同行大厅
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const isOwner = user?.id === trip.ownerId;
  const isMember = !!user && trip.members.some((member) => member.userId === user.id);
  const myRequest = user
    ? requests.find(
        (request) =>
          request.tripId === trip.id &&
          request.applicantId === user.id &&
          (request.status === 'PENDING' || request.status === 'ACCEPTED'),
      )
    : undefined;
  const remain = remainSeats(trip.capacity, trip.members.length);
  const pendingCount = requests.filter(
    (request) => request.tripId === trip.id && request.status === 'PENDING',
  ).length;
  const ownerTripCount = trips.filter((item) => item.ownerId === trip.ownerId).length;
  const owner = trip.members.find((member) => member.role === 'OWNER') ?? trip.members[0];
  const joined = trip.members.filter((member) => member.userId !== owner?.userId);
  const pickup = pickupPoints.find((point) => point.id === trip.pickupPointId);
  const status = tripStatusMeta(trip);

  const openApply = () => {
    if (!user) {
      navigate(`/login?returnTo=${encodeURIComponent(location.pathname)}`);
      return;
    }
    setResult(null);
    setFormError('');
    setMessage('');
    setAgreed(false);
    setSheetOpen(true);
  };

  const submitApply = async () => {
    if (trip.latestArrival && !agreed) {
      setFormError('请先确认你能在最晚到达时间前到齐。');
      return;
    }
    setFormError('');
    setResult(await apply(trip.id, message));
  };

  const runAction = async (action: 'leave' | 'cancel' | 'start' | 'complete') => {
    setActionError('');
    setBusyAction(true);
    const handler =
      action === 'leave'
        ? leaveTrip
        : action === 'cancel'
          ? cancelTrip
          : action === 'start'
            ? startTrip
            : completeTrip;
    const outcome = await handler(trip.id);
    setBusyAction(false);
    if (!outcome.ok) {
      setActionError(outcome.error ?? '操作没有完成，请稍后重试。');
    }
  };

  const renderDock = () => {
    if (isOwner) {
      const canManage = trip.status === 'RECRUITING' || trip.status === 'LOCKED';
      const inProgress = trip.status === 'IN_PROGRESS';
      return (
        <footer className="detail-dock">
          {canManage ? (
            <>
              <div id="detailSecondaryAction" style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                <Link className="secondary-button" to={`/trips/${trip.id}/requests`} style={{ flex: 1 }}>
                  管理申请{pendingCount > 0 ? `（${pendingCount}）` : ''}
                </Link>
                <button
                  className="primary-button"
                  type="button"
                  style={{ flex: 1 }}
                  disabled={busyAction}
                  onClick={() => void runAction('start')}
                >
                  确认出发
                </button>
              </div>
              <button
                className="inline-action danger"
                type="button"
                disabled={busyAction}
                onClick={() => setConfirmAction('cancel')}
              >
                取消这次同行
              </button>
              <p className="dock-hint">确认出发后不再接受新申请，行程群持续可用</p>
            </>
          ) : inProgress ? (
            <>
              <div id="detailSecondaryAction" style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                <Link className="secondary-button" to={`/trips/${trip.id}/chat`} style={{ flex: 1 }}>
                  进入行程群
                </Link>
                <button
                  className="primary-button"
                  type="button"
                  style={{ flex: 1 }}
                  disabled={busyAction}
                  onClick={() => void runAction('complete')}
                >
                  结束行程
                </button>
              </div>
              <p className="dock-hint">到齐后可结束行程，结束后群聊转为只读</p>
            </>
          ) : (
            <Link className="secondary-button" to={`/trips/${trip.id}/chat`} style={{ width: '100%' }}>
              查看行程群记录
            </Link>
          )}
          {actionError && (
            <p className="field-error" style={{ marginTop: 8 }}>
              {actionError}
            </p>
          )}
        </footer>
      );
    }

    if (isMember) {
      const canLeave = trip.status === 'RECRUITING' || trip.status === 'LOCKED';
      return (
        <footer className="detail-dock">
          <div id="detailSecondaryAction" style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <Link className="secondary-button" to={`/trips/${trip.id}/chat`} style={{ flex: 1 }}>
              进入行程群
            </Link>
            {canLeave && (
              <button
                className="inline-action danger"
                type="button"
                disabled={busyAction}
                onClick={() => setConfirmAction('leave')}
              >
                退出同行
              </button>
            )}
          </div>
          <p className="dock-hint">
            {canLeave
              ? '退出后余位会释放，请提前在行程群说明'
              : trip.status === 'IN_PROGRESS'
                ? '行程进行中，请在行程群确认集合与叫车'
                : '行程已结束，群聊只读'}
          </p>
          {actionError && (
            <p className="field-error" style={{ marginTop: 8 }}>
              {actionError}
            </p>
          )}
        </footer>
      );
    }

    if (myRequest?.status === 'PENDING') {
      return (
        <footer className="detail-dock">
          <div id="detailSecondaryAction" style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <button className="secondary-button" type="button" disabled style={{ flex: 1 }}>
              等待发起人确认
            </button>
            <button className="inline-action danger" type="button" onClick={() => void withdraw(myRequest.id)}>
              撤回申请
            </button>
          </div>
          <p className="dock-hint">发起人确认后，才会开放站内群聊</p>
        </footer>
      );
    }

    const full = remain === 0 || trip.status === 'LOCKED';
    const closed = trip.status !== 'RECRUITING';

    return (
      <footer className="detail-dock">
        <button className="primary-button" type="button" onClick={openApply} disabled={full || closed}>
          {closed ? '行程已结束招募' : full ? '同行已满员' : '申请加入'}
        </button>
        <p className="dock-hint">
          {full
            ? '当前没有开放席位，可返回查看其他计划'
            : closed
              ? '该行程已不可申请，可以查看其他同行计划'
              : '发起人确认后，才会开放站内群聊'}
        </p>
      </footer>
    );
  };

  const renderSheet = () => {
    if (result?.ok) {
      return (
        <div>
          <div className="notice-block success">
            <strong>申请已提交</strong>
            <br />
            只有发起人确认后，才会开放站内群聊。等待期间可以随时撤回。
          </div>
          <div className="plain-list" style={{ marginTop: 16 }}>
            <button
              className="primary-button"
              type="button"
              onClick={() => {
                setSheetOpen(false);
                navigate('/');
              }}
            >
              返回大厅
            </button>
            <button
              className="secondary-button"
              type="button"
              onClick={() => {
                setSheetOpen(false);
                navigate('/me?tab=joined');
              }}
            >
              查看我的申请
            </button>
          </div>
        </div>
      );
    }

    if (result && !result.ok) {
      if (result.error === 'CONFLICT') {
        return (
          <div>
            <div className="notice-block error">
              <strong>时间冲突：</strong>这个时间你已经有一条同行。先退出原计划，再申请这一条。
            </div>
            {result.conflictTrip && (
              <div className="chat-credential" style={{ marginTop: 12 }}>
                <strong>
                  {result.conflictTrip.pickupPointName} → {result.conflictTrip.destinationName}
                </strong>
                <p>
                  {fullDateLabel(result.conflictTrip.date)} ·{' '}
                  {timeRange(result.conflictTrip.startTime, result.conflictTrip.endTime)}
                </p>
              </div>
            )}
            <div className="plain-list" style={{ marginTop: 16 }}>
              {result.conflictTrip && (
                <Link
                  className="primary-button"
                  to={`/trips/${result.conflictTrip.id}`}
                  onClick={() => setSheetOpen(false)}
                >
                  查看已有行程
                </Link>
              )}
              <button className="secondary-button" type="button" onClick={() => setSheetOpen(false)}>
                取消申请
              </button>
            </div>
          </div>
        );
      }

      if (result.error === 'FULL') {
        return (
          <div>
            <div className="notice-block error">
              <strong>就在刚才，这趟同行已满员。</strong>
              <br />
              可以返回大厅查看相似计划，或发布自己的计划。
            </div>
            <div className="plain-list" style={{ marginTop: 16 }}>
              <Link className="primary-button" to="/" onClick={() => setSheetOpen(false)}>
                查看其他计划
              </Link>
              <Link className="secondary-button" to="/trips/new" onClick={() => setSheetOpen(false)}>
                发布我的计划
              </Link>
            </div>
          </div>
        );
      }

      return (
        <div>
          <div className="notice-block warning">
            {result.error === 'ALREADY'
              ? '你已经申请过这条行程，或已经是有效成员。'
              : '这条行程暂时无法申请。'}
          </div>
          <button
            className="secondary-button"
            type="button"
            style={{ width: '100%', marginTop: 16 }}
            onClick={() => setSheetOpen(false)}
          >
            知道了
          </button>
        </div>
      );
    }

    return (
      <div>
        <p className="route-lead">提交有上下文的同行申请；发起人确认前不会开放群聊。</p>
        <div className="chat-credential">
          <strong>
            {trip.pickupPointName} → {trip.destinationName}
          </strong>
          <p>
            {fullDateLabel(trip.date)} · {timeRange(trip.startTime, trip.endTime)}
            {trip.latestArrival ? ` · 最晚 ${trip.latestArrival} 到达` : ''}
          </p>
          <p>
            {status.text} · {LUGGAGE_LABEL[trip.luggage]}
          </p>
        </div>

        <div className="form-field" style={{ marginTop: 14 }}>
          <label htmlFor="join-name">姓名</label>
          <input id="join-name" value={user?.name ?? ''} readOnly />
          <p className="form-help">手机号与社交账号不会展示给其他同学。</p>
        </div>

        <div className="form-field">
          <label htmlFor="join-note">给发起人留言</label>
          <textarea
            id="join-note"
            maxLength={80}
            value={message}
            onChange={(event) => setMessage(event.target.value.slice(0, 80))}
            placeholder="介绍你的到达安排，不要填写联系方式"
          />
          <p className="form-help">最多 80 字，请勿留下手机号或社交账号。</p>
        </div>

        {trip.latestArrival && (
          <label className="check-row" style={{ marginTop: 14 }}>
            <input
              type="checkbox"
              checked={agreed}
              onChange={(event) => setAgreed(event.target.checked)}
            />
            <span className="plain-row-main">
              <span className="plain-row-title">我可以最晚 {trip.latestArrival} 到达</span>
              <span className="plain-row-copy">请按自己的实际情况确认。</span>
            </span>
          </label>
        )}

        {formError && <p className="field-error" style={{ marginTop: 10 }}>{formError}</p>}

        <div style={{ marginTop: 14 }}>
          <ServiceNote />
        </div>

        <button className="primary-button" type="button" style={{ width: '100%', marginTop: 16 }} onClick={submitApply}>
          提交申请
        </button>
      </div>
    );
  };

  return (
    <section className="page detail-page" aria-label="行程详情">
      <header className="inner-topbar">
        <Link className="topbar-button" to="/" aria-label="返回同行大厅">
          <svg
            className="od-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m15 18-6-6 6-6" />
          </svg>
        </Link>
        <h1 className="topbar-title">行程详情</h1>
        <Link className="inline-action" to="/help">
          帮助
        </Link>
      </header>

      <div className="detail-scroll">
        <div className="detail-statusline">
          <StatusTag trip={trip} />
          <span className="detail-date">{fullDateLabel(trip.date)}</span>
        </div>
        <p className="detail-time">{timeRange(trip.startTime, trip.endTime)}</p>
        <p className="arrive-note">
          {trip.latestArrival ? `最晚 ${trip.latestArrival} 到达目的地` : '出发前在站内确认到达时间'}
        </p>
        <div className="timeband" aria-label="出发时间窗与最晚到达时间">
          <div>
            <span className="timeband-label">出发时间窗</span>
            <span className="timeband-value">{timeRange(trip.startTime, trip.endTime)}</span>
          </div>
          <span className="timeband-divider" aria-hidden="true" />
          <div>
            <span className="timeband-label">最晚到达</span>
            <span className="timeband-value">{trip.latestArrival ?? '待确认'}</span>
          </div>
        </div>

        <section className="section">
          <h2 className="section-heading">集合与路线</h2>
          <div className="route-block">
            <div className="od-row-top">
              <div className="route-symbols" aria-hidden="true">
                <span className="route-dot" />
                <span className="route-stem" />
                <span className="route-dot destination" />
              </div>
              <div className="od-fill">
                <div className="route-point">
                  <span className="route-label">校园集合点</span>
                  <span className="route-name">{trip.pickupPointName}</span>
                </div>
                <div className="route-point">
                  <span className="route-label">共同目的地</span>
                  <span className="route-name">{trip.destinationName}</span>
                  {trip.destinationDetail && (
                    <span className="route-label" style={{ marginTop: 3 }}>
                      {trip.destinationDetail}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <p className="meetup-note">
              <strong>集合说明：</strong>
              {pickup?.description ?? '出发前在站内确认具体位置。'}
            </p>
            {trip.note && <p className="meetup-note">{trip.note}</p>}
          </div>
        </section>

        {(isOwner || isMember) && (
          <section className="section">
            <h2 className="section-heading">
              集合卡 <span className="section-kicker">集合信息与叫车进度</span>
            </h2>
            <MeetingCard
              card={meetingCard}
              canEdit={isOwner && trip.status === 'IN_PROGRESS'}
              busy={rideBusy}
              error={rideError}
              onUpdate={(state) => void handleRideUpdate(state)}
            />
          </section>
        )}

        <section className="section">
          <h2 className="section-heading">
            同行席位 <span className="section-kicker">最多 {trip.capacity} 位同行者</span>
          </h2>
          <div className="detail-seat-wrap">
            <div className="seat-caption">
              <strong>当前 {trip.members.length} 位同行者</strong>
              <span>开放 {remain} 个席位</span>
            </div>
            <SeatRail members={trip.members} capacity={trip.capacity} />
            <div
              className="seat-person-labels"
              aria-hidden="true"
              style={{ gridTemplateColumns: `repeat(${trip.capacity}, minmax(0, 1fr))` }}
            >
              {Array.from({ length: trip.capacity }, (_, index) => (
                <span key={index}>
                  {index === 0 ? '发起人' : index < trip.members.length ? '已加入' : '可申请'}
                </span>
              ))}
            </div>
          </div>
          <div className="members" style={{ marginTop: 10 }}>
            {owner && (
              <div className="member-row">
                <span className="member-initial">{owner.name.slice(0, 1)}</span>
                <span className="od-fill">
                  <span className="member-name">{owner.name}</span>
                  <span className="member-role">发起人 · 校园用户</span>
                </span>
                <span className="member-status">发起计划</span>
              </div>
            )}
            {joined.map((member) => (
              <div className="member-row" key={member.userId}>
                <span className="member-initial joined">{member.name.slice(0, 1)}</span>
                <span className="od-fill">
                  <span className="member-name">{member.name}</span>
                  <span className="member-role">已加入同行</span>
                </span>
                <span className="member-status">已通过</span>
              </div>
            ))}
          </div>
        </section>

        <section className="section">
          <h2 className="section-heading">出行信息</h2>
          <div className="fact-grid">
            <div className="fact-cell od-stat">
              <span className="fact-label">行李等级</span>
              <span className="fact-value">{LUGGAGE_LABEL[trip.luggage]}</span>
            </div>
            <div className="fact-cell od-stat">
              <span className="fact-label">同行人数</span>
              <span className="fact-value">
                {trip.members.length} / {trip.capacity} 人
              </span>
            </div>
            <div className="fact-cell od-stat">
              <span className="fact-label">招募状态</span>
              <span className="fact-value">{status.text}</span>
            </div>
          </div>
        </section>

        <section className="section">
          <h2 className="section-heading">计划发起人</h2>
          <div className="organizer">
            <span className="member-initial">{trip.ownerName.slice(0, 1)}</span>
            <span className="organizer-details">
              <span className="organizer-name">{trip.ownerName}</span>
              <span className="organizer-proof">校园用户 · 不是正式学籍实名认证</span>
            </span>
            <span className="initiated-count">
              公开发起
              <br />
              <strong style={{ color: 'var(--ink-950)', fontSize: 14, lineHeight: '20px' }}>
                {ownerTripCount} 次
              </strong>
            </span>
          </div>
        </section>

        <section className="section">
          <h2 className="section-heading">平台服务范围</h2>
          <p className="boundary-note">
            <strong>请注意：</strong>
            平台只负责同校同行撮合。出租车由参与者在第三方平台自行叫取，车费与乘车服务由第三方提供。
          </p>
        </section>
      </div>

      {renderDock()}

      <BottomSheet
        open={confirmAction !== null}
        title={confirmAction === 'cancel' ? '取消这次同行？' : '退出这次同行？'}
        onClose={() => setConfirmAction(null)}
      >
        <p className="route-lead">
          {confirmAction === 'cancel'
            ? '取消后所有已通过成员都会收到通知，待处理申请将失效，且无法恢复。'
            : '退出后你的名额会释放，发起人和其他成员会收到通知。'}
        </p>
        <div className="plain-list" style={{ marginTop: 16 }}>
          <button
            className="primary-button"
            type="button"
            disabled={busyAction}
            onClick={() => {
              const action = confirmAction;
              setConfirmAction(null);
              if (action) void runAction(action);
            }}
          >
            {confirmAction === 'cancel' ? '确认取消行程' : '确认退出同行'}
          </button>
          <button className="secondary-button" type="button" onClick={() => setConfirmAction(null)}>
            再想想
          </button>
        </div>
      </BottomSheet>

      <BottomSheet open={sheetOpen} title="申请加入" onClose={() => setSheetOpen(false)}>
        {renderSheet()}
      </BottomSheet>
    </section>
  );
}