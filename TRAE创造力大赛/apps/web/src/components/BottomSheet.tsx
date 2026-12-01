import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';

interface BottomSheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/** 底部面板:结束于底部导航上方,遮罩不覆盖导航 */
export default function BottomSheet({ open, title, onClose, children }: BottomSheetProps) {
  if (!open) return null;

  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        className="route-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="dialog-inner">
          <header className="dialog-header">
            <h2 id="sheet-title">{title}</h2>
            <button className="topbar-button" type="button" onClick={onClose} aria-label="关闭">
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
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </header>
          <div className="dialog-scroll">{children}</div>
        </div>
      </div>
    </div>,
    document.body,
  );
}