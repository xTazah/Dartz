using System.Text.Json.Serialization;

namespace Dartz.GameServer.Models;

public class ServerPlayer
{
    public int UserId { get; set; }
    public string Username { get; set; } = "";
    public string Initial { get; set; } = "";
    public string? ProfilePicture { get; set; }
    public string DartColor { get; set; } = "#e42b2bff";
    /// <summary>Null for the default. The client falls back to it for names it doesn't know.</summary>
    public string? DartMaterial { get; set; }
    /// <summary>Picture on the flights of the player's darts as a data URL.</summary>
    public string? FlightPicture { get; set; }
    public int Score { get; set; }
    public List<ServerThrow> Throws { get; set; } = new();
    public int Legs { get; set; }
    public int Sets { get; set; }
    public bool Connected { get; set; } = true;
    public string? ConnectionId { get; set; }

    /// <summary>
    /// Set for a "local player": a real account that plays on another user's
    /// device. Holds the user id of the player whose connection throws for it.
    /// Its <see cref="Connected"/> state mirrors the controller's.
    /// </summary>
    public int? ControlledByUserId { get; set; }

    /// <summary>
    /// Whose local player this was before the account joined with a device of its own.
    /// The seat goes back there if that device turns out to be meant as a camera.
    /// </summary>
    [JsonIgnore] public int? TakenOverFromUserId { get; set; }

    /// <summary>
    /// The <see cref="LobbyCamera"/> that reads the darts thrown on this player's
    /// device, so also those of the local players they control. Never set for a
    /// local player themselves.
    /// </summary>
    public string? CameraId { get; set; }

    /// <summary>
    /// Secret in the code this player's device shows: whoever scans it becomes this
    /// player's camera. Null until it is asked for. Must never reach other clients.
    /// </summary>
    [JsonIgnore] public string? CameraKey { get; set; }

    /// <summary>The player chose to use no camera, so none is attached automatically.</summary>
    [JsonIgnore] public bool CameraDeclined { get; set; }

    /// <summary>
    /// Set for a server-controlled bot ("easy", "medium", "hard", "pro"); null for
    /// humans. Bots have a negative <see cref="UserId"/>, no account and no connection.
    /// </summary>
    public string? BotDifficulty { get; set; }

    [JsonIgnore] public bool IsBot => BotDifficulty != null;
}

public class ConnectedSpectator
{
    public int UserId { get; set; }
    public string Username { get; set; } = "";
    public string Initial { get; set; } = "";
    public string? ProfilePicture { get; set; }
    public bool Connected { get; set; } = true;
    public string? ConnectionId { get; set; }
}
