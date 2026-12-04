import { Link } from 'react-router-dom';

export function Footer() {
  return (
    <footer className="mt-20 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8 text-xs text-[var(--ink-muted)] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <span className="font-editorial text-sm font-semibold text-[var(--ink-primary)]">Кинотека</span>
          <span>·</span>
          <span>Гибридный каталог фильмов, сериалов и аниме</span>
        </div>
        <div className="flex flex-wrap items-center gap-5">
          <Link to="/catalog" className="hover:text-[var(--ink-primary)]">Каталог</Link>
          <Link to="/collections" className="hover:text-[var(--ink-primary)]">Подборки</Link>
          <Link to="/news" className="hover:text-[var(--ink-primary)]">Журнал</Link>
          <Link to="/tonight" className="hover:text-[var(--ink-primary)]">Кино на вечер</Link>
          <Link to="/library" className="hover:text-[var(--ink-primary)]">Медиатека</Link>
          <Link to="/analytics" className="hover:text-[var(--ink-primary)]">Аналитика</Link>
        </div>
      </div>
    </footer>
  );
}
