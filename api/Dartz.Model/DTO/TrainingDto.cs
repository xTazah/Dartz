using System.Text.Json.Serialization;

namespace Dartz.Model.DTO
{
    public class CoachTipsDto
    {
        public int DartsAnalysed { get; set; }
        public List<CoachTipDto> Weaknesses { get; set; } = new();
        public CoachTipDto? Strength { get; set; }
        /// <summary>Only set while there is no tip at all.</summary>
        public CoachProgressDto? Progress { get; set; }
    }

    /// <summary>Which of the numbers are set depends on <see cref="Kind"/>.</summary>
    public class CoachTipDto
    {
        /// <summary>"weakDouble", "weakNumber", "drift", "bustScore" or "strongDouble".</summary>
        public string Kind { get; set; } = string.Empty;

        // weakDouble, weakNumber, strongDouble
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public int? N { get; set; }
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public int? Hits { get; set; }
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public int? Attempts { get; set; }
        /// <summary>Hit rate (0 to 1) at all other doubles or numbers.</summary>
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public double? OthersRate { get; set; }

        // drift: the side of the 20 the darts go to
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public string? Side { get; set; }
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public int? Fives { get; set; }
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public int? Ones { get; set; }

        // bustScore
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public int? Score { get; set; }
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public int? Busts { get; set; }
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public int? Turns { get; set; }
    }

    /// <summary>The double that is closest to having enough attempts to be judged.</summary>
    public class CoachProgressDto
    {
        public int Double { get; set; }
        public int Attempts { get; set; }
        /// <summary>Attempts at all other doubles; they need as many to compare with.</summary>
        public int OtherAttempts { get; set; }
        public int Needed { get; set; }
    }

    /// <summary>A finished drill. Nullable, so that a missing number is not read as 0.</summary>
    public class TrainingResultRequest
    {
        public string? Drill { get; set; }
        public int? Target { get; set; }
        public int? Hits { get; set; }
        public int? Attempts { get; set; }
        public int? Points { get; set; }
    }

    public class TrainingResultDto
    {
        public int Id { get; set; }
        public string Drill { get; set; } = string.Empty;
        public int? Target { get; set; }
        public int Hits { get; set; }
        public int Attempts { get; set; }
        public int Points { get; set; }
        public DateTime FinishedAt { get; set; }
    }
}
