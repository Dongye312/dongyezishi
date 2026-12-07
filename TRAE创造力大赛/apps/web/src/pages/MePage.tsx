import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import BottomSheet from '../components/BottomSheet';
import PageHeader from '../components/PageHeader';
import TripCredential from '../components/TripCredential';
import { remainSeats } from '../lib/format';
import { useApp } from '../lib/store';
import type { TripRecord } from '../lib/types';

function myStatusText(trip: TripRecord, userId: string, requests: ReturnType<typeof useApp>['requests']) {
  const request = requests.find(
    (item) =>
      item.tripId === trip.id &&
      item.applicantId === userId &&
      item.status !== 'WITHDRAWN',
  );
  if (!request) return undefined;
  if (request.status === 'PENDING') return '等待发起人确认';
  if (request.status === 'ACCEPTED') return '已加入同行';
  if (request.status === 'DECLINED') return '申请未通过';
  return undefined;
}

export default function MePage() {
  const {
    user,
    trips,
    requests,
    notifications,
    logout,
    exportData,
    deleteAccount,
    deleteTripRecord,
  } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') === 'joined' ? 'joined' : 'created';
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null,
  );
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TripRecord | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  if (!user) return null;

  const handleExport = async () => {
    setBusy(true);
    setFeedback(null);
    const result = await exportData();
    setBusy(false);
    setFeedback(
      result.ok
        ? { tone: 'success', text: '导出文件已开始下载，文件在 24 小时内有效。' }
        : { tone: 'error', text: result.error ?? '导出失败，请稍后重试' },
    );
  };

  const handleDeleteTrip = async () => {
    if (!deleteTarget || deleteBusy) return;
    setDeleteBusy(true);
    setFeedback(null);
    const result = await deleteTripRecord(deleteTarget.id);
    setDeleteBusy(false);
    if (!result.ok) {
      setFeedback({ tone: 'error', text: result.error ?? '删除失败，请稍后重试' });
      return;
    }
    setDeleteTarget(null);
    setFeedback({ tone: 'success', text: '行程记录已删除。' });
  };

  const handleDeleteAccount = async () => {
    if (deletePassword.length < 8) {
      setDeleteError('请输入至少 8 位登录密码');
      return;
    }
    setBusy(true);
    setDeleteError(null);
    const result = await deleteAccount(deletePassword);
    setBusy(false);
    if (!result.ok) {
      setDeleteError(result.error ?? '删除失败，请稍后重试');
      return;
    }
    setDeleteOpen(false);
    setDeletePassword('');
    navigate('/');
  };

  const owned = trips.filter((trip) => trip.ownerId === user.id);
  const joined = trips.filter(
    (trip) => trip.ownerId !== user.id && trip.members.some((member) => member.userId === user.id),
  );
  const list = tab === 'created' ? owned : joined;

  const pendingCountOf = (tripId: string) =>
    requests.filter((request) => request.tripId === tripId && request.status === 'PENDING').length;
  const unread = notifications.filter((notification) => !notification.readAt).length;

  return (
    <section className="page route-page" aria-label="我的">
      <PageHeader title="我的" backTo="/" />

      <div className="route-content">
        <div className="profile-band">
          <span className="profile-initial">{user.name.slice(0, 1)}</span>
          <span className="od-fill">
            <span className="member-name">{user.name}</span>
            <span className="profile-meta">
              {user.schoolName
                ? `${user.schoolName}${user.campusName ? ` · ${user.campusName}` : ''}`
                : '校园用户'}
            </span>
          </span>
        </div>

        <div className="my-overview" aria-label="我的同行概况">
          <div className="my-overview-item">
            <strong>{owned.length}</strong>
            <span>我发布的计划</span>
          </div>
          <div className="my-overview-item">
            <strong>{joined.length}</strong>
            <span>我加入的同行</span>
          </div>
        </div>

        <section className="route-section">
          <div className="my-list-heading">
            <h2 className="route-heading">我的行程</h2>
            <span>行程记录</span>
          </div>
          <div className="segmented my-tabs" aria-label="我的行程分类">
            <button
              className="segment"
              type="button"
              aria-pressed={tab === 'created'}
              onClick={() => setSearchParams({ tab: 'created' })}
            >
              我发布的 <span className="tab-count">{owned.length}</span>
            </button>
            <button
              className="segment"
              type="button"
              aria-pressed={tab === 'joined'}
              onClick={() => setSearchParams({ tab: 'joined' })}
            >
              我加入的 <span className="tab-count">{joined.length}</span>
            </button>
          </div>

          <div style={{ marginTop: 12 }}>
            {list.length > 0 ? (
              <div className="my-trip-list">
                {list.map((trip) => {
                  const isOwner = trip.ownerId === user.id;
                  const status = isOwner ? undefined : myStatusText(trip, user.id, requests);
                  const isAccepted =
                    isOwner || trip.members.some((member) => member.userId === user.id);
                  const remain = remainSeats(trip.capacity, trip.members.length);
                  const pending = pendingCountOf(trip.id);
                  const terminal = ['COMPLETED', 'CANCELED', 'EXPIRED'].includes(trip.status);
                  return (
                    <article className="my-trip" key={trip.id}>
                      <div>
                        <TripCredential trip={trip} compact />
                      </div>
                      <div className="my-trip-actions">
                        {isOwner ? (
                          <>
                            <Link className="inline-action" to={`/trips/${trip.id}/requests`}>
                              管理申请{pending > 0 ? `（${pending}）` : ''}
                            </Link>
                            <Link className="inline-action" to={`/trips/${trip.id}`}>
                              行程详情
                            </Link>
                          </>
                        ) : isAccepted ? (
                          <Link className="inline-action" to={`/trips/${trip.id}/chat`}>
                            进入行程群
                          </Link>
                        ) : (
                          <Link className="inline-action" to={`/trips/${trip.id}`}>
                            {status ?? '查看申请'}
                          </Link>
                        )}
                        {isOwner && remain === 0 && <span className="inline-action" style={{ opacity: 0.65 }}>已满员</span>}
                        {terminal && (
                          <button
                            className="inline-action"
                            type="button"
                            style={{ color: 'var(--signal-red)' }}
                            onClick={() => setDeleteTarget(trip)}
                          >
                            删除记录
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="empty-route">
                <h2>{tab === 'created' ? '还没有发布计划' : '还没有加入同行'}</h2>
                <p>
                  {tab === 'created'
                    ? '写清路线与出发时间，让同校同学找到你的计划。'
                    : '从同行大厅找到合适的计划，提交申请后在这里查看进度。'}
                </p>
                <Link className="primary-button" to={tab === 'created' ? '/trips/new' : '/'}>
                  {tab === 'created' ? '发布计划' : '去同行大厅'}
                </Link>
              </div>
            )}
          </div>
        </section>

        {feedback && (
          <div className={`notice-block ${feedback.tone}`} role="status" style={{ marginTop: 14 }}>
            {feedback.text}
          </div>
        )}

        <h2 className="setting-heading">账号与帮助</h2>
        <div className="setting-list">
          <button className="setting-row" type="button" onClick={() => navigate('/messages')}>
            <span>
              消息中心
              {unread > 0 && <strong className="settings-badge">{unread > 9 ? '9+' : unread}</strong>}
              <small>申请提醒与行程变化</small>
            </span>
          </button>
          <button className="setting-row" type="button" onClick={() => navigate('/help')}>
            <span>
              帮助与安全
              <small>出行边界与求助方式</small>
            </span>
          </button>
          <button
            className="setting-row"
            type="button"
            disabled={busy}
            onClick={() => void handleExport()}
          >
            <span>
              个人信息导出
              <small>生成账号、行程、申请与消息的 JSON 文件</small>
            </span>
          </button>
          <button
            className="setting-row"
            type="button"
            onClick={() => {
              setDeleteOpen(true);
              setDeletePassword('');
              setDeleteError(null);
            }}
          >
            <span style={{ color: 'var(--signal-red)' }}>
              删除账号
              <small>进行中的行程会被取消，操作不可恢复</small>
            </span>
          </button>
          <button
            className="setting-row"
            type="button"
            onClick={() => {
              void logout();
              navigate('/');
            }}
          >
            <span>
              退出登录
              <small>结束当前会话</small>
            </span>
          </button>
        </div>
      </div>

      <BottomSheet
        open={deleteOpen}
        title="删除账号？"
        onClose={() => {
          if (busy) return;
          setDeleteOpen(false);
          setDeletePassword('');
          setDeleteError(null);
        }}
      >
        <p className="route-lead">
          删除后将清除你的账号资料、进行中行程与同行关系，并立即退出登录。该操作不可恢复。
        </p>
        <div className="form-field">
          <label htmlFor="delete-password">输入登录密码确认</label>
          <input
            id="delete-password"
            type="password"
            autoComplete="current-password"
            value={deletePassword}
            onChange={(event) => setDeletePassword(event.target.value)}
          />
        </div>
        {deleteError && (
          <div className="notice-block error" role="alert" style={{ marginTop: 12 }}>
            {deleteError}
          </div>
        )}
        <div className="plain-list" style={{ marginTop: 16 }}>
          <button
            className="secondary-button"
            type="button"
            disabled={busy}
            style={{ color: 'var(--signal-red)', borderColor: '#edc7c1' }}
            onClick={() => void handleDeleteAccount()}
          >
            {busy ? '正在删除…' : '确认删除账号'}
          </button>
          <button
            className="secondary-button"
            type="button"
            disabled={busy}
            onClick={() => setDeleteOpen(false)}
          >
            取消
          </button>
        </div>
      </BottomSheet>

      <BottomSheet
        open={deleteTarget !== null}
        title="删除这条行程记录？"
        onClose={() => {
          if (deleteBusy) return;
          setDeleteTarget(null);
        }}
      >
        <p className="route-lead">
          删除后这条记录会从「我的行程」中移除，且无法恢复。
          {deleteTarget && deleteTarget.ownerId === user.id
            ? '关联的申请与群聊记录也会一并清除。'
            : '你只是从自己的列表中移除这条记录，发起人的行程不受影响。'}
        </p>
        <div className="plain-list" style={{ marginTop: 16 }}>
          <button
            className="secondary-button"
            type="button"
            disabled={deleteBusy}
            style={{ color: 'var(--signal-red)', borderColor: '#edc7c1' }}
            onClick={() => void handleDeleteTrip()}
          >
            {deleteBusy ? '正在删除…' : '确认删除'}
          </button>
          <button
            className="secondary-button"
            type="button"
            disabled={deleteBusy}
            onClick={() => setDeleteTarget(null)}
          >
            取消
          </button>
        </div>
      </BottomSheet>
    </section>
  );
}