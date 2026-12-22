using Microsoft.AspNetCore.SignalR;
using Dartz.GameServer.Models;

namespace Dartz.GameServer.Hubs;

public partial class GameHub
{
    /// <summary>
    /// Sets the throwing order before a game. <paramref name="userIds"/> must
    /// name every current player exactly once. Ids may be negative.
    /// </summary>
    public async Task ReorderPlayers(string lobbyId, int[] userIds)
    {
        var authId = RequireAuth();
        var lobby = RequireLobby(lobbyId);

        lock (lobby.SyncRoot)
        {
            RequireOwner(lobby, authId);
            if (lobby.GameStatus != GameStatus.Waiting)
                throw new HubException("The order can only be changed before the game starts");

            var players = lobby.Players.ToDictionary(p => p.UserId);
            if (userIds == null || userIds.Length != players.Count
                || userIds.Distinct().Count() != userIds.Length
                || !userIds.All(players.ContainsKey))
                throw new HubException("The player list has changed, try again");

            // A new list rather than in place, so a concurrent serialisation
            // of the old one is not disturbed.
            lobby.Players = userIds.Select(id => players[id]).ToList();
        }

        await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
    }
}
