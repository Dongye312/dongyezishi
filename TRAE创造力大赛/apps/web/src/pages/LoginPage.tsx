import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import PageHeader from '../components/PageHeader';
import { normalizePhone } from '@sameplace/contracts';
import { useDemo } from '../lib/store';

type Step = 'credentials' | 'invite';

export default function LoginPage() {
  const { api, sendCode, verifyCode, redeemInvite, loginAs } = useDemo();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const returnTo = searchParams.get('returnTo') ?? '/me';
  const safeReturnTo = returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/me';

  const [step, setStep] = useState<Step>('credentials');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [invite, setInvite] = useState('');
  const [sent, setSent] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [hint, setHint] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  const handleSendCode = async () => {
    if (!normalizePhone(phone)) {
      setError('请输入正确的 11 位手机号。');
      return;
    }
    setError('');
    setBusy(true);
    const result = await sendCode(phone);
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? '验证码发送失败。');
      return;
    }
    setSent(true);
    setCountdown(60);
    setHint(
      result.devCode
        ? `验证码：${result.devCode}${result.note ? `（${result.note}）` : ''}`
        : (result.note ?? '验证码已发送,请查看手机。'),
    );
  };

  const submitCredentials = async (event: FormEvent) => {
    event.preventDefault();
    if (!normalizePhone(phone)) {
      setError('请输入正确的 11 位手机号。');
      return;
    }
    if (code.length !== 6) {
      setError('请输入 6 位验证码。');
      return;
    }
    setError('');
    setBusy(true);
    const result = await verifyCode(phone, code);
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? '验证码校验失败。');
      return;
    }
    setStep('invite');
  };

  const submitInvite = async (event: FormEvent) => {
    event.preventDefault();
    if (invite.trim().length < 4) {
      setError('请输入 4 位以上的校园邀请码。');
      return;
    }
    setError('');
    setBusy(true);
    const result = await redeemInvite(invite.trim());
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? '邀请码兑换失败。');
      return;
    }
    navigate(safeReturnTo, { replace: true });
  };

  const enterDemo = async (identity: 'organizer' | 'traveler' | 'admin') => {
    setBusy(true);
    await loginAs(identity);
    setBusy(false);
    navigate(safeReturnTo, { replace: true });
  };

  const authGaps = api.gaps.filter((gap) => gap.id.startsWith('auth-') || gap.id === 'demo-session-failed');

  return (
    <section className="page route-page" aria-label="登录与校园邀请">
      <PageHeader title="登录与校园邀请" backTo="/" />

      <div className="route-content">
        <p className="route-lead">同校同行 · 自行叫车</p>
        <div className="notice-block">
          {api.phase === 'online'
            ? '页面已按契约路径请求 /auth/code、/auth/verify 与 /invites/redeem;服务端未实现的端点会自动回退到演示验证码。'
            : '当前未连接 API,登录使用本地演示身份;不会发送真实短信。'}
        </div>

        {authGaps.length > 0 && (
          <div className="notice-block warning" style={{ marginTop: 10 }}>
            <strong>认证契约差异：</strong>
            {authGaps.map((gap) => gap.title).join('；')}
            。在大厅“契约差异”面板可查看完整探测结果。
          </div>
        )}

        <div className="login-stepper" aria-label="登录步骤">
          <span className={step === 'credentials' ? 'current' : 'complete'}>
            <b>1</b>
            <span>手机验证</span>
          </span>
          <i />
          <span className={step === 'invite' ? 'current' : ''}>
            <b>2</b>
            <span>校园邀请</span>
          </span>
        </div>

        {step === 'credentials' ? (
          <form onSubmit={submitCredentials} style={{ marginTop: 20 }}>
            <div className="form-field">
              <label htmlFor="login-phone">手机号</label>
              <input
                id="login-phone"
                name="phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                maxLength={20}
                placeholder="用于登录和安全通知"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
              <p className="form-help">手机号仅用于登录与安全通知，不向其他同学展示。</p>
            </div>
            <div className="od-row" style={{ marginTop: 8 }}>
              <button
                className="secondary-button"
                type="button"
                onClick={() => void handleSendCode()}
                disabled={countdown > 0 || busy}
              >
                {countdown > 0 ? `${countdown}s 后重发` : sent ? '重新获取' : '获取验证码'}
              </button>
              <span className="form-help">演示环境下验证码固定为 123456</span>
            </div>
            <div className="form-field">
              <label htmlFor="login-code">短信验证码</label>
              <input
                id="login-code"
                name="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="输入 6 位验证码"
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            </div>
            {hint && <p className="form-help">{hint}</p>}
            {error && (
              <p className="field-error" style={{ marginTop: 8 }}>
                {error}
              </p>
            )}
            <button
              className="primary-button"
              type="submit"
              style={{ width: '100%', marginTop: 18 }}
              disabled={busy}
            >
              继续
            </button>
          </form>
        ) : (
          <form onSubmit={submitInvite} style={{ marginTop: 20 }}>
            <div className="form-field">
              <label htmlFor="login-invite">校园邀请码</label>
              <input
                id="login-invite"
                name="invite"
                type="text"
                maxLength={32}
                placeholder="由校园试点管理员发放"
                value={invite}
                onChange={(event) => setInvite(event.target.value)}
              />
              <p className="form-help">演示邀请码：CAMPUS-2026；校园邀请用户不等于正式学籍实名认证。</p>
            </div>
            {error && (
              <p className="field-error" style={{ marginTop: 8 }}>
                {error}
              </p>
            )}
            <button
              className="primary-button"
              type="submit"
              style={{ width: '100%', marginTop: 18 }}
              disabled={busy}
            >
              完成登录
            </button>
            <button className="inline-action" type="button" onClick={() => setStep('credentials')}>
              返回手机号验证
            </button>
          </form>
        )}

        <button
          className="inline-action"
          type="button"
          onClick={() => void enterDemo('organizer')}
          style={{ display: 'block', marginTop: 10 }}
          disabled={busy}
        >
          体验发起人示例
        </button>
        <button
          className="inline-action"
          type="button"
          onClick={() => void enterDemo('traveler')}
          style={{ display: 'block' }}
          disabled={busy}
        >
          体验同行者示例
        </button>
        <button
          className="inline-action"
          type="button"
          onClick={() => void enterDemo('admin')}
          style={{ display: 'block' }}
          disabled={busy}
        >
          体验管理员演示入口
        </button>
        <Link className="inline-action" to="/" style={{ display: 'block' }}>
          返回同行大厅
        </Link>

        <div style={{ marginTop: 22 }}>
          <div className="notice-block">
            <strong>平台服务范围：</strong>
            平台只负责同校同行撮合。出租车由参与者在第三方平台自行叫取，车费与乘车服务由第三方提供。
          </div>
        </div>
      </div>
    </section>
  );
}