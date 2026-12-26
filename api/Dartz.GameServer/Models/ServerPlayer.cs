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
