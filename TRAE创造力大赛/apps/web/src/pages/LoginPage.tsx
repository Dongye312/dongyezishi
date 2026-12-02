import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import PageHeader from '../components/PageHeader';
import { normalizePhone } from '@sameplace/contracts';
import { useDemo } from '../lib/store';

type Mode = 'login' | 'register';

export default function LoginPage() {
  const { api, loginWithPassword, registerAccount, loginAs } = useDemo();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const returnTo = searchParams.get('returnTo') ?? '/me';
  const safeReturnTo = returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/me';

  const [mode, setMode] = useState<Mode>('login');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [campusName, setCampusName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submitCredentials = async (event: FormEvent) => {
    event.preventDefault();
    if (!normalizePhone(phone)) {
      setError('请输入正确的 11 位手机号。');
      return;
    }
    if (mode === 'login' && password.length === 0) {
      setError('请输入密码。');
      return;
    }
    if (mode === 'register' && password.length < 8) {
      setError('密码至少 8 位。');
      return;
    }
    if (mode === 'register' && password !== confirm) {
      setError('两次输入的密码不一致。');
      return;
    }
    const name = displayName.trim();
    if (name && (name.length < 2 || name.length > 20)) {
      setError('昵称需为 2–20 个字符。');
      return;
    }
    const school = schoolName.trim();
    const campus = campusName.trim();
    if (mode === 'register' && (school.length < 2 || school.length > 40)) {
      setError('请填写 2–40 个字符的学校名称。');
      return;
    }
    if (mode === 'register' && (campus.length < 2 || campus.length > 40)) {
      setError('请填写 2–40 个字符的校区名称。');
      return;
    }

    setError('');
    setBusy(true);
    const result =
      mode === 'login'
        ? await loginWithPassword(phone, password)
        : await registerAccount(phone, password, school, campus, name || undefined);
    setBusy(false);

    if (!result.ok) {
      setError(result.error ?? (mode === 'login' ? '登录失败。' : '注册失败。'));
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
    <section className="page route-page" aria-label="登录与注册">
      <PageHeader title="登录与注册" backTo="/" />

      <div className="route-content">
        <p className="route-lead">同校同行 · 自行叫车</p>
        <div className="notice-block">
          {api.phase === 'online'
            ? '使用手机号作为账号，密码至少 8 位；注册时填写你所在的学校与校区。登录状态由服务端 HttpOnly Cookie 保存。'
            : '当前未连接 API，登录使用本地演示身份；无法注册新账号。'}
        </div>

        {authGaps.length > 0 && (
          <div className="notice-block warning" style={{ marginTop: 10 }}>
            <strong>认证契约差异：</strong>
            {authGaps.map((gap) => gap.title).join('；')}
            。在大厅“契约差异”面板可查看完整探测结果。
          </div>
        )}

        <form onSubmit={submitCredentials} style={{ marginTop: 20 }}>
          <div className="od-row" style={{ marginBottom: 12 }}>
            <button
              className={mode === 'login' ? 'primary-button' : 'secondary-button'}
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
            >
              登录
            </button>
            <button
              className={mode === 'register' ? 'primary-button' : 'secondary-button'}
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
            >
              注册
            </button>
          </div>

          <div className="form-field">
            <label htmlFor="login-phone">手机号</label>
            <input
              id="login-phone"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="username"
              maxLength={20}
              placeholder="作为登录账号"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
            <p className="form-help">手机号仅用于登录与安全通知，不向其他同学展示。</p>
          </div>

          {mode === 'register' && (
            <div className="form-field">
              <label htmlFor="login-name">昵称</label>
              <input
                id="login-name"
                name="displayName"
                type="text"
                maxLength={20}
                placeholder="2–20 个字符，可留空自动生成"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
              />
            </div>
          )}

          {mode === 'register' && (
            <div className="form-field">
              <label htmlFor="login-school">学校</label>
              <input
                id="login-school"
                name="schoolName"
                type="text"
                maxLength={40}
                placeholder="填写所在学校名称"
                value={schoolName}
                onChange={(event) => setSchoolName(event.target.value)}
              />
            </div>
          )}

          {mode === 'register' && (
            <div className="form-field">
              <label htmlFor="login-campus">校区</label>
              <input
                id="login-campus"
                name="campusName"
                type="text"
                maxLength={40}
                placeholder="填写所在校区名称"
                value={campusName}
                onChange={(event) => setCampusName(event.target.value)}
              />
              <p className="form-help">学校与校区仅用于匹配同校同行，不会公开你的完整身份信息。</p>
            </div>
          )}

          <div className="form-field">
            <label htmlFor="login-password">密码</label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              maxLength={64}
              placeholder={mode === 'login' ? '输入密码' : '至少 8 位'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>

          {mode === 'register' && (
            <div className="form-field">
              <label htmlFor="login-confirm">确认密码</label>
              <input
                id="login-confirm"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                maxLength={64}
                placeholder="再次输入密码"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
              />
            </div>
          )}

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
            {busy ? '处理中…' : mode === 'login' ? '登录' : '注册并登录'}
          </button>

          <p className="form-help" style={{ marginTop: 12 }}>
            演示账号：13800138000（陈默）、13900139000（沈一），密码均为 12345678。
          </p>
        </form>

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