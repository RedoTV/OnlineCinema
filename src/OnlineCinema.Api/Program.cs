using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using OnlineCinema.Api.Features;
using OnlineCinema.Api.Infrastructure.KinoApi;
using OnlineCinema.Api.Infrastructure.Media;
using OnlineCinema.Api.Infrastructure.Persistence;
using OnlineCinema.Api.Infrastructure.Security;
using OnlineCinema.Api.Infrastructure.Seeding;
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
});
builder.Services.AddHttpClient("ImageProxy", c =>
{
    c.Timeout = TimeSpan.FromSeconds(15);
    c.DefaultRequestHeaders.UserAgent.ParseAdd("OnlineCinema/3.0");
}).ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler
{
    AllowAutoRedirect = false
});
builder.Services.AddHttpClient("OnlinePlayback", c =>
{
    c.Timeout = TimeSpan.FromSeconds(25);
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
            .AllowAnyMethod();
    });
});

builder.Services.AddSingleton<JwtTokenService>();
builder.Services.AddSingleton<IKinoApiClient, KinoApiClient>();
builder.Services.AddSingleton<LocalMediaService>();
builder.Services.AddSingleton<ImageProxyService>();
builder.Services.AddSingleton<VideoTranscodeQueue>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<VideoTranscodeQueue>());
builder.Services.AddHostedService<CatalogBootstrapService>();

builder.Services.AddScoped<OnlinePlaybackGateway>();
builder.Services.AddScoped<CatalogService>();
builder.Services.AddScoped<TonightService>();
builder.Services.AddScoped<LibraryService>();
builder.Services.AddScoped<AnalyticsService>();
builder.Services.AddScoped<AdminService>();

builder.Services.AddControllers();
builder.Services.AddOpenApi();

var app = builder.Build();

using (var scope = app.Services.CreateScope())
{
    await CatalogBootstrapService.EnsureDatabaseAndUsersAsync(scope.ServiceProvider, CancellationToken.None);
}

app.UseCors();
app.UseAuthentication();
app.UseAuthorization();

app.MapOpenApi();
app.MapScalarApiReference();
app.MapControllers();

app.Run();
