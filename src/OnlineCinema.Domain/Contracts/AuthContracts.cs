namespace OnlineCinema.Domain.Contracts;

public sealed record AuthUserDto(
    int Id,
    string Username,
    string Email,
    string DisplayName,
    string Role,
    DateTimeOffset? CreatedAt = null);

public sealed record AuthResponseDto(string Token, AuthUserDto User);

public sealed record RegisterRequest(string Username, string Email, string Password, string? DisplayName);
public sealed record LoginRequest(string Login, string Password);
public sealed record UpdateProfileRequest(string DisplayName);
public sealed record ChangePasswordRequest(string CurrentPassword, string NewPassword);
public sealed record SetupAdminRequest(string Username, string Email, string Password, string? DisplayName);
