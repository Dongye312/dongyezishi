import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import AppShell from './components/AppShell';
import { useDemo } from './lib/store';
import AdminPage from './pages/AdminPage';
import ChatPage from './pages/ChatPage';
import HelpPage from './pages/HelpPage';
import HomePage from './pages/HomePage';
import LoginPage from './pages/LoginPage';
import MePage from './pages/MePage';
import MessagesPage from './pages/MessagesPage';
import NewTripPage from './pages/NewTripPage';
import NotFoundPage from './pages/NotFoundPage';
import RequestsPage from './pages/RequestsPage';
import TripDetailPage from './pages/TripDetailPage';

function RequireLogin({ children }: { children: ReactNode }) {
  const { user } = useDemo();
  const location = useLocation();
  if (!user) {
    return <Navigate to={`/login?returnTo=${encodeURIComponent(location.pathname)}`} replace />;
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="trips/new" element={<NewTripPage />} />
        <Route path="trips/:tripId" element={<TripDetailPage />} />
        <Route path="trips/:tripId/requests" element={<RequestsPage />} />
        <Route path="trips/:tripId/chat" element={<ChatPage />} />
        <Route path="messages" element={<MessagesPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="help" element={<HelpPage />} />
        <Route
          path="admin"
          element={
            <RequireLogin>
              <AdminPage />
            </RequireLogin>
          }
        />
        <Route
          path="me"
          element={
            <RequireLogin>
              <MePage />
            </RequireLogin>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}