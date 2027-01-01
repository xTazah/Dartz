using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Dartz.GameServer.Models;
using Dartz.GameServer.Services;
using Microsoft.AspNetCore.SignalR;

namespace Dartz.GameServer.Hubs;

/// <summary>
/// Devices that join only as a camera. They report the darts they see; the
/// players' own devices correct them and submit the turn. What a camera may do
/// depends on its connection, because its user may also be a player here.
/// </summary>
public partial class GameHub
{
    private static readonly Regex CameraIdPattern = new(@"\A[A-Za-z0-9-]{8,40}\z", RegexOptions.Compiled);
    private static readonly Regex CameraPicturePattern = new(
        @"\Adata:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}\z", RegexOptions.Compiled);

    private const int MaxCameraPictureLength = 60_000;
    private const int MaxDartsInBoard = 99;

    /// <summary>
    /// The key for the code on the caller's device that turns another device into
    /// their camera. It opens the lobby like a password, so only they get it.
    /// </summary>
    public Task<string> GetCameraKey(string lobbyId)
    {
        var userId = RequireAuth();
        var lobby = RequireLobby(lobbyId);
        lock (lobby.SyncRoot)
        {
            var seat = RequireOwnSeat(lobby, userId);
            seat.CameraKey ??= Convert.ToHexString(RandomNumberGenerator.GetBytes(16));
            return Task.FromResult(seat.CameraKey);
        }
    }

