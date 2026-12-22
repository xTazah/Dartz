using Dartz.GameServer.Models;

namespace Dartz.GameServer.Bots;

/// <summary>Creates bot players with an id, name and colour that are unique within their lobby.</summary>
public static class BotRoster
{
    private static readonly string[] Names =
    {
        "Robin Hoodwink", "Treble Trevor", "Bullseye Betty", "Sir Miss-a-Lot", "Tungsten Tina",
        "Oche Otto", "Flighty Fiona", "Barrel Barry", "Madame Mad House", "Double Dieter",
        "Wobbly Wanda", "Checkout Charlie", "Bouncer Bruno", "D'Artagnan", "Shanghai Shelly",
        "Captain Chalk",
    };

    private static readonly string[] Colors =
        { "#3b82f6ff", "#f59e0bff", "#8b5cf6ff", "#14b8a6ff", "#ec4899ff", "#64748bff" };

    /// <summary>Call while holding the lobby lock.</summary>
    public static ServerPlayer Create(ServerLobby lobby, string difficulty)
    {
        int id = Math.Min(0, lobby.Players.Select(p => p.UserId).DefaultIfEmpty(0).Min()) - 1;
        var taken = lobby.Players.Select(p => p.Username).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var free = Names.Where(n => !taken.Contains(n)).ToArray();
        string name = free.Length > 0 ? free[Random.Shared.Next(free.Length)] : $"Bot {-id}";

        return new ServerPlayer
        {
            UserId = id,
            Username = name,
            Initial = name[..1],
            DartColor = Colors[-id % Colors.Length],
            Connected = true,
            ConnectionId = null,
            BotDifficulty = difficulty,
        };
    }
}
