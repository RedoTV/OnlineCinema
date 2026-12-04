import { useState, type KeyboardEvent } from 'react';
import { Plus, X } from '@phosphor-icons/react';

export interface ChipPickerProps {
  label: string;
  selected: string[];
  suggestions: string[];
  placeholder?: string;
  onChange: (next: string[]) => void;
}

export function ChipPicker({
  label,
  selected,
  suggestions,
  placeholder = 'Найти или добавить…',
  onChange,
}: ChipPickerProps) {
  const [input, setInput] = useState('');

  const normalizedSelected = new Set(selected.map((s) => s.trim().toLowerCase()));
  const trimmedInput = input.trim();
  const filterLower = trimmedInput.toLowerCase();

  const availableSuggestions = suggestions.filter((s) => {
    const clean = s.trim();
    if (!clean || normalizedSelected.has(clean.toLowerCase())) return false;
    return filterLower ? clean.toLowerCase().includes(filterLower) : true;
  });

  function addTag(raw: string) {
    const clean = raw.trim();
    if (!clean) return;
    if (normalizedSelected.has(clean.toLowerCase())) {
      setInput('');
      return;
    }
    onChange([...selected, clean]);
    setInput('');
  }

  function removeTag(tag: string) {
    onChange(selected.filter((item) => item !== tag));
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (trimmedInput) addTag(trimmedInput);
    } else if (e.key === 'Backspace' && !input && selected.length > 0) {
      removeTag(selected[selected.length - 1]);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--ink-secondary)]">{label}</span>
        {selected.length > 0 && (
          <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
            Выбрано: {selected.length}
          </span>
        )}
      </div>

      {/* Selected chips */}
      <div className="flex flex-wrap gap-1.5 min-h-8 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2 focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent-soft)]">
        {selected.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 rounded-lg bg-[var(--ink-primary)] px-2.5 py-1 text-xs font-medium text-white"
          >
            <span>{tag}</span>
            <button
              type="button"
              onClick={() => removeTag(tag)}
              aria-label={`Удалить «${tag}»`}
              className="rounded p-0.5 text-white/75 hover:bg-white/15 hover:text-white cursor-pointer"
            >
              <X size={11} weight="bold" />
            </button>
          </span>
        ))}

        <div className="flex flex-1 min-w-[140px] items-center gap-1">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            aria-label={label}
            className="w-full bg-transparent px-1 py-0.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
          />
          {trimmedInput && !normalizedSelected.has(filterLower) && (
            <button
              type="button"
              onClick={() => addTag(trimmedInput)}
              className="btn-press inline-flex shrink-0 items-center gap-1 rounded-md bg-[var(--accent)] px-2 py-1 text-[11px] font-medium text-white cursor-pointer"
            >
              <Plus size={11} weight="bold" />
              Добавить
            </button>
          )}
        </div>
      </div>

      {/* Quick toggle suggestions */}
      {availableSuggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {availableSuggestions.slice(0, 14).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => addTag(s)}
              className="btn-press rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] cursor-pointer"
            >
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
