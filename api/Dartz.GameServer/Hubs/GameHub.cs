using System.Security.Claims;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Dartz.GameServer.Models;
using Dartz.GameServer.Services;

namespace Dartz.GameServer.Hubs;

[Authorize]
public class GameHub : Hub
{
    private readonly LobbyManager _lobbies;
    private readonly PresenceTracker _presence;
    private readonly InviteManager _invites;
    private readonly MatchSubmitter _matchSubmitter;
    private readonly FriendshipClient _friendshipClient;

    private static readonly HashSet<string> AllowedGameModes = new()
    {
        GameModeLogic.Mode501,
        GameModeLogic.ModeAroundTheClock,
        GameModeLogic.ModeDoubleTraining,
    };

    private static readonly Regex LobbyIdPattern = new("^[A-Za-z0-9]{1,16}$", RegexOptions.Compiled);
    private static readonly Regex HexColorPattern = new("^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$", RegexOptions.Compiled);

    private const int MaxSetsOrLegs = 20;
    private const int MaxPlayersPerLobby = 16;
    private const int MaxSpectatorsPerLobby = 32;
    private const int MaxDartsPerSync = 3;
    private const int MaxProfilePictureLength = 2_000_000;
    private const int MaxLobbies = 5_000;

    public GameHub(LobbyManager lobbies, PresenceTracker presence, InviteManager invites,
        MatchSubmitter matchSubmitter, FriendshipClient friendshipClient)
    {
        _lobbies = lobbies;
        _presence = presence;
        _invites = invites;
        _matchSubmitter = matchSubmitter;
        _friendshipClient = friendshipClient;
    }

    /// <summary>The authenticated username from the JWT. Never trust a client-supplied name.</summary>
    private string AuthUsername => Context.User?.FindFirstValue(ClaimTypes.Name) ?? "";

    private static string InitialOf(string username) =>
        string.IsNullOrEmpty(username) ? "?" : username[..1].ToUpperInvariant();

    /// <summary>
    /// Mirrors the REST API's profile picture rule: only https URLs or data:image/*
    /// URIs are allowed. Anything else is dropped rather than rebroadcast.
    /// </summary>
    private static string? SanitizeProfilePicture(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        value = value.Trim();
        if (value.StartsWith("data:image/", StringComparison.OrdinalIgnoreCase))
            return value.Length <= MaxProfilePictureLength ? value : null;
        if (value.Length <= 2048 && Uri.TryCreate(value, UriKind.Absolute, out var uri)
            && uri.Scheme == Uri.UriSchemeHttps)
            return value;
        return null;
    }

    private static string SanitizeColor(string? value) =>
        value != null && HexColorPattern.IsMatch(value) ? value : "#e42b2bff";

    private static bool IsMember(ServerLobby lobby, int userId) =>
        lobby.Players.Any(p => p.UserId == userId) || lobby.Spectators.Any(s => s.UserId == userId);

    /// <summary>
    /// The authenticated player id, taken from the validated JWT on the connection.
    /// Never trust user/sender ids passed as method arguments — bind to this instead.
    /// </summary>
    private int? AuthUserId
    {
        get
        {
            var raw = Context.User?.FindFirstValue(ClaimTypes.NameIdentifier);
            return int.TryParse(raw, out var id) ? id : null;
        }
    }

    // ==================== CONNECTION LIFECYCLE ====================

    public override async Task OnConnectedAsync()
    {
        await base.OnConnectedAsync();
    }

