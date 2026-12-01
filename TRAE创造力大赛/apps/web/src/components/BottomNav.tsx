import type { MouseEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useDemo } from '../lib/store';

interface NavItem {
  to: string;
  label: string;
  tab: string;
  path: string;
}

const ITEMS: NavItem[] = [
  {
    to: '/',
    label: '同行大厅',
    tab: 'hall',
    path: 'm3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  },
  { to: '/trips/new', label: '发布', tab: 'publish', path: 'M12 5v14M5 12h14' },
  {
    to: '/messages',
    label: '消息',
    tab: 'messages',
    path: 'M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z',
  },
  {
    to: '/me',
    label: '我的',
    tab: 'me',
    path: 'M5 21a7 7 0 0 1 14 0',
  },
];

function activeTabFor(pathname: string): string {
  if (pathname === '/trips/new') return 'publish';
  if (pathname === '/messages') return 'messages';
  if (pathname === '/' || pathname.startsWith('/trips/')) return 'hall';
  if (['/me', '/login', '/help', '/admin'].includes(pathname)) return 'me';
  return 'none';
}

export default function BottomNav() {
  const { pathname } = useLocation();
  const { user, trips, requests, readMessageIds } = useDemo();

  const unread = user
    ? requests.filter((request) => {
        const trip = trips.find((item) => item.id === request.tripId);
        return (
          request.status === 'PENDING' &&
          trip?.ownerId === user.id &&
          !readMessageIds.includes(`request-${request.id}`)
        );
      }).length
    : 0;

  const activeTab = activeTabFor(pathname);

  const handleClick = (to: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (pathname === to) {
      event.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <nav className="bottom-nav global-bottom-nav" aria-label="主导航">
      {ITEMS.map((item) => {
        const active = activeTab === item.tab;
        const badge = item.tab === 'messages' ? unread : 0;
        return (
          <Link
            key={item.to}
            to={item.to}
            className="nav-item"
            onClick={handleClick(item.to)}
            aria-current={active ? 'page' : undefined}
            aria-label={
              item.tab === 'messages' && unread > 0 ? `消息，${unread} 条未读` : item.label
            }
          >
            <svg
              className="od-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.75}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {item.tab === 'me' ? <circle cx="12" cy="8" r="4" /> : null}
              <path d={item.path} />
            </svg>
            <span>{item.label}</span>
            {badge > 0 && (
              <span className="nav-badge" aria-hidden="true">
                {badge > 9 ? '9+' : badge}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}