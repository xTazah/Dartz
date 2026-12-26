using System.Text.Json.Serialization;

namespace Dartz.GameServer.Models;

public class ServerThrow
{
    public int Score1 { get; set; }
    public int Multiplier1 { get; set; }
    public int Score2 { get; set; }
    public int Multiplier2 { get; set; }
    public int Score3 { get; set; }
    public int Multiplier3 { get; set; }

    /// <summary>
    /// The player's score (or current target in sequence modes) before this
    /// throw was applied. Set server-side when the turn is processed.
    /// </summary>
    public int ScoreBefore { get; set; }

    /// <summary>Actual score after the throw when the mode has non-X01 scoring rules.</summary>
    public int? ScoreAfter { get; set; }

    /// <summary>
    /// True if this X01 turn was a bust. A bust is recorded as an empty
    /// (all-zero) throw so client-side averages are unaffected; the darts that
    /// were really thrown are kept in <see cref="BustDarts"/> for match submission.
    /// </summary>
    public bool IsBust { get; set; }

    /// <summary>1-based leg number this throw belongs to. Set server-side.</summary>
    public int LegNumber { get; set; }

    /// <summary>
    /// Match-wide sequence number of the turn (1, 2, 3, ...). Set server-side;
    /// lets the API reconstruct the exact turn order (leg starters rotate).
    /// </summary>
    public int Sequence { get; set; }

    /// <summary>The darts that were actually thrown in a bust turn (server-only).</summary>
    [JsonIgnore]
    public ServerThrow? BustDarts { get; set; }

    public int TotalScore =>
        Score1 * Multiplier1 + Score2 * Multiplier2 + Score3 * Multiplier3;

    /// <summary>
    /// The three darts of this throw in order (base score, multiplier).
    /// A method (not a property) so it is never serialized to clients.
    /// </summary>
    public (int Score, int Multiplier)[] GetDarts() => new[]
    {
        (Score1, Multiplier1),
        (Score2, Multiplier2),
        (Score3, Multiplier3),
    };

    /// <summary>A copy carrying only the dart values (no server-side metadata).</summary>
    public ServerThrow DartsOnly() => new()
    {
        Score1 = Score1, Multiplier1 = Multiplier1,
        Score2 = Score2, Multiplier2 = Multiplier2,
        Score3 = Score3, Multiplier3 = Multiplier3,
    };

    public bool IsValid()
    {
        return IsValidDart(Score1, Multiplier1)
            && IsValidDart(Score2, Multiplier2)
            && IsValidDart(Score3, Multiplier3);
    }

    private static bool IsValidDart(int score, int multiplier)
    {
        if (multiplier < 1 || multiplier > 3) return false;
        if (score < 0 || score > 25) return false;
        if (score == 25 && multiplier == 3) return false;
        if (score > 20 && score != 25) return false;
        return true;
    }
}