    public async Task Register(int userId, string username)
    {
        // Identity comes from the JWT, not the client-supplied userId.
        var authId = AuthUserId;
        if (authId == null) return;
        userId = authId.Value;

        bool cameOnline = _presence.UserConnected(userId, Context.ConnectionId);
        await Groups.AddToGroupAsync(Context.ConnectionId, $"user_{userId}");

        if (cameOnline)
        {
            await Clients.All.SendAsync("UserOnline", userId);
        }

        var invites = _invites.GetLobbyInvites(userId);
        var requests = _invites.GetFriendRequests(userId);
        await Clients.Caller.SendAsync("PendingInvites", invites);
        await Clients.Caller.SendAsync("PendingFriendRequests", requests);
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        var userId = _presence.GetUserIdByConnection(Context.ConnectionId);

        // Find the lobby BEFORE clearing the connection
        var (lobbyId, _) = _lobbies.FindLobbyByConnection(Context.ConnectionId);

        if (userId.HasValue)
        {
            bool wentOffline = _presence.UserDisconnected(userId.Value, Context.ConnectionId);

            // Mark as disconnected (does NOT remove from lobby)
            _lobbies.DisconnectPlayer(Context.ConnectionId);

            // Notify remaining lobby members
            if (lobbyId != null)
            {
                var lobby = _lobbies.GetLobby(lobbyId);
                if (lobby != null)
                    await Clients.Group($"lobby_{lobbyId}").SendAsync("LobbyUpdated", lobby);
            }

            if (wentOffline)
            {
                await Clients.All.SendAsync("UserOffline", userId.Value);
            }
        }

        await base.OnDisconnectedAsync(exception);
    }

    // ==================== PRESENCE ====================

    public bool GetOnlineStatus(int userId)
    {
        return _presence.IsOnline(userId);
    }

    public Dictionary<int, bool> GetBulkOnlineStatus(int[] userIds)
    {
        return userIds.ToDictionary(id => id, id => _presence.IsOnline(id));
    }

    // ==================== LOBBY MANAGEMENT ====================

    public Task<bool> CheckLobbyExists(string lobbyId)
    {
        return Task.FromResult(_lobbies.GetLobby(lobbyId) != null);
    }

    public async Task<ServerLobby> CreateLobby(string lobbyId, int ownerUserId,
        string ownerUsername, string gameModeKey)
    {
        // Consistent with the other hub methods: reject rather than fall back to
        // the client-supplied id when the token has no usable player id.
        var authId = AuthUserId;
        if (authId == null) throw new HubException("Unauthorized");
        ownerUserId = authId.Value;
        ownerUsername = AuthUsername;

        if (string.IsNullOrEmpty(lobbyId) || !LobbyIdPattern.IsMatch(lobbyId))
            throw new HubException("Invalid lobby id");
        if (!AllowedGameModes.Contains(gameModeKey))
            throw new HubException("Invalid game mode");
        if (_lobbies.Count >= MaxLobbies)
            throw new HubException("Server is full, try again later");

        // Never replace an existing lobby: that would let anyone hijack a running
        // game just by knowing its code.
        var lobby = _lobbies.CreateLobby(lobbyId, ownerUserId, ownerUsername, gameModeKey)
            ?? throw new HubException("Lobby id already in use");
        await Groups.AddToGroupAsync(Context.ConnectionId, $"lobby_{lobbyId}");
        return lobby;
    }

    public async Task<ServerLobby?> JoinLobby(string lobbyId, int userId, string username,
        string initial, string? profilePicture, string dartColor)
    {
        var authId = AuthUserId;
        if (authId == null) return null;
        userId = authId.Value;

        // Display identity comes from the token so nobody can pose as another user.
        username = AuthUsername;
        initial = InitialOf(username);
        profilePicture = SanitizeProfilePicture(profilePicture);
        dartColor = SanitizeColor(dartColor);

        var lobby = _lobbies.GetLobby(lobbyId);
        if (lobby == null) return null;

        bool alreadyMember = IsMember(lobby, userId);
        bool canJoinAsPlayer = lobby.GameStatus == GameStatus.Waiting
            && lobby.Players.Count < MaxPlayersPerLobby;
        if (!alreadyMember && !canJoinAsPlayer && lobby.Spectators.Count >= MaxSpectatorsPerLobby)
            return null;

        await Groups.AddToGroupAsync(Context.ConnectionId, $"lobby_{lobbyId}");

        ServerPlayer? player = null;
        if (lobby.Players.Any(p => p.UserId == userId) || canJoinAsPlayer)
        {
            player = _lobbies.AddPlayer(lobby, userId, username, initial,
                profilePicture, dartColor, Context.ConnectionId);
        }

        if (player == null)
        {
            _lobbies.AddSpectator(lobby, userId, username, initial,
                profilePicture, Context.ConnectionId);
        }

        await Clients.Group($"lobby_{lobbyId}").SendAsync("LobbyUpdated", lobby);
        return lobby;
    }

