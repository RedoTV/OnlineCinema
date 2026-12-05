namespace OnlineCinema.Api.Features.Tonight;

public interface IAiCuratorClient
{
    bool IsConfigured { get; }
    string ActiveModel { get; }
    Task<AiRuntimeSettings> GetSettingsAsync(CancellationToken ct = default);
    Task<AiRuntimeSettings> UpdateSettingsAsync(bool enabled, string primaryModel, string? fallbackModel, CancellationToken ct = default);
    Task<List<AiModelOption>> ListAvailableModelsAsync(bool forceRefresh = false, CancellationToken ct = default);
    Task<AiTestResult> TestModelAsync(string? modelOverride, CancellationToken ct = default);
    Task<AiPromptAnalysis?> AnalyzePromptAsync(string prompt, TonightRequest request, CancellationToken ct);
    Task<List<AiCuratedPick>> CurateAsync(
        string? prompt,
        TonightRequest request,
        IReadOnlyList<TonightCandidateDto> candidates,
        CancellationToken ct);
}