    private static ServerPlayer? SeatWithKey(ServerLobby lobby, string? key)
    {
        if (string.IsNullOrEmpty(key)) return null;
        var bytes = Encoding.UTF8.GetBytes(key);
        return lobby.Players.FirstOrDefault(p => p.CameraKey != null
            && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(p.CameraKey), bytes));
    }

    /// <param name="key">From <see cref="GetCameraKey"/> of the player to read for. One that is unknown (by now) is ignored.</param>
    public async Task<ServerLobby?> JoinAsCamera(string lobbyId, string cameraId, string? password, string? key)
    {
        bool isGuest = CameraPass.IsGuest(Context.User);
        var userId = isGuest ? CameraPass.NoUserId : RequireAuth();
        if (cameraId == null || !CameraIdPattern.IsMatch(cameraId))
            throw new HubException("Invalid camera id");

        var lobby = _lobbies.GetLobby(lobbyId);
        if (lobby == null) return null;
        if (isGuest && !CameraPass.IsFor(Context.User, lobby.Id, cameraId))
            throw new HubException("This device may not be a camera in this lobby");

        // Without an account it is the pass that proves which camera this has been before.
        bool MayEnter() => SeatWithKey(lobby, key) != null
            || (isGuest && lobby.Cameras.Any(c => c.Id == cameraId && c.UserId == userId));
        bool mayEnter;
        lock (lobby.SyncRoot) mayEnter = MayEnter();
        // Passes are easy to get, so all guests of a lobby share their guesses. Accounts have positive ids.
        int? throttleId = isGuest ? StringComparer.OrdinalIgnoreCase.GetHashCode(lobby.Id) | int.MinValue : null;
        var verifiedPassword = mayEnter ? null : VerifyPassword(lobby, userId, password, throttleId);

        lock (lobby.SyncRoot)
        {
            // The lobby may have been dropped between the lookup and taking the lock.
            if (!ReferenceEquals(_lobbies.GetLobby(lobby.Id), lobby)) return null;
            var keySeat = SeatWithKey(lobby, key);
            if (!MayEnter()) RequireAccess(lobby, userId, verifiedPassword);
            if (lobby.Cameras.Any(c => c.Id == cameraId && c.UserId != userId))
                throw new HubException("This camera belongs to somebody else");

            bool isNew = lobby.Cameras.All(c => c.Id != cameraId);
            var camera = LobbyManager.AddCamera(lobby, cameraId, userId, AuthUsername, Context.ConnectionId)
                ?? throw new HubException("This lobby has too many cameras");
            if (!isGuest) GiveUpSeat(lobby, userId);
            // One that resumes stays with whoever uses it by now.
            if (isNew)
            {
                // The key says whom it is for; its user may well play somewhere else.
                if (keySeat != null) LobbyManager.AttachCamera(lobby, keySeat, camera);
                else LobbyManager.AttachToOwnSeats(lobby, camera);
            }
        }

        await Groups.AddToGroupAsync(Context.ConnectionId, GroupOf(lobby));
        await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
        return lobby;
    }

    /// <summary>A camera neither plays nor watches, so this connection gives up its place. Call while holding the lobby lock.</summary>
    private void GiveUpSeat(ServerLobby lobby, int userId)
    {
        if (lobby.Spectators.Any(s => s.ConnectionId == Context.ConnectionId))
            _lobbies.RemoveSpectator(lobby, userId);

        var seat = OwnSeat(lobby, userId);
        if (seat?.ConnectionId != Context.ConnectionId || LobbyManager.GiveBackSeat(lobby, seat)) return;

        bool joinedByMistake = lobby.GameStatus == GameStatus.Waiting
            && lobby.OwnerUserId != userId
            && lobby.Players.All(p => p.ControlledByUserId != userId)
            && _presence.GetConnectionIds(userId).All(id => id == Context.ConnectionId);
        if (joinedByMistake)
            _lobbies.RemovePlayer(lobby, userId);
        else
            // The user's other device sees this and takes the seat back.
            LobbyManager.MarkDisconnected(lobby, userId, Context.ConnectionId);
    }

    public async Task LeaveAsCamera(string lobbyId, string cameraId)
    {
        var userId = CameraPass.IsGuest(Context.User) ? CameraPass.NoUserId : RequireAuth();
        var lobby = _lobbies.GetLobby(lobbyId);
        if (lobby == null) return;

        string? connectionId;
        lock (lobby.SyncRoot)
        {
            var camera = lobby.Cameras.FirstOrDefault(c => c.Id == cameraId);
            if (camera == null) return;
            bool isOwn = userId == CameraPass.NoUserId
                ? CameraPass.IsFor(Context.User, lobby.Id, cameraId)
                : camera.UserId == userId;
            if (!isOwn && lobby.OwnerUserId != userId)
                throw new HubException("Only the lobby owner can remove somebody else's camera");
            connectionId = camera.ConnectionId;
            LobbyManager.RemoveCamera(lobby, camera);
        }

        // First the update: it tells a camera that it was removed.
        await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
        if (connectionId != null)
            await LeaveGroupAsync(lobby, connectionId);
    }

    /// <summary>
    /// Lets a camera read for the caller's device, or none when <paramref name="cameraId"/>
    /// is null. A camera of somebody else is only asked for; see <see cref="AnswerCameraRequest"/>.
    /// </summary>
    /// <returns>false if the camera has to allow it first.</returns>
    public async Task<bool> UseCamera(string lobbyId, string? cameraId)
    {
        var userId = RequireAuth();
        var lobby = RequireLobby(lobbyId);
        LobbyCamera? asked = null;
        lock (lobby.SyncRoot)
        {
            var seat = RequireOwnSeat(lobby, userId);
            if (cameraId == null)
            {
                LobbyManager.DetachCamera(lobby, seat);
            }
            else
            {
                var camera = lobby.Cameras.FirstOrDefault(c => c.Id == cameraId)
                    ?? throw new HubException("This camera is no longer in the lobby");
                if (camera.AllowedUserIds.Contains(userId) || camera.UserId == userId
                    || LobbyManager.IsFreeForSeat(lobby, seat, camera))
                {
                    LobbyManager.AttachCamera(lobby, seat, camera);
                }
                else
                {
                    if (camera.Requests.Contains(userId)) return false;
                    camera.Requests = new List<int>(camera.Requests) { userId };
                    asked = camera;
                }
            }
        }

        if (asked != null)
            await Clients.Group(GroupOf(lobby)).SendAsync("CameraUpdated", asked);
        else
            await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
        return asked == null;
    }

    /// <summary>The camera's answer to a player who wants to use it. Given on the camera itself, by whoever set it up.</summary>
    public async Task AnswerCameraRequest(string lobbyId, string cameraId, int userId, bool allow)
    {
        var lobby = RequireLobby(lobbyId);
        lock (lobby.SyncRoot)
        {
            var camera = CameraOfCaller(lobby, cameraId);
            // The player may have left or changed their mind in the meantime.
            if (camera == null || !camera.Requests.Contains(userId)) return;
            if (allow && OwnSeat(lobby, userId) is { } seat)
                LobbyManager.AttachCamera(lobby, seat, camera);
            else
                camera.Requests = camera.Requests.Where(id => id != userId).ToList();
        }
        await Clients.Group(GroupOf(lobby)).SendAsync("LobbyUpdated", lobby);
    }

    // A camera reporting to a lobby that is gone is told so, or it would go on forever.

    public async Task ReportCameraStatus(string lobbyId, string cameraId, string status, int dartsInBoard)
    {
        var lobby = RequireLobby(lobbyId);
        if (!CameraStatus.IsValid(status))
            throw new HubException("Invalid camera status");
        dartsInBoard = Math.Clamp(dartsInBoard, 0, MaxDartsInBoard);

        LobbyCamera? camera;
        lock (lobby.SyncRoot)
        {
            camera = CameraOfCaller(lobby, cameraId);
            if (camera == null || (camera.Status == status && camera.DartsInBoard == dartsInBoard)) return;
            camera.Status = status;
            camera.DartsInBoard = dartsInBoard;
        }
        await Clients.Group(GroupOf(lobby)).SendAsync("CameraUpdated", camera);
    }

    public async Task ReportCameraEvent(string lobbyId, string cameraId, CameraEventInput e)
    {
        var lobby = RequireLobby(lobbyId);
        if (e == null || !e.IsValid())
            throw new HubException("Invalid camera event");

        LobbyCamera? camera;
        lock (lobby.SyncRoot)
        {
            // After a lost connection the device first has to join again. It keeps the dart until then.
            camera = CameraOfCaller(lobby, cameraId)
                ?? throw new HubException("This device is not a camera in the lobby");
            // Somebody else's turn is a benign race: the turn has just passed.
            if (lobby.CurrentCameraId != camera.Id || !camera.AddEvent(lobby, e)) return;
        }
        await Clients.Group(GroupOf(lobby)).SendAsync("CameraUpdated", camera);
    }

    /// <summary>
    /// A picture of the board to correct darts on. It comes from somebody's home,
    /// so it goes only to the devices that use the camera, never to the whole lobby.
    /// </summary>
    public async Task SendCameraPicture(string lobbyId, string cameraId, string picture)
    {
        if (picture is not { Length: <= MaxCameraPictureLength } || !CameraPicturePattern.IsMatch(picture)) return;
        var lobby = _lobbies.GetLobby(lobbyId);
        if (lobby == null) return;

        List<string> viewers;
        lock (lobby.SyncRoot)
        {
            var camera = CameraOfCaller(lobby, cameraId);
            if (camera == null) return;
            camera.Picture = picture;
            viewers = lobby.Players
                .Where(p => p.CameraId == camera.Id && p.ConnectionId != null)
                .Select(p => p.ConnectionId!)
                .ToList();
        }
        await Clients.Clients(viewers).SendAsync("CameraPicture", cameraId, picture);
    }

    /// <summary>The latest picture, for a device that starts using a camera or was reloaded.</summary>
    public Task<string?> GetCameraPicture(string lobbyId, string cameraId)
    {
        var userId = RequireAuth();
        var lobby = _lobbies.GetLobby(lobbyId);
        if (lobby == null || cameraId == null) return Task.FromResult<string?>(null);
        lock (lobby.SyncRoot)
        {
            var picture = OwnSeat(lobby, userId)?.CameraId == cameraId
                ? lobby.Cameras.FirstOrDefault(c => c.Id == cameraId)?.Picture : null;
            return Task.FromResult(picture);
        }
    }

    /// <summary>The seat the user plays on with their own device, not one on somebody else's.</summary>
    private static ServerPlayer? OwnSeat(ServerLobby lobby, int userId) =>
        lobby.Players.FirstOrDefault(p => p.UserId == userId && p.ControlledByUserId == null);

    private static ServerPlayer RequireOwnSeat(ServerLobby lobby, int userId) =>
        OwnSeat(lobby, userId) ?? throw new HubException("You must be a player in this lobby to use a camera");

    private LobbyCamera? CameraOfCaller(ServerLobby lobby, string cameraId) =>
        lobby.Cameras.FirstOrDefault(c => c.Id == cameraId && c.ConnectionId == Context.ConnectionId);

    /// <summary>
    /// Stops lobby updates for a connection that gave up its place, unless it has
    /// another one: a device that changes from player to camera (or back) may
    /// leave the old place only after it has taken the new one.
    /// </summary>
    private async Task LeaveGroupAsync(ServerLobby lobby, string connectionId)
    {
        lock (lobby.SyncRoot)
        {
            if (lobby.Players.Any(p => p.ConnectionId == connectionId)
                || lobby.Spectators.Any(s => s.ConnectionId == connectionId)
                || lobby.Cameras.Any(c => c.ConnectionId == connectionId))
                return;
        }
        await Groups.RemoveFromGroupAsync(connectionId, GroupOf(lobby));
    }
}
