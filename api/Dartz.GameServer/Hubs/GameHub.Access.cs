using Dartz.GameServer.Models;
using Dartz.GameServer.Services;
using Microsoft.AspNetCore.SignalR;

namespace Dartz.GameServer.Hubs;

// Lobby passwords and finding the way back into a running game.
public partial class GameHub
{
    // The web client compares these texts (dartz/src/app/services/gameServer/accessService.ts).
    public const string PasswordRequiredMessage = "This lobby is password protected";
    public const string IncorrectPasswordMessage = "Incorrect password";

    /// <summary>Sets the lobby password, or removes it when <paramref name="password"/> is null.</summary>
    public async Task SetLobbyPassword(string lobbyId, string? password)
    {
        var authId = RequireAuth();
        var lobby = RequireLobby(lobbyId);
        RequireOwner(lobby, authId);
        if (password != null && (string.IsNullOrWhiteSpace(password) || password.Length > LobbyPassword.MaxLength))
            throw new HubException($"The password must have 1 to {LobbyPassword.MaxLength} characters");

        // Hashing is deliberately slow, so do it before taking the lock.
        var hashed = password == null ? null : new LobbyPassword(password);
        lock (lobby.SyncRoot)
        {
            if (lobby.GameStatus != GameStatus.Waiting)
                throw new HubException("The password can only be changed before the game starts");
            lobby.Access.Password = hashed;
        }
        await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
    }

    /// <summary>Like <see cref="JoinLobby"/>, for lobbies that ask for a password.</summary>
    public Task<ServerLobby?> JoinLobbyWithPassword(string lobbyId, string? profilePicture,
        string dartColor, string password) =>
        JoinLobbyCore(lobbyId, profilePicture, dartColor, password);

    /// <summary>The running game the caller has their own seat in, or null.</summary>
    public ActiveLobbySummary? GetActiveLobby() => _lobbies.FindActiveLobby(RequireAuth());

    /// <summary>
    /// Checks a supplied password outside the lobby lock. Returns the hash it
    /// matched, for <see cref="RequireAccess"/> to compare under the lock.
    /// Guesses are counted for the user, or for <paramref name="throttleId"/>.
    /// </summary>
    private LobbyPassword? VerifyPassword(ServerLobby lobby, int userId, string? password, int? throttleId = null)
    {
        LobbyPassword? expected;
        lock (lobby.SyncRoot)
        {
            expected = lobby.Access.Password;
            if (expected == null || MayEnterWithoutPassword(lobby, userId)) return null;
        }

        if (string.IsNullOrEmpty(password))
            throw new HubException(PasswordRequiredMessage);
        if (!_lobbies.PasswordThrottle.TryAcquire(throttleId ?? userId, DateTime.UtcNow, out var retryAfter))
            throw new HubException(
                $"Too many attempts. Try again in {Math.Max(1, (int)Math.Ceiling(retryAfter.TotalSeconds))} seconds");
        if (!expected.Verify(password))
            throw new HubException(IncorrectPasswordMessage);

        _lobbies.PasswordThrottle.Refund(throttleId ?? userId);
        return expected;
    }

    /// <summary>Final access decision; call while holding the lobby lock.</summary>
    private void RequireAccess(ServerLobby lobby, int userId, LobbyPassword? verified)
    {
        var current = lobby.Access.Password;
        if (current == null || ReferenceEquals(current, verified) || MayEnterWithoutPassword(lobby, userId))
            return;
        throw new HubException(PasswordRequiredMessage);
    }

    private bool MayEnterWithoutPassword(ServerLobby lobby, int userId) =>
        lobby.OwnerUserId == userId
        || IsMember(lobby, userId)
        || (userId != CameraPass.NoUserId && lobby.Cameras.Any(c => c.UserId == userId))
        || lobby.Access.HasRecentInvite(userId, DateTime.UtcNow)
        || _invites.GetLobbyInvites(userId).Any(i => i.LobbyId == lobby.Id);

    /// <summary>
    /// Accepting an invite clears it before the client joins, so remember it on
    /// the lobby for a moment.
    /// </summary>
    private void KeepInviteAccess(int userId, string key)
    {
        var invite = _invites.GetLobbyInvites(userId).FirstOrDefault(i => i.Key == key);
        var lobby = _lobbies.GetLobby(invite?.LobbyId);
        if (lobby == null) return;
        lock (lobby.SyncRoot)
            lobby.Access.InviteCleared(userId, DateTime.UtcNow);
    }
}
