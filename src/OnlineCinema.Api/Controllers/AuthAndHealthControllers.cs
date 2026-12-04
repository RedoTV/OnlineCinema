using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using OnlineCinema.Api.Features;
using OnlineCinema.Api.Infrastructure.Persistence;
using OnlineCinema.Api.Infrastructure.Persistence.Entities;
using OnlineCinema.Api.Infrastructure.Security;
using OnlineCinema.Api.Infrastructure.Seeding;

namespace OnlineCinema.Api.Controllers;

public static class ClaimsPrincipalExtensions
{
    public static int? GetUserId(this ClaimsPrincipal user)
    {
        var raw = user.FindFirstValue(ClaimTypes.NameIdentifier);
        return int.TryParse(raw, out var id) ? id : null;
    }

    public static bool IsStaff(this ClaimsPrincipal user) =>
        user.IsInRole(nameof(UserRole.Admin)) || user.IsInRole(nameof(UserRole.Moderator));
}

[ApiController, Route("health")]
public sealed class HealthController(CinemaDbContext db) : ControllerBase
{
    [HttpGet("live")]
    public IActionResult Live() => Ok(new { status = "ok" });

    [HttpGet("ready")]
    public async Task<IActionResult> Ready(CancellationToken ct)
    {
        var canConnect = await db.Database.CanConnectAsync(ct);
        return canConnect ? Ok(new { status = "ready" }) : StatusCode(503, new { status = "db_unavailable" });
    }
}

public sealed record RegisterRequest(string Username, string Email, string Password, string? DisplayName);
public sealed record LoginRequest(string Login, string Password);
public sealed record UpdateProfileRequest(string DisplayName);
public sealed record ChangePasswordRequest(string CurrentPassword, string NewPassword);
public sealed record SetupAdminRequest(string Username, string Email, string Password, string? DisplayName);

[ApiController, Route("api/auth")]
public sealed class AuthController(CinemaDbContext db, JwtTokenService jwt, ILogger<AuthController> logger) : ControllerBase
{
    [HttpGet("setup-status")]
    public async Task<IActionResult> SetupStatus(CancellationToken ct)
    {
        var hasAdmin = await db.Users.AnyAsync(u => u.Role == UserRole.Admin, ct);
        return Ok(new { needsSetup = !hasAdmin });
    }

    [EnableRateLimiting("auth"), HttpPost("setup")]
    public async Task<ActionResult<AuthResponseDto>> SetupInitialAdmin([FromBody] SetupAdminRequest req, CancellationToken ct)
    {
        if (await db.Users.AnyAsync(u => u.Role == UserRole.Admin, ct))
            return StatusCode(403, new { message = "Первичная настройка уже выполнена." });

        var username = req.Username.Trim();
        var email = req.Email.Trim().ToLowerInvariant();
        if (username.Length < 3 || string.IsNullOrWhiteSpace(email) || req.Password.Length < 8)
            return BadRequest(new { message = "Логин от 3 символов, корректный email и пароль не менее 8 символов." });

        if (await db.Users.AnyAsync(u => u.Username.ToLower() == username.ToLower() || u.Email == email, ct))
            return Conflict(new { message = "Пользователь с таким логином или email уже существует." });

        var admin = new User
        {
            Username = username,
            Email = email,
            DisplayName = string.IsNullOrWhiteSpace(req.DisplayName) ? username : req.DisplayName.Trim(),
            PasswordHash = PasswordHasher.Hash(req.Password),
            Role = UserRole.Admin
        };
        db.Users.Add(admin);
        await db.SaveChangesAsync(ct);

        await CatalogSyncService.EnsureInitialArticlesAsync(db, logger, ct);

        var token = jwt.CreateToken(admin);
        return Ok(new AuthResponseDto(token, new AuthUserDto(admin.Id, admin.Username, admin.Email, admin.DisplayName, admin.Role.ToString(), admin.CreatedAt)));
    }

