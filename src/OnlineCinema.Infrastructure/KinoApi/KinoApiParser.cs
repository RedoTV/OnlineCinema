using System.Globalization;
using System.Text.Json.Nodes;
using OnlineCinema.Domain.Entities;
using OnlineCinema.Domain.Enums;

namespace OnlineCinema.Infrastructure.KinoApi;

public static class KinoApiParser
{
    public static KinoTitleCard? ParseTitleCard(JsonNode? node)
    {
        if (node is not JsonObject obj) return null;

        var idObj = obj["id"] as JsonObject;
        var tmdbId = TryInt(idObj?["tmdb"]);
        var kpId = TryLong(idObj?["kinopoisk"]);
        var imdbId = TryString(idObj?["imdb"]);

        var typeStr = TryString(obj["type"]) ?? "movie";
        var kind = typeStr.Equals("tv", StringComparison.OrdinalIgnoreCase) ||
                   typeStr.Equals("series", StringComparison.OrdinalIgnoreCase)
            ? TitleKind.Series
            : TitleKind.Movie;

        var titleObj = obj["title"] as JsonObject;
        var titleRu = TryString(titleObj?["ru"])
            ?? TryString(titleObj?["en"])
            ?? TryString(titleObj?["original"])
            ?? TryString(obj["name"])
            ?? "Без названия";
        var titleOriginal = TryString(titleObj?["original"]) ?? TryString(titleObj?["en"]);

        var descObj = obj["description"] as JsonObject;
        var description = TryString(descObj?["ru"])
            ?? TryString(descObj?["en"])
            ?? TryString(descObj?["short"])
            ?? string.Empty;
        var shortDescription = TryString(descObj?["short"]);

        var taglineObj = obj["tagline"] as JsonObject;
        var tagline = TryString(taglineObj?["ru"]) ?? TryString(taglineObj?["en"]);

        var trailersObj = obj["trailers"] as JsonObject;
        var trailerYoutubeId = TryString(trailersObj?["ru"]) ?? TryString(trailersObj?["en"]);

        var releaseObj = obj["release"] as JsonObject;
        var year = TryInt(releaseObj?["year"])
            ?? TryInt(releaseObj?["yearKinopoisk"])
            ?? TryInt(obj["year"]);
        if (year is <= 1880 or > 2100) year = null;

        var releaseDate = TryString(releaseObj?["date"]) ?? TryString(releaseObj?["dateKinopoisk"]);
        var runtime = TryInt(releaseObj?["runtimeMinutes"]);
        if (runtime is <= 0) runtime = null;

        var ageRating = TryString(releaseObj?["ageRating"]);
        var status = TryString(releaseObj?["status"]);

        var imagesObj = obj["images"] as JsonObject;
        var kpImagesObj = imagesObj?["kinopoisk"] as JsonObject;
        var posterUrl = NormalizeImageUrl(
            TryString(imagesObj?["posterW342"])
            ?? TryString(imagesObj?["poster"])
            ?? TryString(kpImagesObj?["poster_preview"])
            ?? TryString(kpImagesObj?["poster"])
            ?? TryString(obj["poster"]));

        var backdropUrl = NormalizeImageUrl(
            TryString(imagesObj?["backdrop"])
            ?? TryString(imagesObj?["cover"])
            ?? TryString(kpImagesObj?["cover"]));

        var logoUrl = NormalizeImageUrl(
            TryString(imagesObj?["logo"])
            ?? TryString(kpImagesObj?["logo"]));

        var ratingsObj = obj["ratings"] as JsonObject;
        var (kpRating, kpVotes) = ParseRatingEntry(ratingsObj?["kinopoisk"]);
        var (imdbRating, imdbVotes) = ParseRatingEntry(ratingsObj?["imdb"]);
        var (tmdbRating, _) = ParseRatingEntry(ratingsObj?["tmdb"]);

        var genres = ParseStringList(obj["genres"]);
        var countries = ParseStringList(obj["countries"]);
        var voiceovers = ParseStringList(obj["voiceovers"]);

        return new KinoTitleCard(
            tmdbId,
            kpId,
            imdbId,
            kind,
            titleRu,
            titleOriginal,
            tagline,
            shortDescription,
            description,
            year,
            releaseDate,
            runtime,
            ageRating,
            status,
            posterUrl,
            backdropUrl,
            logoUrl,
            trailerYoutubeId,
            kpRating,
            kpVotes,
            imdbRating,
            imdbVotes,
            tmdbRating,
            genres,
            countries,
            voiceovers);
    }

