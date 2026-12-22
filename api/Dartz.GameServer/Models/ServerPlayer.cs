namespace Dartz.GameServer.Models;

public class ServerPlayer
{
    public int UserId { get; set; }
    public string Username { get; set; } = "";
    public string Initial { get; set; } = "";
    public string? ProfilePicture { get; set; }
    public string DartColor { get; set; } = "#e42b2bff";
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
