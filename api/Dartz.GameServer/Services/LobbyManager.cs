using System.Collections.Concurrent;
using Dartz.GameServer.Models;

namespace Dartz.GameServer.Services;

public partial class LobbyManager
{
    // Lobby codes are looked up case-insensitively; the id the lobby was created
    // with (ServerLobby.Id) is canonical and used for SignalR group names.
    private readonly ConcurrentDictionary<string, ServerLobby> _lobbies =
        new(StringComparer.OrdinalIgnoreCase);

    public PasswordThrottle PasswordThrottle { get; } = new();

    /// <summary>
    /// Creates a lobby. Returns null if a lobby with this id already exists so a
    /// caller can never replace (and thereby hijack) another user's lobby.
    /// </summary>
    public ServerLobby? CreateLobby(string lobbyId, int ownerUserId, string ownerUsername,
        string gameModeKey)
    {
        var lobby = new ServerLobby
        {
            Id = lobbyId,
            OwnerUserId = ownerUserId,
            OwnerUsername = ownerUsername,
            GameModeKey = gameModeKey,
        };
        return _lobbies.TryAdd(lobbyId, lobby) ? lobby : null;
    }

    public int Count => _lobbies.Count;

    public ServerLobby? GetLobby(string? lobbyId)
    {
        if (string.IsNullOrEmpty(lobbyId)) return null;
        _lobbies.TryGetValue(lobbyId, out var lobby);
        return lobby;
    }

    public bool RemoveLobby(string lobbyId)
    {
        return _lobbies.TryRemove(lobbyId, out _);
    }

    public ServerPlayer? AddPlayer(ServerLobby lobby, int userId, string username,
        string initial, string? profilePicture, string dartColor, string connectionId)
    {
        var existing = lobby.Players.FirstOrDefault(p => p.UserId == userId);
        if (existing != null)
        {
            // If this seat was a local player on someone else's device, the real
            // account joining from its own connection takes the seat over.
            existing.TakenOverFromUserId = existing.ControlledByUserId ?? existing.TakenOverFromUserId;
            existing.ControlledByUserId = null;
            existing.Connected = true;
            existing.ConnectionId = connectionId;
            SyncLocalPlayers(lobby);
            TrackAbandonment(lobby);
            return existing;
        }

        if (lobby.GameStatus != GameStatus.Waiting)
            return null;

        var player = new ServerPlayer
        {
            UserId = userId,
            Username = username,
            Initial = initial,
            ProfilePicture = profilePicture,
            DartColor = dartColor,
            Score = 0,
            Connected = true,
            ConnectionId = connectionId,
        };
        lobby.Players.Add(player);
        TrackAbandonment(lobby);
        return player;
    }

    public ConnectedSpectator AddSpectator(ServerLobby lobby, int userId, string username,
        string initial, string? profilePicture, string connectionId)
    {
        var existing = lobby.Spectators.FirstOrDefault(s => s.UserId == userId);
        if (existing != null)
        {
            existing.Connected = true;
            existing.ConnectionId = connectionId;
            TrackAbandonment(lobby);
            return existing;
        }

        var spectator = new ConnectedSpectator
        {
            UserId = userId,
            Username = username,
            Initial = initial,
            ProfilePicture = profilePicture,
            Connected = true,
            ConnectionId = connectionId,
        };
        lobby.Spectators.Add(spectator);
        TrackAbandonment(lobby);
        return spectator;
    }

    /// <summary>
    /// A local player's connection state mirrors its controller's: connected only
    /// while the controlling player is in the lobby and connected.
    /// </summary>
    public static void SyncLocalPlayers(ServerLobby lobby)
    {
        lock (lobby.SyncRoot) // re-entrant; callers may already hold it
        {
            foreach (var local in lobby.Players.Where(p => p.ControlledByUserId != null))
            {
                var controller = lobby.Players.FirstOrDefault(p =>
                    p.UserId == local.ControlledByUserId && p.ControlledByUserId == null);
                local.Connected = controller?.Connected ?? false;
                local.ConnectionId = null;
            }
        }
    }

