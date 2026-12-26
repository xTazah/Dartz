using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.SignalR;

namespace Dartz.GameServer.Services;

/// <summary>Public profile of an account that is added as a local player.</summary>
public record LocalPlayerProfile(int Id, string Username, string Initial, string? ProfilePicture, string? DartColor,
    string? DartMaterial = null, string? FlightPicture = null);

/// <summary>
/// Server-to-server client that asks the REST API whether a user may add another
/// account as a local player (friend with AllowNoAuth, or correct password) and
/// returns that account's public profile. Authenticated via X-Service-Key
/// (configured on the HttpClient in Program.cs).
/// </summary>
public class LocalPlayerClient
{
    private readonly HttpClient _httpClient;
    private readonly ILogger<LocalPlayerClient> _logger;

    public LocalPlayerClient(HttpClient httpClient, ILogger<LocalPlayerClient> logger)
    {
        _httpClient = httpClient;
        _logger = logger;
    }

    /// <summary>
    /// Returns the target's profile if authorised; otherwise throws a
    /// <see cref="HubException"/> with a message suitable for the user.
    /// </summary>
    public virtual async Task<LocalPlayerProfile> VerifyAsync(int callerUserId, int targetUserId, string? password)
    {
        HttpResponseMessage response;
        try
        {
            response = await _httpClient.PostAsJsonAsync("/player/local-player/verify",
                new { callerUserId, targetUserId, password });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error verifying local player {Target} for {Caller}", targetUserId, callerUserId);
            throw new HubException("Could not verify the player right now, try again later");
        }

        if (response.IsSuccessStatusCode)
        {
            var profile = await response.Content.ReadFromJsonAsync<LocalPlayerProfile>();
            if (profile != null && profile.Id == targetUserId && !string.IsNullOrEmpty(profile.Username))
                return profile;
            throw new HubException("Could not verify the player right now, try again later");
        }

        if (response.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.Forbidden
            or HttpStatusCode.Unauthorized or HttpStatusCode.TooManyRequests)
        {
            var message = (await response.Content.ReadAsStringAsync()).Trim().Trim('"');
            if (response.StatusCode == HttpStatusCode.TooManyRequests && string.IsNullOrEmpty(message))
                message = "Too many attempts, try again later";
            if (!string.IsNullOrEmpty(message) && message.Length <= 200 && !message.StartsWith('{'))
                throw new HubException(message);
        }

        _logger.LogError("Local player verification {Target} for {Caller} failed: {Status}",
            targetUserId, callerUserId, response.StatusCode);
        throw new HubException("Could not verify the player right now, try again later");
    }
}
