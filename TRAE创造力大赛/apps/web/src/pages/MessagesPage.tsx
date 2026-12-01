import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import PageHeader from '../components/PageHeader';
import { addDaysISO, fullDateLabel, relativeTime } from '../lib/format';
import { useDemo } from '../lib/store';

type Filter = 'all' | 'request' | 'trip';

interface FeedItem {
  id: string;
  type: 'request' | 'trip';
  title: string;
  copy: string;
  time: string;
  route: string;
  unread: boolean;
  icon: string;
  group: string;
}

function dayGroup(iso: string): string {
  const date = new Date(iso);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}` === addDaysISO(0) ? '今天' : '更早';
}

export default function MessagesPage() {
  const { user, trips, requests, readMessageIds, markMessageRead, markAllMessagesRead } = useDemo();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<Filter>('all');

  const items = useMemo<FeedItem[]>(() => {
    if (!user) return [];

    const list: FeedItem[] = [];

    requests
      .filter((request) => {
        const trip = trips.find((item) => item.id === request.tripId);
        return request.status === 'PENDING' && trip?.ownerId === user.id;
      })
      .forEach((request) => {
        const trip = trips.find((item) => item.id === request.tripId);
        if (!trip) return;
        const id = `request-${request.id}`;
        list.push({
          id,
          type: 'request',
          title: `${request.applicantName} 申请加入你的同行`,
          copy: `${trip.pickupPointName} → ${trip.destinationName} · 留言：${request.message ?? '未填写'}`,
          time: relativeTime(request.createdAt),
          route: `/trips/${trip.id}/requests`,
          unread: !readMessageIds.includes(id),
          icon: '申',
          group: dayGroup(request.createdAt),
        });
      });

    requests
      .filter((request) => request.applicantId === user.id && request.status !== 'WITHDRAWN')
      .forEach((request) => {
        const trip = trips.find((item) => item.id === request.tripId);
        if (!trip) return;
        const accepted = request.status === 'ACCEPTED';
        const id = `application-${request.id}`;
        list.push({
          id,
          type: accepted ? 'trip' : 'request',
          title: accepted
            ? '申请已通过，可以进入行程群'
            : request.status === 'DECLINED'
              ? '申请未通过'
              : '申请已提交，等待发起人确认',
          copy: `${trip.pickupPointName} → ${trip.destinationName} · ${fullDateLabel(trip.date)} ${trip.startTime}`,
          time: relativeTime(request.decidedAt ?? request.createdAt),
          route: `/trips/${trip.id}`,
          unread: false,
          icon: accepted ? '行' : '申',
          group: dayGroup(request.decidedAt ?? request.createdAt),
        });
      });

    return list.sort((a, b) => (a.group === b.group ? 0 : a.group === '今天' ? -1 : 1));
  }, [user, trips, requests, readMessageIds]);

  const unreadCount = items.filter((item) => item.unread).length;
  const visible = items.filter((item) =>
    filter === 'all' ? true : filter === 'request' ? item.type === 'request' : item.type === 'trip',
  );
  const groups = Array.from(new Set(visible.map((item) => item.group)));

  const open = (item: FeedItem) => {
    if (item.unread) markMessageRead(item.id);
    navigate(item.route);
  };

  return (
    <section className="page route-page" aria-label="消息">
      <PageHeader
        title="消息"
        right={
          unreadCount > 0 ? (
            <button className="inline-action" type="button" onClick={markAllMessagesRead}>
              全部已读
            </button>
          ) : undefined
        }
      />

      <div className="route-content">
        {!user && (
          <div className="notice-block" style={{ marginBottom: 14 }}>
            <strong>未登录：</strong>通知与申请提醒需要登录后读取。消息中心目前由申请状态派生，通知接口尚未接入。
            <button
              className="inline-action"
              type="button"
              onClick={() => navigate(`/login?returnTo=${encodeURIComponent('/messages')}`)}
            >
              去登录
            </button>
          </div>
        )}

        <p className="route-lead">申请提醒、同行变化和行程入口都在这里。</p>

        <div className="message-summary">
          <p>需要你留意的同行动态</p>
          <strong>{unreadCount} 条未读</strong>
        </div>

        <div className="segmented message-filter" aria-label="消息筛选">
          <button className="segment" type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
            全部
          </button>
          <button
            className="segment"
            type="button"
            aria-pressed={filter === 'request'}
            onClick={() => setFilter('request')}
          >
            申请
          </button>
          <button className="segment" type="button" aria-pressed={filter === 'trip'} onClick={() => setFilter('trip')}>
            行程
          </button>
        </div>

        {visible.length === 0 ? (
          <div className="empty-route">
            <h2>{user ? '还没有消息' : '登录后查看消息'}</h2>
            <p>{user ? '这个分类暂时没有通知。' : '通知与申请提醒需要登录后读取。'}</p>
            <button
              className="secondary-button"
              type="button"
              onClick={() =>
                navigate(user ? '/' : `/login?returnTo=${encodeURIComponent('/messages')}`)
              }
            >
              {user ? '去同行大厅' : '去登录'}
            </button>
          </div>
        ) : (
          groups.map((group) => (
            <section className="route-section" key={group}>
              <h2 className="message-group-label">
                {group}
                {group === '今天' && unreadCount > 0 ? ` · ${unreadCount} 条未读` : ''}
              </h2>
              <div className="message-list">
                {visible
                  .filter((item) => item.group === group)
                  .map((item) => (
                    <button
                      className="message-item"
                      type="button"
                      key={item.id}
                      onClick={() => open(item)}
                      aria-label={`${item.title}，${item.time}${item.unread ? '，未读' : ''}`}
                    >
                      <span className={`status-icon ${item.unread ? 'unread' : ''}`} aria-hidden="true">
                        {item.icon}
                      </span>
                      <span className="message-item-content">
                        <span className="message-item-title">{item.title}</span>
                        <span className="message-item-copy">{item.copy}</span>
                        <span className="message-item-meta">{item.time}</span>
                      </span>
                      {item.unread ? <span className="unread-dot" aria-label="未读" /> : <span />}
                    </button>
                  ))}
              </div>
            </section>
          ))
        )}
      </div>
    </section>
  );
}