    /// <summary>
    /// Marks a user (player and/or spectator) in a lobby as disconnected. With a
    /// <paramref name="connectionId"/> only if they are not there through another
    /// connection, i.e. on another device.
    /// </summary>
    public static void MarkDisconnected(ServerLobby lobby, int userId, string? connectionId = null)
    {
        bool IsElsewhere(string? current) =>
            connectionId != null && current != null && current != connectionId;

        lock (lobby.SyncRoot)
        {
            var player = lobby.Players.FirstOrDefault(p => p.UserId == userId);
            if (player != null && !IsElsewhere(player.ConnectionId))
            {
                player.Connected = false;
                player.ConnectionId = null;
                SyncLocalPlayers(lobby);
            }

            var spectator = lobby.Spectators.FirstOrDefault(s => s.UserId == userId);
            if (spectator != null && !IsElsewhere(spectator.ConnectionId))
            {
                spectator.Connected = false;
                spectator.ConnectionId = null;
            }
            TrackAbandonment(lobby);
        }
    }

    /// <summary>
    /// Turns a finished match back into a waiting lobby once the last human has
    /// left it, so the code opens a fresh lobby (bots and settings kept) instead of
    /// the old result. Only for leaving on purpose: after a page refresh or a lost
    /// connection the result is still shown. Seats of people who left are dropped,
    /// otherwise the next game would have to wait for them.
    /// </summary>
    public static void ReopenIfDeserted(ServerLobby lobby)
    {
        lock (lobby.SyncRoot)
        {
            if (lobby.GameStatus != GameStatus.Finished) return;
            if (lobby.Players.Any(p => !p.IsBot && p.Connected) || lobby.Spectators.Any(s => s.Connected))
                return;

            lobby.Players.RemoveAll(p => !p.IsBot);
            lobby.Spectators.Clear();
            lobby.Cameras = lobby.Cameras.Where(c => c.Connected).ToList();
            foreach (var camera in lobby.Cameras) camera.Requests = new List<int>();
            GameModeLogic.Initialize(lobby);
            lobby.GameStatus = GameStatus.Waiting;
            lobby.SkipVotes.Clear();
            lobby.ClearTurn();
            lobby.Chat.Clear();
        }
    }

    /// <summary>
    /// Removes a user (as player, with their local players, and as spectator) and
    /// drops the lobby if no human is left in it. Done under the lobby lock so a
    /// concurrent join cannot land in a lobby that is being removed.
    /// </summary>
    /// <returns>true if the lobby was removed.</returns>
    public bool LeaveLobby(ServerLobby lobby, int userId)
    {
        lock (lobby.SyncRoot)
        {
            RemovePlayer(lobby, userId);
            RemoveSpectator(lobby, userId);
            if (lobby.Players.All(p => p.IsBot) && lobby.Spectators.Count == 0)
            {
                // Remove only this exact lobby instance.
                return _lobbies.TryRemove(new KeyValuePair<string, ServerLobby>(lobby.Id, lobby));
            }
            return false;
        }
    }

    public void DisconnectPlayer(string connectionId)
    {
        foreach (var lobby in _lobbies.Values)
        {
            lock (lobby.SyncRoot)
            {
                bool changed = false;
                // Mark ALL players and spectators sharing this connectionId
                foreach (var player in lobby.Players.Where(p => p.ConnectionId == connectionId))
                {
                    player.Connected = false;
                    player.ConnectionId = null;
                    changed = true;
                }
                foreach (var spectator in lobby.Spectators.Where(s => s.ConnectionId == connectionId))
                {
                    spectator.Connected = false;
                    spectator.ConnectionId = null;
                }
                foreach (var camera in lobby.Cameras.Where(c => c.ConnectionId == connectionId))
                {
                    camera.Connected = false; // kept, so the device can resume
                    camera.ConnectionId = null;
                }
                if (changed) SyncLocalPlayers(lobby);
                TrackAbandonment(lobby);
            }
        }
    }

    public (string? lobbyId, bool isSpectator) FindLobbyByConnection(string connectionId)
    {
        foreach (var lobby in _lobbies.Values)
        {
            if (lobby.Players.Any(p => p.ConnectionId == connectionId))
                return (lobby.Id, false);
            if (lobby.Spectators.Any(s => s.ConnectionId == connectionId))
                return (lobby.Id, true);
            if (lobby.Cameras.Any(c => c.ConnectionId == connectionId))
                return (lobby.Id, false);
        }
        return (null, false);
    }

