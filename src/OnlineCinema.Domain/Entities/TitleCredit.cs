namespace OnlineCinema.Domain.Entities;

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
