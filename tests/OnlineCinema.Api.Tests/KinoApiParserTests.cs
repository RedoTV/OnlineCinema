using System.Text.Json.Nodes;
using OnlineCinema.Api.Infrastructure.KinoApi;
using OnlineCinema.Api.Infrastructure.Persistence.Entities;
using Xunit;

namespace OnlineCinema.Api.Tests;

public sealed class KinoApiParserTests
{
    [Fact]
    public void ParseTitleList_HandlesCompactCollectionShape()
    {
        var json = """
        {
          "data": [
            {
              "id": { "kinopoisk": 326, "imdb": "tt0111161" },
              "type": "movie",
              "title": { "ru": "Побег из Шоушенка", "original": "The Shawshank Redemption" },
              "year": 1994,
              "ratings": { "kinopoisk": 9.1, "imdb": 9.3 },
              "poster": "https://kinopoiskapiunofficial.tech/images/posters/kp/326.jpg"
            }
          ],
          "meta": { "count": 1, "view": "compact" }
        }
        """;

        var list = KinoApiParser.ParseTitleList(JsonNode.Parse(json));
        Assert.Single(list);
        var card = list[0];
        Assert.Equal(326, card.KinopoiskId);
        Assert.Equal("tt0111161", card.ImdbId);
        Assert.Equal(TitleKind.Movie, card.Kind);
        Assert.Equal("Побег из Шоушенка", card.TitleRu);
        Assert.Equal(1994, card.ReleaseYear);
        Assert.Equal(9.1m, card.KinopoiskRating);
        Assert.Equal(9.3m, card.ImdbRating);
        Assert.Equal("https://kinopoiskapiunofficial.tech/images/posters/kp/326.jpg", card.PosterUrl);
    }

    [Fact]
    public void ParseTitleCard_HandlesFullTitleShape()
    {
        var json = """
        {
          "data": {
            "id": { "tmdb": 550, "kinopoisk": 361, "imdb": "tt0137523" },
            "type": "movie",
            "title": { "ru": "Бойцовский клуб", "original": "Fight Club" },
            "description": { "ru": "Полное описание", "short": "Короткое" },
            "tagline": { "ru": "Слоган" },
            "trailers": { "ru": "R1KrYM4Srn0" },
            "release": { "year": 1999, "date": "1999-10-15", "runtimeMinutes": 139, "ageRating": "18+" },
            "genres": ["драма", "триллер"],
            "countries": ["США", "Германия"],
            "ratings": {
              "kinopoisk": { "value": 8.7, "votes": 1260679 },
              "imdb": { "value": 8.8, "votes": 2600000 }
            },
            "images": {
              "posterW342": "https://image.tmdb.org/t/p/w342/poster.jpg",
              "backdrop": "https://image.tmdb.org/t/p/original/bg.jpg"
            }
          }
        }
        """;

        var card = KinoApiParser.ParseTitleCard(JsonNode.Parse(json)?["data"]);
        Assert.NotNull(card);
        Assert.Equal(550, card.TmdbId);
        Assert.Equal(139, card.RuntimeMinutes);
        Assert.Equal("R1KrYM4Srn0", card.TrailerYoutubeId);
        Assert.Equal(8.7m, card.KinopoiskRating);
        Assert.Equal(1260679, card.KinopoiskVotes);
        Assert.Contains("драма", card.Genres);
        Assert.Contains("США", card.Countries);
    }

    [Fact]
    public void ParseSeasonsAndEpisodes_ParsesStructuredData()
    {
        var seasonsJson = """
        {
          "data": [
            { "season_number": 1, "name_ru": "Сезон 1", "episode_count": 10, "air_date": "2021-04-30" }
          ]
        }
        """;
        var episodesJson = """
        {
          "data": [
            { "episode_number": 1, "name_ru": "Пилот", "runtime": 45, "rating_tmdb": 8.4 }
          ]
        }
        """;

        var seasons = KinoApiParser.ParseSeasons(JsonNode.Parse(seasonsJson));
        var episodes = KinoApiParser.ParseEpisodes(JsonNode.Parse(episodesJson));

        Assert.Single(seasons);
        Assert.Equal(1, seasons[0].SeasonNumber);
        Assert.Single(episodes);
        Assert.Equal("Пилот", episodes[0].Name);
        Assert.Equal(45, episodes[0].RuntimeMinutes);
    }
}
