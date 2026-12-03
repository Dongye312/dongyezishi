import { useState } from 'react';
import type { ProbeState } from '../lib/api';
import { useDemo } from '../lib/store';
import BottomSheet from './BottomSheet';

const PROBE_META: Record<ProbeState, { text: string; tone: string }> = {
  ok: { text: '可用', tone: 'success' },
  auth: { text: '需登录', tone: 'warning' },
  missing: { text: '未实现', tone: 'error' },
  error: { text: '不可达', tone: 'warning' },
};

/**
 * API 连接与契约差异提示带。
 * 复用 demo-note / plain-list / status-tag 契约类名,不新增视觉令牌。
 */
export default function ApiStatusBanner() {
  const { api, refreshApiStatus } = useDemo();
  const [open, setOpen] = useState(false);

  const business = api.probes.filter((probe) => probe.business);
  const available = business.filter(
    (probe) => probe.state === 'ok' || probe.state === 'auth',
  ).length;
  const blocking = api.gaps.filter((gap) => gap.severity === 'blocking').length;

  const label =
    api.phase === 'checking'
      ? '正在检查 API 连接…'
      : api.phase === 'offline'
        ? '本地演示模式 · 数据保存在当前浏览器'
        : api.datasetReady
          ? `API 已连接 · ${api.meta?.name ?? 'sameplace'} ${api.meta?.version ?? ''} · 数据来自服务端`
          : `API 已连接 · 业务端点 ${available}/${business.length} · 当前为演示数据`;

  return (
    <>
      <div
        className="demo-note"
        style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}
      >
        <span>{label}</span>
        <button
          type="button"
          onClick={() => setOpen(true)}
          style={{
            padding: 0,
            border: 0,
            background: 'transparent',
            color: 'inherit',
            font: 'inherit',
            fontWeight: 700,
            textDecoration: 'underline',
            cursor: 'pointer',
          }}
        >
          契约差异 {api.gaps.length}
          {blocking > 0 ? `（${blocking} 项阻塞）` : ''}
        </button>
      </div>

      <BottomSheet open={open} title="API 契约差异" onClose={() => setOpen(false)}>
        <p className="route-lead">
          UI 按契约路径发起真实请求;下面同时列出实际探测结果和结构性缺口,不把差异藏在本地模拟里。
        </p>

        <section className="route-section">
          <h2 className="route-heading">端点探测</h2>
          <div className="plain-list">
            {api.probes.map((probe) => {
              const meta = PROBE_META[probe.state];
              return (
                <div className="plain-row" key={probe.id}>
                  <span className="plain-row-main">
                    <span className="plain-row-title">
                      {probe.method} {probe.path}
                    </span>
                    <span className="plain-row-copy">
                      {probe.label}
                      {probe.note ? ` · ${probe.note}` : ''}
                    </span>
                  </span>
                  <span className={`status-tag ${meta.tone}`}>{meta.text}</span>
                </div>
              );
            })}
          </div>
          {api.checkedAt && (
            <p className="plain-row-meta">
              检查时间 {new Date(api.checkedAt).toLocaleTimeString('zh-CN', { hour12: false })}
            </p>
          )}
        </section>

        <section className="route-section">
          <h2 className="route-heading">结构与流程缺口</h2>
          <div className="plain-list">
            {api.gaps.map((gap) => (
              <div className="plain-row" key={gap.id} style={{ alignItems: 'flex-start' }}>
                <span className="plain-row-main">
                  <span className="plain-row-title">{gap.title}</span>
                  <span className="plain-row-copy">{gap.detail}</span>
                  {gap.evidence && <span className="plain-row-meta">{gap.evidence}</span>}
                </span>
                <span className={`status-tag ${gap.severity === 'blocking' ? 'error' : 'warning'}`}>
                  {gap.severity === 'blocking' ? '阻塞' : '降级'}
                </span>
              </div>
            ))}
          </div>
        </section>

        <button
          className="secondary-button"
          type="button"
          style={{ width: '100%', marginTop: 16 }}
          onClick={() => void refreshApiStatus()}
        >
          重新检查 API
        </button>
      </BottomSheet>
    </>
  );
}