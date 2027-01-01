using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.SignalR;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace Dartz.GameServer.Services;

/// <summary>
/// Lets a device be the camera of one lobby without an account. It names no user,
/// and its audience is one the REST API doesn't accept.
/// </summary>
public class CameraPass
{
    public const string Audience = "dartz-camera";
    /// <summary>User id of cameras that are not signed in.</summary>
    public const int NoUserId = 0;

    private const string CameraClaim = "camera";
    private const string LobbyClaim = "lobby";
    // Longer than any evening, since a lost connection can only come back with a valid pass.
    private static readonly TimeSpan Lifetime = TimeSpan.FromHours(24);

    private readonly string _issuer;
    private readonly SigningCredentials _credentials;

    public CameraPass(string issuer, string jwtKey)
    {
        _issuer = issuer;
        _credentials = new SigningCredentials(
            new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey)), SecurityAlgorithms.HmacSha256);
    }

    public IssuedCameraPass Issue(string lobbyId)
    {
        var cameraId = Guid.NewGuid().ToString("N");
        var expires = DateTime.UtcNow + Lifetime;
        var token = new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Issuer = _issuer,
            Audience = Audience,
            Expires = expires,
            Claims = new Dictionary<string, object> { [CameraClaim] = cameraId, [LobbyClaim] = lobbyId },
            SigningCredentials = _credentials,
        });
        return new IssuedCameraPass(token, cameraId, expires);
    }

    public static bool IsGuest(ClaimsPrincipal? user) => user?.HasClaim(c => c.Type == CameraClaim) == true;

    /// <summary>True if this is the pass of exactly this camera in this lobby.</summary>
    public static bool IsFor(ClaimsPrincipal? user, string lobbyId, string cameraId) =>
        user?.FindFirstValue(CameraClaim) == cameraId
        && string.Equals(user.FindFirstValue(LobbyClaim), lobbyId, StringComparison.OrdinalIgnoreCase);
}

public record IssuedCameraPass(string Token, string CameraId, DateTime Expires);
public record CameraPassRequest(string? LobbyId);

/// <summary>Everything in the hub is off limits for devices without an account, except what a camera does.</summary>
public class CameraPassFilter : IHubFilter
{
    private static readonly HashSet<string> Allowed = new(StringComparer.OrdinalIgnoreCase)
    {
        nameof(Hubs.GameHub.JoinAsCamera), nameof(Hubs.GameHub.LeaveAsCamera),
        nameof(Hubs.GameHub.ReportCameraStatus), nameof(Hubs.GameHub.ReportCameraEvent),
        nameof(Hubs.GameHub.SendCameraPicture), nameof(Hubs.GameHub.AnswerCameraRequest),
    };

    public ValueTask<object?> InvokeMethodAsync(HubInvocationContext context,
        Func<HubInvocationContext, ValueTask<object?>> next)
    {
        if (CameraPass.IsGuest(context.Context.User) && !Allowed.Contains(context.HubMethodName))
            throw new HubException("Unauthorized");
        return next(context);
    }
}
