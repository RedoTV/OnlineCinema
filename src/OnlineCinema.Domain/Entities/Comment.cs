namespace OnlineCinema.Domain.Entities;

public sealed class Comment
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public User User { get; set; } = null!;

    public int TitleId { get; set; }
    public Title Title { get; set; } = null!;

    public int? ParentId { get; set; }
    public Comment? Parent { get; set; }
    public ICollection<Comment> Replies { get; set; } = [];

    public string Body { get; set; } = string.Empty;
    public bool IsSpoiler { get; set; }
    public bool IsHidden { get; set; }
    public int LikesCount { get; set; }

    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public ICollection<CommentLike> Likes { get; set; } = [];
}
