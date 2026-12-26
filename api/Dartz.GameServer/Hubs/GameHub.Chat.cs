using Dartz.GameServer.Models;
using Dartz.GameServer.Services;
using Microsoft.AspNetCore.SignalR;

namespace Dartz.GameServer.Hubs;

// Lobby chat for players and spectators, and live updates for direct messages.
public partial class GameHub
{
    /// <summary>The chat so far, oldest first, also for people who join later.</summary>
    public List<LobbyChatMessage> GetLobbyChat(string lobbyId)
    {
        var userId = RequireAuth();
        var lobby = RequireLobby(lobbyId);
        lock (lobby.SyncRoot)
        {
            RequireMember(lobby, userId);
            return lobby.Chat.Snapshot();
        }
    }

    public Task SendLobbyMessage(string lobbyId, string? text, ChatGif? gif, ChatRateLimiter limiter)
    {
        text = ChatRules.CleanText(text);
        if (ChatRules.Validate(text, gif) is { } invalid) throw new HubException(invalid);
        if (gif != null) gif = gif with { Title = ChatRules.CleanText(gif.Title) };
        return ChangeLobbyChat(lobbyId, limiter, (chat, userId) => chat.Add(userId, AuthUsername, text, gif));
    }

    public Task ReactToLobbyMessage(string lobbyId, int messageId, string emoji, bool active, ChatRateLimiter limiter)
    {
        if (!ChatRules.IsEmoji(emoji)) throw new HubException("Unknown emoji");
        return ChangeLobbyChat(lobbyId, limiter, (chat, userId) => chat.React(messageId, userId, emoji, active));
    }

    public Task DeleteLobbyMessage(string lobbyId, int messageId, ChatRateLimiter limiter) =>
        ChangeLobbyChat(lobbyId, limiter, (chat, userId) => chat.Delete(messageId, userId));

    /// <summary>Applies a change of the caller and sends everyone the resulting message, if any.</summary>
    private async Task ChangeLobbyChat(string lobbyId, ChatRateLimiter limiter,
        Func<LobbyChat, int, LobbyChatMessage?> change)
    {
        var userId = RequireAuth();
        var lobby = RequireLobby(lobbyId);
        LobbyChatMessage? message;
        lock (lobby.SyncRoot)
        {
            RequireMember(lobby, userId);
            if (!limiter.TryMessage(userId)) throw new HubException("You are too fast, wait a moment");
            message = change(lobby.Chat, userId);
        }
        if (message != null)
            await Clients.Group(GroupOf(lobby)).SendAsync("LobbyChatMessage", lobby.Id, message);
    }

    private static void RequireMember(ServerLobby lobby, int userId)
    {
        if (!IsMember(lobby, userId)) throw new HubException("You are not in this lobby");
    }

    /// <summary>
    /// Tells the friend, and the caller's other devices, that a direct message was sent
    /// or changed. Direct messages live in the REST API, so this carries no content: the
    /// receiving client loads the message there, which also checks that it exists and is
    /// meant for them.
    /// </summary>
    public async Task SignalDirectMessage(int friendId, int messageId, bool isNew, ChatRateLimiter limiter)
    {
        var userId = RequireAuth();
        if (friendId == userId || !limiter.TrySignal(userId)) return;
        await Clients.Group($"user_{friendId}").SendAsync("DirectMessageChanged", userId, messageId, isNew);
        await Clients.OthersInGroup($"user_{userId}").SendAsync("DirectMessageChanged", friendId, messageId, isNew);
    }

    /// <summary>Clears the unread badge on the caller's other devices.</summary>
    public async Task SignalConversationRead(int friendId, ChatRateLimiter limiter)
    {
        var userId = RequireAuth();
        if (!limiter.TrySignal(userId)) return;
        await Clients.OthersInGroup($"user_{userId}").SendAsync("ConversationRead", friendId);
    }
}
