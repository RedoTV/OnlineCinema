namespace OnlineCinema.Api.Infrastructure.Persistence.Entities;

public sealed class Genre
{
    public int Id { get; set; }
    public string Slug { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;

    public ICollection<TitleGenre> TitleGenres { get; set; } = [];
}

public sealed class TitleGenre
{
    public int TitleId { get; set; }
    public Title Title { get; set; } = null!;

    public int GenreId { get; set; }
    public Genre Genre { get; set; } = null!;
}

public sealed class Person
{
    public int Id { get; set; }
    public int? TmdbPersonId { get; set; }
    public string NameRu { get; set; } = string.Empty;
    public string? NameEn { get; set; }
    public string? PhotoUrl { get; set; }
    public string? BirthDate { get; set; }
    public string? Bio { get; set; }

    public ICollection<TitleCredit> Credits { get; set; } = [];
}

public sealed class TitleCredit
{
    public int Id { get; set; }
    public int TitleId { get; set; }
    public Title Title { get; set; } = null!;

    public int PersonId { get; set; }
    public Person Person { get; set; } = null!;

    public string Profession { get; set; } = "actor";
    public string? Character { get; set; }
    public int OrderIndex { get; set; }
}
