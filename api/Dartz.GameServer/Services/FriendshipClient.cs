using System.Text;
using System.Text.Json;

namespace Dartz.GameServer.Services;

/// <summary>
/// Server-to-server client that persists a friendship in the REST API once the
/// game server has verified that the recipient accepted a pending request.
/// The REST endpoint only trusts this call because it carries the shared
/// X-Service-Key (configured on the HttpClient in Program.cs).
/// </summary>
public class FriendshipClient
{
    private readonly HttpClient _httpClient;
    private readonly ILogger<FriendshipClient> _logger;

    public FriendshipClient(HttpClient httpClient, ILogger<FriendshipClient> logger)
    {
        _httpClient = httpClient;
        _logger = logger;
    }

    /// <returns>true if the friendship was created (or already existed).</returns>
    public async Task<bool> CreateFriendshipAsync(int userId1, int userId2)
    {
        try
        {
            var json = JsonSerializer.Serialize(new { userId1, userId2 });
            var content = new StringContent(json, Encoding.UTF8, "application/json");
            var response = await _httpClient.PostAsync("/friends/add", content);

            // 406 = already friends; treat as success so the UI converges.
            if (response.IsSuccessStatusCode ||
                response.StatusCode == System.Net.HttpStatusCode.NotAcceptable)
            {
                return true;
            }

            _logger.LogError("Failed to create friendship {A}<->{B}: {Status}",
                userId1, userId2, response.StatusCode);
            return false;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error creating friendship {A}<->{B}", userId1, userId2);
            return false;
        }
    }
}
