using System.Text.Json.Serialization;

namespace Dartz.GameServer.Models;

public enum GameStatus { Waiting = 0, Running = 1, Finished = 2 }

public class ServerLobby
{
    public string Id { get; set; } = "";
    public List<ServerPlayer> Players { get; set; } = new();
    public List<ConnectedSpectator> Spectators { get; set; } = new();
    public int OwnerUserId { get; set; }
    public string OwnerUsername { get; set; } = "";
    public GameStatus GameStatus { get; set; } = GameStatus.Waiting;
    public int CurrentPlayerIndex { get; set; }
    public string GameModeKey { get; set; } = "501";

    /// <summary>X01 finishing rule: "double" (default), "straight" or "master".</summary>
    public string OutMode { get; set; } = GameModeLogic.OutDouble;

    public string CheckoutDifficulty { get; set; } = GameModeLogic.CheckoutDifficultyEasy;
    public bool CheckoutResetAfterThreeDarts { get; set; }
    public bool CheckoutSameSetupForAll { get; set; } = true;

    public int TargetLegs { get; set; }
    public int TargetSets { get; set; }
    public int? WinnerUserId { get; set; }

    /// <summary>Index into <see cref="Players"/> of who threw first in the current leg.</summary>
    public int LegStarterIndex { get; set; }

    /// <summary>
    /// User id of the player whose turn <c>UndoTurn</c> would revert, or null if
    /// there is nothing to undo (no turn yet, or the match is finished). Bot turns
    /// are undone together with the human turn before them, so this is never a bot.
    /// </summary>
    public int? LastTurnUserId =>
        GameStatus == GameStatus.Running
            ? UndoHistory.LastOrDefault(s => !s.IsBotTurn)?.ThrowerUserId
            : null;

    public CurrentTurnDarts? CurrentTurnDarts { get; set; }
    public HashSet<int> SkipVotes { get; set; } = new(); // UserIds who voted to skip current turn
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public bool HasPassword => Access.Password != null;

    // ---------- server-only state ----------

    [JsonIgnore] public LobbyAccess Access { get; } = new();

    /// <summary>Sent on its own, not with every lobby update.</summary>
    [JsonIgnore] public LobbyChat Chat { get; } = new();

    /// <summary>Since when no human is connected; null while someone is (or nobody joined yet).</summary>
    [JsonIgnore] public DateTime? AbandonedSince { get; set; }

    /// <summary>1-based number of the leg currently being played (match-wide).</summary>
    [JsonIgnore] public int CurrentLegNumber { get; set; } = 1;

    /// <summary>Number of turns processed so far in this match.</summary>
    [JsonIgnore] public int TurnSequence { get; set; }

    /// <summary>Snapshots taken before each processed turn, newest last.</summary>
    [JsonIgnore] public List<TurnSnapshot> UndoHistory { get; } = new();

    /// <summary>Details of the most recent leg win (set by the game logic).</summary>
    [JsonIgnore] public LegWonInfo? LastLegWon { get; set; }

    /// <summary>Guards game-state mutations against concurrent hub invocations.</summary>
    [JsonIgnore] public object SyncRoot { get; } = new();
}

public class CurrentTurnDarts
{
    public int PlayerId { get; set; }
    public List<DartPosition> Darts { get; set; } = new();
}

public class DartPosition
{
    public double X { get; set; }
    public double Y { get; set; }
    public double Z { get; set; }
    public int? Score { get; set; }
    public int? Multiplier { get; set; }
}

/// <summary>Payload of the <c>LegWon</c> event.</summary>
public record LegWonInfo(int WinnerUserId, string WinnerUsername, bool SetWon, int? CheckoutScore);

/// <summary>Lobby game state captured before a turn so the turn can be undone exactly.</summary>
public class TurnSnapshot
{
    public int ThrowerUserId { get; init; }
    public bool IsBotTurn { get; init; }
    public int CurrentPlayerIndex { get; init; }
    public int LegStarterIndex { get; init; }
    public int CurrentLegNumber { get; init; }
    public int TurnSequence { get; init; }
    public GameStatus GameStatus { get; init; }
    public int? WinnerUserId { get; init; }
    public List<PlayerSnapshot> Players { get; init; } = new();
}

public record PlayerSnapshot(int UserId, int Score, int Legs, int Sets, int ThrowCount);
