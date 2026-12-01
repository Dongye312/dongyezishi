import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import PageHeader from '../components/PageHeader';
import { fullDateLabel, timeRange } from '../lib/format';
import { useDemo } from '../lib/store';

interface ChatMessage {
  id: string;
  kind: 'system' | 'user';
  author?: string;
  content: string;
  mine?: boolean;
}

export default function ChatPage() {
  const { tripId } = useParams();
  const { user, trips, api, loadMessages, sendMessage } = useDemo();
  const trip = trips.find((item) => item.id === tripId);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');

  useEffect(() => {
    if (!api.datasetReady || !tripId) return;
    let cancelled = false;
    const load = async () => {
      const list = await loadMessages(tripId);
      if (cancelled || !list) return;
      setMessages(
        list.map((message) => ({
          id: message.id || `m_${crypto.randomUUID()}`,
          kind: 'user' as const,
          author: message.senderName ?? '同行者',
          content: message.content,
          mine: !!user && message.senderId === user.id,
        })),
      );
    };
    void load();
    const timer = window.setInterval(() => void load(), 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [api.datasetReady, tripId, loadMessages, user]);

  if (!trip) {
    return (
      <section className="page route-page" aria-label="行程群">
        <PageHeader title="行程群" backTo="/" />
        <div className="route-content">
          <div className="empty-route">
            <h2>页面不存在或已结束</h2>
            <p>该行程可能已失效，或链接地址不正确。</p>
            <Link className="primary-button" to="/">
              返回同行大厅
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const isMember = !!user && trip.members.some((member) => member.userId === user.id);

  if (!isMember || !user) {
    return (
      <section className="page route-page" aria-label="行程群">
        <PageHeader title="行程群" backTo={`/trips/${trip.id}`} />
        <div className="route-content">
          <div className="notice-block">
            只有发起人和已通过成员可以进入这里。当前账号不是该行程的有效成员。
          </div>
          <Link className="primary-button" to={`/trips/${trip.id}`} style={{ width: '100%' }}>
            返回行程
          </Link>
        </div>
      </section>
    );
  }

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const content = draft.trim();
    if (!content) return;
    if (api.datasetReady && trip) {
      const saved = await sendMessage(trip.id, content);
      if (saved) {
        setMessages((prev) => [
          ...prev,
          {
            id: saved.id || `m_${crypto.randomUUID()}`,
            kind: 'user',
            author: saved.senderName ?? user.name,
            content: saved.content,
            mine: true,
          },
        ]);
      }
      setDraft('');
      return;
    }
    setMessages((prev) => [
      ...prev,
      { id: `m_${crypto.randomUUID()}`, kind: 'user', author: user.name, content, mine: true },
    ]);
    setDraft('');
  };

  return (
    <section className="page route-page with-chat-form" aria-label="行程群">
      <PageHeader title="行程群" backTo={`/trips/${trip.id}`} />

      <div className="route-content">
        <p className="route-lead">
          仅对发起人和已通过成员开放。请在群内确认集合安排，不分享精确位置或私人联系方式。
        </p>

        <div className="chat-credential">
          <strong>
            {trip.pickupPointName} → {trip.destinationName}
          </strong>
          <p>
            {fullDateLabel(trip.date)} · {timeRange(trip.startTime, trip.endTime)}
            {trip.latestArrival ? ` · 最晚 ${trip.latestArrival} 到达` : ''}
          </p>
          <p>{trip.members.length} 位有效同行者 · 同行码仅在正式服务的授权群内显示</p>
        </div>

        <div className="ride-status">
          <span>
            <strong>同行叫车进度</strong>
            <small>尚未接入叫车状态接口</small>
          </span>
          <span className="status-tag muted">只读</span>
        </div>

        <div className="notice-block" style={{ marginTop: 10 }}>
          叫车由同行者在第三方平台自行完成。平台不连接叫车服务，不展示车辆、车牌、手机号或精确定位。
        </div>

        <div style={{ marginTop: 10 }}>
          <Link className="secondary-button" to="/help">
            帮助与安全
          </Link>
        </div>

        {messages.length === 0 ? (
          <div className="notice-block" style={{ marginTop: 12 }}>
            还没有群消息。群消息接口接入后，这里会显示发起人与同行者的真实沟通记录。
          </div>
        ) : (
          <div className="chat-thread">
            <div className="chat-date">行程群消息</div>
            {messages.map((message) =>
              message.kind === 'system' ? (
                <div className="chat-system" key={message.id}>
                  {message.content}
                </div>
              ) : (
                <div className={`chat-message ${message.mine ? 'mine' : ''}`} key={message.id}>
                  <span className="chat-sender">{message.author}</span>
                  {message.content}
                </div>
              ),
            )}
          </div>
        )}

        <form className="chat-compose" onSubmit={send}>
          <textarea
            name="chatText"
            aria-label="输入消息"
            maxLength={200}
            placeholder="发送行程相关消息"
            value={draft}
            onChange={(event) => setDraft(event.target.value.slice(0, 200))}
          />
          <button className="primary-button" type="submit" aria-label="发送消息">
            发送
          </button>
        </form>
      </div>
    </section>
  );
}