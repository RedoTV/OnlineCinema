using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace OnlineCinema.Api.Features.Tonight;

public static partial class AiResponseParser
{
    public static AiPromptAnalysis? ParsePromptAnalysisJson(string content)
    {
        var jsonSlice = ExtractJsonObjectSlice(content);
        if (jsonSlice is null)
            return null;

        try
        {
            if (JsonNode.Parse(jsonSlice) is not JsonObject rootObj)
                return null;

            var recommendations = new List<AiPromptRecommendation>();
            if (rootObj["recommendations"] is JsonArray recArr)
            {
                foreach (var item in recArr)
                {
                    if (item is not JsonObject obj)
                        continue;

                    var titleRu = (obj["titleRu"]?.GetValue<string>() ?? string.Empty).Trim();
                    var titleOriginal = obj["titleOriginal"]?.GetValue<string>()?.Trim();
                    if (string.IsNullOrWhiteSpace(titleRu) && string.IsNullOrWhiteSpace(titleOriginal))
                        continue;

                    if (string.IsNullOrWhiteSpace(titleRu))
                        titleRu = titleOriginal!;

                    var pitch = (obj["pitch"]?.GetValue<string>() ?? string.Empty).Trim();
                    if (pitch.Length > 240)
                        pitch = pitch[..237].TrimEnd() + "…";

                    var exact = true;
                    if (obj["exact"] is JsonValue ev)
                    {
                        if (ev.TryGetValue<bool>(out var b))
                            exact = b;
                        else if (ev.TryGetValue<string>(out var s) && bool.TryParse(s, out var bs))
                            exact = bs;
                    }

                    recommendations.Add(new AiPromptRecommendation(
                        titleRu,
                        string.IsNullOrWhiteSpace(titleOriginal) ? null : titleOriginal,
                        pitch,
                        exact));
                }
            }

            var keywords = ReadStringArray(rootObj["keywords"], 8);
            var genres = ReadStringArray(rootObj["genres"], 5)
                .Select(g => g.ToLowerInvariant())
                .Distinct()
                .ToList();

            var rawKind = rootObj["kind"]?.GetValue<string>()?.Trim().ToLowerInvariant();
            var kind = rawKind is "movie" or "series" ? rawKind : null;

            return new AiPromptAnalysis(recommendations, keywords, genres, kind);
        }
        catch
        {
            return null;
        }
    }

    public static List<AiCuratedPick> ParsePicksJson(string content, HashSet<int> validIds)
    {
        var jsonSlice = ExtractJsonObjectSlice(content);
        if (jsonSlice is null)
            return [];

        try
        {
            var parsed = JsonNode.Parse(jsonSlice);
            if (parsed?["picks"] is not JsonArray arr)
                return [];

            var result = new List<AiCuratedPick>();
            var seen = new HashSet<int>();
            foreach (var item in arr)
            {
                if (item is not JsonObject obj)
                    continue;
                if (!TryReadInt(obj["id"], out var id))
                    continue;
                if (!validIds.Contains(id) || !seen.Add(id))
                    continue;

                var pitch = (obj["pitch"]?.GetValue<string>() ?? string.Empty).Trim();
                if (string.IsNullOrWhiteSpace(pitch))
                    continue;
                if (pitch.Length > 240)
                    pitch = pitch[..237].TrimEnd() + "…";

                var boost = 4;
                if (TryReadInt(obj["boost"], out var parsedBoost))
                    boost = Math.Clamp(parsedBoost, -5, 10);

                result.Add(new AiCuratedPick(id, pitch, boost));
            }
            return result;
        }
        catch
        {
            return [];
        }
    }

    private static string? ExtractJsonObjectSlice(string content)
    {
        var cleaned = ThinkBlockRegex().Replace(content, string.Empty).Trim();
        if (cleaned.StartsWith("```", StringComparison.Ordinal))
        {
            var firstNl = cleaned.IndexOf('\n');
            if (firstNl >= 0)
                cleaned = cleaned[(firstNl + 1)..];
            var lastFence = cleaned.LastIndexOf("```", StringComparison.Ordinal);
            if (lastFence >= 0)
                cleaned = cleaned[..lastFence];
            cleaned = cleaned.Trim();
        }

        var startIdx = cleaned.IndexOf('{');
        var endIdx = cleaned.LastIndexOf('}');
        return startIdx < 0 || endIdx <= startIdx ? null : cleaned[startIdx..(endIdx + 1)];
    }

    private static List<string> ReadStringArray(JsonNode? node, int maxItems)
    {
        if (node is not JsonArray arr)
            return [];
        var list = new List<string>();
        foreach (var item in arr)
        {
            var val = item?.GetValue<string>()?.Trim();
            if (!string.IsNullOrWhiteSpace(val))
                list.Add(val);
            if (list.Count >= maxItems)
                break;
        }
        return list;
    }

    private static bool TryReadInt(JsonNode? node, out int value)
    {
        if (node is JsonValue val)
        {
            if (val.TryGetValue<int>(out value))
                return true;
            if (val.TryGetValue<string>(out var s) && int.TryParse(s?.Trim(), out value))
                return true;
        }
        value = 0;
        return false;
    }

    [GeneratedRegex("<think>[\\s\\S]*?</think>", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ThinkBlockRegex();
}
