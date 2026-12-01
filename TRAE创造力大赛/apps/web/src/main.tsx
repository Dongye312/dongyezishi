import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HashRouter } from 'react-router-dom';
import App from './App';
import { DemoProvider } from './lib/store';
import './styles/globals.css';
import './styles/design.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

// 清理早期演示版本遗留的 localStorage,避免旧种子数据继续显示。
// 保留当前 sameplace.state.v4 与发布草稿 sameplace.draft.newtrip.v1。
const LEGACY_KEYS = [
  'sameplace.demo.v1',
  'sameplace.demo.v2',
  'sameplace.demo.v3',
  'sameplace.state.v1',
  'sameplace.state.v2',
  'sameplace.state.v3',
];
for (const key of LEGACY_KEYS) {
  try {
    localStorage.removeItem(key);
  } catch {
    // 隐私模式下忽略
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <HashRouter>
        <DemoProvider>
          <App />
        </DemoProvider>
      </HashRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);