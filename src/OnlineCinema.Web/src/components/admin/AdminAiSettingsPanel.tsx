import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowsClockwise,
  CheckCircle,
  Cpu,
  FloppyDisk,
  MagnifyingGlass,
  Play,
  Sparkle,
  WarningCircle,
} from '@phosphor-icons/react';
import { toast } from 'sonner';
import { cinemaApi, extractErrorMessage } from '../../api/client';
import type { AiTestResult } from '../../types/cinema';

interface AiDraft {
  enabled: boolean;
  primaryModel: string;
  fallbackModel: string;
}

export function AdminAiSettingsPanel() {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<AiDraft | null>(null);
  const [modelSearch, setModelSearch] = useState('');
  const [refreshingModels, setRefreshingModels] = useState(false);
  const [lastTest, setLastTest] = useState<AiTestResult | null>(null);

  const settingsQuery = useQuery({
    queryKey: ['admin-ai-settings'],
    queryFn: () => cinemaApi.adminGetAiSettings(false),
  });

  const serverSettings = settingsQuery.data?.settings;
  const current: AiDraft = {
    enabled: draft?.enabled ?? serverSettings?.enabled ?? false,
    primaryModel: draft?.primaryModel ?? serverSettings?.primaryModel ?? '',
    fallbackModel: draft?.fallbackModel ?? serverSettings?.fallbackModel ?? '',
  };

  function updateDraft(patch: Partial<AiDraft>) {
    setDraft({
      ...current,
      ...patch,
    });
  }

  const saveMutation = useMutation({
    mutationFn: () =>
      cinemaApi.adminUpdateAiSettings({
        enabled: current.enabled,
        primaryModel: current.primaryModel.trim(),
        fallbackModel: current.fallbackModel.trim(),
      }),
    onSuccess: (updated) => {
      setDraft(null);
      queryClient.setQueryData(['admin-ai-settings'], (prev: typeof settingsQuery.data) =>
        prev ? { ...prev, settings: updated } : prev,
      );
      void queryClient.invalidateQueries({ queryKey: ['admin-ai-settings'] });
      void queryClient.invalidateQueries({ queryKey: ['tonight-status'] });
      toast.success(`Настройки AI-куратора сохранены (${updated.primaryModel})`);
    },
    onError: (e) => toast.error(extractErrorMessage(e, 'Не удалось сохранить настройки AI')),
  });

  const testMutation = useMutation({
    mutationFn: () => cinemaApi.adminTestAiModel(current.primaryModel.trim() || undefined),
    onSuccess: (res) => {
      setLastTest(res);
      if (res.success) {
        toast.success(`Модель ${res.model} отвечает (${res.latencyMs} мс)`);
      } else {
        toast.error(res.message);
      }
    },
    onError: (e) => toast.error(extractErrorMessage(e, 'Не удалось проверить модель')),
  });

  async function refreshModelsCatalog() {
    setRefreshingModels(true);
    try {
      const fresh = await cinemaApi.adminGetAiSettings(true);
      queryClient.setQueryData(['admin-ai-settings'], fresh);
      toast.success(`Загружено моделей: ${fresh.models.length}`);
    } catch (e) {
      toast.error(extractErrorMessage(e, 'Не удалось обновить список моделей'));
    } finally {
      setRefreshingModels(false);
    }
  }

  const models = useMemo(() => settingsQuery.data?.models ?? [], [settingsQuery.data?.models]);
  const recommendedModels = useMemo(() => models.filter((m) => m.recommended), [models]);

  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    if (!q) return models;
    return models.filter(
      (m) => m.id.toLowerCase().includes(q) || (m.ownedBy?.toLowerCase().includes(q) ?? false),
    );
  }, [models, modelSearch]);

  if (settingsQuery.isLoading) {
    return (
      <div className="surface-card p-6 text-sm text-[var(--ink-secondary)]">
        Загрузка настроек AI-куратора…
      </div>
    );
  }

  if (settingsQuery.isError) {
    return (
      <div className="surface-card p-6 text-sm text-[var(--accent)]">
        {extractErrorMessage(settingsQuery.error, 'Ошибка загрузки настроек AI')}
      </div>
    );
  }

  const configured = serverSettings?.configured ?? false;
  const activeHealthy = configured && current.enabled;
  const dirty =
    draft !== null &&
    (draft.enabled !== serverSettings?.enabled ||
      draft.primaryModel.trim() !== (serverSettings?.primaryModel ?? '') ||
      draft.fallbackModel.trim() !== (serverSettings?.fallbackModel ?? ''));

  return (
    <div className="space-y-6">
      {/* Connection Status Banner */}
      <div className="surface-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--ink-primary)] border border-[var(--border-subtle)]">
            <Cpu size={20} weight="duotone" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-editorial text-xl font-semibold">AI-куратор «Кино на вечер»</h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  activeHealthy
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border border-[var(--border-subtle)]'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    activeHealthy ? 'bg-emerald-600' : 'bg-[var(--ink-muted)]'
                  }`}
                />
                {!configured ? 'Ключ не настроен' : current.enabled ? 'Активен' : 'Отключён'}
              </span>
            </div>
            <p className="text-xs text-[var(--ink-secondary)]">
              Провайдер:{' '}
              <span className="font-mono text-[var(--ink-primary)]">
                {serverSettings?.baseUrlHost ?? 'не задан'}
              </span>{' '}
              · API-ключ хранится безопасно в <span className="font-mono">.env</span> и не передаётся в браузер.
            </p>
          </div>
        </div>

        <label className="inline-flex items-center gap-2.5 self-start lg:self-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2 text-xs font-medium cursor-pointer select-none">
          <input
            type="checkbox"
            checked={current.enabled}
            disabled={!configured}
            onChange={(e) => updateDraft({ enabled: e.target.checked })}
            className="h-4 w-4 accent-[var(--accent)] cursor-pointer"
          />
          <span>AI-куратор активен в разделе «Кино на вечер»</span>
        </label>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: Model Inputs, Quick Picks, Save & Test */}
        <div className="lg:col-span-5 surface-card p-5 space-y-5">
          <div className="space-y-3">
            <div>
              <label htmlFor="ai-primary-model" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                Основная модель
              </label>
              <input
                id="ai-primary-model"
                type="text"
                value={current.primaryModel}
                onChange={(e) => {
                  updateDraft({ primaryModel: e.target.value });
                  setLastTest(null);
                }}
                placeholder="gemini-2.5-flash"
                className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[var(--ink-primary)]"
              />
            </div>

            <div>
              <label htmlFor="ai-fallback-model" className="block text-xs font-medium text-[var(--ink-secondary)] mb-1.5">
                Резервная модель (необязательно)
              </label>
              <input
                id="ai-fallback-model"
                type="text"
                value={current.fallbackModel}
                onChange={(e) => updateDraft({ fallbackModel: e.target.value })}
                placeholder="deepseek-v4.1-flash-1017"
                className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[var(--ink-primary)]"
              />
              <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                Используется автоматически, если основная модель вернула ошибку или пустой подбор.
              </p>
              {current.primaryModel.trim() !== '' &&
                current.fallbackModel.trim() !== '' &&
                current.primaryModel.trim().toLowerCase() === current.fallbackModel.trim().toLowerCase() && (
                  <p className="mt-1 text-[11px] text-[var(--accent-hover)]">
                    Резервная модель совпадает с основной — выберите другую быструю модель (например, gpt-4o-mini или gemini-2.5-flash) для страховки при таймаутах.
                  </p>
                )}
            </div>
          </div>

          {recommendedModels.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)]">
                <Sparkle size={14} weight="fill" className="text-[var(--accent)]" />
                <span>Быстрый выбор проверенных моделей</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recommendedModels.map((m) => {
                  const isActive = current.primaryModel.trim().toLowerCase() === m.id.toLowerCase();
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        updateDraft({ primaryModel: m.id });
                        setLastTest(null);
                      }}
                      className={`btn-press rounded-lg px-2.5 py-1 text-xs font-mono border cursor-pointer transition ${
                        isActive
                          ? 'bg-[var(--ink-primary)] text-white border-[var(--ink-primary)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--ink-primary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      {m.id}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {lastTest && (
            <div
              className={`rounded-xl border p-3 text-xs flex items-start gap-2 tabular-nums ${
                lastTest.success
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-900'
              }`}
            >
              {lastTest.success ? (
                <CheckCircle size={16} weight="fill" className="shrink-0 mt-0.5 text-emerald-600" />
              ) : (
                <WarningCircle size={16} weight="fill" className="shrink-0 mt-0.5 text-[var(--accent)]" />
              )}
              <div className="space-y-0.5">
                <div className="font-mono font-medium">{lastTest.model}</div>
                <div>{lastTest.message}</div>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[var(--border-subtle)]">
            <button
              type="button"
              disabled={saveMutation.isPending || !current.primaryModel.trim()}
              onClick={() => saveMutation.mutate()}
              className="btn-press inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              <FloppyDisk size={15} weight="fill" />
              {saveMutation.isPending ? 'Сохранение…' : dirty ? 'Сохранить изменения' : 'Сохранить настройки'}
            </button>

            <button
              type="button"
              disabled={testMutation.isPending || !configured || !current.primaryModel.trim()}
              onClick={() => testMutation.mutate()}
              className="btn-press inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--bg-subtle)] disabled:opacity-50 cursor-pointer"
            >
              <Play size={14} weight="fill" />
              {testMutation.isPending ? 'Проверка…' : 'Проверить модель'}
            </button>
          </div>
        </div>

        {/* Right column: Searchable Provider Models Catalog */}
        <div className="lg:col-span-7 surface-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-editorial text-lg font-semibold">Каталог моделей провайдера</h3>
              <p className="text-xs text-[var(--ink-muted)] tabular-nums">
                Показано {filteredModels.length} из {models.length} доступных чат-моделей
              </p>
            </div>
            <button
              type="button"
              disabled={refreshingModels || !configured}
              onClick={refreshModelsCatalog}
              className="btn-press inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)] disabled:opacity-50 cursor-pointer"
            >
              <ArrowsClockwise size={14} className={refreshingModels ? 'animate-spin' : ''} />
              Обновить список моделей
            </button>
          </div>

          <div className="relative">
            <MagnifyingGlass
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] pointer-events-none"
            />
            <input
              type="search"
              value={modelSearch}
              onChange={(e) => setModelSearch(e.target.value)}
              placeholder="Поиск модели по названию или провайдеру…"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] pl-9 pr-3 py-2 text-xs focus:outline-none focus:border-[var(--ink-primary)]"
            />
          </div>

          <div className="max-h-[420px] overflow-y-auto divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)]">
            {filteredModels.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--ink-muted)]">
                Подходящие модели не найдены. Вы можете ввести ID модели вручную слева.
              </div>
            ) : (
              filteredModels.map((m) => {
                const isPrimary = current.primaryModel.trim().toLowerCase() === m.id.toLowerCase();
                const isFallback = current.fallbackModel.trim().toLowerCase() === m.id.toLowerCase();
                return (
                  <div
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 hover:bg-[var(--bg-subtle)]/70 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-medium text-[var(--ink-primary)] truncate">
                          {m.id}
                        </span>
                        {m.recommended && (
                          <span className="rounded-md bg-[var(--accent)]/10 px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent)]">
                            рекомендуется
                          </span>
                        )}
                        {isPrimary && (
                          <span className="rounded-md bg-[var(--ink-primary)] px-1.5 py-0.5 text-[10px] font-medium text-white">
                            основная
                          </span>
                        )}
                        {isFallback && (
                          <span className="rounded-md border border-[var(--border-strong)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink-secondary)]">
                            резервная
                          </span>
                        )}
                      </div>
                      {m.ownedBy && (
                        <div className="text-[11px] text-[var(--ink-muted)]">{m.ownedBy}</div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          updateDraft({ primaryModel: m.id });
                          setLastTest(null);
                        }}
                        disabled={isPrimary}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
                      >
                        Основная
                      </button>
                      <button
                        type="button"
                        onClick={() => updateDraft({ fallbackModel: m.id })}
                        disabled={isFallback}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-40 cursor-pointer"
                      >
                        Резерв
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
