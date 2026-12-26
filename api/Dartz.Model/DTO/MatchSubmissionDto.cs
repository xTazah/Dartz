namespace Dartz.Model.DTO
{
    /// <summary>
    /// Payload sent from the frontend when a match finishes.
    /// Maps directly from the frontend Lobby state.
    /// </summary>
    public class MatchSubmissionDto
    {
        public string GameModeKey { get; set; } = string.Empty;
        /// <summary>X01 out rule: "double" (default when absent), "straight" or "master".</summary>
        public string? OutMode { get; set; }
        public int Sets { get; set; }
        public int Legs { get; set; }
        public int WinnerPlayerId { get; set; }
        public DateTime StartedAt { get; set; }
        public DateTime FinishedAt { get; set; }
        public List<MatchSubmissionPlayerDto> Players { get; set; } = new();
    }

    public class MatchSubmissionPlayerDto
    {
        public int PlayerId { get; set; }
        public int PlayerIndex { get; set; }
        public int FinalSets { get; set; }
        public int FinalLegs { get; set; }

        /// <summary>
        /// All throws from this player, in order.
        /// The service layer reconstructs leg boundaries from these.
        /// </summary>
        public List<MatchSubmissionThrowDto> Throws { get; set; } = new();
    }

    public class MatchSubmissionThrowDto
    {
        public int Score1 { get; set; }
        public int Multiplier1 { get; set; }
        public int Score2 { get; set; }
        public int Multiplier2 { get; set; }
        public int Score3 { get; set; }
        public int Multiplier3 { get; set; }

        /// <summary>Actual mode score before the throw (checkout setups can be randomized).</summary>
        public int? ScoreBefore { get; set; }

        /// <summary>Actual mode score after the throw when it differs from replayed X01 rules.</summary>
        public int? ScoreAfter { get; set; }

        /// <summary>1-based leg number (0 = unknown, legacy submissions).</summary>
        public int LegNumber { get; set; }

        /// <summary>Match-wide turn order (0 = unknown, legacy submissions).</summary>
        public int Sequence { get; set; }
    }
}
