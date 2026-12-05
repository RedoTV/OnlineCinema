using OnlineCinema.Api.Features.Tonight;
using OnlineCinema.Infrastructure.KinoApi;
using Riok.Mapperly.Abstractions;

namespace OnlineCinema.Api.Mapping;

/// <summary>
/// Compile-time Mapperly projections from Domain entities and KinoAPI models to API DTO contracts.
/// </summary>
[Mapper(RequiredMappingStrategy = RequiredMappingStrategy.Target, AutoUserMappings = false)]
public static partial class CinemaMapper
{
    public static partial AuthUserDto ToAuthUser(User user);

    public static partial SelectionParticipantDto ToSelectionParticipant(SelectionRoomParticipant participant);

    [MapProperty(nameof(SelectionRoom.Participants), nameof(SelectionRoomDto.Participants), Use = nameof(OrderParticipants))]
    [MapPropertyFromSource(nameof(SelectionRoomDto.SelectionState), Use = nameof(MapSelectionState))]
    public static partial SelectionRoomDto ToSelectionRoom(SelectionRoom room);

    [MapProperty(nameof(Episode.StillUrl), nameof(EpisodeDto.StillUrl), Use = nameof(ToDisplayUrl))]
    [MapProperty(nameof(Episode.CustomVideoPath), nameof(EpisodeDto.CustomVideoUrl), Use = nameof(ToLocalMediaUrl))]
    [MapProperty(nameof(Episode.CustomHlsPlaylistPath), nameof(EpisodeDto.CustomHlsUrl), Use = nameof(ToLocalMediaUrl))]
    public static partial EpisodeDto ToEpisode(Episode episode);

    [MapProperty(nameof(Season.PosterUrl), nameof(SeasonDto.PosterUrl), Use = nameof(ToDisplayUrl))]
    [MapProperty(nameof(Season.Episodes), nameof(SeasonDto.Episodes), Use = nameof(OrderEpisodes))]
    public static partial SeasonDto ToSeason(Season season);

    [MapProperty("Person.TmdbPersonId", nameof(CreditDto.TmdbPersonId))]
    [MapProperty("Person.NameRu", nameof(CreditDto.NameRu))]
    [MapProperty("Person.NameEn", nameof(CreditDto.NameEn))]
    [MapProperty("Person.PhotoUrl", nameof(CreditDto.PhotoUrl), Use = nameof(ToDisplayUrl))]
    public static partial CreditDto ToCredit(TitleCredit credit);

    [MapProperty(nameof(Title.Id), nameof(TitleSummaryDto.LocalId))]
    [MapProperty(nameof(Title.Kind), nameof(TitleSummaryDto.Kind), Use = nameof(KindToString))]
    [MapProperty(nameof(Title.Source), nameof(TitleSummaryDto.Source), Use = nameof(SourceToString))]
    [MapProperty(nameof(Title.PosterUrl), nameof(TitleSummaryDto.PosterUrl), Use = nameof(ToDisplayUrl))]
    [MapProperty(nameof(Title.BackdropUrl), nameof(TitleSummaryDto.BackdropUrl), Use = nameof(ToDisplayUrl))]
    [MapProperty(nameof(Title.TitleGenres), nameof(TitleSummaryDto.Genres), Use = nameof(MapGenres))]
    [MapPropertyFromSource(nameof(TitleSummaryDto.HasLocalVideo), Use = nameof(ComputeHasLocalVideo))]
    public static partial TitleSummaryDto ToSummary(Title title, string? myStatus = null);

    [MapValue(nameof(TitleSummaryDto.LocalId), null)]
    [MapValue(nameof(TitleSummaryDto.Source), "kinoapi")]
    [MapValue(nameof(TitleSummaryDto.LocalRatingAvg), Use = nameof(ZeroDecimal))]
    [MapValue(nameof(TitleSummaryDto.LocalRatingCount), 0)]
    [MapValue(nameof(TitleSummaryDto.ViewCount), 0)]
    [MapValue(nameof(TitleSummaryDto.HasLocalVideo), false)]
    [MapValue(nameof(TitleSummaryDto.IsFeatured), false)]
    [MapValue(nameof(TitleSummaryDto.MyStatus), null)]
    [MapProperty(nameof(KinoTitleCard.Kind), nameof(TitleSummaryDto.Kind), Use = nameof(KindToString))]
    [MapProperty(nameof(KinoTitleCard.PosterUrl), nameof(TitleSummaryDto.PosterUrl), Use = nameof(ToDisplayUrl))]
    [MapProperty(nameof(KinoTitleCard.BackdropUrl), nameof(TitleSummaryDto.BackdropUrl), Use = nameof(ToDisplayUrl))]
    public static partial TitleSummaryDto ToSummary(KinoTitleCard card);