    public static List<KinoTitleCard> ParseTitleList(JsonNode? root)
    {
        if (root?["data"] is not JsonArray arr) return [];
        var list = new List<KinoTitleCard>(arr.Count);
        foreach (var item in arr)
        {
            var card = ParseTitleCard(item);
            if (card is not null) list.Add(card);
        }
        return list;
    }

    public static List<KinoSuggestItem> ParseSuggest(JsonNode? root)
    {
        if (root?["data"] is not JsonArray arr) return [];
        var list = new List<KinoSuggestItem>(arr.Count);
        foreach (var item in arr)
        {
            if (item is not JsonObject obj) continue;
            var id = TryInt(obj["id"]);
            if (!id.HasValue) continue;
            var typeStr = TryString(obj["type"]) ?? "movie";
            var kind = typeStr.Equals("tv", StringComparison.OrdinalIgnoreCase) ? TitleKind.Series : TitleKind.Movie;
            var titleRu = TryString(obj["title_ru"]) ?? TryString(obj["title_en"]) ?? TryString(obj["original_title"]) ?? "Без названия";
            list.Add(new KinoSuggestItem(
                id.Value,
                kind,
                titleRu,
                TryString(obj["original_title"]) ?? TryString(obj["title_en"]),
                TryInt(obj["year"]),
                NormalizeImageUrl(TryString(obj["poster"])),
                TryDecimal(obj["rating"])));
        }
        return list;
    }

    public static KinoChangesPage ParseChanges(JsonNode? root)
    {
        var items = new List<KinoChangeItem>();
        if (root?["data"] is JsonArray arr)
        {
            foreach (var node in arr)
            {
                if (node is not JsonObject obj) continue;
                var idObj = obj["id"] as JsonObject;
                var tmdbId = TryInt(idObj?["tmdb"]);
                var kpId = TryLong(idObj?["kinopoisk"]);
                var typeStr = TryString(obj["type"]) ?? "movie";
                var kind = typeStr.Equals("tv", StringComparison.OrdinalIgnoreCase) ? TitleKind.Series : TitleKind.Movie;
                DateTimeOffset? updatedAt = null;
                if (TryString(obj["updatedAt"]) is { } dtStr && DateTimeOffset.TryParse(dtStr, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var parsed))
                    updatedAt = parsed;
                items.Add(new KinoChangeItem(tmdbId, kpId, kind, updatedAt));
            }
        }

        var meta = root?["meta"] as JsonObject;
        var hasMore = meta?["hasMore"] is JsonValue hm && hm.TryGetValue<bool>(out var b) && b;
        var nextCursor = TryString(meta?["nextCursor"]);
        return new KinoChangesPage(items, hasMore, nextCursor);
    }

    public static KinoSkipMarkers? ParseSkipMarkers(JsonNode? root)
    {
        if (root?["data"] is not JsonObject obj) return null;
        var introStart = TryDouble(obj["introStart"]);
        var introEnd = TryDouble(obj["introEnd"]);
        var recapStart = TryDouble(obj["recapStart"]);
        var recapEnd = TryDouble(obj["recapEnd"]);
        var creditsStart = TryDouble(obj["creditsStart"]);
        var creditsEnd = TryDouble(obj["creditsEnd"]);
        if (introStart is null && introEnd is null && recapStart is null && creditsStart is null)
            return null;
        return new KinoSkipMarkers(introStart, introEnd, recapStart, recapEnd, creditsStart, creditsEnd);
    }

    public static List<KinoCreditItem> ParseCredits(JsonNode? root)
    {
        if (root?["data"] is not JsonArray arr) return [];
        var list = new List<KinoCreditItem>(arr.Count);
        foreach (var item in arr)
        {
            if (item is not JsonObject obj) continue;
            var nameRu = TryString(obj["name_ru"]) ?? TryString(obj["name_en"]);
            if (string.IsNullOrWhiteSpace(nameRu)) continue;
            list.Add(new KinoCreditItem(
                TryInt(obj["id"]),
                nameRu,
                TryString(obj["name_en"]),
                NormalizeImageUrl(TryString(obj["profile_path"])),
                TryString(obj["birth_date"]),
                TryString(obj["profession"]) ?? "actor",
                TryString(obj["character_ru"]) ?? TryString(obj["character_en"]),
                TryInt(obj["order_index"]) ?? list.Count));
        }
        return list;
    }

