using System.Security.Cryptography;

namespace Dartz.GameServer.Models;

/// <summary>Salted hash of a lobby password. The password itself is never kept.</summary>
public sealed class LobbyPassword
{
    public const int MaxLength = 64;

    private const int Iterations = 100_000;
    private const int SaltBytes = 16;
    private const int HashBytes = 32;

    private readonly byte[] _salt = RandomNumberGenerator.GetBytes(SaltBytes);
    private readonly byte[] _hash;

    public LobbyPassword(string password) => _hash = Derive(password);

    public bool Verify(string password) =>
        password.Length <= MaxLength && CryptographicOperations.FixedTimeEquals(Derive(password), _hash);

    private byte[] Derive(string password) =>
        Rfc2898DeriveBytes.Pbkdf2(password, _salt, Iterations, HashAlgorithmName.SHA256, HashBytes);
}

/// <summary>Server-only access state of a lobby. Guard with <see cref="ServerLobby.SyncRoot"/>.</summary>
public sealed class LobbyAccess
{
    /// <summary>
    /// How long an invite still opens the lobby after it was cleared. The client
    /// clears an invite when the user accepts it, just before it joins.
    /// </summary>
    public static readonly TimeSpan ClearedInviteGrace = TimeSpan.FromMinutes(2);

    private readonly Dictionary<int, DateTime> _clearedInvites = new();

    public LobbyPassword? Password { get; set; }

    public void InviteCleared(int userId, DateTime now)
    {
        foreach (var expired in _clearedInvites.Where(e => now - e.Value > ClearedInviteGrace).ToList())
            _clearedInvites.Remove(expired.Key);
        _clearedInvites[userId] = now;
    }

    public bool HasRecentInvite(int userId, DateTime now) =>
        _clearedInvites.TryGetValue(userId, out var clearedAt) && now - clearedAt <= ClearedInviteGrace;
}

/// <summary>What the dashboard needs to offer a way back into a running game.</summary>
public record ActiveLobbySummary(string Id, string GameModeKey, List<string> PlayerNames, GameStatus Status);