    public async Task LeaveLobby(string lobbyId, int userId)
    {
        var authId = AuthUserId;
        if (authId == null) return;
        userId = authId.Value;

        var lobby = _lobbies.GetLobby(lobbyId);
        if (lobby == null) return;

        _lobbies.RemovePlayer(lobby, userId);
        _lobbies.RemoveSpectator(lobby, userId);

        await Groups.RemoveFromGroupAsync(Context.ConnectionId, $"lobby_{lobbyId}");
        await Clients.Group($"lobby_{lobbyId}").SendAsync("LobbyUpdated", lobby);

        if (lobby.Players.Count == 0 && lobby.Spectators.Count == 0)
        {
            _lobbies.RemoveLobby(lobbyId);
            await PurgeInvitesForLobby(lobbyId);
        }
    }

    // Removes any pending invites targeting lobbyId and notifies each recipient
    // so their invite popover drops the entries. Called whenever a lobby ceases
    // to exist (explicit LeaveLobby emptying it, cleanup service, etc.).
    private async Task PurgeInvitesForLobby(string lobbyId)
    {
        var removed = _invites.RemoveInvitesForLobby(lobbyId);
        foreach (var (userId, key) in removed)
        {
            await Clients.Group($"user_{userId}")
                .SendAsync("LobbyInviteRemoved", key);
        }
    }

    public async Task ChangeGameMode(string lobbyId, string gameModeKey)
    {
        var authId = AuthUserId;
        if (authId == null) return;

        var lobby = _lobbies.GetLobby(lobbyId);
        if (lobby == null) return;
        if (lobby.OwnerUserId != authId.Value) return;
        if (lobby.GameStatus == GameStatus.Running) return;
        if (!AllowedGameModes.Contains(gameModeKey)) return;

        lobby.GameModeKey = gameModeKey;
        await Clients.Group($"lobby_{lobbyId}").SendAsync("LobbyUpdated", lobby);
    }

    public async Task ChangeSetsAndLegs(string lobbyId, int sets, int legs)
    {
        var authId = AuthUserId;
        if (authId == null) return;

        var lobby = _lobbies.GetLobby(lobbyId);
        if (lobby == null) return;
        if (lobby.OwnerUserId != authId.Value) return;
        if (lobby.GameStatus == GameStatus.Running) return;
        if (sets < 0 || sets > MaxSetsOrLegs || legs < 0 || legs > MaxSetsOrLegs) return;

        lobby.TargetSets = sets;
        lobby.TargetLegs = legs;
        await Clients.Group($"lobby_{lobbyId}").SendAsync("LobbyUpdated", lobby);
    }

    // ==================== GAME ACTIONS ====================

    public async Task StartGame(string lobbyId)
    {
        var authId = AuthUserId;
        if (authId == null) return;

        var lobby = _lobbies.GetLobby(lobbyId);
        if (lobby == null) return;
        if (lobby.OwnerUserId != authId.Value) return;
        if (lobby.Players.Count == 0) return;
        // Allow starting from Waiting (fresh game) or Finished ("Play Again" after a match).
        if (lobby.GameStatus == GameStatus.Running) return;

        // Apply default: if no match format configured, play single legs (first to 1)
        if (lobby.TargetSets == 0 && lobby.TargetLegs == 0)
        {
            lobby.TargetLegs = 1;
        }

        GameModeLogic.Initialize(lobby);
        await Clients.Group($"lobby_{lobbyId}").SendAsync("LobbyUpdated", lobby);
    }

    public async Task SubmitThrow(string lobbyId, int userId, ServerThrow dartThrow)
    {
        var authId = AuthUserId;
        if (authId == null) return;
        userId = authId.Value;

        var lobby = _lobbies.GetLobby(lobbyId);
        if (lobby == null) return;
        if (lobby.GameStatus != GameStatus.Running) return;

        var currentPlayer = lobby.Players[lobby.CurrentPlayerIndex];
        if (currentPlayer.UserId != userId) return;

        if (!dartThrow.IsValid()) return;

        var (result, updatedLobby) = GameModeLogic.ProcessTurn(lobby, dartThrow);
        updatedLobby.CurrentTurnDarts = null;
        updatedLobby.SkipVotes.Clear();

        await Clients.Group($"lobby_{lobbyId}").SendAsync("LobbyUpdated", updatedLobby);

        if (result == TurnResult.GameFinished)
        {
            // Save match exactly once from the server
            _ = _matchSubmitter.SubmitMatchAsync(updatedLobby);
            await Clients.Group($"lobby_{lobbyId}").SendAsync("GameFinished",
                updatedLobby.WinnerUserId);
        }
    }

