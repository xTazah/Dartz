namespace Dartz.GameServer.Models;

public record ChatGif(string? Url, string? Title, int Width, int Height);

public record ChatReaction(string Emoji, IReadOnlyList<int> UserIds);

/// <summary>Same shape as the direct messages of the REST API. Immutable, so it can be sent without the lobby lock.</summary>
public record LobbyChatMessage(int Id, int SenderId, string SenderName, string? Text, ChatGif? Gif, DateTime SentAt)
{
    public bool Deleted { get; init; }
    public IReadOnlyList<ChatReaction> Reactions { get; init; } = Array.Empty<ChatReaction>();
}

/// <summary>
/// The chat of one lobby. Kept in memory and gone with the lobby. Not thread-safe:
/// callers hold <see cref="ServerLobby.SyncRoot"/>.
/// </summary>
public class LobbyChat
{
    public const int MaxMessages = 100;

    private readonly List<LobbyChatMessage> _messages = new();
    private int _lastId;

    public List<LobbyChatMessage> Snapshot() => _messages.ToList();

    public LobbyChatMessage Add(int senderId, string senderName, string? text, ChatGif? gif)
    {
        var message = new LobbyChatMessage(++_lastId, senderId, senderName, text, gif, DateTime.UtcNow);
        _messages.Add(message);
        if (_messages.Count > MaxMessages) _messages.RemoveAt(0);
        return message;
    }

    /// <summary>Adds or takes back a reaction. Null if there is nothing to react to or nothing changed.</summary>
    public LobbyChatMessage? React(int messageId, int userId, string emoji, bool active)
    {
        var index = _messages.FindIndex(m => m.Id == messageId && !m.Deleted);
        if (index < 0) return null;

        var reactions = _messages[index].Reactions.ToList();
        var at = reactions.FindIndex(r => r.Emoji == emoji);
        var users = at < 0 ? new List<int>() : reactions[at].UserIds.ToList();
        if (users.Contains(userId) == active) return null;

        if (active) users.Add(userId);
        else users.Remove(userId);

        if (at < 0)
        {
            if (reactions.Count >= ChatRules.MaxReactionKinds) return null;
            reactions.Add(new ChatReaction(emoji, users));
        }
        else if (users.Count == 0) reactions.RemoveAt(at);
        else reactions[at] = new ChatReaction(emoji, users);

        return _messages[index] = _messages[index] with { Reactions = reactions };
    }

    /// <summary>Leaves a placeholder without content. Null if it isn't the user's own message.</summary>
    public LobbyChatMessage? Delete(int messageId, int userId)
    {
        var index = _messages.FindIndex(m => m.Id == messageId && m.SenderId == userId && !m.Deleted);
        if (index < 0) return null;
        return _messages[index] = _messages[index] with
        {
            Text = null, Gif = null, Deleted = true, Reactions = Array.Empty<ChatReaction>(),
        };
    }

    /// <summary>Ids keep counting up, so an old message is never mistaken for a new one.</summary>
    public void Clear() => _messages.Clear();
}
