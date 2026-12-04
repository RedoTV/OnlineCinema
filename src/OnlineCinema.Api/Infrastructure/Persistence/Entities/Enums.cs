namespace OnlineCinema.Api.Infrastructure.Persistence.Entities;

public enum TitleKind
{
    Movie = 0,
    Series = 1
}

public enum TitleSource
{
    KinoApi = 0,
    Manual = 1
}

public enum VideoTranscodeStatus
{
    None = 0,
    Pending = 1,
    Processing = 2,
    Ready = 3,
    Failed = 4
}

public enum UserRole
{
    User = 0,
    Moderator = 1,
    Admin = 2
}

public enum LibraryStatus
{
    Watching = 0,
    Planned = 1,
    Completed = 2,
    Favorite = 3
}
