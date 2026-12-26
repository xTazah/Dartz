using System.Text;
using System.Text.Json;
using Dartz.GameServer.Models;

namespace Dartz.GameServer.Services;

public class MatchSubmitter
{
    private readonly HttpClient _httpClient;
    private readonly ILogger<MatchSubmitter> _logger;

    public MatchSubmitter(HttpClient httpClient, ILogger<MatchSubmitter> logger)
    {
        _httpClient = httpClient;
        _logger = logger;
    }

    public async Task SubmitMatchAsync(ServerLobby lobby)
    {
        if (lobby.WinnerUserId == null) return;
        // Bots have no account, and wins against them must not count toward stats.
        if (lobby.Players.Any(p => p.IsBot)) return;

        var payload = new
        {
            gameModeKey = lobby.GameModeKey,
            outMode = lobby.GameModeKey == GameModeLogic.ModeCheckoutTraining
                ? GameModeLogic.OutDouble
                : lobby.OutMode,
            sets = lobby.TargetSets,
            legs = lobby.TargetLegs,
            winnerPlayerId = lobby.WinnerUserId.Value,
            startedAt = lobby.CreatedAt,
            finishedAt = DateTime.UtcNow,
            players = lobby.Players.Select((player, index) => new
            {
                playerId = player.UserId,
                playerIndex = index,
                finalSets = player.Sets,
                finalLegs = player.Legs,
                // Local players are submitted under their real account id so
                // their stats count. Busts are submitted with the darts really
                // thrown (the lobby shows them as an empty throw) so the API
                // can reconstruct busts and checkout attempts per dart.
                throws = player.Throws.Select(t =>
                {
                    var d = t.IsBust && t.BustDarts != null ? t.BustDarts : t;
                    return new
                    {
                        score1 = d.Score1,
                        multiplier1 = d.Multiplier1,
                        score2 = d.Score2,
                        multiplier2 = d.Multiplier2,
                        score3 = d.Score3,
                        multiplier3 = d.Multiplier3,
                        scoreBefore = t.ScoreBefore,
                        scoreAfter = t.ScoreAfter,
                        legNumber = t.LegNumber,
                        sequence = t.Sequence,
                    };
                }).ToList()
            }).ToList()
        };

        try
        {
            var json = JsonSerializer.Serialize(payload);
            var content = new StringContent(json, Encoding.UTF8, "application/json");
            var response = await _httpClient.PostAsync("/match", content);

            if (response.IsSuccessStatusCode)
            {
                _logger.LogInformation("Match saved for lobby {LobbyId}, winner: {WinnerId}",
                    lobby.Id, lobby.WinnerUserId);
            }
            else
            {
                _logger.LogError("Failed to save match for lobby {LobbyId}: {Status}",
                    lobby.Id, response.StatusCode);
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error submitting match for lobby {LobbyId}", lobby.Id);
        }
    }
}
