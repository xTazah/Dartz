using System.Text.Json.Serialization;

namespace Dartz.GameServer.Models;

/// <summary>
/// A device that joined a lobby only to read the darts off a real board. It has
/// no seat and is identified by its connection, never by its user: it is often
/// signed in with the account of somebody who plays on another device.
/// Guard with <see cref="ServerLobby.SyncRoot"/>.
/// </summary>
public class LobbyCamera
{
    public const int MaxEventsPerTurn = 24;

    /// <summary>Made up by the device, which keeps it to find back to its camera.</summary>
    public string Id { get; set; } = "";
    /// <summary>0 for a device that isn't signed in.</summary>
    public int UserId { get; set; }
    public string Username { get; set; } = "";
    public bool Connected { get; set; } = true;
    public string Status { get; set; } = CameraStatus.Starting;
    public int DartsInBoard { get; set; }

    /// <summary>What was seen in the current turn. Replaced, never changed in place: it is serialized without the lock.</summary>
    public List<CameraEvent> Events { get; set; } = new();

    /// <summary>Players who ask to use this camera; answered on the camera. Replaced, never changed in place.</summary>
    public List<int> Requests { get; set; } = new();

    /// <summary>Players who may use this camera (and see its pictures) without asking.</summary>
    [JsonIgnore] public HashSet<int> AllowedUserIds { get; } = new();

    [JsonIgnore] public string? ConnectionId { get; set; }

    /// <summary>The latest picture of the board as a data URL. Only for the players who use this camera.</summary>
    [JsonIgnore] public string? Picture { get; set; }

    /// <summary>The turn <see cref="Events"/> belong to, as named by the clients.</summary>
    [JsonIgnore] public string? Turn { get; set; }

    /// <returns>false if it is known already, or the turn has as many events as allowed.</returns>
    public bool AddEvent(ServerLobby lobby, CameraEventInput input)
    {
        var earlier = Turn == input.Turn ? Events : new List<CameraEvent>();
        if (earlier.Count >= MaxEventsPerTurn) return false;
        // Sent again because the connection broke before the device heard back.
        if (input.Id != null && earlier.Any(e => e.Id == input.Id)) return false;
        Turn = input.Turn;
        Events = new List<CameraEvent>(earlier) { input.ToEvent(++lobby.LastCameraSeq) };
        return true;
    }

    public void ClearEvents()
    {
        Turn = null;
        Events = new List<CameraEvent>();
    }
}

public static class CameraStatus
{
    public const string Starting = "starting";

    public static bool IsValid(string? status) => status is Starting or "ready" or "blocked" or "lost" or "paused";
}

/// <summary>A dart that landed, or the board being emptied.</summary>
public class CameraEvent
{
    public const string Dart = "dart";
    public const string Cleared = "cleared";

    /// <summary>Grows with every event in the lobby, across turns and cameras.</summary>
    public int Seq { get; set; }
    /// <summary>Given by the device.</summary>
    [JsonIgnore] public string? Id { get; set; }
    public string Turn { get; set; } = "";
    public string Type { get; set; } = Dart;
    public double X { get; set; }
    public double Y { get; set; }
    public int Score { get; set; }
    public int Multiplier { get; set; }
    public double Confidence { get; set; }
    /// <summary>What the dart may have hit instead.</summary>
    public List<CameraHit> Alternatives { get; set; } = new();
}

public class CameraHit
{
    public int Score { get; set; }
    public int Multiplier { get; set; }
}

/// <summary>A <see cref="CameraEvent"/> as sent by the camera; the server numbers it.</summary>
public class CameraEventInput
{
    private const int MaxTurnLength = 64;
    private const int MaxIdLength = 40;
    private const int MaxAlternatives = 4;
    // The outer edge of the doubles is at 1; darts may land outside it.
    private const double MaxCoordinate = 2;

    /// <summary>Unique for the device, so that an event can safely be sent twice.</summary>
    public string? Id { get; set; }
    public string? Turn { get; set; }
    public string? Type { get; set; }
    public double X { get; set; }
    public double Y { get; set; }
    public int Score { get; set; }
    public int Multiplier { get; set; }
    public double Confidence { get; set; }
    public List<CameraHit>? Alternatives { get; set; }

    public bool IsValid()
    {
        if (Turn is not { Length: >= 1 and <= MaxTurnLength } || Id?.Length > MaxIdLength) return false;
        if (Type == CameraEvent.Cleared) return true;
        // These comparisons are false for NaN.
        return Type == CameraEvent.Dart
            && Math.Abs(X) <= MaxCoordinate && Math.Abs(Y) <= MaxCoordinate
            && Confidence is >= 0 and <= 1
            && ServerThrow.IsValidDart(Score, Multiplier)
            && (Alternatives == null || (Alternatives.Count <= MaxAlternatives
                && Alternatives.All(a => a != null && ServerThrow.IsValidDart(a.Score, a.Multiplier))));
    }

    /// <summary>Call only if <see cref="IsValid"/>. An emptied board has no dart, so those fields are not passed on.</summary>
    public CameraEvent ToEvent(int seq) => Type == CameraEvent.Cleared
        ? new CameraEvent { Seq = seq, Id = Id, Turn = Turn!, Type = CameraEvent.Cleared }
        : new CameraEvent
        {
            Seq = seq,
            Id = Id,
            Turn = Turn!,
            Type = CameraEvent.Dart,
            X = X,
            Y = Y,
            Score = Score,
            Multiplier = Multiplier,
            Confidence = Confidence,
            Alternatives = Alternatives ?? new List<CameraHit>(),
        };
}
