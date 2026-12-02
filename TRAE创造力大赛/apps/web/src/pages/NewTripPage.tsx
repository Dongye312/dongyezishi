import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import PageHeader from '../components/PageHeader';
import ServiceNote from '../components/ServiceNote';
import { addDaysISO, fullDateLabel } from '../lib/format';
import { findConflictTrip, useDemo } from '../lib/store';
import type { LuggageLevel } from '../lib/types';

const DRAFT_KEY = 'sameplace.draft.newtrip.v1';

const TIME_PRESETS = [
  { start: '11:00', end: '11:30' },
  { start: '12:10', end: '12:40' },
  { start: '13:00', end: '13:30' },
  { start: '14:00', end: '14:30' },
];

interface Draft {
  pickupPointId: string;
  destinationName: string;
  detail: string;
  date: string;
  start: string;
  end: string;
  latest: string;
  capacity: number;
  luggage: LuggageLevel;
  fare: string;
  note: string;
  confirmed: boolean;
}

const EMPTY_DRAFT: Draft = {
  pickupPointId: '',
  destinationName: '',
  detail: '',
  date: addDaysISO(1),
  start: '11:00',
  end: '11:30',
  latest: '11:50',
  capacity: 4,
  luggage: 'NORMAL',
  fare: '',
  note: '',
  confirmed: false,
};

function loadDraft(): Draft {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Draft>;
      return { ...EMPTY_DRAFT, ...parsed };
    }
  } catch {
    // 忽略损坏草稿
  }
  return EMPTY_DRAFT;
}

function Field({
  label,
  htmlFor,
  help,
  children,
}: {
  label: string;
  htmlFor?: string;
  help?: string;
  children: ReactNode;
}) {
  return (
    <div className="form-field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {help && <p className="form-help">{help}</p>}
    </div>
  );
}

