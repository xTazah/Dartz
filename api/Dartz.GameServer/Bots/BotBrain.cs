using Dartz.GameServer.Models;

namespace Dartz.GameServer.Bots;

/// <summary>Pure decision making and dart simulation for bots; no lobby state is changed here.</summary>
public static class BotBrain
{
    public readonly record struct Target(int Score, int Multiplier)
    {
        public int Value => Score * Multiplier;
    }

    /// <summary>Where a turn stands after the darts thrown so far.</summary>
    /// <param name="Remaining">Points left (X01) or the current target number (sequence modes).</param>
    /// <param name="Over">No more darts are thrown: bust, leg finished or three darts used.</param>
    public readonly record struct TurnState(int Remaining, bool Over);

    private const int DartsPerTurn = 3;

    private static readonly Target DoubleBull = new(25, 2);

    // Doubles that split down nicely come first; the bull only when nothing else finishes.
    private static readonly int[] DoublePreference =
        { 20, 16, 12, 10, 8, 18, 14, 6, 4, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1 };

    // ==================== THROWING ====================

    /// <summary>Throws one dart at the target and reports where it landed and what it scored.</summary>
    public static DartPosition Throw(Target target, double scatter, Random random)
    {
        var (aimX, aimY) = BotBoard.AimPoint(target.Score, target.Multiplier);
        // Box-Muller: two independent normally distributed offsets.
        double radius = scatter * Math.Sqrt(-2 * Math.Log(1 - random.NextDouble()));
        double angle = 2 * Math.PI * random.NextDouble();
        double x = aimX + radius * Math.Cos(angle);
        double y = aimY + radius * Math.Sin(angle);

        var (score, multiplier) = BotBoard.Locate(x, y);
        var (worldX, worldY) = BotBoard.ToWorld(x, y);
        return new DartPosition { X = worldX, Y = worldY, Z = 0, Score = score, Multiplier = multiplier };
    }

    /// <summary>The turn as submitted to the game logic; unused darts are misses, as for humans.</summary>
    public static ServerThrow ToThrow(IReadOnlyList<DartPosition> darts)
    {
        (int s, int m) At(int i) => i < darts.Count ? (darts[i].Score ?? 0, darts[i].Multiplier ?? 1) : (0, 1);
        var (s1, m1) = At(0);
        var (s2, m2) = At(1);
        var (s3, m3) = At(2);
        return new ServerThrow
        {
            Score1 = s1, Multiplier1 = m1,
            Score2 = s2, Multiplier2 = m2,
            Score3 = s3, Multiplier3 = m3,
        };
    }

    // ==================== RULES ====================

    /// <summary>Follows the rules of <see cref="GameModeLogic"/> dart by dart to know when to stop.</summary>
    public static TurnState Evaluate(string gameModeKey, string outMode, int scoreBefore,
        IReadOnlyList<DartPosition> darts)
    {
        if (gameModeKey == GameModeLogic.ModeCheckoutTraining)
            outMode = GameModeLogic.OutDouble;

        int remaining = scoreBefore;
        bool sequence = GameModeLogic.IsSequenceMode(gameModeKey);
        bool doublesOnly = gameModeKey == GameModeLogic.ModeDoubleTraining;

        foreach (var dart in darts)
        {
            int score = dart.Score ?? 0, multiplier = dart.Multiplier ?? 1;
            if (sequence)
            {
                if (score != remaining || (doublesOnly && multiplier != 2)) continue;
                if (remaining == GameModeLogic.BullScore || (doublesOnly && remaining == 20))
                    return new TurnState(remaining, true);
                remaining = remaining == 20 ? GameModeLogic.BullScore : remaining + 1;
            }
            else
            {
                remaining -= score * multiplier;
                bool leavesOne = remaining == 1 && outMode != GameModeLogic.OutStraight;
                if (remaining <= 0 || leavesOne) return new TurnState(remaining, true);
            }
        }
        return new TurnState(remaining, darts.Count >= DartsPerTurn);
    }

    // ==================== TARGET CHOICE ====================

    public static Target ChooseTarget(string gameModeKey, string outMode, int remaining, int dartsLeft)
    {
        if (gameModeKey == GameModeLogic.ModeCheckoutTraining)
            outMode = GameModeLogic.OutDouble;

        return gameModeKey switch
        {
            GameModeLogic.ModeAroundTheClock => remaining == GameModeLogic.BullScore
                ? DoubleBull // dead centre: the best chance to hit any part of the bull
                : new Target(remaining, 1),
            GameModeLogic.ModeDoubleTraining => new Target(remaining, 2),
            _ => ChooseX01Target(remaining, dartsLeft, outMode),
        };
    }

    /// <summary>
    /// First dart of the shortest checkout route. A route needing more darts than
    /// are left in this turn is still followed, since it leaves a good finish for
    /// the next one. Without any route the bot scores as much as possible.
    /// </summary>
    private static Target ChooseX01Target(int remaining, int dartsLeft, string outMode)
    {
        if (OneDartFinish(remaining, outMode, dartsLeft) is { } finish) return finish;
        if (Setup(remaining, 1, outMode) is { } setup) return setup;

        // The bull is a hard finish, so it is only played for when nothing else can
        // finish this turn (e.g. 101 with two darts: T17 Bull).
        if (dartsLeft == 2 && ScoringDart(remaining - DoubleBull.Value) is { } beforeBull) return beforeBull;

        return Setup(remaining, 2, outMode) ?? new Target(20, 3);
    }

    private static Target? OneDartFinish(int remaining, string outMode, int dartsLeft)
    {
        if (outMode == GameModeLogic.OutStraight)
        {
            if (remaining is >= 1 and <= 20 or 25) return new Target(remaining, 1);
            if (remaining <= 40 && dartsLeft > 1) return null; // two big singles are easier
        }
        if (remaining % 2 == 0 && remaining is >= 2 and <= 40) return new Target(remaining / 2, 2);
        if (remaining == DoubleBull.Value && dartsLeft == 1) return DoubleBull;
        if (outMode != GameModeLogic.OutDouble && remaining % 3 == 0 && remaining is >= 3 and <= 60)
            return new Target(remaining / 3, 3);
        return null;
    }

    /// <summary>First of <paramref name="setupDarts"/> darts that leave a preferred finish, or null.</summary>
    private static Target? Setup(int remaining, int setupDarts, string outMode)
    {
        foreach (int finish in FinishValues(outMode))
        {
            int rest = remaining - finish;
            if (rest < setupDarts) continue;
            if (setupDarts == 1)
            {
                if (ScoringDart(rest) is { } dart) return dart;
                continue;
            }
            for (int value = Math.Min(60, rest - 1); value >= Math.Max(1, rest - 60); value--)
            {
                if (ScoringDart(value) is { } first && ScoringDart(rest - value) != null) return first;
            }
        }
        return null;
    }

    private static IEnumerable<int> FinishValues(string outMode)
    {
        if (outMode == GameModeLogic.OutStraight)
            for (int single = 20; single >= 1; single--) yield return single;
        foreach (int d in DoublePreference) yield return d * 2;
        if (outMode != GameModeLogic.OutDouble)
            for (int treble = 20; treble >= 1; treble--) yield return treble * 3;
    }

    /// <summary>The easiest non-double dart worth exactly <paramref name="value"/>, or null.</summary>
    private static Target? ScoringDart(int value) => value switch
    {
        >= 1 and <= 20 or 25 => new Target(value, 1),
        > 20 and <= 60 when value % 3 == 0 => new Target(value / 3, 3),
        _ => null,
    };
}
