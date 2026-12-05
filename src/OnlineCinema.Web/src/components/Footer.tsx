import { Link } from 'react-router-dom';
import { ArrowUpRight } from '@phosphor-icons/react';
import { useAuth } from '../context/AuthContext';

export function Footer() {
  const { user } = useAuth();
  const isStaff = user?.role === 'Admin' || user?.role === 'Moderator';

  return (
    <footer className="mt-20 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs">
          {/* Col 1: Brand */}
          <div className="space-y-3">
            <Link to="/" className="inline-flex items-center gap-2 text-[var(--ink-primary)]">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--accent)] text-white">
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                  <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
                  <polygon points="10,8.5 16,12 10,15.5" fill="currentColor" stroke="none" />
                </svg>
              </span>
              <span className="font-editorial text-lg font-semibold tracking-tight">Ракурс</span>
            </Link>
            <p className="text-[var(--ink-secondary)] leading-relaxed max-w-xs">
              Авторский онлайн-кинотеатр с гибридным каталогом фильмов, сериалов и аниме. ASP.NET Core 10, React 19 и PostgreSQL 17.
            </p>
          </div>

          {/* Col 2: Viewer sections */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-[var(--ink-primary)]">Разделы</div>
            <ul className="space-y-1.5 text-[var(--ink-secondary)]">
              <li><Link to="/" className="hover:text-[var(--ink-primary)]">Главная</Link></li>
              <li><Link to="/catalog" className="hover:text-[var(--ink-primary)]">Каталог кино и сериалов</Link></li>
              <li><Link to="/collections" className="hover:text-[var(--ink-primary)]">Подборки и календарь</Link></li>
              <li><Link to="/tonight" className="hover:text-[var(--ink-primary)]">Кино на вечер</Link></li>
              <li><Link to="/leaderboard" className="hover:text-[var(--ink-primary)]">Таблица лидеров</Link></li>
              <li><Link to="/news" className="hover:text-[var(--ink-primary)]">Журнал Ракурса</Link></li>
            </ul>
          </div>

          {/* Col 3: Personal & Admin */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-[var(--ink-primary)]">Личное и управление</div>
            <ul className="space-y-1.5 text-[var(--ink-secondary)]">
              <li><Link to="/library" className="hover:text-[var(--ink-primary)]">Моя медиатека</Link></li>
              <li><Link to="/library?tab=profile" className="hover:text-[var(--ink-primary)]">Настройки профиля</Link></li>
              {!user && (
                <>
                  <li><Link to="/login" className="hover:text-[var(--ink-primary)]">Вход в аккаунт</Link></li>
                  <li><Link to="/register" className="hover:text-[var(--ink-primary)]">Регистрация</Link></li>
                </>
              )}
              {isStaff && (
                <>
                  <li><Link to="/admin" className="text-[var(--accent)] font-medium hover:underline">Админ-панель</Link></li>
                  <li><Link to="/admin?tab=analytics" className="text-[var(--accent)] font-medium hover:underline">Аналитика каталога</Link></li>
                </>
              )}
            </ul>
          </div>

          {/* Col 4: API & Developers */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-[var(--ink-primary)]">API и разработчикам</div>
            <ul className="space-y-1.5 text-[var(--ink-secondary)]">
              <li>
                <a
                  href="/scalar/v1"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:text-[var(--ink-primary)]"
                >
                  Интерактивная документация (Scalar) <ArrowUpRight size={11} />
                </a>
              </li>
              <li>
                <a
                  href="/openapi/v1.json"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:text-[var(--ink-primary)]"
                >
                  Спецификация OpenAPI (JSON) <ArrowUpRight size={11} />
                </a>
              </li>
              <li>
                <a
                  href="/api/catalog/status"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:text-[var(--ink-primary)]"
                >
                  Статус каталога (/api/catalog/status) <ArrowUpRight size={11} />
                </a>
              </li>
              <li>
                <a
                  href="/health/ready"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:text-[var(--ink-primary)]"
                >
                  Состояние сервиса (/health/ready) <ArrowUpRight size={11} />
                </a>
              </li>
              <li>
                <a
                  href="https://kinoapi.lampac.dev/docs"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 hover:text-[var(--ink-primary)]"
                >
                  Документация Kino API <ArrowUpRight size={11} />
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-[var(--border-subtle)] pt-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
          <span>Ракурс · Все маршруты и API доступны для обзора и тестирования</span>
          <span className="tabular-nums">v4.0 · .NET 10 / PostgreSQL 17 / React 19</span>
        </div>
      </div>
    </footer>
  );
}
