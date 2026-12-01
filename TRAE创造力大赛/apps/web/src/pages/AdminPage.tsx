import { useState } from 'react';
import { Link } from 'react-router-dom';
import PageHeader from '../components/PageHeader';
import { useDemo } from '../lib/store';

type AdminTab = 'reports' | 'invites' | 'places' | 'accounts';

const TABS: Array<{ value: AdminTab; label: string }> = [
  { value: 'reports', label: '举报' },
  { value: 'invites', label: '邀请码' },
  { value: 'places', label: '地点建议' },
  { value: 'accounts', label: '账号' },
];

export default function AdminPage() {
  const { user, destinations } = useDemo();
  const [tab, setTab] = useState<AdminTab>('reports');

  if (!user?.isAdmin) {
    return (
      <section className="page route-page" aria-label="校园管理">
        <PageHeader title="校园管理" backTo="/me" />
        <div className="route-content">
          <div className="notice-block">只有授权管理员可以访问管理后台。当前账号没有管理员权限。</div>
          <Link className="primary-button" to="/me" style={{ width: '100%' }}>
            返回我的
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="page route-page" aria-label="校园管理">
      <PageHeader title="校园管理" backTo="/me" />

      <div className="route-content">
        <p className="route-lead">
          管理后台只展示服务端真实数据与目录配置；契约端点未接入时显示空状态，不填充虚构记录。
        </p>

        <div className="segmented admin-tabs">
          {TABS.map((item) => (
            <button
              key={item.value}
              className="segment"
              type="button"
              aria-pressed={tab === item.value}
              onClick={() => setTab(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === 'reports' && (
          <div className="route-section">
            <div className="empty-route">
              <h2>举报队列未接入</h2>
              <p>GET /admin/reports 尚未实现，因此这里不展示任何虚构举报记录。</p>
            </div>
          </div>
        )}

        {tab === 'invites' && (
          <div className="route-section">
            <div className="notice-block">
              POST /admin/invite-codes 尚未实现。邀请码明文只在创建时展示一次，页面不会生成演示凭证。
            </div>
            <button className="primary-button" type="button" style={{ marginTop: 12 }} disabled>
              创建邀请码（未接入）
            </button>
          </div>
        )}

        {tab === 'places' && (
          <div className="route-section">
            <p className="route-lead">地点建议只加速输入，不限制用户自由输入。当前为只读目录。</p>
            <div className="notice-block" style={{ marginBottom: 12 }}>
              POST /admin/destinations 与 PATCH /admin/destinations/&#123;id&#125; 尚未实现，暂不支持在此编辑。
            </div>
            <div className="plain-list">
              {destinations.map((place) => (
                <div className="plain-row" key={place.name}>
                  <span className="plain-row-main">
                    <span className="plain-row-title">{place.name}</span>
                    <span className="plain-row-copy">
                      {place.area} · 别名：{place.aliases[0] ?? place.name}
                    </span>
                  </span>
                  <span className={`status-tag ${place.included ? 'success' : 'muted'}`}>
                    {place.included ? '已收录' : '可补全'}
                  </span>
                </div>
              ))}
              {destinations.length === 0 && (
                <div className="empty-route">
                  <h2>还没有地点建议</h2>
                  <p>目录接口接入后在此展示真实地点。</p>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'accounts' && (
          <div className="route-section">
            <div className="notice-block">
              GET /admin/audit-logs 尚未实现，当前只展示本账号信息，不提供全量聊天搜索。
            </div>
            <div className="plain-list" style={{ marginTop: 12 }}>
              <div className="plain-row">
                <span className="plain-row-main">
                  <span className="plain-row-title">{user.name}</span>
                  <span className="plain-row-copy">管理员 · 当前登录账号</span>
                </span>
                <span className="status-tag success">正常</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}