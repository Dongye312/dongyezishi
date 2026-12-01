import type { ApiMeta, EndpointProbe } from './api';

export type GapSeverity = 'blocking' | 'degraded';

export interface ContractGap {
  id: string;
  title: string;
  detail: string;
  severity: GapSeverity;
  evidence?: string;
}

export interface ApiSnapshot {
  phase: 'checking' | 'online' | 'offline';
  meta?: ApiMeta;
  probes: EndpointProbe[];
  gaps: ContractGap[];
  datasetReady: boolean;
  checkedAt?: string;
}

/**
 * 结构性契约差异:与运行中的 API 无关,来自现有契约(需求文档接口清单 /
 * packages/contracts / 技术设计)与 UI 实际需求之间的落差。
 */
export const STATIC_CONTRACT_GAPS: ContractGap[] = [
  {
    id: 'pickup-catalog',
    title: '集合点端点已实现,待回写契约文档',
    detail:
      '需求文档的接口清单没有 /pickup-points,但发布与详情需要集合点目录;实现已补充该只读端点,文档尚未同步。',
    severity: 'degraded',
    evidence: 'GET /api/v1/pickup-points',
  },
  {
    id: 'aggregation',
    title: '首屏缺少聚合端点',
    detail: '大厅与我的页需要 /trips、/me/trips、/me/requests、/destinations 多次请求,没有一次拉取聚合数据的端点。',
    severity: 'degraded',
  },
  {
    id: 'received-requests',
    title: '收到的申请缺少汇总接口',
    detail:
      '发起人需要“我收到的待处理申请”,契约只有 GET /trips/{id}/requests;消息中心与我的页需要按行程逐个请求。',
    severity: 'degraded',
  },
  {
    id: 'pagination-total',
    title: '列表不返回总数',
    detail: '大厅需要展示“符合条件的 N 条计划”,契约使用游标分页并明确不返回总数。',
    severity: 'degraded',
  },
  {
    id: 'time-format',
    title: '时间格式需要适配',
    detail:
      '发布表单使用 travelDate + HH:mm,契约使用 ISO 8601 的 windowStart/windowEnd,必须按 Asia/Shanghai 转换后提交。',
    severity: 'degraded',
  },
  {
    id: 'anonymous',
    title: '匿名可读范围未声明',
    detail: '大厅对未登录用户公开,但契约未说明 GET /trips 的匿名可见字段、范围与脱敏要求。',
    severity: 'degraded',
  },
  {
    id: 'notifications',
    title: '通知响应结构未定义',
    detail: '消息中心当前由申请状态派生;契约通知矩阵依赖 dedupeKey,但没有通知响应 DTO 与已读状态字段。',
    severity: 'degraded',
  },
];

export function buildGaps(probes: EndpointProbe[], phase: 'online' | 'offline'): ContractGap[] {
  const runtime: ContractGap[] = [];

  if (phase === 'offline') {
    runtime.push({
      id: 'api-offline',
      title: 'API 未连接',
      detail: '当前使用离线演示数据,所有写操作只保存在本地 localStorage。',
      severity: 'blocking',
    });
  }

  for (const probe of probes) {
    if (probe.state === 'missing') {
      runtime.push({
        id: `missing-${probe.id}`,
        title: `${probe.method} ${probe.path} 未实现`,
        detail: `${probe.label}返回 404,UI 已请求但服务端没有该路由。`,
        severity: 'blocking',
        evidence: 'HTTP 404',
      });
    } else if (probe.state === 'error') {
      runtime.push({
        id: `error-${probe.id}`,
        title: `${probe.method} ${probe.path} 探测失败`,
        detail: `${probe.label}:${probe.note ?? '未知错误'}`,
        severity: 'degraded',
        evidence: probe.httpStatus ? `HTTP ${probe.httpStatus}` : '网络错误',
      });
    }
  }

  return [...runtime, ...STATIC_CONTRACT_GAPS];
}