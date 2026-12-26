using System.Text.RegularExpressions;
using Dartz.GameServer.Models;
using Microsoft.AspNetCore.SignalR;

namespace Dartz.GameServer.Hubs;

// What a player's darts look like, beyond the colour that is sent when joining.
public partial class GameHub
{
    private static readonly Regex MaterialPattern = new(@"\A[a-z]{1,16}\z", RegexOptions.Compiled);
    private static readonly Regex FlightPicturePattern = new(
        @"\Adata:image/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}\z", RegexOptions.Compiled);

    // Same limit as DartDesign in the REST API.
    private const int MaxFlightPictureLength = 8_000;

    private static string? SanitizeMaterial(string? value) =>
        value != null && MaterialPattern.IsMatch(value) ? value : null;

    private static string? SanitizeFlightPicture(string? value) =>
        value is { Length: <= MaxFlightPictureLength } && FlightPicturePattern.IsMatch(value) ? value : null;

    /// <summary>
    /// Sets the material and flight picture of the caller's darts. Separate from
    /// <see cref="JoinLobby"/>, whose arguments clients of any age must be able to send.
    /// </summary>
    public async Task<ServerLobby> SetDartDesign(string lobbyId, string? material, string? flightPicture)
    {
        var userId = RequireAuth();
        var lobby = RequireLobby(lobbyId);
        material = SanitizeMaterial(material);
        flightPicture = SanitizeFlightPicture(flightPicture);

        lock (lobby.SyncRoot)
        {
            // Spectators have no darts.
            var player = lobby.Players.FirstOrDefault(p => p.UserId == userId);
            if (player == null || (player.DartMaterial == material && player.FlightPicture == flightPicture))
                return lobby;
            player.DartMaterial = material;
            player.FlightPicture = flightPicture;
        }

        await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
        return lobby;
    }
}
