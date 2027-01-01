using System.Security.Claims;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Dartz.GameServer.Bots;
using Dartz.GameServer.Models;
using Dartz.GameServer.Services;

namespace Dartz.GameServer.Hubs;

/// <summary>
/// Error handling convention: user-initiated actions that are rejected for a
/// reason the user should see throw a <see cref="HubException"/> with a short
/// English message (the client toasts it). Benign races (e.g. a stale throw for
/// a turn that already passed) return silently.
/// </summary>
[Authorize]
public partial class GameHub : Hub
{
    private readonly LobbyManager _lobbies;
    private readonly PresenceTracker _presence;
    private readonly InviteManager _invites;
    private readonly MatchSubmitter _matchSubmitter;
    private readonly FriendshipClient _friendshipClient;
    private readonly LocalPlayerClient _localPlayerClient;
    private readonly BotTurnService _bots;

    private static readonly Regex LobbyIdPattern = new("^[A-Za-z0-9]{1,16}$", RegexOptions.Compiled);
    private static readonly Regex HexColorPattern = new("^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$", RegexOptions.Compiled);

    private const int MaxSetsOrLegs = 20;
    private const int MaxPlayersPerLobby = 16;
    private const int MaxSpectatorsPerLobby = 32;
    private const int MaxDartsPerSync = 3;
    // Same limit as ProfileInputValidator: the picture is part of every lobby update.
    private const int MaxProfilePictureLength = 20_000;
    private const int MaxLobbies = 5_000;
    private const int MaxPasswordLength = 128;

