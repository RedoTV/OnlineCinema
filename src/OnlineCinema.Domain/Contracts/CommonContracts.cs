namespace OnlineCinema.Domain.Contracts;

public static class MediaUrlHelper
{
    public static string? ToDisplayUrl(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        var trimmed = raw.Trim();
        if (trimmed.StartsWith("/api/", StringComparison.Ordinal)) return trimmed;
        if (trimmed.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            return "/api/media/image?url=" + Uri.EscapeDataString(trimmed);
        return null;
    }

    public static string? ToLocalMediaUrl(string? path) =>
        string.IsNullOrWhiteSpace(path) ? null : "/api/media/files/" + path.TrimStart('/');

    public static string Slugify(string value)
    {
        var chars = value.Trim().ToLowerInvariant()
            .Select(ch => char.IsLetterOrDigit(ch) ? ch : '-')
            .ToArray();
        var joined = new string(chars);
        while (joined.Contains("--", StringComparison.Ordinal))
            joined = joined.Replace("--", "-", StringComparison.Ordinal);
        return joined.Trim('-');
    }
}

public sealed record PagedResponse<T>(
    List<T> Items,
    int Total,
    int Page,
    int PageSize,
    bool HasMore = false);