    public static List<KinoSeasonItem> ParseSeasons(JsonNode? root)
    {
        if (root?["data"] is not JsonArray arr) return [];
        var list = new List<KinoSeasonItem>(arr.Count);
        foreach (var item in arr)
        {
            if (item is not JsonObject obj) continue;
            var num = TryInt(obj["season_number"]);
            if (!num.HasValue || num.Value < 0) continue;
            list.Add(new KinoSeasonItem(
                num.Value,
                TryString(obj["name_ru"]) ?? TryString(obj["name_en"]) ?? $"Сезон {num.Value}",
                TryString(obj["overview_ru"]) ?? TryString(obj["overview_en"]),
                TryString(obj["air_date"]),
                NormalizeImageUrl(TryString(obj["poster_path"])),
                TryInt(obj["episode_count"]) ?? 0));
        }
        return list.OrderBy(s => s.SeasonNumber).ToList();
    }

    public static List<KinoEpisodeItem> ParseEpisodes(JsonNode? root)
    {
        if (root?["data"] is not JsonArray arr) return [];
        var list = new List<KinoEpisodeItem>(arr.Count);
        foreach (var item in arr)
        {
            if (item is not JsonObject obj) continue;
            var num = TryInt(obj["episode_number"]);
            if (!num.HasValue || num.Value <= 0) continue;
            var runtime = TryInt(obj["runtime"]);
            if (runtime is <= 0) runtime = null;
            var rating = TryDecimal(obj["rating_tmdb"]) ?? TryDecimal(obj["rating_imdb"]);
            list.Add(new KinoEpisodeItem(
                num.Value,
                TryString(obj["name_ru"]) ?? TryString(obj["name_en"]) ?? $"Серия {num.Value}",
                TryString(obj["overview_ru"]) ?? TryString(obj["overview_en"]),
                TryString(obj["air_date"]),
                runtime,
                rating,
                NormalizeImageUrl(TryString(obj["still_path"]))));
        }
        return list.OrderBy(e => e.EpisodeNumber).ToList();
    }

    public static KinoPersonItem? ParsePerson(JsonNode? root)
    {
        if (root?["data"] is not JsonObject obj) return null;
        var id = TryInt(obj["id"]);
        if (!id.HasValue) return null;
        var nameRu = TryString(obj["name_ru"]) ?? TryString(obj["name_en"]) ?? $"Персона #{id.Value}";
        return new KinoPersonItem(
            id.Value,
            nameRu,
            TryString(obj["name_en"]),
            NormalizeImageUrl(TryString(obj["profile_path"])),
            TryString(obj["birth_date"]));
    }

    public static KinoFiltersData ParseFilters(JsonNode? root)
    {
        var data = root?["data"] as JsonObject;
        var genres = new List<KinoFilterCount>();
        var countries = new List<KinoFilterCount>();
        var years = new List<KinoYearCount>();

        if (data?["genres"] is JsonArray gArr)
        {
            foreach (var g in gArr)
            {
                var name = TryString(g?["name"]);
                if (!string.IsNullOrWhiteSpace(name))
                    genres.Add(new KinoFilterCount(name, TryInt(g?["titles"]) ?? 0));
            }
        }
        if (data?["countries"] is JsonArray cArr)
        {
            foreach (var c in cArr)
            {
                var name = TryString(c?["name"]);
                if (!string.IsNullOrWhiteSpace(name))
                    countries.Add(new KinoFilterCount(name, TryInt(c?["titles"]) ?? 0));
            }
        }
        if (data?["years"] is JsonArray yArr)
        {
            foreach (var y in yArr)
            {
                var yr = TryInt(y?["year"]);
                if (yr is > 1880 and <= 2100)
                    years.Add(new KinoYearCount(yr.Value, TryInt(y?["titles"]) ?? 0));
            }
        }

        return new KinoFiltersData(genres, countries, years);
    }