    public async Task UndoTurn(string lobbyId, int requestingUserId)
    {
        var authId = AuthUserId;
        if (authId == null) return;
        requestingUserId = authId.Value;

        var lobby = _lobbies.GetLobby(lobbyId);
        if (lobby == null) return;
        if (lobby.OwnerUserId != requestingUserId) return;
        if (lobby.GameStatus != GameStatus.Running) return;

        GameModeLogic.UndoLastTurn(lobby);

        lobby.SkipVotes.Clear();
        await Clients.Group($"lobby_{lobbyId}").SendAsync("LobbyUpdated", lobby);
    }

    public async Task SyncDartPositions(string lobbyId, int playerId,
        List<DartPosition> darts)
    {
        var authId = AuthUserId;
        if (authId == null) return;
        playerId = authId.Value;

        var lobby = _lobbies.GetLobby(lobbyId);
        if (lobby == null) return;
        if (lobby.GameStatus != GameStatus.Running) return;
        if (lobby.Players.Count == 0) return;
        if (lobby.Players[lobby.CurrentPlayerIndex].UserId != playerId) return;

        darts ??= new List<DartPosition>();
        if (darts.Count > MaxDartsPerSync) return;
        if (darts.Any(d => !double.IsFinite(d.X) || !double.IsFinite(d.Y) || !double.IsFinite(d.Z))) return;

        lobby.CurrentTurnDarts = new CurrentTurnDarts
        {
            PlayerId = playerId,
            Darts = darts,
        };

        await Clients.OthersInGroup($"lobby_{lobbyId}")
            .SendAsync("DartPositionsUpdated", playerId, darts);
    }

    public async Task DisconnectFromLobby(string lobbyId, int userId)
    {
        var authId = AuthUserId;
        if (authId == null) return;
        userId = authId.Value;

        var lobby = _lobbies.GetLobby(lobbyId);
        if (lobby == null) return;

        var player = lobby.Players.FirstOrDefault(p => p.UserId == userId);
        if (player != null)
        {
            player.Connected = false;
            player.ConnectionId = null;
        }

        var spectator = lobby.Spectators.FirstOrDefault(s => s.UserId == userId);
        if (spectator != null)
        {
            spectator.Connected = false;
            spectator.ConnectionId = null;
        }

        await Groups.RemoveFromGroupAsync(Context.ConnectionId, $"lobby_{lobbyId}");
        await Clients.Group($"lobby_{lobbyId}").SendAsync("LobbyUpdated", lobby);
    }

