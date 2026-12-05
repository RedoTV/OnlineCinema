namespace OnlineCinema.Domain.Entities;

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