    public static (int Total, int Page, int Limit, bool HasNext) ParseMetaPagination(
        JsonNode? root, int fallbackCount, int defaultPage, int defaultLimit)
    {
        var meta = root?["meta"] as JsonObject;
        var total = TryInt(meta?["total"]) ?? TryInt(meta?["count"]) ?? fallbackCount;
        var page = TryInt(meta?["page"]) ?? defaultPage;
        var rawLimit = TryInt(meta?["limit"])
            ?? TryInt(meta?["perPage"])
            ?? TryInt(meta?["per_page"])
            ?? TryInt(meta?["pageSize"]);
        // Upstream collections cap at 20 items per page even when limit=24 is requested.
        var limit = rawLimit ?? (fallbackCount > 0 && fallbackCount < defaultLimit && total > fallbackCount
            ? fallbackCount
            : defaultLimit);
        var totalPages = TryInt(meta?["totalPages"])
            ?? TryInt(meta?["total_pages"])
            ?? TryInt(meta?["pages"]);
        var explicitHasNext = meta?["hasNext"]
            ?? meta?["hasMore"]
            ?? meta?["has_next"]
            ?? meta?["has_more"];

        bool hasNext;
        if (explicitHasNext is JsonValue hn && hn.TryGetValue<bool>(out var b))
            hasNext = b && fallbackCount > 0;
        else if (totalPages.HasValue)
            hasNext = page < totalPages.Value && fallbackCount > 0;
        else if (total > fallbackCount && fallbackCount > 0)
            hasNext = (page * limit) < total;
        else
            hasNext = fallbackCount >= limit && limit > 0;

        return (total, page, limit, hasNext);
    }

    private static (decimal? Value, int? Votes) ParseRatingEntry(JsonNode? node)
    {
        if (node is null) return (null, null);
        if (node is JsonValue)
        {
            var val = TryDecimal(node);
            return val is > 0 ? (Math.Round(val.Value, 1), null) : (null, null);
        }
        if (node is JsonObject obj)
        {
            var val = TryDecimal(obj["value"]);
            var votes = TryInt(obj["votes"]);
            return val is > 0 ? (Math.Round(val.Value, 1), votes) : (null, votes);
        }
        return (null, null);
    }

    private static List<string> ParseStringList(JsonNode? node)
    {
        if (node is not JsonArray arr) return [];
        var list = new List<string>(arr.Count);
        foreach (var item in arr)
        {
            var s = TryString(item);
            if (!string.IsNullOrWhiteSpace(s) && !list.Contains(s, StringComparer.OrdinalIgnoreCase))
                list.Add(s.Trim());
        }
        return list;
    }

    private static string? NormalizeImageUrl(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        var trimmed = raw.Trim();
        if (trimmed.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ||
            trimmed.StartsWith("http://", StringComparison.OrdinalIgnoreCase))
            return trimmed;
        if (trimmed.StartsWith('/'))
            return "https://image.tmdb.org/t/p/w500" + trimmed;
        return null;
    }

    private static string? TryString(JsonNode? node)
    {
        if (node is JsonValue v && v.TryGetValue<string>(out var s))
            return string.IsNullOrWhiteSpace(s) ? null : s.Trim();
        return null;
    }

    private static int? TryInt(JsonNode? node)
    {
        if (node is not JsonValue v) return null;
        if (v.TryGetValue<int>(out var i)) return i;
        if (v.TryGetValue<long>(out var l) && l is >= int.MinValue and <= int.MaxValue) return (int)l;
        if (v.TryGetValue<double>(out var d)) return (int)Math.Round(d);
        if (v.TryGetValue<string>(out var s) && int.TryParse(s, NumberStyles.Integer, CultureInfo.InvariantCulture, out var parsed)) return parsed;
        return null;
    }

    private static long? TryLong(JsonNode? node)
    {
        if (node is not JsonValue v) return null;
        if (v.TryGetValue<long>(out var l)) return l;
        if (v.TryGetValue<int>(out var i)) return i;
        if (v.TryGetValue<string>(out var s) && long.TryParse(s, NumberStyles.Integer, CultureInfo.InvariantCulture, out var parsed)) return parsed;
        return null;
    }

    private static decimal? TryDecimal(JsonNode? node)
    {
        if (node is not JsonValue v) return null;
        if (v.TryGetValue<decimal>(out var m)) return m;
        if (v.TryGetValue<double>(out var d)) return (decimal)d;
        if (v.TryGetValue<int>(out var i)) return i;
        if (v.TryGetValue<string>(out var s) && decimal.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out var parsed)) return parsed;
        return null;
    }

    private static double? TryDouble(JsonNode? node)
    {
        if (node is not JsonValue v) return null;
        if (v.TryGetValue<double>(out var d)) return d;
        if (v.TryGetValue<decimal>(out var m)) return (double)m;
        if (v.TryGetValue<int>(out var i)) return i;
        if (v.TryGetValue<string>(out var s) && double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out var parsed)) return parsed;
        return null;
    }
}
