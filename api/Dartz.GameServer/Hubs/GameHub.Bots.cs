using Microsoft.AspNetCore.SignalR;
using Dartz.GameServer.Bots;
using Dartz.GameServer.Models;

namespace Dartz.GameServer.Hubs;

/// <summary>Managing bots in a waiting lobby. Their turns are played by <see cref="BotTurnService"/>.</summary>
public partial class GameHub
{
    public async Task AddBot(string lobbyId, string difficulty)
    {
        var authId = RequireAuth();
        var lobby = RequireLobby(lobbyId);
        if (!BotDifficulty.IsValid(difficulty))
            throw new HubException("Invalid bot difficulty");

        lock (lobby.SyncRoot)
        {
            RequireBotsEditable(lobby, authId);
            if (lobby.Players.Count >= MaxPlayersPerLobby)
                throw new HubException("Lobby is full");
            lobby.Players.Add(BotRoster.Create(lobby, difficulty));
        }

        await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
    }

    public async Task RemoveBot(string lobbyId, int botUserId)
    {
        var authId = RequireAuth();
        var lobby = RequireLobby(lobbyId);

        lock (lobby.SyncRoot)
        {
            RequireBotsEditable(lobby, authId);
            if (!lobby.Players.Any(p => p.UserId == botUserId && p.IsBot))
                throw new HubException("This bot is not in the lobby");
            _lobbies.RemovePlayer(lobby, botUserId);
        }

        await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
    }

    /// <summary>Call while holding the lobby lock.</summary>
    private void RequireBotsEditable(ServerLobby lobby, int authId)
    {
        // The last member may have left (and the lobby been dropped) in the meantime.
        if (!ReferenceEquals(_lobbies.GetLobby(lobby.Id), lobby))
            throw new HubException("Lobby not found");
        RequireOwner(lobby, authId);
        if (lobby.GameStatus != GameStatus.Waiting)
            throw new HubException("Bots can only be changed before the game starts");
    }

    /// <summary>
    /// Post-turn events, the same for humans and bots: LobbyUpdated, then (for skips)
    /// TurnSkipped, then LegWon for a non-final leg or GameFinished for the match.
    /// </summary>
    internal static async Task SendTurnEventsAsync(IClientProxy group, ServerLobby lobby,
        TurnResult result, int? skippedUserId)
    {
        await group.SendAsync("LobbyUpdated", lobby);

        if (skippedUserId.HasValue)
            await group.SendAsync("TurnSkipped", skippedUserId.Value);

        if (result == TurnResult.LegWon && lobby.LastLegWon != null)
            await group.SendAsync("LegWon", lobby.LastLegWon);
        else if (result == TurnResult.GameFinished)
            await group.SendAsync("GameFinished", lobby.WinnerUserId);
    }
}