    /// <summary>
    /// Removes a player and every local player they control. Keeps the turn and
    /// leg-starter indices pointing at the right players when this happens
    /// mid-game, and drops the undo history (its snapshots assume the old roster).
    /// </summary>
    public void RemovePlayer(ServerLobby lobby, int userId)
    {
        lock (lobby.SyncRoot)
        {
            var toRemove = lobby.Players
                .Where(p => p.UserId == userId || p.ControlledByUserId == userId)
                .ToList();
            if (toRemove.Count == 0) return;

            int? currentBefore = lobby.Players.Count > 0
                ? lobby.Players[lobby.CurrentPlayerIndex % lobby.Players.Count].UserId : null;

            foreach (var player in toRemove)
            {
                int index = lobby.Players.IndexOf(player);
                lobby.Players.RemoveAt(index);
                lobby.CurrentPlayerIndex = AdjustIndex(lobby.CurrentPlayerIndex, index, lobby.Players.Count);
                lobby.LegStarterIndex = AdjustIndex(lobby.LegStarterIndex, index, lobby.Players.Count);
                lobby.SkipVotes.Remove(player.UserId);
                DropCameraRequests(lobby, player.UserId);
                if (lobby.CurrentTurnDarts?.PlayerId == player.UserId)
                    lobby.ClearTurn();
            }

            // Votes were cast against the previous current player; they must not
            // count toward skipping whoever now has the turn. The same goes for
            // the darts a camera saw.
            int? currentAfter = lobby.Players.Count > 0
                ? lobby.Players[lobby.CurrentPlayerIndex].UserId : null;
            if (currentAfter != currentBefore)
            {
                lobby.SkipVotes.Clear();
                lobby.ClearTurn();
            }

            lobby.UndoHistory.Clear();
            TrackAbandonment(lobby);
        }
    }

    // If an earlier seat was removed, everything after it shifts down by one; if
    // the seat itself was removed, the next player slides into its index.
    private static int AdjustIndex(int current, int removedIndex, int newCount)
    {
        if (newCount == 0) return 0;
        if (removedIndex < current) current--;
        return current % newCount;
    }

    public void RemoveSpectator(ServerLobby lobby, int userId)
    {
        lock (lobby.SyncRoot)
        {
            lobby.Spectators.RemoveAll(s => s.UserId == userId);
            TrackAbandonment(lobby);
        }
    }

    /// <summary>
    /// The most recently created running lobby in which the user has a seat of
    /// their own (not one played on someone else's device), or null.
    /// </summary>
    public ActiveLobbySummary? FindActiveLobby(int userId)
    {
        ActiveLobbySummary? newest = null;
        var newestCreatedAt = DateTime.MinValue;
        foreach (var lobby in _lobbies.Values)
        {
            lock (lobby.SyncRoot)
            {
                if (lobby.GameStatus != GameStatus.Running) continue;
                if (newest != null && lobby.CreatedAt <= newestCreatedAt) continue;
                if (!lobby.Players.Any(p => p.UserId == userId && p.ControlledByUserId == null)) continue;
                newest = new ActiveLobbySummary(lobby.Id, lobby.GameModeKey,
                    lobby.Players.Select(p => p.Username).ToList(), lobby.GameStatus);
                newestCreatedAt = lobby.CreatedAt;
            }
        }
        return newest;
    }

    /// <summary>
    /// Records since when no human is connected. Bots always count as connected,
    /// so they must not keep a lobby alive.
    /// </summary>
    private static void TrackAbandonment(ServerLobby lobby)
    {
        lock (lobby.SyncRoot)
        {
            bool humanConnected = lobby.Players.Any(p => !p.IsBot && p.Connected)
                || lobby.Spectators.Any(s => s.Connected);
            if (humanConnected)
                lobby.AbandonedSince = null;
            else if (lobby.Players.Count > 0 || lobby.Spectators.Count > 0)
                lobby.AbandonedSince ??= DateTime.UtcNow;
            else
                lobby.AbandonedSince ??= lobby.CreatedAt; // nobody ever joined
        }
    }

    /// <summary>
    /// Removes lobbies without any connected human for longer than the timeout.
    /// Running games can be given a longer one so players have time to rejoin.
    /// </summary>
    public List<string> CleanupStaleLobbies(TimeSpan timeout, TimeSpan? runningTimeout = null)
    {
        var removed = new List<string>();
        foreach (var entry in _lobbies)
        {
            var lobby = entry.Value;
            // Joins take the same lock and then check the lobby still exists, so a
            // rejoin either lands before this check or finds the lobby gone.
            lock (lobby.SyncRoot)
            {
                TrackAbandonment(lobby);
                var limit = lobby.GameStatus == GameStatus.Running ? runningTimeout ?? timeout : timeout;
                if (lobby.AbandonedSince is { } since && DateTime.UtcNow - since > limit
                    && _lobbies.TryRemove(entry))
                {
                    removed.Add(lobby.Id);
                }
            }
        }
        return removed;
    }
}
