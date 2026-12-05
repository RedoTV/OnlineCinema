using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;
using OnlineCinema.Domain.Entities;
using OnlineCinema.Domain.Enums;

namespace OnlineCinema.Infrastructure.Persistence;

public sealed class CinemaDbContext(DbContextOptions<CinemaDbContext> options) : DbContext(options)
{
    public DbSet<Title> Titles => Set<Title>();
    public DbSet<Season> Seasons => Set<Season>();
    public DbSet<Episode> Episodes => Set<Episode>();
    public DbSet<Genre> Genres => Set<Genre>();
    public DbSet<TitleGenre> TitleGenres => Set<TitleGenre>();
    public DbSet<Person> People => Set<Person>();
    public DbSet<TitleCredit> TitleCredits => Set<TitleCredit>();
    public DbSet<User> Users => Set<User>();
    public DbSet<UserLibraryEntry> UserLibraryEntries => Set<UserLibraryEntry>();
    public DbSet<UserRating> UserRatings => Set<UserRating>();
    public DbSet<Comment> Comments => Set<Comment>();
    public DbSet<CommentLike> CommentLikes => Set<CommentLike>();
    public DbSet<PlaybackProgress> PlaybackProgresses => Set<PlaybackProgress>();
    public DbSet<TitleViewEvent> TitleViewEvents => Set<TitleViewEvent>();

    public DbSet<KinoApiCacheEntry> KinoApiCacheEntries => Set<KinoApiCacheEntry>();
    public DbSet<SyncState> SyncStates => Set<SyncState>();
    public DbSet<Article> Articles => Set<Article>();
    public DbSet<ArticleTitle> ArticleTitles => Set<ArticleTitle>();
    public DbSet<SelectionRoom> SelectionRooms => Set<SelectionRoom>();
    public DbSet<SelectionRoomParticipant> SelectionRoomParticipants => Set<SelectionRoomParticipant>();
    public DbSet<AppSetting> AppSettings => Set<AppSetting>();
    public DbSet<GameScore> GameScores => Set<GameScore>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        var isSqlite = Database.ProviderName?.Contains("Sqlite", StringComparison.OrdinalIgnoreCase) == true;

        var listComparer = new ValueComparer<List<string>>(
            (c1, c2) => (c1 ?? new()).SequenceEqual(c2 ?? new()),
            c => c.Aggregate(0, (a, v) => HashCode.Combine(a, v.GetHashCode())),
            c => c.ToList());

        var jsonListConverter = new ValueConverter<List<string>, string>(
            v => JsonSerializer.Serialize(v, (JsonSerializerOptions?)null),
            v => string.IsNullOrEmpty(v) ? new List<string>() : JsonSerializer.Deserialize<List<string>>(v, (JsonSerializerOptions?)null) ?? new List<string>());