    [EnableRateLimiting("auth"), HttpPost("register")]
    public async Task<ActionResult<AuthResponseDto>> Register([FromBody] RegisterRequest req, CancellationToken ct)
    {
        var username = req.Username.Trim();
        var email = req.Email.Trim().ToLowerInvariant();
        if (username.Length < 3 || string.IsNullOrWhiteSpace(email) || req.Password.Length < 6)
            return BadRequest(new { message = "Логин от 3 символов, корректный email и пароль от 6 символов." });

        if (await db.Users.AnyAsync(u => u.Username.ToLower() == username.ToLower() || u.Email == email, ct))
            return Conflict(new { message = "Пользователь с таким логином или email уже существует." });

        var user = new User
        {
            Username = username,
            Email = email,
            DisplayName = string.IsNullOrWhiteSpace(req.DisplayName) ? username : req.DisplayName.Trim(),
            PasswordHash = PasswordHasher.Hash(req.Password),
            Role = UserRole.User
        };
        db.Users.Add(user);
        await db.SaveChangesAsync(ct);

        var token = jwt.CreateToken(user);
        return Ok(new AuthResponseDto(token, new AuthUserDto(user.Id, user.Username, user.Email, user.DisplayName, user.Role.ToString(), user.CreatedAt)));
    }

    [EnableRateLimiting("auth"), HttpPost("login")]
    public async Task<ActionResult<AuthResponseDto>> Login([FromBody] LoginRequest req, CancellationToken ct)
    {
        var login = req.Login.Trim().ToLowerInvariant();
        var user = await db.Users.SingleOrDefaultAsync(u => u.Email == login || u.Username.ToLower() == login, ct);
        if (user is null || !PasswordHasher.Verify(req.Password, user.PasswordHash))
            return Unauthorized(new { message = "Неверный логин или пароль." });

        var token = jwt.CreateToken(user);
        return Ok(new AuthResponseDto(token, new AuthUserDto(user.Id, user.Username, user.Email, user.DisplayName, user.Role.ToString(), user.CreatedAt)));
    }

    [Authorize, HttpGet("me")]
    public async Task<ActionResult<AuthUserDto>> Me(CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue) return Unauthorized();
        var user = await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == userId.Value, ct);
        if (user is null) return Unauthorized();
        return Ok(new AuthUserDto(user.Id, user.Username, user.Email, user.DisplayName, user.Role.ToString(), user.CreatedAt));
    }

    [Authorize, HttpPatch("profile")]
    public async Task<ActionResult<AuthUserDto>> UpdateProfile([FromBody] UpdateProfileRequest req, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue) return Unauthorized();
        if (string.IsNullOrWhiteSpace(req.DisplayName))
            return BadRequest(new { message = "Имя не может быть пустым." });

        var user = await db.Users.SingleOrDefaultAsync(u => u.Id == userId.Value, ct);
        if (user is null) return Unauthorized();

        user.DisplayName = req.DisplayName.Trim();
        await db.SaveChangesAsync(ct);
        return Ok(new AuthUserDto(user.Id, user.Username, user.Email, user.DisplayName, user.Role.ToString(), user.CreatedAt));
    }

    [Authorize, HttpPost("change-password")]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest req, CancellationToken ct)
    {
        var userId = User.GetUserId();
        if (!userId.HasValue) return Unauthorized();

        var user = await db.Users.SingleOrDefaultAsync(u => u.Id == userId.Value, ct);
        if (user is null) return Unauthorized();

        if (string.IsNullOrEmpty(req.CurrentPassword) || !PasswordHasher.Verify(req.CurrentPassword, user.PasswordHash))
            return BadRequest(new { message = "Текущий пароль указан неверно." });

        if (string.IsNullOrWhiteSpace(req.NewPassword) || req.NewPassword.Length < 6)
            return BadRequest(new { message = "Новый пароль должен содержать не менее 6 символов." });

        user.PasswordHash = PasswordHasher.Hash(req.NewPassword);
        await db.SaveChangesAsync(ct);
        return Ok(new { message = "Пароль успешно обновлён." });
    }
}
