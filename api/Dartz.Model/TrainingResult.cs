using System.ComponentModel.DataAnnotations;

namespace Dartz.Model
{
    /// <summary>One finished practice drill. Not part of matches, statistics or the coach.</summary>
    public class TrainingResult
    {
        public int ID { get; set; }
        public int PlayerID { get; set; }
        public Player? Player { get; set; }
        [Required, MaxLength(20)]
        public string Drill { get; set; } = string.Empty;
        public int? Target { get; set; }
        public int Hits { get; set; }
        public int Attempts { get; set; }
        /// <summary>Only the scoring drill has points.</summary>
        public int Points { get; set; }
        /// <summary>UTC, set by the server.</summary>
        public DateTime FinishedAt { get; set; }
    }
}