        b.Entity<Title>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.TitleRu).HasMaxLength(320).IsRequired();
            e.Property(x => x.TitleOriginal).HasMaxLength(320);
            e.Property(x => x.ImdbId).HasMaxLength(32);
            e.Property(x => x.AgeRating).HasMaxLength(32);
            e.Property(x => x.Status).HasMaxLength(64);
            e.Property(x => x.ReleaseDate).HasMaxLength(32);
            e.Property(x => x.TrailerYoutubeId).HasMaxLength(64);
            e.Property(x => x.KinopoiskRating).HasPrecision(4, 2);
            e.Property(x => x.ImdbRating).HasPrecision(4, 2);
            e.Property(x => x.TmdbRating).HasPrecision(4, 2);
            e.Property(x => x.LocalRatingAvg).HasPrecision(4, 2);

            if (isSqlite)
            {
                e.Property(x => x.Countries).HasConversion(jsonListConverter).Metadata.SetValueComparer(listComparer);
                e.Property(x => x.Voiceovers).HasConversion(jsonListConverter).Metadata.SetValueComparer(listComparer);
                e.HasIndex(x => new { x.TmdbId, x.Kind });
                e.HasIndex(x => x.KinopoiskId);
                e.HasIndex(x => new { x.ImdbId, x.Kind });
            }
            else
            {
                e.Property(x => x.Countries).HasColumnType("text[]").Metadata.SetValueComparer(listComparer);
                e.Property(x => x.Voiceovers).HasColumnType("text[]").Metadata.SetValueComparer(listComparer);
                e.HasIndex(x => new { x.TmdbId, x.Kind }).IsUnique().HasFilter("\"TmdbId\" IS NOT NULL");
                e.HasIndex(x => x.KinopoiskId).IsUnique().HasFilter("\"KinopoiskId\" IS NOT NULL");
                e.HasIndex(x => new { x.ImdbId, x.Kind }).IsUnique().HasFilter("\"ImdbId\" IS NOT NULL");
            }

            e.HasIndex(x => x.Kind);
            e.HasIndex(x => x.ReleaseYear);
            e.HasIndex(x => x.CreatedAt);
        });

        b.Entity<Season>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.Name).HasMaxLength(256);
            e.HasIndex(x => new { x.TitleId, x.SeasonNumber }).IsUnique();
            e.HasOne(x => x.Title).WithMany(x => x.Seasons).HasForeignKey(x => x.TitleId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<Episode>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.Name).HasMaxLength(320);
            e.Property(x => x.Rating).HasPrecision(4, 2);
            e.HasIndex(x => new { x.SeasonId, x.EpisodeNumber }).IsUnique();
            e.HasOne(x => x.Season).WithMany(x => x.Episodes).HasForeignKey(x => x.SeasonId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<Genre>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.Slug).HasMaxLength(120).IsRequired();
            e.Property(x => x.Name).HasMaxLength(120).IsRequired();
            e.HasIndex(x => x.Slug).IsUnique();
            e.HasIndex(x => x.Name).IsUnique();
        });

        b.Entity<TitleGenre>(e =>
        {
            e.HasKey(x => new { x.TitleId, x.GenreId });
            e.HasOne(x => x.Title).WithMany(x => x.TitleGenres).HasForeignKey(x => x.TitleId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Genre).WithMany(x => x.TitleGenres).HasForeignKey(x => x.GenreId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<Person>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.NameRu).HasMaxLength(240).IsRequired();
            e.Property(x => x.NameEn).HasMaxLength(240);
            if (isSqlite)
                e.HasIndex(x => x.TmdbPersonId);
            else
                e.HasIndex(x => x.TmdbPersonId).IsUnique().HasFilter("\"TmdbPersonId\" IS NOT NULL");
        });

        b.Entity<TitleCredit>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.Profession).HasMaxLength(64).IsRequired();
            e.Property(x => x.Character).HasMaxLength(240);
            e.HasIndex(x => new { x.TitleId, x.PersonId, x.Profession });
            e.HasOne(x => x.Title).WithMany(x => x.Credits).HasForeignKey(x => x.TitleId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Person).WithMany(x => x.Credits).HasForeignKey(x => x.PersonId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<User>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.Username).HasMaxLength(64).IsRequired();
            e.Property(x => x.Email).HasMaxLength(200).IsRequired();
            e.Property(x => x.DisplayName).HasMaxLength(120).IsRequired();
            e.HasIndex(x => x.Username).IsUnique();
            e.HasIndex(x => x.Email).IsUnique();
        });

        b.Entity<UserLibraryEntry>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.UserId, x.TitleId }).IsUnique();
            e.HasOne(x => x.User).WithMany(x => x.LibraryEntries).HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Title).WithMany(x => x.LibraryEntries).HasForeignKey(x => x.TitleId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<UserRating>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.UserId, x.TitleId }).IsUnique();
            e.HasOne(x => x.User).WithMany(x => x.Ratings).HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Title).WithMany(x => x.UserRatings).HasForeignKey(x => x.TitleId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<Comment>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.Body).HasMaxLength(4000).IsRequired();
            e.HasOne(x => x.User).WithMany(x => x.Comments).HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Title).WithMany(x => x.Comments).HasForeignKey(x => x.TitleId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Parent).WithMany(x => x.Replies).HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<CommentLike>(e =>
        {
            e.HasKey(x => new { x.UserId, x.CommentId });
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Comment).WithMany(x => x.Likes).HasForeignKey(x => x.CommentId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<PlaybackProgress>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.UserId, x.TitleId, x.EpisodeId });
            e.HasOne(x => x.User).WithMany(x => x.PlaybackProgresses).HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Title).WithMany(x => x.PlaybackProgresses).HasForeignKey(x => x.TitleId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Episode).WithMany().HasForeignKey(x => x.EpisodeId).OnDelete(DeleteBehavior.SetNull);
        });

        b.Entity<TitleViewEvent>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.ViewedAt);
            e.HasOne(x => x.Title).WithMany(x => x.ViewEvents).HasForeignKey(x => x.TitleId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<KinoApiCacheEntry>(e =>
        {
            e.HasKey(x => x.Key);
            e.Property(x => x.Key).HasMaxLength(512);
            e.HasIndex(x => x.ExpiresAt);
        });

        b.Entity<SyncState>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.Id).HasMaxLength(64);
        });

        b.Entity<Article>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.Slug).HasMaxLength(200).IsRequired();
            e.Property(x => x.Title).HasMaxLength(300).IsRequired();
            e.Property(x => x.Summary).HasMaxLength(1000);
            e.Property(x => x.Category).HasMaxLength(32).IsRequired();
            e.HasIndex(x => x.Slug).IsUnique();
            e.HasIndex(x => x.PublishedAt);
            e.HasOne(x => x.Author).WithMany().HasForeignKey(x => x.AuthorId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<ArticleTitle>(e =>
        {
            e.HasKey(x => new { x.ArticleId, x.TitleId });
            e.HasOne(x => x.Article).WithMany(x => x.LinkedTitles).HasForeignKey(x => x.ArticleId).OnDelete(DeleteBehavior.Cascade);
            e.HasOne(x => x.Title).WithMany().HasForeignKey(x => x.TitleId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<SelectionRoom>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.Code).HasMaxLength(16).IsRequired();
            e.Property(x => x.Name).HasMaxLength(160).IsRequired();
            e.Property(x => x.SelectionStatus).HasMaxLength(24).IsRequired();
            e.Property(x => x.SelectionStartedBy).HasMaxLength(100);
            e.Property(x => x.SelectionGenreMatchMode).HasMaxLength(16);
            e.HasIndex(x => x.Code).IsUnique();
        });

        b.Entity<SelectionRoomParticipant>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.DisplayName).HasMaxLength(100).IsRequired();
            if (isSqlite)
            {
                e.Property(x => x.PreferredGenres).HasConversion(jsonListConverter).Metadata.SetValueComparer(listComparer);
                e.Property(x => x.ExcludedGenres).HasConversion(jsonListConverter).Metadata.SetValueComparer(listComparer);
            }
            else
            {
                e.Property(x => x.PreferredGenres).HasColumnType("text[]").Metadata.SetValueComparer(listComparer);
                e.Property(x => x.ExcludedGenres).HasColumnType("text[]").Metadata.SetValueComparer(listComparer);
            }
            e.HasOne(x => x.Room).WithMany(x => x.Participants).HasForeignKey(x => x.RoomId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<AppSetting>(e =>
        {
            e.HasKey(x => x.Key);
            e.Property(x => x.Key).HasMaxLength(128).IsRequired();
            e.Property(x => x.Value).HasMaxLength(2000).IsRequired();
        });

        b.Entity<GameScore>(e =>
        {
            e.HasKey(x => x.Id);
            e.Property(x => x.GameKey).HasMaxLength(32).IsRequired();
            e.Property(x => x.Mode).HasMaxLength(16).IsRequired();
            e.Property(x => x.PlayerName).HasMaxLength(80).IsRequired();
            e.Property(x => x.RoomCode).HasMaxLength(16);
            e.HasIndex(x => new { x.GameKey, x.Score });
            e.HasIndex(x => new { x.GameKey, x.UserId });
            e.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.SetNull);
        });
    }

    public async Task EnsureExtendedSchemaAsync(CancellationToken ct = default)
    {
        if (Database.ProviderName?.Contains("Npgsql", StringComparison.OrdinalIgnoreCase) != true)
            return;

        const string sql = """
            CREATE TABLE IF NOT EXISTS "KinoApiCacheEntries" (
                "Key" character varying(512) NOT NULL,
                "PayloadJson" text NOT NULL,
                "CreatedAt" timestamp with time zone NOT NULL,
                "ExpiresAt" timestamp with time zone NOT NULL,
                CONSTRAINT "PK_KinoApiCacheEntries" PRIMARY KEY ("Key")
            );
            CREATE INDEX IF NOT EXISTS "IX_KinoApiCacheEntries_ExpiresAt" ON "KinoApiCacheEntries" ("ExpiresAt");

            CREATE TABLE IF NOT EXISTS "SyncStates" (
                "Id" character varying(64) NOT NULL,
                "Cursor" text NULL,
                "LastSyncedAt" timestamp with time zone NULL,
                "LastBatchCount" integer NOT NULL DEFAULT 0,
                "TotalSyncedTitles" integer NOT NULL DEFAULT 0,
                "LastError" text NULL,
                CONSTRAINT "PK_SyncStates" PRIMARY KEY ("Id")
            );

            CREATE TABLE IF NOT EXISTS "Articles" (
                "Id" integer GENERATED BY DEFAULT AS IDENTITY,
                "Slug" character varying(200) NOT NULL,
                "Title" character varying(300) NOT NULL,
                "Summary" character varying(1000) NOT NULL DEFAULT '',
                "ContentHtml" text NOT NULL DEFAULT '',
                "Category" character varying(32) NOT NULL DEFAULT 'news',
                "CoverUrl" text NULL,
                "AuthorId" integer NOT NULL,
                "IsPublished" boolean NOT NULL DEFAULT TRUE,
                "PublishedAt" timestamp with time zone NOT NULL,
                "CreatedAt" timestamp with time zone NOT NULL,
                "UpdatedAt" timestamp with time zone NOT NULL,
                CONSTRAINT "PK_Articles" PRIMARY KEY ("Id"),
                CONSTRAINT "FK_Articles_Users_AuthorId" FOREIGN KEY ("AuthorId") REFERENCES "Users" ("Id") ON DELETE CASCADE
            );
            CREATE UNIQUE INDEX IF NOT EXISTS "IX_Articles_Slug" ON "Articles" ("Slug");
            CREATE INDEX IF NOT EXISTS "IX_Articles_PublishedAt" ON "Articles" ("PublishedAt");

            CREATE TABLE IF NOT EXISTS "ArticleTitles" (
                "ArticleId" integer NOT NULL,
                "TitleId" integer NOT NULL,
                CONSTRAINT "PK_ArticleTitles" PRIMARY KEY ("ArticleId", "TitleId"),
                CONSTRAINT "FK_ArticleTitles_Articles_ArticleId" FOREIGN KEY ("ArticleId") REFERENCES "Articles" ("Id") ON DELETE CASCADE,
                CONSTRAINT "FK_ArticleTitles_Titles_TitleId" FOREIGN KEY ("TitleId") REFERENCES "Titles" ("Id") ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS "SelectionRooms" (
                "Id" integer GENERATED BY DEFAULT AS IDENTITY,
                "Code" character varying(16) NOT NULL,
                "Name" character varying(160) NOT NULL,
                "CreatorUserId" integer NULL,
                "Mood" text NULL,
                "Kind" text NULL,
                "MaxRuntimeMinutes" integer NULL,
                "MinRating" numeric NULL,
                "YearFrom" integer NULL,
                "YearTo" integer NULL,
                "ExcludeWatched" boolean NOT NULL DEFAULT TRUE,
                "CreatedAt" timestamp with time zone NOT NULL,
                "ExpiresAt" timestamp with time zone NOT NULL,
                CONSTRAINT "PK_SelectionRooms" PRIMARY KEY ("Id")
            );
            CREATE UNIQUE INDEX IF NOT EXISTS "IX_SelectionRooms_Code" ON "SelectionRooms" ("Code");

            CREATE TABLE IF NOT EXISTS "SelectionRoomParticipants" (
                "Id" integer GENERATED BY DEFAULT AS IDENTITY,
                "RoomId" integer NOT NULL,
                "UserId" integer NULL,
                "DisplayName" character varying(100) NOT NULL,
                "PreferredGenres" text[] NOT NULL DEFAULT '{}',
                "ExcludedGenres" text[] NOT NULL DEFAULT '{}',
                "IncludeWatchHistory" boolean NOT NULL DEFAULT FALSE,
                "JoinedAt" timestamp with time zone NOT NULL,
                CONSTRAINT "PK_SelectionRoomParticipants" PRIMARY KEY ("Id"),
                CONSTRAINT "FK_SelectionRoomParticipants_SelectionRooms_RoomId" FOREIGN KEY ("RoomId") REFERENCES "SelectionRooms" ("Id") ON DELETE CASCADE
            );

            ALTER TABLE "PlaybackProgresses" ADD COLUMN IF NOT EXISTS "SeasonNumber" integer NULL;
            ALTER TABLE "PlaybackProgresses" ADD COLUMN IF NOT EXISTS "EpisodeNumber" integer NULL;

            CREATE TABLE IF NOT EXISTS "AppSettings" (
                "Key" character varying(128) NOT NULL,
                "Value" character varying(2000) NOT NULL DEFAULT '',
                "UpdatedAt" timestamp with time zone NOT NULL,
                CONSTRAINT "PK_AppSettings" PRIMARY KEY ("Key")
            );

            ALTER TABLE "SelectionRooms" ADD COLUMN IF NOT EXISTS "SelectionStatus" character varying(24) NOT NULL DEFAULT 'idle';
            ALTER TABLE "SelectionRooms" ADD COLUMN IF NOT EXISTS "SelectionStartedBy" character varying(100) NULL;
            ALTER TABLE "SelectionRooms" ADD COLUMN IF NOT EXISTS "SelectionStartedAt" timestamp with time zone NULL;
            ALTER TABLE "SelectionRooms" ADD COLUMN IF NOT EXISTS "SelectionGenreMatchMode" character varying(16) NULL;
            ALTER TABLE "SelectionRooms" ADD COLUMN IF NOT EXISTS "SelectionPrompt" text NULL;
            ALTER TABLE "SelectionRooms" ADD COLUMN IF NOT EXISTS "SelectionResultsJson" text NULL;
            ALTER TABLE "SelectionRooms" ADD COLUMN IF NOT EXISTS "GameSeed" integer NOT NULL DEFAULT 0;

            CREATE TABLE IF NOT EXISTS "GameScores" (
                "Id" integer GENERATED BY DEFAULT AS IDENTITY,
                "GameKey" character varying(32) NOT NULL,
                "Mode" character varying(16) NOT NULL,
                "UserId" integer NULL,
                "PlayerName" character varying(80) NOT NULL,
                "Score" integer NOT NULL DEFAULT 0,
                "CoinsCollected" integer NOT NULL DEFAULT 0,
                "RoomCode" character varying(16) NULL,
                "PlayedAt" timestamp with time zone NOT NULL,
                CONSTRAINT "PK_GameScores" PRIMARY KEY ("Id"),
                CONSTRAINT "FK_GameScores_Users_UserId" FOREIGN KEY ("UserId") REFERENCES "Users" ("Id") ON DELETE SET NULL
            );
            CREATE INDEX IF NOT EXISTS "IX_GameScores_GameKey_Score" ON "GameScores" ("GameKey", "Score");
            CREATE INDEX IF NOT EXISTS "IX_GameScores_GameKey_UserId" ON "GameScores" ("GameKey", "UserId");
            """;

        var conn = Database.GetDbConnection();
        if (conn.State != System.Data.ConnectionState.Open)
            await conn.OpenAsync(ct);
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        await cmd.ExecuteNonQueryAsync(ct);
    }
}
