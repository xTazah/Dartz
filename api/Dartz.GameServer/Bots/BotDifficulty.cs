namespace Dartz.GameServer.Bots;

public static class BotDifficulty
{
    public const string Easy = "easy";
    public const string Medium = "medium";
    public const string Hard = "hard";
    public const string Pro = "pro";

    public static readonly IReadOnlyList<string> All = new[] { Easy, Medium, Hard, Pro };

    public static bool IsValid(string? difficulty) => difficulty != null && All.Contains(difficulty);

    /// <summary>
    /// Standard deviation of a dart around its aim point, per axis, in normalized
    /// board units (the double ring's outer edge is at 0.64). Calibrated by
    /// simulation, see BotBrainTests.
    /// </summary>
    public static double Scatter(string? difficulty) => difficulty switch
    {
        Easy => 0.107,
        Medium => 0.064,
        Hard => 0.0425,
        Pro => 0.0285,
        _ => 0.064,
    };
}