    [MapProperty(nameof(Title.Kind), nameof(TitleDetailDto.Kind), Use = nameof(KindToString))]
    [MapProperty(nameof(Title.Source), nameof(TitleDetailDto.Source), Use = nameof(SourceToString))]
    [MapProperty(nameof(Title.PosterUrl), nameof(TitleDetailDto.PosterUrl), Use = nameof(ToDisplayUrl))]
    [MapProperty(nameof(Title.BackdropUrl), nameof(TitleDetailDto.BackdropUrl), Use = nameof(ToDisplayUrl))]
    [MapProperty(nameof(Title.LogoUrl), nameof(TitleDetailDto.LogoUrl), Use = nameof(ToDisplayUrl))]
    [MapProperty(nameof(Title.CustomVideoPath), nameof(TitleDetailDto.CustomVideoUrl), Use = nameof(ToLocalMediaUrl))]
    [MapProperty(nameof(Title.CustomHlsPlaylistPath), nameof(TitleDetailDto.CustomHlsUrl), Use = nameof(ToLocalMediaUrl))]
    [MapProperty(nameof(Title.TitleGenres), nameof(TitleDetailDto.Genres), Use = nameof(MapGenres))]
    [MapProperty(nameof(Title.Credits), nameof(TitleDetailDto.Credits), Use = nameof(OrderCredits))]
    [MapProperty(nameof(Title.Seasons), nameof(TitleDetailDto.Seasons), Use = nameof(OrderSeasons))]
    public static partial TitleDetailDto ToDetail(
        Title title,
        string? myStatus = null,
        int? myRating = null,
        PlaybackProgressDto? myProgress = null);

    [MapProperty(nameof(Person.PhotoUrl), nameof(PersonDetailDto.PhotoUrl), Use = nameof(ToDisplayUrl))]
    public static partial PersonDetailDto ToPersonDetail(Person person, List<TitleSummaryDto> filmography);

    [MapProperty(nameof(Article.CoverUrl), nameof(ArticleSummaryDto.CoverUrl), Use = nameof(ToDisplayUrl))]
    [MapProperty("Author.DisplayName", nameof(ArticleSummaryDto.AuthorName))]
    [MapProperty(nameof(Article.LinkedTitles), nameof(ArticleSummaryDto.LinkedTitles), Use = nameof(MapLinkedTitles))]
    public static partial ArticleSummaryDto ToArticleSummary(Article article);

    [MapProperty(nameof(Article.CoverUrl), nameof(ArticleDetailDto.CoverUrl), Use = nameof(ToDisplayUrl))]
    [MapProperty("Author.DisplayName", nameof(ArticleDetailDto.AuthorName))]
    [MapProperty(nameof(Article.LinkedTitles), nameof(ArticleDetailDto.LinkedTitles), Use = nameof(MapLinkedTitles))]
    public static partial ArticleDetailDto ToArticleDetail(Article article);

    public static string KindToString(TitleKind kind) => kind == TitleKind.Series ? "series" : "movie";
    private static string SourceToString(TitleSource source) => source == TitleSource.Manual ? "manual" : "kinoapi";
    private static decimal ZeroDecimal() => 0m;
    private static string? ToDisplayUrl(string? raw) => MediaUrlHelper.ToDisplayUrl(raw);
    private static string? ToLocalMediaUrl(string? path) =>
        string.IsNullOrWhiteSpace(path)
            ? null
            : path.StartsWith("/api/", StringComparison.Ordinal) ? path : MediaUrlHelper.ToLocalMediaUrl(path);

    private static bool ComputeHasLocalVideo(Title title) =>
        !string.IsNullOrWhiteSpace(title.CustomVideoPath) || !string.IsNullOrWhiteSpace(title.CustomHlsPlaylistPath);

    private static List<string> MapGenres(ICollection<TitleGenre> genres) =>
        genres.Select(tg => tg.Genre.Name).OrderBy(n => n).ToList();

    private static List<CreditDto> OrderCredits(ICollection<TitleCredit> credits) =>
        credits.OrderBy(c => c.OrderIndex).Select(ToCredit).ToList();

    private static List<SeasonDto> OrderSeasons(ICollection<Season> seasons) =>
        seasons.OrderBy(s => s.SeasonNumber).Select(ToSeason).ToList();

    private static List<EpisodeDto> OrderEpisodes(ICollection<Episode> episodes) =>
        episodes.OrderBy(e => e.EpisodeNumber).Select(ToEpisode).ToList();

    private static List<SelectionParticipantDto> OrderParticipants(ICollection<SelectionRoomParticipant> participants) =>
        participants.OrderBy(p => p.JoinedAt).ThenBy(p => p.Id).Select(ToSelectionParticipant).ToList();

    private static RoomSelectionStateDto MapSelectionState(SelectionRoom room) =>
        TonightRoomCoordinator.BuildSelectionState(room);

    private static List<TitleSummaryDto> MapLinkedTitles(ICollection<ArticleTitle> linkedTitles) =>
        linkedTitles.Select(lt => ToSummary(lt.Title)).ToList();
}
