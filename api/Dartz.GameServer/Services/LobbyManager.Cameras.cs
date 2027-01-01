using Dartz.GameServer.Models;

namespace Dartz.GameServer.Services;

// Cameras of a lobby. Call all of these while holding the lobby lock.
public partial class LobbyManager
{
    public const int MaxCamerasPerLobby = 8;

    /// <summary>
    /// Adds a camera, or lets a device that lost its connection go on as the
    /// camera it was. The caller has checked that an existing one is the user's.
    /// </summary>
    /// <returns>null if the lobby has too many cameras.</returns>
    public static LobbyCamera? AddCamera(ServerLobby lobby, string cameraId, int userId,
        string username, string connectionId)
    {
        var camera = lobby.Cameras.FirstOrDefault(c => c.Id == cameraId);
        if (camera == null)
        {
            if (lobby.Cameras.Count >= MaxCamerasPerLobby)
            {
                var unused = lobby.Cameras.FirstOrDefault(c =>
                    !c.Connected && lobby.Players.All(p => p.CameraId != c.Id));
                if (unused == null) return null;
                RemoveCamera(lobby, unused);
            }
            camera = new LobbyCamera { Id = cameraId, UserId = userId };
            // A new list, so a concurrent serialisation of the old one is not disturbed.
            lobby.Cameras = new List<LobbyCamera>(lobby.Cameras) { camera };
        }

        camera.Username = username;
        camera.Connected = true;
        camera.ConnectionId = connectionId;
        camera.Status = CameraStatus.Starting;
        return camera;
    }

    public static void RemoveCamera(ServerLobby lobby, LobbyCamera camera)
    {
        lobby.Cameras = lobby.Cameras.Where(c => c != camera).ToList();
        foreach (var player in lobby.Players.Where(p => p.CameraId == camera.Id))
            player.CameraId = null;
    }

    /// <summary>
    /// Lets a camera read for a seat. Only with the consent of both sides, because
    /// the seat's device then gets pictures from wherever the camera stands.
    /// </summary>
    public static void AttachCamera(ServerLobby lobby, ServerPlayer seat, LobbyCamera camera)
    {
        seat.CameraId = camera.Id;
        seat.CameraDeclined = false;
        camera.AllowedUserIds.Add(seat.UserId);
        DropCameraRequests(lobby, seat.UserId);
    }

    public static void DetachCamera(ServerLobby lobby, ServerPlayer seat)
    {
        seat.CameraId = null;
        seat.CameraDeclined = true;
        DropCameraRequests(lobby, seat.UserId);
    }

    public static void DropCameraRequests(ServerLobby lobby, int userId)
    {
        foreach (var camera in lobby.Cameras.Where(c => c.Requests.Contains(userId)))
            camera.Requests = camera.Requests.Where(id => id != userId).ToList();
    }

    /// <summary>
    /// True if the camera is signed in as the seat's player or as one of their local
    /// players, and nobody else uses it: then it stands at somebody else's board.
    /// </summary>
    public static bool IsFreeForSeat(ServerLobby lobby, ServerPlayer seat, LobbyCamera camera) =>
        lobby.Players.All(p => p == seat || p.CameraId != camera.Id)
        && (seat.UserId == camera.UserId || lobby.Players.Any(p =>
            p.UserId == camera.UserId && p.ControlledByUserId == seat.UserId));

    /// <summary>
    /// Makes a player a local player again whose own device took the seat over and
    /// then became a camera. Otherwise nobody could throw for them any more.
    /// </summary>
    /// <returns>false if it never was one, or the other player has left.</returns>
    public static bool GiveBackSeat(ServerLobby lobby, ServerPlayer seat)
    {
        var controller = lobby.Players.FirstOrDefault(p =>
            p.UserId == seat.TakenOverFromUserId && p.ControlledByUserId == null);
        if (controller == null || lobby.Players.Any(p => p.ControlledByUserId == seat.UserId)) return false;

        seat.ControlledByUserId = controller.UserId;
        seat.TakenOverFromUserId = null;
        seat.CameraId = null;
        SyncLocalPlayers(lobby);
        return true;
    }

    /// <summary>
    /// Saves people the setup in the usual case: a new camera signed in as somebody
    /// who plays here, on their own device or on someone else's, reads for that
    /// device unless it already has a working camera or its player wanted none.
    /// </summary>
    public static void AttachToOwnSeats(ServerLobby lobby, LobbyCamera camera)
    {
        foreach (var seat in lobby.Players.Where(p => p.ControlledByUserId == null))
        {
            if (NeedsCamera(lobby, seat) && IsFreeForSeat(lobby, seat, camera))
                AttachCamera(lobby, seat, camera);
        }
    }

    /// <summary>The other way round: the camera was there before the seat, or before its local player.</summary>
    public static void AttachOwnCamera(ServerLobby lobby, ServerPlayer seat)
    {
        if (!NeedsCamera(lobby, seat)) return;
        var camera = lobby.Cameras.LastOrDefault(c => c.Connected && IsFreeForSeat(lobby, seat, c));
        if (camera != null) AttachCamera(lobby, seat, camera);
    }

    private static bool NeedsCamera(ServerLobby lobby, ServerPlayer seat) =>
        !seat.CameraDeclined && !lobby.Cameras.Any(c => c.Id == seat.CameraId && c.Connected);
}
