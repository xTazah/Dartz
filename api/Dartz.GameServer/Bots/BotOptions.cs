namespace Dartz.GameServer.Bots;

/// <summary>Pacing of bot turns; configurable through the "Bots" section (e.g. env Bots__DartDelayMs).</summary>
public class BotOptions
{
    public const string Section = "Bots";

    /// <summary>Pause between getting the turn and the first dart.</summary>
    public int FirstDartDelayMs { get; set; } = 1400;
    /// <summary>Pause between darts.</summary>
    public int DartDelayMs { get; set; } = 1000;
    /// <summary>How long the last dart stays visible before the turn is scored.</summary>
    public int TurnEndDelayMs { get; set; } = 1100;
    /// <summary>Extra pause before the first dart of a leg, while clients show the leg winner.</summary>
    public int NewLegDelayMs { get; set; } = 3000;
    /// <summary>Wait before retrying after an unexpected error.</summary>
    public int ErrorRetryDelayMs { get; set; } = 1000;
}
