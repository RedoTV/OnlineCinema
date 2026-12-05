import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { MagnifyingGlass, List, X, ShieldCheck, BookmarkSimple } from '@phosphor-icons/react';
import { useAuth } from '../context/AuthContext';
import { QuickSearchModal } from './QuickSearchModal';

const NAV_LINKS = [
  { to: '/', label: 'Главная' },
  { to: '/catalog', label: 'Каталог' },
  { to: '/collections', label: 'Подборки' },
  { to: '/tonight', label: 'Кино на вечер' },
  { to: '/leaderboard', label: 'Лидеры' },
  { to: '/news', label: 'Журнал' },
];

export function Navbar() {
  const { user, logout } = useAuth();
  const location = useLocation();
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
          <div className="flex items-center gap-6">
            <Link to="/" className="flex items-center gap-2.5 text-[var(--ink-primary)] group shrink-0">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent)] text-white transition-transform duration-150 group-hover:scale-95">
                <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                  <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
                  <polygon points="10,8.5 16,12 10,15.5" fill="currentColor" stroke="none" />
                </svg>
              </span>
              <span className="font-editorial text-xl font-semibold tracking-tight">Ракурс</span>
            </Link>

            <nav className="hidden lg:flex items-center gap-1" aria-label="Основная навигация">
              {NAV_LINKS.map((link) => {
                const isActive =
                  link.to === '/' ? location.pathname === '/' : location.pathname.startsWith(link.to);
                return (
                  <NavLink
                    key={link.to}
                    to={link.to}
                    end={link.to === '/'}
                    className={`relative rounded-lg px-2.5 py-1.5 text-[14px] font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'text-[var(--ink-primary)]'
                        : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="nav-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        className="absolute inset-0 rounded-lg bg-[var(--bg-subtle)]"
                      />
                    )}
                    <span className="relative z-10">{link.label}</span>
                  </NavLink>
                );
              })}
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
              <kbd className="hidden xl:inline rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
                ⌘K
              </kbd>
            </button>

            {user ? (
              <div className="hidden lg:flex items-center gap-1.5">
                <NavLink
                  to="/library"
                  title={user.displayName}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[var(--bg-subtle)] text-[var(--ink-primary)]'
                        : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)]/70 hover:text-[var(--ink-primary)]'
                    }`
                  }
                >
                  <BookmarkSimple size={16} className="shrink-0" />
                  <span>Медиатека</span>
                </NavLink>

                {isStaff && (
                  <NavLink
                    to="/admin"
                    className={({ isActive }) =>
                      `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'text-[var(--ink-secondary)] hover:bg-[var(--accent-soft)]/60 hover:text-[var(--accent)]'
                      }`
                    }
                  >
                    <ShieldCheck size={16} className="shrink-0" />
                    <span>Админка</span>
                  </NavLink>
                )}
              </div>
            ) : (
              <Link
                to="/login"
                className="btn-press hidden lg:inline-flex items-center rounded-lg bg-[var(--ink-primary)] px-3.5 py-1.5 text-sm font-medium text-white hover:bg-black/85"
              >
                Войти
              </Link>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              className="lg:hidden rounded-lg p-2 text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]"
              aria-label="Открыть меню"
            >
              {mobileOpen ? <X size={20} /> : <List size={20} />}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
              className="lg:hidden overflow-hidden border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]"
            >
              <div className="px-4 py-3 space-y-1">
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
                {user && (
                  <NavLink
                    to="/library"
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `block rounded-lg px-3 py-2 text-sm font-medium ${
                        isActive ? 'bg-[var(--bg-subtle)] text-[var(--ink-primary)]' : 'text-[var(--ink-secondary)]'
                      }`
                    }
                  >
                    Медиатека и профиль
                  </NavLink>
                )}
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
                      <Link to="/library?tab=profile" onClick={() => setMobileOpen(false)} className="text-sm font-medium">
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
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <QuickSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}
