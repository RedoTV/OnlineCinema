import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { MagnifyingGlass, List, X, FilmStrip, UserCircle, ShieldCheck } from '@phosphor-icons/react';
import { useAuth } from '../context/AuthContext';
import { QuickSearchModal } from './QuickSearchModal';

const NAV_LINKS = [
  { to: '/', label: 'Главная' },
  { to: '/catalog', label: 'Каталог' },
  { to: '/collections', label: 'Подборки' },
  { to: '/tonight', label: 'Кино на вечер' },
  { to: '/analytics', label: 'Аналитика' },
];

export function Navbar() {
  const { user, logout } = useAuth();
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const isStaff = user?.role === 'Admin' || user?.role === 'Moderator';

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-8">
            <Link to="/" className="flex items-center gap-2.5 text-[var(--ink-primary)] group">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent)] text-white transition-transform duration-150 group-hover:scale-95">
                <FilmStrip size={18} weight="bold" />
              </span>
              <span className="font-editorial text-xl font-semibold tracking-tight">Кинотека</span>
            </Link>

            <nav className="hidden md:flex items-center gap-1" aria-label="Основная навигация">
              {NAV_LINKS.map((link) => (
                <NavLink
                  key={link.to}
                  to={link.to}
                  end={link.to === '/'}
                  className={({ isActive }) =>
                    `rounded-lg px-3 py-1.5 text-[14px] font-medium transition-colors ${
                      isActive
                        ? 'bg-[var(--bg-subtle)] text-[var(--ink-primary)]'
                        : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]/60'
                    }`
                  }
                >
                  {link.label}
                </NavLink>
              ))}
              {isStaff && (
                <NavLink
                  to="/admin"
                  className={({ isActive }) =>
                    `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[14px] font-medium transition-colors ${
                      isActive
                        ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'text-[var(--ink-secondary)] hover:text-[var(--accent)]'
                    }`
                  }
                >
                  <ShieldCheck size={15} />
                  Админка
                </NavLink>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="btn-press inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              <MagnifyingGlass size={16} />
              <span className="hidden sm:inline">Поиск</span>
              <kbd className="hidden lg:inline rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
                ⌘K
              </kbd>
            </button>

            {user ? (
              <div className="hidden md:flex items-center gap-2">
                <Link
                  to="/profile"
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  <UserCircle size={18} />
                  <span>{user.displayName}</span>
                </Link>
                <button
                  type="button"
                  onClick={logout}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  Выйти
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                className="btn-press hidden md:inline-flex items-center rounded-lg bg-[var(--ink-primary)] px-3.5 py-1.5 text-sm font-medium text-white hover:bg-black/85"
              >
                Войти
              </Link>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              className="md:hidden rounded-lg p-2 text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
              aria-label="Открыть меню"
            >
              {mobileOpen ? <X size={20} /> : <List size={20} />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="md:hidden border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 space-y-1">
            {NAV_LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === '/'}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `block rounded-lg px-3 py-2 text-sm font-medium ${
                    isActive ? 'bg-[var(--bg-subtle)] text-[var(--ink-primary)]' : 'text-[var(--ink-secondary)]'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
            {isStaff && (
              <NavLink
                to="/admin"
                onClick={() => setMobileOpen(false)}
                className="block rounded-lg px-3 py-2 text-sm font-medium text-[var(--accent)]"
              >
                Админ-панель
              </NavLink>
            )}
            <div className="pt-2 border-t border-[var(--border-subtle)]">
              {user ? (
                <div className="flex items-center justify-between px-3 py-1.5">
                  <Link to="/profile" onClick={() => setMobileOpen(false)} className="text-sm font-medium">
                    {user.displayName}
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      logout();
                      setMobileOpen(false);
                    }}
                    className="text-xs text-[var(--ink-muted)]"
                  >
                    Выйти
                  </button>
                </div>
              ) : (
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="block rounded-lg bg-[var(--ink-primary)] px-3 py-2 text-center text-sm font-medium text-white"
                >
                  Войти в аккаунт
                </Link>
              )}
            </div>
          </div>
        )}
      </header>

      <QuickSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}
