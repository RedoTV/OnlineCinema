import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { cinemaApi, extractErrorMessage, persistAuth } from '../api/client';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [loginInput, setLoginInput] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const setupQuery = useQuery({
    queryKey: ['setup-status'],
    queryFn: () => cinemaApi.setupStatus(),
  });

  if (setupQuery.data?.needsSetup) {
    return <Navigate to="/setup" replace />;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(loginInput, password);
      navigate('/');
    } catch (err) {
      setError(extractErrorMessage(err, 'Не удалось войти.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <div className="surface-card p-6 sm:p-8 space-y-6">
        <div>
          <h1 className="font-editorial text-2xl font-semibold">Вход в Кинотеку</h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Личная медиатека, оценки 1–10 и синхронизация прогресса просмотра.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-[var(--ink-secondary)]">Логин или Email</span>
            <input
              type="text"
              required
              autoComplete="username"
              value={loginInput}
              onChange={(e) => setLoginInput(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
            />
          </label>

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-[var(--ink-secondary)]">Пароль</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
            />
          </label>

          {error && <p className="text-xs text-[var(--accent)]">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="btn-press w-full rounded-xl bg-[var(--ink-primary)] py-2.5 text-sm font-medium text-white disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Вход…' : 'Войти'}
          </button>
        </form>

        <p className="text-center text-xs text-[var(--ink-muted)]">
          Нет аккаунта?{' '}
          <Link to="/register" className="font-medium text-[var(--accent)] hover:underline">
            Зарегистрироваться
          </Link>
        </p>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await register({ username, email, password, displayName: displayName || undefined });
      navigate('/');
    } catch (err) {
      setError(extractErrorMessage(err, 'Не удалось создать аккаунт.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <div className="surface-card p-6 sm:p-8 space-y-6">
        <div>
          <h1 className="font-editorial text-2xl font-semibold">Регистрация</h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">Создайте профиль для оценок, отзывов и списков.</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-[var(--ink-secondary)]">Логин</span>
            <input
              type="text"
              required
              minLength={3}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-[var(--ink-secondary)]">Имя в профиле</span>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-[var(--ink-secondary)]">Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-[var(--ink-secondary)]">Пароль (от 6 символов)</span>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
            />
          </label>

          {error && <p className="text-xs text-[var(--accent)]">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="btn-press w-full rounded-xl bg-[var(--ink-primary)] py-2.5 text-sm font-medium text-white disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Создаём…' : 'Создать аккаунт'}
          </button>
        </form>

        <p className="text-center text-xs text-[var(--ink-muted)]">
          Уже зарегистрированы?{' '}
          <Link to="/login" className="font-medium text-[var(--accent)] hover:underline">
            Войти
          </Link>
        </p>
      </div>
    </div>
  );
}

export function SetupPage() {
  const { refreshUser } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('admin');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('Администратор');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const setupQuery = useQuery({
    queryKey: ['setup-status'],
    queryFn: () => cinemaApi.setupStatus(),
  });

  if (setupQuery.data && !setupQuery.data.needsSetup) {
    return <Navigate to="/login" replace />;
  }

  async function handleSetup(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await cinemaApi.setupAdmin({ username, email, password, displayName });
      persistAuth(res);
      await refreshUser();
      navigate('/admin');
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <div className="surface-card p-6 sm:p-8 space-y-6">
        <div>
          <h1 className="font-editorial text-2xl font-semibold">Первичная настройка</h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Создайте первого администратора для управления сайтом. После создания эта страница будет навсегда заблокирована.
          </p>
        </div>

        <form onSubmit={handleSetup} className="space-y-4">
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-[var(--ink-secondary)]">Логин</span>
            <input
              type="text"
              required
              minLength={3}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-[var(--ink-secondary)]">Имя в профиле</span>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-[var(--ink-secondary)]">Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-[var(--ink-secondary)]">Пароль (минимум 8 символов)</span>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
            />
          </label>

          {error && <p className="text-xs text-[var(--accent)]">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="btn-press w-full rounded-xl bg-[var(--accent)] py-2.5 text-sm font-medium text-white disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Создаём…' : 'Создать администратора'}
          </button>
        </form>
      </div>
    </div>
  );
}
