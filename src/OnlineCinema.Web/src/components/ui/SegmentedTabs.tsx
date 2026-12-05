import { cn } from '../../utils/cn';

export interface SegmentedTabOption<T extends string> {
  id: T;
  label: string;
}

interface SegmentedTabsProps<T extends string> {
  options: readonly SegmentedTabOption<T>[];
  value: T;
  onChange: (next: T) => void;
  size?: 'sm' | 'md';
  className?: string;
}

export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  size = 'sm',
  className,
}: SegmentedTabsProps<T>) {
  return (
    <div
      className={cn(
        'inline-flex flex-wrap sm:flex-nowrap rounded-xl bg-[var(--bg-subtle)] p-1 border border-[var(--border-subtle)]',
        size === 'sm' ? 'text-xs' : 'text-sm',
        className,
      )}
    >
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={cn(
              'whitespace-nowrap rounded-lg font-medium transition cursor-pointer',
              size === 'sm' ? 'px-3 py-1.5' : 'px-3.5 py-1.5',
              active
                ? 'bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-xs'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]',
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
