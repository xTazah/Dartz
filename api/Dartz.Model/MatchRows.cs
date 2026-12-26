namespace Dartz.Model
{
    // Slim query results. The match pages must not load whole Match/Turn/Player
    // graphs: a player row can carry a 2 MB inline profile picture, which a joined
    // query repeats for every turn.

    /// <summary>One match with per-player totals aggregated in SQL.</summary>
    public class MatchSummaryRow
    {
        public int MatchId { get; set; }
        public string GameModeKey { get; set; } = string.Empty;
        public int Sets { get; set; }
        public int Legs { get; set; }
        public DateTime FinishedAt { get; set; }
        public int? WinnerPlayerId { get; set; }
        public string? WinnerUsername { get; set; }
        public List<MatchSummaryPlayerRow> Players { get; set; } = new();
    }

    public class MatchSummaryPlayerRow
    {
        public int PlayerId { get; set; }
        public string Username { get; set; } = string.Empty;
        public int FinalSets { get; set; }
        public int FinalLegs { get; set; }
        public int TotalPoints { get; set; }
        public int TurnCount { get; set; }
    }

    /// <summary>One opponent in one match of the queried player.</summary>
    public class OpponentMatchRow
    {
        public int OpponentPlayerId { get; set; }
        public string OpponentUsername { get; set; } = string.Empty;
        public int? WinnerPlayerId { get; set; }
        public DateTime FinishedAt { get; set; }
    }

    public class PlayerStatsRow
    {
        public PlayerStats Stats { get; set; } = null!;
        public string Username { get; set; } = string.Empty;
    }
}
