namespace Dartz.GameServer.Bots;

/// <summary>
/// Dartboard geometry in normalized units (origin = bull centre, x right, y up).
/// Must stay in sync with the frontend's utils/dartboardSegments.ts (radii, number
/// order) and utils/dartCoordinates.ts (board radius, scale and offset), so a bot
/// dart is drawn in exactly the bed it scored.
/// </summary>
public static class BotBoard
{
    public const double DoubleBullOuter = 0.03;
    public const double BullOuter = 0.07;
    public const double TrebleInner = 0.365;
    public const double TrebleOuter = 0.4;
    public const double DoubleInner = 0.6;
    public const double DoubleOuter = 0.64;

    /// <summary>Misses are drawn no further out than this so they stay on the surround.</summary>
    private const double MaxDrawnRadius = 0.75;

    private const double BoardRadius = 2;
    private const double Scale = 1.10;
    private const double OffsetX = -0.01;
    private const double OffsetY = 0.08;

    private const double SectorAngle = 2 * Math.PI / 20;

    /// <summary>Board numbers clockwise, starting at the top.</summary>
    private static readonly int[] Numbers =
        { 20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5 };

    /// <summary>Score and multiplier at a point; (0, 1) outside the double ring.</summary>
    public static (int Score, int Multiplier) Locate(double x, double y)
    {
        double r = Math.Sqrt(x * x + y * y);
        if (r <= DoubleBullOuter) return (25, 2);
        if (r <= BullOuter) return (25, 1);
        if (r > DoubleOuter) return (0, 1);

        // The 20 is centred at the top (90 degrees); numbers run clockwise.
        double clockwise = Math.PI / 2 + SectorAngle / 2 - Math.Atan2(y, x);
        int index = (int)Math.Floor(clockwise / SectorAngle);
        int score = Numbers[((index % 20) + 20) % 20];

        int multiplier = r > TrebleInner && r <= TrebleOuter ? 3 : r > DoubleInner ? 2 : 1;
        return (score, multiplier);
    }

    /// <summary>The point a player would aim at for a bed (middle of the big outer bed for singles).</summary>
    public static (double X, double Y) AimPoint(int score, int multiplier)
    {
        if (score == 25)
            return multiplier == 2 ? (0, 0) : (0, (DoubleBullOuter + BullOuter) / 2);

        double radius = multiplier switch
        {
            3 => (TrebleInner + TrebleOuter) / 2,
            2 => (DoubleInner + DoubleOuter) / 2,
            _ => (TrebleOuter + DoubleInner) / 2,
        };
        double angle = Math.PI / 2 - Array.IndexOf(Numbers, score) * SectorAngle;
        return (radius * Math.Cos(angle), radius * Math.Sin(angle));
    }

    /// <summary>Converts a normalized point to the frontend's 3D board coordinates.</summary>
    public static (double X, double Y) ToWorld(double x, double y)
    {
        double r = Math.Sqrt(x * x + y * y);
        double shrink = r > MaxDrawnRadius ? MaxDrawnRadius / r : 1;
        return (x * shrink * BoardRadius * Scale + OffsetX,
                y * shrink * BoardRadius * Scale + OffsetY);
    }

    /// <summary>Inverse of <see cref="ToWorld"/> (for points on the board).</summary>
    public static (double X, double Y) FromWorld(double x, double y) =>
        ((x - OffsetX) / (BoardRadius * Scale), (y - OffsetY) / (BoardRadius * Scale));
}