    public GameHub(LobbyManager lobbies, PresenceTracker presence, InviteManager invites,
        MatchSubmitter matchSubmitter, FriendshipClient friendshipClient,
        LocalPlayerClient localPlayerClient, BotTurnService bots)
    {
        _lobbies = lobbies;
        _presence = presence;
        _invites = invites;
        _matchSubmitter = matchSubmitter;
        _friendshipClient = friendshipClient;
        _localPlayerClient = localPlayerClient;
        _bots = bots;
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

    /// <summary>SignalR group of a lobby; always built from the canonical lobby id.</summary>
    internal static string GroupOf(ServerLobby lobby) => GroupOf(lobby.Id);
    internal static string GroupOf(string canonicalLobbyId) => $"lobby_{canonicalLobbyId}";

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

    private int RequireAuth() => AuthUserId ?? throw new HubException("Unauthorized");

    private ServerLobby RequireLobby(string lobbyId) =>
        _lobbies.GetLobby(lobbyId) ?? throw new HubException("Lobby not found");

    private static void RequireOwner(ServerLobby lobby, int userId)
    {
        if (lobby.OwnerUserId != userId)
            throw new HubException("Only the lobby owner can do that");
    }

    private static void RequireNotRunning(ServerLobby lobby)
    {
        if (lobby.GameStatus == GameStatus.Running)
            throw new HubException("The game is already running");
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

        bool wentOffline = userId.HasValue && _presence.UserDisconnected(userId.Value, Context.ConnectionId);

        // Mark as disconnected (does NOT remove from lobby). Local players
        // controlled by this connection's player are marked too. Also for
        // cameras, which may not belong to any user.
        _lobbies.DisconnectPlayer(Context.ConnectionId);

        // Notify remaining lobby members
        if (lobbyId != null)
        {
            var lobby = _lobbies.GetLobby(lobbyId);
            if (lobby != null)
                await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
        }

        if (userId.HasValue)
        {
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
        ownerUserId = RequireAuth();
        ownerUsername = AuthUsername;

        if (string.IsNullOrEmpty(lobbyId) || !LobbyIdPattern.IsMatch(lobbyId))
            throw new HubException("Invalid lobby id");
        if (!GameModeLogic.GameModes.Contains(gameModeKey))
            throw new HubException("Invalid game mode");
        if (_lobbies.Count >= MaxLobbies)
            throw new HubException("Server is full, try again later");

        // Never replace an existing lobby: that would let anyone hijack a running
        // game just by knowing its code.
        var lobby = _lobbies.CreateLobby(lobbyId, ownerUserId, ownerUsername, gameModeKey)
            ?? throw new HubException("Lobby id already in use");
        await Groups.AddToGroupAsync(Context.ConnectionId, GroupOf(lobby));
        return lobby;
    }

    public Task<ServerLobby?> JoinLobby(string lobbyId, int userId, string username,
        string initial, string? profilePicture, string dartColor) =>
        JoinLobbyCore(lobbyId, profilePicture, dartColor, password: null);

    private async Task<ServerLobby?> JoinLobbyCore(string lobbyId, string? profilePicture,
        string dartColor, string? password)
    {
        var userId = RequireAuth();

        // Display identity comes from the token so nobody can pose as another user.
        var username = AuthUsername;
        var initial = InitialOf(username);
        profilePicture = SanitizeProfilePicture(profilePicture);
        dartColor = SanitizeColor(dartColor);

        // A missing lobby keeps returning null (the client shows "not found").
        var lobby = _lobbies.GetLobby(lobbyId);
        if (lobby == null) return null;
        var verifiedPassword = VerifyPassword(lobby, userId, password);

        ServerPlayer? player = null;
        bool seatOnOtherDevice;
        lock (lobby.SyncRoot)
        {
            // The last member may have left (and the lobby been dropped) between
            // the lookup and taking the lock.
            if (!ReferenceEquals(_lobbies.GetLobby(lobby.Id), lobby)) return null;
            RequireAccess(lobby, userId, verifiedPassword);

            bool alreadyMember = IsMember(lobby, userId);
            bool canJoinAsPlayer = lobby.GameStatus == GameStatus.Waiting
                && lobby.Players.Count < MaxPlayersPerLobby;
            if (!alreadyMember && !canJoinAsPlayer && lobby.Spectators.Count >= MaxSpectatorsPerLobby)
                throw new HubException("Lobby is full");

            var ownSeat = OwnSeat(lobby, userId);
            var seatConnection = ownSeat?.ConnectionId;
            seatOnOtherDevice = seatConnection != null && seatConnection != Context.ConnectionId
                && _presence.GetConnectionIds(userId).Contains(seatConnection);

            // An existing seat (including a local-player seat for this account,
            // which the real account then takes over) is always reclaimed.
            if (lobby.Players.Any(p => p.UserId == userId) || canJoinAsPlayer)
            {
                player = _lobbies.AddPlayer(lobby, userId, username, initial,
                    profilePicture, dartColor, Context.ConnectionId);
            }
            // Not when returning: the player may have changed the camera since.
            if (player != null && ownSeat == null)
                LobbyManager.AttachOwnCamera(lobby, player);

            if (player == null)
            {
                _lobbies.AddSpectator(lobby, userId, username, initial,
                    profilePicture, Context.ConnectionId);
            }
        }

        await Groups.AddToGroupAsync(Context.ConnectionId, GroupOf(lobby));
        await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
        // Lets the client ask whether this device was meant to be a camera.
        if (seatOnOtherDevice)
            await Clients.Caller.SendAsync("SeatOnOtherDevice", lobby.Id);
        _bots.Kick(lobby); // bots pause while no human is connected
        return lobby;
    }

    public async Task LeaveLobby(string lobbyId, int userId)
    {
        var authId = AuthUserId;
        if (authId == null) return;
        userId = authId.Value;

        var lobby = _lobbies.GetLobby(lobbyId);
        if (lobby == null) return;

        // Also removes the local players this user controls (in any game state,
        // like any other leaver); turn indices are kept consistent mid-game.
        // The emptiness check and lobby removal happen under the lobby lock.
        bool lobbyRemoved = _lobbies.LeaveLobby(lobby, userId);

        await LeaveGroupAsync(lobby, Context.ConnectionId);
        await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);

        if (lobbyRemoved)
        {
            // A camera may still be there; it doesn't keep a lobby alive.
            await Clients.Group(GroupOf(lobby)).SendAsync("LobbyClosed", lobby.Id);
            await PurgeInvitesForLobby(lobby.Id);
        }
        _bots.Kick(lobby);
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
        var authId = RequireAuth();
        var lobby = RequireLobby(lobbyId);
        RequireOwner(lobby, authId);
        RequireNotRunning(lobby);
        if (!GameModeLogic.GameModes.Contains(gameModeKey))
            throw new HubException("Invalid game mode");

        lobby.GameModeKey = gameModeKey;
        await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
    }

    public async Task ChangeOutMode(string lobbyId, string outMode)
    {
        var authId = RequireAuth();
        var lobby = RequireLobby(lobbyId);
        RequireOwner(lobby, authId);
        RequireNotRunning(lobby);
        if (outMode == null || !GameModeLogic.OutModes.Contains(outMode))
            throw new HubException("Invalid out mode");

        lobby.OutMode = outMode;
        await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
    }

    public async Task ChangeCheckoutDifficulty(string lobbyId, string difficulty)
    {
        var authId = RequireAuth();
        var lobby = RequireLobby(lobbyId);
        RequireOwner(lobby, authId);
        RequireNotRunning(lobby);
        if (difficulty == null || !GameModeLogic.CheckoutDifficulties.Contains(difficulty))
            throw new HubException("Invalid Checkout Training difficulty");

        lobby.CheckoutDifficulty = difficulty;
        await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
    }

    public async Task ChangeCheckoutResetAfterThreeDarts(string lobbyId, bool reset)
    {
        var authId = RequireAuth();
        var lobby = RequireLobby(lobbyId);
        RequireOwner(lobby, authId);
        RequireNotRunning(lobby);

        lobby.CheckoutResetAfterThreeDarts = reset;
        await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
    }

    public async Task ChangeCheckoutSameSetupForAll(string lobbyId, bool sameSetup)
    {
        var authId = RequireAuth();
        var lobby = RequireLobby(lobbyId);
        RequireOwner(lobby, authId);
        RequireNotRunning(lobby);

        lobby.CheckoutSameSetupForAll = sameSetup;
        await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
    }

    public async Task ChangeSetsAndLegs(string lobbyId, int sets, int legs)
    {
        var authId = RequireAuth();
        var lobby = RequireLobby(lobbyId);
        RequireOwner(lobby, authId);
        RequireNotRunning(lobby);
        if (sets < 0 || sets > MaxSetsOrLegs || legs < 0 || legs > MaxSetsOrLegs)
            throw new HubException($"Sets and legs must be between 0 and {MaxSetsOrLegs}");

        lobby.TargetSets = sets;
        lobby.TargetLegs = legs;
        await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
    }

    // ==================== LOCAL PLAYERS ====================

    /// <summary>
    /// Adds an existing account as a local player controlled by the caller (both
    /// play on the caller's device). Authorised by the REST API: the target is a
    /// friend with AllowNoAuth enabled, or the supplied password is correct.
    /// Display data comes from the API, never from the client.
    /// </summary>
    public async Task<ServerLobby> AddLocalPlayer(string lobbyId, int targetUserId, string? password)
    {
        var authId = RequireAuth();
        var lobby = RequireLobby(lobbyId);

        void CheckPreconditions()
        {
            if (!lobby.Players.Any(p => p.UserId == authId && p.ControlledByUserId == null))
                throw new HubException("You must be a player in this lobby to add a local player");
            if (lobby.GameStatus != GameStatus.Waiting)
                throw new HubException("Local players can only be added before the game starts");
            if (targetUserId == authId)
                throw new HubException("You are already in this lobby");
            if (IsMember(lobby, targetUserId))
                throw new HubException("This player is already in the lobby");
            if (lobby.Players.Count >= MaxPlayersPerLobby)
                throw new HubException("Lobby is full");
        }

        CheckPreconditions();
        if (targetUserId <= 0)
            throw new HubException("Player not found");
        if (password != null && password.Length > MaxPasswordLength)
            throw new HubException("Incorrect password");

        var profile = await _localPlayerClient.VerifyAsync(authId, targetUserId,
            string.IsNullOrEmpty(password) ? null : password);

        lock (lobby.SyncRoot)
        {
            // The lobby may have changed (or been dropped) while the API call was in flight.
            if (!ReferenceEquals(_lobbies.GetLobby(lobby.Id), lobby))
                throw new HubException("Lobby not found");
            CheckPreconditions();
            var controller = lobby.Players.First(p => p.UserId == authId);
            lobby.Players.Add(new ServerPlayer
            {
                UserId = targetUserId,
                Username = profile.Username,
                Initial = string.IsNullOrEmpty(profile.Initial) ? InitialOf(profile.Username) : profile.Initial,
                ProfilePicture = SanitizeProfilePicture(profile.ProfilePicture),
                DartColor = SanitizeColor(profile.DartColor),
                DartMaterial = SanitizeMaterial(profile.DartMaterial),
                FlightPicture = SanitizeFlightPicture(profile.FlightPicture),
                ControlledByUserId = authId,
                Connected = controller.Connected,
                ConnectionId = null,
            });
            LobbyManager.AttachOwnCamera(lobby, controller);
        }

        await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
        return lobby;
    }

    public async Task<ServerLobby> RemoveLocalPlayer(string lobbyId, int targetUserId)
    {
        var authId = RequireAuth();
        var lobby = RequireLobby(lobbyId);

        var target = lobby.Players.FirstOrDefault(p => p.UserId == targetUserId && p.ControlledByUserId != null)
            ?? throw new HubException("This player is not a local player in this lobby");
        if (target.ControlledByUserId != authId && lobby.OwnerUserId != authId)
            throw new HubException("Only the controlling player or the lobby owner can remove a local player");
        if (lobby.GameStatus != GameStatus.Waiting)
            throw new HubException("Local players can only be removed before the game starts");

        _lobbies.RemovePlayer(lobby, targetUserId);
        await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
        return lobby;
    }

    // ==================== GAME ACTIONS ====================

    public async Task StartGame(string lobbyId)
    {
        var authId = RequireAuth();
        var lobby = RequireLobby(lobbyId);
        RequireOwner(lobby, authId);
        // Allow starting from Waiting (fresh game) or Finished ("Play Again" after a match).
        RequireNotRunning(lobby);

        lock (lobby.SyncRoot)
        {
            if (lobby.Players.Count == 0)
                throw new HubException("At least one player is needed to start");

            // Apply default: if no match format configured, play single legs (first to 1)
            if (lobby.TargetSets == 0 && lobby.TargetLegs == 0)
            {
                lobby.TargetLegs = 1;
            }

            GameModeLogic.Initialize(lobby);
            lobby.SkipVotes.Clear();
            lobby.ClearTurn();
        }
        await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
        _bots.Kick(lobby);
    }

    /// <summary>True if the authenticated user may act for this player (it is them, or a local player they control).</summary>
    private static bool CanActFor(ServerPlayer player, int authId) =>
        !player.IsBot && (player.UserId == authId || player.ControlledByUserId == authId);

    /// <param name="userId">The player being thrown for (the caller or a local player they control).</param>
    public async Task SubmitThrow(string lobbyId, int userId, ServerThrow dartThrow)
    {
        var authId = RequireAuth();
        var lobby = _lobbies.GetLobby(lobbyId);
        if (lobby == null) return;

        if (dartThrow == null || !dartThrow.IsValid())
            throw new HubException("Invalid throw");

        TurnResult result;
        lock (lobby.SyncRoot)
        {
            if (lobby.GameStatus != GameStatus.Running) return;
            if (lobby.Players.Count == 0) return;

            var currentPlayer = lobby.Players[lobby.CurrentPlayerIndex];
            // A throw for a player whose turn already passed is a benign race.
            if (currentPlayer.UserId != userId) return;
            if (!CanActFor(currentPlayer, authId))
                throw new HubException("You cannot throw for this player");

            (result, _) = GameModeLogic.ProcessTurn(lobby, dartThrow.DartsOnly());
            lobby.ClearTurn();
            lobby.SkipVotes.Clear();
        }

        await BroadcastTurnResult(lobby, result, skippedUserId: null);
    }

    /// <summary>Submits a finished match, sends the post-turn events and lets a following bot throw.</summary>
    private async Task BroadcastTurnResult(ServerLobby lobby, TurnResult result, int? skippedUserId)
    {
        // Save match exactly once from the server
        if (result == TurnResult.GameFinished)
            _ = _matchSubmitter.SubmitMatchAsync(lobby);

        await SendTurnEventsAsync(Clients.Group(GroupOf(lobby)), lobby, result, skippedUserId);
        _bots.Kick(lobby);
    }

    /// <summary>
    /// Reverts the last processed turn (including leg/set wins and skipped turns).
    /// Allowed for the lobby owner, the player who threw that turn, or that
    /// player's controller. Bot turns after it are reverted along with it.
    /// Not available once the match is finished.
    /// </summary>
    public async Task UndoTurn(string lobbyId, int requestingUserId)
    {
        var authId = RequireAuth();
        var lobby = RequireLobby(lobbyId);

        lock (lobby.SyncRoot)
        {
            if (lobby.GameStatus == GameStatus.Finished)
                throw new HubException("The match is finished and can no longer be undone");
            if (lobby.GameStatus != GameStatus.Running)
                throw new HubException("The game is not running");

            var lastId = lobby.LastTurnUserId
                ?? throw new HubException("There is nothing to undo");
            var thrower = lobby.Players.FirstOrDefault(p => p.UserId == lastId);
            bool allowed = lobby.OwnerUserId == authId
                || lastId == authId
                || thrower?.ControlledByUserId == authId;
            if (!allowed)
                throw new HubException("Only the lobby owner or the player who threw last can undo");

            GameModeLogic.UndoLastHumanTurn(lobby);
            lobby.SkipVotes.Clear();
            lobby.ClearTurn();
        }

        await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
    }

    /// <param name="playerId">The player whose darts these are (the caller or a local player they control).</param>
    public async Task SyncDartPositions(string lobbyId, int playerId,
        List<DartPosition> darts)
    {
        var authId = AuthUserId;
        if (authId == null) return;

        var lobby = _lobbies.GetLobby(lobbyId);
        if (lobby == null) return;
        if (lobby.GameStatus != GameStatus.Running) return;
        if (lobby.Players.Count == 0) return;

        var currentPlayer = lobby.Players[lobby.CurrentPlayerIndex % lobby.Players.Count];
        if (currentPlayer.UserId != playerId || !CanActFor(currentPlayer, authId.Value)) return;

        darts ??= new List<DartPosition>();
        if (darts.Count > MaxDartsPerSync) return;
        if (darts.Any(d => d == null || !double.IsFinite(d.X) || !double.IsFinite(d.Y) || !double.IsFinite(d.Z))) return;

        lobby.CurrentTurnDarts = new CurrentTurnDarts
        {
            PlayerId = playerId,
            Darts = darts,
        };

        await Clients.OthersInGroup(GroupOf(lobby))
            .SendAsync("DartPositionsUpdated", playerId, darts);
    }

    public async Task DisconnectFromLobby(string lobbyId, int userId)
    {
        var authId = AuthUserId;
        if (authId == null) return;
        userId = authId.Value;

        var lobby = _lobbies.GetLobby(lobbyId);
        if (lobby == null) return;

        // Not when the user plays on another device and only this one leaves.
        LobbyManager.MarkDisconnected(lobby, userId, Context.ConnectionId);
        LobbyManager.ReopenIfDeserted(lobby);

        await LeaveGroupAsync(lobby, Context.ConnectionId);
        await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
    }

    public async Task VoteSkipTurn(string lobbyId, int voterUserId)
    {
        var authId = AuthUserId;
        if (authId == null) return;
        voterUserId = authId.Value;

        var lobby = _lobbies.GetLobby(lobbyId);
        if (lobby == null) return;

        TurnResult? result = null;
        int skippedUserId;
        int voteCount, votesNeeded;
        lock (lobby.SyncRoot)
        {
            if (lobby.GameStatus != GameStatus.Running) return;
            if (lobby.Players.Count == 0) return;

            var currentPlayer = lobby.Players[lobby.CurrentPlayerIndex];
            skippedUserId = currentPlayer.UserId;
            // Can only skip a disconnected player (benign race if they reconnected)
            if (currentPlayer.Connected || currentPlayer.IsBot) return;
            // Voter must be a connected, non-local player in this lobby. Local
            // players never vote and are not counted as voters.
            if (!lobby.Players.Any(p => p.UserId == voterUserId && p.Connected && p.ControlledByUserId == null)) return;
            // Can't vote to skip yourself
            if (currentPlayer.UserId == voterUserId) return;

            lobby.SkipVotes.Add(voterUserId);

            int connectedCount = lobby.Players.Count(p =>
                p.Connected && !p.IsBot && p.ControlledByUserId == null && p.UserId != currentPlayer.UserId);
            votesNeeded = (int)Math.Ceiling(connectedCount / 2.0);
            voteCount = lobby.SkipVotes.Count;

            if (voteCount >= votesNeeded)
            {
                // Skip turn: submit an empty throw (undoable like any other turn)
                (var r, _) = GameModeLogic.ProcessTurn(lobby, new ServerThrow());
                result = r;
                lobby.SkipVotes.Clear();
                lobby.ClearTurn();
            }
        }

        if (result.HasValue)
        {
            await BroadcastTurnResult(lobby, result.Value, skippedUserId);
        }
        else
        {
            // Notify all clients about the vote progress
            await Clients.Group(GroupOf(lobby)).SendAsync("SkipVoteUpdate", voteCount, votesNeeded);
            await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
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

        var (added, invite) = _invites.AddLobbyInvite(targetUserId, lobby.Id,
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

        KeepInviteAccess(userId, key);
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
