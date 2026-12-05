using System.Text;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using OnlineCinema.Api.Background;
using OnlineCinema.Api.Features.Admin;
using OnlineCinema.Api.Features.Analytics;
using OnlineCinema.Api.Features.Articles;
using OnlineCinema.Api.Features.Catalog;
using OnlineCinema.Api.Features.Games;
using OnlineCinema.Api.Features.Library;
using OnlineCinema.Api.Features.Tonight;
using OnlineCinema.Api.Hubs;
using OnlineCinema.Api.Web;
using OnlineCinema.Infrastructure.KinoApi;
using OnlineCinema.Infrastructure.Media;
using OnlineCinema.Infrastructure.Persistence;
using OnlineCinema.Infrastructure.Security;
using Scalar.AspNetCore;

var builder = WebApplication.CreateBuilder(args);

builder.WebHost.ConfigureKestrel(options =>
{
    options.Limits.MaxRequestBodySize = 2_147_483_648;
});

var connectionString = builder.Configuration.GetConnectionString("DefaultConnection")
    ?? throw new InvalidOperationException("ConnectionStrings:DefaultConnection is required.");

builder.Services.AddDbContext<CinemaDbContext>(options => options.UseNpgsql(connectionString));
builder.Services.AddMemoryCache();

var dpKeysPath = builder.Configuration["DataProtection:KeysPath"];
if (!string.IsNullOrWhiteSpace(dpKeysPath))
{
    Directory.CreateDirectory(dpKeysPath);
    builder.Services.AddDataProtection()
        .SetApplicationName("OnlineCinema.v3")
        .PersistKeysToFileSystem(new DirectoryInfo(dpKeysPath));
}
else
{
    builder.Services.AddDataProtection().SetApplicationName("OnlineCinema.v3");
}

builder.Services.AddHttpClient("KinoApi", c =>
{
    c.Timeout = TimeSpan.FromSeconds(15);
}).AddStandardResilienceHandler(options =>
{
    options.Retry.MaxRetryAttempts = 3;
    options.Retry.UseJitter = true;
    options.AttemptTimeout.Timeout = TimeSpan.FromSeconds(10);
    options.TotalRequestTimeout.Timeout = TimeSpan.FromSeconds(35);
    options.CircuitBreaker.SamplingDuration = TimeSpan.FromSeconds(30);
});

builder.Services.AddHttpClient("ImageProxy", c =>
{
    c.Timeout = TimeSpan.FromSeconds(15);
    c.DefaultRequestHeaders.UserAgent.ParseAdd("OnlineCinema/3.5");
}).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler
{
    AllowAutoRedirect = false
});

builder.Services.AddHttpClient("OnlinePlayback", c =>
{
    c.Timeout = TimeSpan.FromSeconds(25);
});

builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("auth", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 12,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0
        }));
    options.AddPolicy("search", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 90,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 4
        }));
});

var jwtSecret = builder.Configuration["JwtSettings:Secret"];
if (string.IsNullOrWhiteSpace(jwtSecret) || jwtSecret.Length < 32)
    throw new InvalidOperationException("JwtSettings:Secret must be configured and at least 32 characters long.");

var jwtIssuer = builder.Configuration["JwtSettings:Issuer"] ?? "OnlineCinema";
var jwtAudience = builder.Configuration["JwtSettings:Audience"] ?? "OnlineCinemaUsers";

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = jwtIssuer,
            ValidAudience = jwtAudience,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSecret))
        };
    });

builder.Services.AddAuthorization();

var frontendUrl = builder.Configuration["FRONTEND_URL"] ?? "http://localhost:3000";
builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
    {
        policy.WithOrigins(frontendUrl, "http://localhost:5173", "http://127.0.0.1:3000")
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials();
    });
});

builder.Services.AddSingleton<JwtTokenService>();
builder.Services.AddSingleton<IKinoApiClient, KinoApiClient>();
builder.Services.AddSingleton<LocalMediaService>();
builder.Services.AddSingleton<ImageProxyService>();
builder.Services.AddSingleton<VideoTranscodeQueue>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<VideoTranscodeQueue>());
builder.Services.AddSingleton<CatalogSyncService>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<CatalogSyncService>());
builder.Services.AddHttpClient<IAiCuratorClient, AiRecommendationService>();

builder.Services.AddScoped<OnlinePlaybackGateway>();
builder.Services.AddScoped<CatalogService>();
builder.Services.AddScoped<TonightService>();
builder.Services.AddSingleton<TonightRoomCoordinator>();
builder.Services.AddScoped<LibraryService>();
builder.Services.AddScoped<AnalyticsService>();
builder.Services.AddScoped<ArticleService>();
builder.Services.AddScoped<AdminService>();
builder.Services.AddScoped<GameLeaderboardService>();

builder.Services.AddSignalR();
builder.Services.AddControllers();
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<ApiExceptionHandler>();
builder.Services.AddOpenApi();

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    var startupLogger = scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("Startup");
    await CatalogSyncService.EnsureDatabaseAndEnvAdminAsync(scope.ServiceProvider, startupLogger, CancellationToken.None);
}

app.UseExceptionHandler();
app.UseCors();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

var enableDocs = app.Environment.IsDevelopment() ||
                 builder.Configuration.GetValue("ENABLE_API_DOCS", true);
if (enableDocs)
{
    app.MapOpenApi();
    app.MapScalarApiReference(options =>
    {
        options.Title = "Ракурс API — Документация";
    });
}

app.MapHub<TonightRoomHub>("/api/hubs/tonight");
app.MapControllers();

app.Run();
