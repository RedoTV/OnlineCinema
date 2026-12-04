import { Link } from 'react-router-dom';
import { ShieldCheck } from '@phosphor-icons/react';
import { useAuth } from '../context/AuthContext';
import { AdminAnalyticsDashboard } from '../components/admin/AdminAnalyticsDashboard';

export function AnalyticsPage() {
  const { user } = useAuth();
  const isStaff = user?.role === 'Admin' || user?.role === 'Moderator';

  if (!isStaff) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
          <ShieldCheck size={24} />
        </div>
        <h1 className="font-editorial text-2xl font-semibold">Доступ только для администраторов</h1>
        <p className="text-sm text-[var(--ink-secondary)]">
          Аналитика платформы и телеметрия просмотров доступны администраторам и модераторам редакции.
        </p>
        <div className="flex justify-center gap-3 pt-1">
          <Link to="/" className="btn-press rounded-xl border border-[var(--border-strong)] px-4 py-2 text-xs font-medium text-[var(--ink-primary)]">
            На главную
          </Link>
          {!user && (
            <Link to="/login" className="btn-press rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-medium text-white">
              Войти
            </Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-8 pb-16 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-editorial text-3xl sm:text-4xl font-semibold">Аналитика платформы</h1>
        <Link
          to="/admin"
          className="btn-press rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
        >
          Открыть в админке →
        </Link>
      </div>
      <AdminAnalyticsDashboard />
    </div>
  );
}
