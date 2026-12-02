import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import PageHeader from '../components/PageHeader';
import { addDaysISO, relativeTime } from '../lib/format';
import { useDemo } from '../lib/store';
import type { DemoNotification } from '../lib/types';

type Filter = 'all' | 'request' | 'trip';

interface FeedItem {
  id: string;
  type: 'request' | 'trip';
  title: string;
  copy: string;
  time: string;
  createdAt: string;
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

function metaFor(notification: DemoNotification): {
  type: 'request' | 'trip';
  icon: string;
  route: string;
} {
  switch (notification.type) {
    case 'REQUEST_RECEIVED':
      return {
        type: 'request',
        icon: '申',
        route: `/trips/${notification.tripId}/requests`,
      };
    case 'REQUEST_ACCEPTED':
      return { type: 'trip', icon: '行', route: `/trips/${notification.tripId}/chat` };
    case 'REQUEST_WITHDRAWN':
      return { type: 'request', icon: '申', route: `/trips/${notification.tripId}/requests` };
    case 'REQUEST_DECLINED':
      return { type: 'request', icon: '申', route: `/trips/${notification.tripId}` };
    case 'MESSAGE':
      return { type: 'trip', icon: '群', route: `/trips/${notification.tripId}/chat` };
    case 'MEMBER_LEFT':
      return { type: 'request', icon: '退', route: `/trips/${notification.tripId}/requests` };
    case 'TRIP_CANCELED':
      return { type: 'trip', icon: '取', route: `/trips/${notification.tripId}` };
    case 'TRIP_STARTED':
      return { type: 'trip', icon: '发', route: `/trips/${notification.tripId}/chat` };
    case 'TRIP_COMPLETED':
      return { type: 'trip', icon: '完', route: `/trips/${notification.tripId}/chat` };
    case 'TRIP_EXPIRED':
      return { type: 'trip', icon: '期', route: `/trips/${notification.tripId}` };
    default:
      return {
        type: 'trip',
        icon: '行',
        route: notification.tripId ? `/trips/${notification.tripId}` : '/',
      };
  }
}

export default function MessagesPage() {
  const { user, notifications, markNotificationRead, markAllNotificationsRead } = useDemo();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<Filter>('all');

  const items = useMemo<FeedItem[]>(() => {
    if (!user) return [];
    return notifications
      .map((notification) => {
        const meta = metaFor(notification);
        return {
          id: notification.id,
          type: meta.type,
          title: notification.title,
          copy: notification.body,
          time: relativeTime(notification.createdAt),
          createdAt: notification.createdAt,
          route: meta.route,
          unread: !notification.readAt,
          icon: meta.icon,
          group: dayGroup(notification.createdAt),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [user, notifications]);

  const unreadCount = items.filter((item) => item.unread).length;
  const visible = items.filter((item) =>
    filter === 'all' ? true : filter === 'request' ? item.type === 'request' : item.type === 'trip',
  );
  const groups = Array.from(new Set(visible.map((item) => item.group)));

  const open = async (item: FeedItem) => {
    if (item.unread) await markNotificationRead(item.id);
    navigate(item.route);
  };

  return (
    <section className="page route-page" aria-label="消息">
      <PageHeader
        title="消息"
        right={
          unreadCount > 0 ? (
            <button
              className="inline-action"
              type="button"
              onClick={() => void markAllNotificationsRead()}
            >
              全部已读
            </button>
          ) : undefined
        }
      />

      <div className="route-content">
        {!user && (
          <div className="notice-block" style={{ marginBottom: 14 }}>
            <strong>未登录：</strong>通知与申请提醒需要登录后读取。
            <button
              className="inline-action"
              type="button"
              onClick={() => navigate(`/login?returnTo=${encodeURIComponent('/messages')}`)}
            >
              去登录
            </button>
          </div>
        )}

        <p className="route-lead">申请提醒、群消息和行程变化都在这里。</p>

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
                      onClick={() => void open(item)}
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