    public async Task VoteSkipTurn(string lobbyId, int voterUserId)
    {
        var authId = AuthUserId;
        if (authId == null) return;
        voterUserId = authId.Value;

        var lobby = _lobbies.GetLobby(lobbyId);
        if (lobby == null) return;
        if (lobby.GameStatus != GameStatus.Running) return;

        var currentPlayer = lobby.Players[lobby.CurrentPlayerIndex];
        // Can only skip a disconnected player
        if (currentPlayer.Connected) return;
        // Voter must be a connected player in this lobby
        if (!lobby.Players.Any(p => p.UserId == voterUserId && p.Connected)) return;
        // Can't vote to skip yourself
        if (currentPlayer.UserId == voterUserId) return;

        lobby.SkipVotes.Add(voterUserId);

        // Count connected players (excluding the disconnected one)
        int connectedCount = lobby.Players.Count(p => p.Connected && p.UserId != currentPlayer.UserId);
        int votesNeeded = (int)Math.Ceiling(connectedCount / 2.0);

        if (lobby.SkipVotes.Count >= votesNeeded)
        {
            // Skip turn: submit an empty throw
            var emptyThrow = new ServerThrow();
            var (result, updatedLobby) = GameModeLogic.ProcessTurn(lobby, emptyThrow);
            updatedLobby.SkipVotes.Clear();
            updatedLobby.CurrentTurnDarts = null;

            await Clients.Group($"lobby_{lobbyId}").SendAsync("LobbyUpdated", updatedLobby);
            await Clients.Group($"lobby_{lobbyId}").SendAsync("TurnSkipped", currentPlayer.UserId);

            if (result == TurnResult.GameFinished)
            {
                _ = _matchSubmitter.SubmitMatchAsync(updatedLobby);
                await Clients.Group($"lobby_{lobbyId}").SendAsync("GameFinished", updatedLobby.WinnerUserId);
            }
        }
        else
        {
            // Notify all clients about the vote progress
            await Clients.Group($"lobby_{lobbyId}").SendAsync("SkipVoteUpdate", lobby.SkipVotes.Count, votesNeeded);
            await Clients.Group($"lobby_{lobbyId}").SendAsync("LobbyUpdated", lobby);
        }
    }

    // ==================== INVITES & FRIEND REQUESTS ====================

    public async Task InviteToLobby(string lobbyId, int targetUserId,
        int senderUserId, string senderUsername, string? senderProfilePicture,
        string senderInitial)
    {
        var authId = AuthUserId;
        if (authId == null) return;
        senderUserId = authId.Value;
        senderUsername = AuthUsername;
        senderInitial = InitialOf(senderUsername);
        senderProfilePicture = SanitizeProfilePicture(senderProfilePicture);

        if (targetUserId == senderUserId) return;
        var lobby = _lobbies.GetLobby(lobbyId);
        if (lobby == null || !IsMember(lobby, senderUserId)) return;

        var (added, invite) = _invites.AddLobbyInvite(targetUserId, lobbyId,
            senderUserId, senderUsername, senderProfilePicture, senderInitial);

        if (added)
        {
            await Clients.Group($"user_{targetUserId}")
                .SendAsync("LobbyInviteReceived", invite);
        }
    }

    public async Task ClearLobbyInvite(int userId, string key)
    {
        var authId = AuthUserId;
        if (authId == null) return;
        userId = authId.Value;

        if (_invites.RemoveLobbyInvite(userId, key))
        {
            // Keep other sessions of the same user in sync (e.g. a second tab)
            await Clients.Group($"user_{userId}").SendAsync("LobbyInviteRemoved", key);
        }
    }

    public async Task SendFriendRequest(int targetUserId, int senderUserId,
        string senderUsername)
    {
        var authId = AuthUserId;
        if (authId == null) return;
        senderUserId = authId.Value;
        senderUsername = AuthUsername;

        if (targetUserId == senderUserId || targetUserId <= 0) return;

        var (added, request) = _invites.AddFriendRequest(targetUserId,
            senderUserId, senderUsername);

        if (added)
        {
            await Clients.Group($"user_{targetUserId}")
                .SendAsync("FriendRequestReceived", request);
        }
    }

    public async Task ClearFriendRequest(int userId, string key)
    {
        var authId = AuthUserId;
        if (authId == null) return;
        userId = authId.Value;

        _invites.RemoveFriendRequest(userId, key);
    }

    /// <summary>
    /// Accepts a pending friend request addressed to the caller. The friendship is
    /// only persisted (via the service-key protected REST endpoint) if such a
    /// request really exists, so nobody can befriend another user without consent.
    /// </summary>
    public async Task<bool> AcceptFriendRequest(string key)
    {
        var authId = AuthUserId;
        if (authId == null) return false;
        var recipientId = authId.Value;

        var request = _invites.TakeFriendRequest(recipientId, key);
        if (request == null) return false;

        var ok = await _friendshipClient.CreateFriendshipAsync(request.SenderUserId, recipientId);
        if (ok)
        {
            await Clients.Group($"user_{request.SenderUserId}").SendAsync("FriendAdded", recipientId);
            await Clients.Group($"user_{recipientId}").SendAsync("FriendAdded", request.SenderUserId);
        }
        return ok;
    }
}
