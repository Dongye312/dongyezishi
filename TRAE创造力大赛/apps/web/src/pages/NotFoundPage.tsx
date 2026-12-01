import { Link } from 'react-router-dom';
import PageHeader from '../components/PageHeader';

export default function NotFoundPage() {
  return (
    <section className="page route-page" aria-label="页面不存在">
      <PageHeader title="页面不存在" backTo="/" />
      <div className="route-content">
        <div className="empty-route">
          <h2>页面不存在或已结束</h2>
          <p>该行程可能已失效，或链接地址不正确。不会显示其他成员的私人信息。</p>
          <Link className="primary-button" to="/">
            返回同行大厅
          </Link>
        </div>
      </div>
    </section>
  );
}