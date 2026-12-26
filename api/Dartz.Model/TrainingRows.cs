namespace Dartz.Model
{
    // Slim query results for the coach, see MatchRows.cs.

    public class CoachTurnRow
    {
        public string GameModeKey { get; set; } = string.Empty;
        public string? OutMode { get; set; }
        public int ScoreBefore { get; set; }
        public bool IsBust { get; set; }
        /// <summary>In DartNumber order.</summary>
        public List<CoachDartRow> Darts { get; set; } = new();
    }

    public class CoachDartRow
    {
        public int BaseScore { get; set; }
        public int Multiplier { get; set; }
    }
}
