using Microsoft.AspNetCore.SignalR;
using Dartz.GameServer.Services;

namespace Dartz.GameServer.Hubs;

public partial class GameHub
{
    // Keep in sync with EMOTES in dartz/src/app/components/lobby/emotes/emotes.ts.
    private static readonly HashSet<string> AllowedEmotes = new(StringComparer.Ordinal)
    {
        "bullseye", "oneEighty", "niceDarts", "goodLuck", "soClose", "oops",
        "unreal", "haha", "noooo", "comeOn", "anyDay", "goodGame",
    };

    /// <summary>Sends an emote to everyone in the lobby. Players and spectators alike.</summary>
    public async Task SendEmote(string lobbyId, string emoteId, EmoteRateLimiter limiter)
    {
        var userId = RequireAuth();
        var lobby = RequireLobby(lobbyId);

        bool member;
        lock (lobby.SyncRoot) member = IsMember(lobby, userId);
        if (!member) throw new HubException("You are not in this lobby");
        if (!AllowedEmotes.Contains(emoteId)) throw new HubException("Unknown emote");

        // Spamming is not an error worth a toast: drop it.
        if (!limiter.TryAcquire(userId)) return;

        await Clients.Group(GroupOf(lobby)).SendAsync(
            "EmoteReceived", new { userId, emoteId, id = Guid.NewGuid().ToString("N") });
    }
}
