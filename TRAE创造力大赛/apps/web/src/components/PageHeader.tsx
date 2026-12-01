import { useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';

interface PageHeaderProps {
  title: string;
  right?: ReactNode;
  backTo?: string;
}

export default function PageHeader({ title, right, backTo }: PageHeaderProps) {
  const navigate = useNavigate();

  const goBack = () => {
    if (backTo) {
      navigate(backTo);
      return;
    }
    navigate(-1);
  };

  return (
    <header className="inner-topbar">
      <button className="topbar-button" type="button" onClick={goBack} aria-label="返回上一页">
        <svg
          className="od-icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m15 18-6-6 6-6" />
        </svg>
      </button>
      <h1 className="topbar-title">{title}</h1>
      <div className="flex items-center justify-end">{right}</div>
    </header>
  );
}