export default function NewTripPage() {
  const { user, trips, createTrip, pickupPoints, destinations } = useDemo();
  const navigate = useNavigate();
  const [form, setForm] = useState<Draft>(loadDraft);
  const [errors, setErrors] = useState<string[]>([]);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(form));
    } catch {
      // 隐私模式下忽略
    }
  }, [form]);

  const update = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const suggestions = useMemo(() => {
    const query = form.destinationName.trim();
    if (query.length < 1) return [];
    return destinations.filter(
      (item) => item.name.includes(query) || item.aliases.some((alias) => alias.includes(query)),
    ).slice(0, 5);
  }, [form.destinationName, destinations]);

  const timePreset = TIME_PRESETS.find(
    (preset) => preset.start === form.start && preset.end === form.end,
  );
  const timeValue = timePreset ? `${timePreset.start}|${timePreset.end}` : 'custom';

  const sections = [
    {
      key: 'route',
      title: '路线',
      done: form.pickupPointId !== '' && form.destinationName.trim().length >= 2,
    },
    {
      key: 'time',
      title: '时间',
      done: form.date !== '' && form.start !== '' && form.end !== '' && form.latest !== '',
    },
    {
      key: 'conditions',
      title: '同行条件',
      done: form.capacity >= 2,
    },
    { key: 'note', title: '说明', done: form.note.trim().length > 0 },
    { key: 'confirm', title: '确认发布', done: form.confirmed },
  ];
  const filledCount = sections.filter((section) => section.done).length;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const nextErrors: string[] = [];
    if (!form.pickupPointId) nextErrors.push('请选择校园集合点。');
    if (form.destinationName.trim().length < 2) nextErrors.push('请输入目的地（至少 2 个字符）。');
    if (!form.date) nextErrors.push('请选择出发日期。');
    if (!form.start || !form.end) nextErrors.push('请填写出发时间窗。');
    if (form.start && form.end && form.start >= form.end) {
      nextErrors.push('出发时间窗的结束时间要晚于开始时间。');
    }
    if (form.latest && form.end && form.latest < form.end) {
      nextErrors.push('最晚到达时间不能早于出发时间窗结束。');
    }
    if (!form.confirmed) nextErrors.push('请确认服务边界与信息真实性。');
    if (!user) nextErrors.push('发布计划需要先登录，你的填写内容已保留。');

    const conflict =
      user && form.date && form.start && form.end
        ? findConflictTrip(trips, user.id, form.date, form.start, form.end)
        : undefined;
    if (conflict) nextErrors.push('这个时间你已经有一条同行。先退出原计划，再发布这一条。');

    setErrors(nextErrors);
    if (nextErrors.length > 0) {
      feedbackRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const fare = Number(form.fare);
    if (submittingRef.current) return;
    submittingRef.current = true;
    let trip: { id: string } | null = null;
    try {
      trip = await createTrip({
        pickupPointId: form.pickupPointId,
        destinationName: form.destinationName.trim(),
        destinationDetail: form.detail.trim() || undefined,
        date: form.date,
        startTime: form.start,
        endTime: form.end,
        latestArrival: form.latest || undefined,
        capacity: form.capacity,
        luggage: form.luggage,
        fareCents: form.fare && Number.isFinite(fare) && fare > 0 ? Math.round(fare * 100) : undefined,
        note: form.note.trim() || undefined,
      });
    } catch (error) {
      setErrors([error instanceof Error ? error.message : '发布失败，请稍后重试。']);
      return;
    } finally {
      submittingRef.current = false;
    }

    if (!trip) {
      setErrors(['发布没有完成：服务端未返回可用的行程数据，差异已记录在“契约差异”面板。']);
      return;
    }
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      // ignore
    }
    navigate(`/trips/${trip.id}`);
  };

  return (
    <section className="page route-page" aria-label="发布同行">
      <PageHeader title="发布同行" />

      <div className="route-content">
        {!user && (
          <div className="notice-block" style={{ marginBottom: 14 }}>
            <strong>需要登录：</strong>发布计划需要登录并完成校园邀请；当前填写内容会保留为草稿。
            <Link className="inline-action" to={`/login?returnTo=${encodeURIComponent('/trips/new')}`}>
              登录体验正式入口
            </Link>
          </div>
        )}

        <div className="publish-intro">
          <p className="route-lead">把路线与时间写清楚，让同校同学快速判断是否合适。</p>
          <div className="publish-progress">
            <span>发布信息</span>
            <strong>已填写 {filledCount} / {sections.length} 项</strong>
          </div>
          <div className="publish-progress-track" aria-hidden="true">
            <div
              className="publish-progress-fill"
              style={{ width: `${(filledCount / sections.length) * 100}%` }}
            />
          </div>
        </div>

        <form id="publishForm" noValidate onSubmit={submit}>
          <section className="form-section">
            <h2>
              <span className="form-step">1</span>路线
            </h2>
            <Field label="校园集合点" htmlFor="publishMeetup" help="集合点以文字确认，不使用地图定位。">
              <select
                id="publishMeetup"
                value={form.pickupPointId}
                onChange={(event) => update('pickupPointId', event.target.value)}
              >
                <option value="">请选择校园集合点</option>
                {pickupPoints.map((point) => (
                  <option key={point.id} value={point.id}>
                    {point.name}
                  </option>
                ))}
              </select>
            </Field>

            <div className="form-field">
              <label htmlFor="publishDestination">目的地</label>
              <input
                id="publishDestination"
                type="text"
                autoComplete="off"
                maxLength={80}
                placeholder="可输入任意地点"
                value={form.destinationName}
                onChange={(event) => update('destinationName', event.target.value)}
              />
              <p className="form-help">可手动输入任意地点；建议仅用于补全文字，不限制发布范围。</p>
              {suggestions.length > 0 && (
                <ul className="suggestions">
                  {suggestions.map((item) => (
                    <li key={item.name}>
                      <button
                        type="button"
                        aria-selected={form.destinationName === item.name}
                        onClick={() => update('destinationName', item.name)}
                      >
                        <span>
                          <span className="suggestion-name">{item.name}</span>
                          <span className="suggestion-meta">
                            {item.area} · {item.aliases[0] ?? item.name}
                          </span>
                        </span>
                        <span className="suggestion-badge">{item.included ? '已收录' : '可补全'}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <Field label="具体位置（可选）" htmlFor="publishDestinationDetail">
              <input
                id="publishDestinationDetail"
                type="text"
                maxLength={60}
                placeholder="院区、楼层或入口等，最多 60 字"
                value={form.detail}
                onChange={(event) => update('detail', event.target.value.slice(0, 60))}
              />
            </Field>
          </section>

          <section className="form-section">
            <h2>
              <span className="form-step">2</span>时间
            </h2>
            <Field label="出发日期" htmlFor="publishDate">
              <select
                id="publishDate"
                value={form.date}
                onChange={(event) => update('date', event.target.value)}
              >
                {[0, 1, 2].map((days) => (
                  <option key={days} value={addDaysISO(days)}>
                    {fullDateLabel(addDaysISO(days))}
                  </option>
                ))}
                {![0, 1, 2].map((days) => addDaysISO(days)).includes(form.date) && form.date && (
                  <option value={form.date}>{fullDateLabel(form.date)}</option>
                )}
              </select>
            </Field>

            <Field label="出发时间窗" htmlFor="publishTime">
              <select
                id="publishTime"
                value={timeValue}
                onChange={(event) => {
                  const value = event.target.value;
                  if (value === 'custom') {
                    update('start', '');
                    update('end', '');
                    return;
                  }
                  const [start, end] = value.split('|');
                  update('start', start ?? '');
                  update('end', end ?? '');
                }}
              >
                {TIME_PRESETS.map((preset) => (
                  <option key={preset.start} value={`${preset.start}|${preset.end}`}>
                    {preset.start}—{preset.end}
                  </option>
                ))}
                <option value="custom">自定义时间窗</option>
              </select>
            </Field>

            {timeValue === 'custom' && (
              <div className="od-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <div className="form-field">
                  <label htmlFor="publishStart">开始时间</label>
                  <input
                    id="publishStart"
                    type="time"
                    value={form.start}
                    onChange={(event) => update('start', event.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label htmlFor="publishEnd">结束时间</label>
                  <input
                    id="publishEnd"
                    type="time"
                    value={form.end}
                    onChange={(event) => update('end', event.target.value)}
                  />
                </div>
              </div>
            )}

            <Field label="最晚到达时间" htmlFor="publishArrival">
              <input
                id="publishArrival"
                type="time"
                value={form.latest}
                onChange={(event) => update('latest', event.target.value)}
              />
            </Field>
          </section>

          <section className="form-section">
            <h2>
              <span className="form-step">3</span>同行条件
            </h2>
            <Field label="计划总人数" htmlFor="publishCapacity" help="包含发起人；仅个人同行者共同叫车。">
              <select
                id="publishCapacity"
                value={form.capacity}
                onChange={(event) => update('capacity', Number(event.target.value))}
              >
                <option value={2}>2 人</option>
                <option value={3}>3 人</option>
                <option value={4}>4 人</option>
              </select>
            </Field>
            <Field label="行李等级" htmlFor="publishLuggage">
              <select
                id="publishLuggage"
                value={form.luggage}
                onChange={(event) => update('luggage', event.target.value as LuggageLevel)}
              >
                <option value="NONE">无行李</option>
                <option value="NORMAL">普通行李</option>
                <option value="LARGE">大件较多</option>
              </select>
            </Field>
            <Field label="预计车费（可选）" htmlFor="publishFare" help="仅作同行者参考；平台不定价、不收款。">
              <input
                id="publishFare"
                inputMode="decimal"
                type="number"
                min={0}
                placeholder="不填写也可以"
                value={form.fare}
                onChange={(event) => update('fare', event.target.value)}
              />
            </Field>
          </section>

          <section className="form-section">
            <h2>
              <span className="form-step">4</span>说明
            </h2>
            <div className="form-field">
              <label htmlFor="publishNote">同行说明</label>
              <textarea
                id="publishNote"
                maxLength={200}
                placeholder="补充出发安排，最多 200 字"
                value={form.note}
                onChange={(event) => update('note', event.target.value.slice(0, 200))}
              />
              <p className="form-help">{form.note.length}/200</p>
            </div>
          </section>

          <section className="form-section">
            <h2>
              <span className="form-step">5</span>确认发布
            </h2>
            <label className="plain-row" style={{ marginTop: 14, alignItems: 'flex-start' }}>
              <input
                type="checkbox"
                checked={form.confirmed}
                onChange={(event) => update('confirmed', event.target.checked)}
                style={{ width: 20, minHeight: 20, margin: '2px 0 0' }}
              />
              <span className="plain-row-main">
                <span className="plain-row-title">确认行程信息真实</span>
                <span className="plain-row-copy">我会和同行者自行确认集合与第三方叫车安排。</span>
              </span>
            </label>
            <div style={{ marginTop: 12 }}>
              <ServiceNote />
            </div>
            <div ref={feedbackRef} aria-live="polite" style={{ marginTop: 12 }}>
              {errors.length > 0 && (
                <div className="notice-block error">
                  <strong>还不能发布：</strong>
                  <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                    {errors.map((error) => (
                      <li key={error}>{error}</li>
                    ))}
                  </ul>
                  {!user && (
                    <Link
                      className="inline-action"
                      to={`/login?returnTo=${encodeURIComponent('/trips/new')}`}
                    >
                      登录后继续
                    </Link>
                  )}
                </div>
              )}
            </div>
          </section>

          <div className="publish-submit-wrap">
            <button className="primary-button" type="submit">
              发布计划
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}