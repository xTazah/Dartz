using Dartz.GameServer.Bots;
using Dartz.GameServer.Models;
using FluentAssertions;
using Xunit.Abstractions;

namespace Dartz.GameServer.Tests;

public class BotBrainTests
{
    private readonly ITestOutputHelper _output;
    public BotBrainTests(ITestOutputHelper output) => _output = output;

    private static ServerLobby Lobby(string mode, string outMode, int legs, string difficulty)
    {
        var lobby = new ServerLobby { Id = "SIM", GameModeKey = mode, OutMode = outMode, TargetLegs = legs };
        lobby.Players.Add(BotRoster.Create(lobby, difficulty));
        GameModeLogic.Initialize(lobby);
        return lobby;
    }

    /// <summary>Plays a whole match through the real game logic and returns every turn.</summary>
    private static List<ServerThrow> Play(string mode, string outMode, int legs, string difficulty, Random random)
    {
        var lobby = Lobby(mode, outMode, legs, difficulty);
        var bot = lobby.Players[0];
        while (lobby.GameStatus == GameStatus.Running)
        {
            bot.Throws.Count.Should().BeLessThan(legs * 2000, "a bot must finish eventually");
            var darts = new List<DartPosition>();
            BotBrain.TurnState state;
            while (!(state = BotBrain.Evaluate(mode, outMode, bot.Score, darts)).Over)
            {
                var target = BotBrain.ChooseTarget(mode, outMode, state.Remaining, 3 - darts.Count);
                darts.Add(BotBrain.Throw(target, BotDifficulty.Scatter(difficulty), random));
            }
            var turn = BotBrain.ToThrow(darts);
            turn.IsValid().Should().BeTrue();
            var (result, _) = GameModeLogic.ProcessTurn(lobby, turn);
            if (darts.Count < 3)
                result.Should().NotBe(TurnResult.Valid, "a bot only stops early on a bust or a finished leg");
        }
        return bot.Throws;
    }

    // Averages as the app shows them: points per turn, checkout phase and busts included.
    [Theory]
    [InlineData(BotDifficulty.Easy, 25, 35)]
    [InlineData(BotDifficulty.Medium, 45, 55)]
    [InlineData(BotDifficulty.Hard, 65, 75)]
    [InlineData(BotDifficulty.Pro, 90, 105)]
    public void Three_dart_average_matches_the_difficulty(string difficulty, double min, double max)
    {
        const int legs = 3000;
        var turns = Play(GameModeLogic.Mode501, GameModeLogic.OutDouble, legs, difficulty, new Random(42));
        double average = turns.Average(t => t.TotalScore);
        _output.WriteLine($"{difficulty}: average {average:F1}, {3.0 * turns.Count / legs:F1} darts per leg, " +
            $"{turns.Count(t => t.TotalScore == 180) / (double)legs:F2} 180s per leg, " +
            $"{100.0 * turns.Count(t => t.IsBust) / turns.Count:F0}% busts");
        average.Should().BeInRange(min, max);
    }

    [Theory]
    [InlineData(GameModeLogic.Mode301, GameModeLogic.OutStraight)]
    [InlineData(GameModeLogic.Mode301, GameModeLogic.OutMaster)]
    [InlineData(GameModeLogic.Mode701, GameModeLogic.OutDouble)]
    [InlineData(GameModeLogic.ModeAroundTheClock, GameModeLogic.OutDouble)]
    [InlineData(GameModeLogic.ModeDoubleTraining, GameModeLogic.OutDouble)]
    public void Every_mode_is_finished_and_better_bots_need_fewer_turns(string mode, string outMode)
    {
        var turns = BotDifficulty.All
            .Select(d => Play(mode, outMode, 200, d, new Random(7)).Count / 200.0).ToList();
        _output.WriteLine($"{mode}/{outMode}: {string.Join(", ", turns.Select(t => t.ToString("F1")))} turns per leg");
        turns.Should().BeInDescendingOrder();
    }

    [Theory]
    [InlineData("double", 40, 3, 20, 2)]
    [InlineData("double", 32, 1, 16, 2)]
    [InlineData("double", 57, 1, 17, 1)]   // no finish left: leave D20
    [InlineData("double", 50, 1, 25, 2)]   // last dart: go for the bull
    [InlineData("double", 50, 2, 10, 1)]   // otherwise D20 via S10
    [InlineData("double", 101, 2, 17, 3)]  // T17 Bull
    [InlineData("double", 100, 2, 20, 3)]
    [InlineData("double", 170, 3, 20, 3)]
    [InlineData("double", 501, 3, 20, 3)]
    [InlineData("double", 3, 3, 1, 1)]
    [InlineData("straight", 17, 1, 17, 1)]
    [InlineData("straight", 1, 1, 1, 1)]
    [InlineData("straight", 40, 1, 20, 2)]
    [InlineData("straight", 40, 2, 20, 1)]
    [InlineData("straight", 25, 1, 25, 1)]
    [InlineData("master", 57, 1, 19, 3)]
    [InlineData("master", 40, 1, 20, 2)]
    public void X01_targets_follow_the_out_mode(string outMode, int remaining, int dartsLeft, int score, int multiplier) =>
        BotBrain.ChooseTarget(GameModeLogic.Mode501, outMode, remaining, dartsLeft)
            .Should().Be(new BotBrain.Target(score, multiplier));

    [Fact]
    public void A_perfect_x01_dart_never_busts()
    {
        foreach (var outMode in GameModeLogic.OutModes)
            for (int remaining = outMode == GameModeLogic.OutStraight ? 1 : 2; remaining <= 701; remaining++)
                for (int dartsLeft = 1; dartsLeft <= 3; dartsLeft++)
                {
                    var target = BotBrain.ChooseTarget(GameModeLogic.Mode701, outMode, remaining, dartsLeft);
                    int after = remaining - target.Value;
                    bool ok = after == 0
                        ? GameModeLogic.IsLegalFinish(target.Score, target.Multiplier, outMode)
                        : after >= (outMode == GameModeLogic.OutStraight ? 1 : 2);
                    ok.Should().BeTrue($"{outMode} {remaining} with {dartsLeft} darts aimed at {target}");
                }
    }

    [Fact]
    public void Sequence_modes_aim_at_the_current_target()
    {
        BotBrain.ChooseTarget(GameModeLogic.ModeAroundTheClock, "double", 7, 3).Should().Be(new BotBrain.Target(7, 1));
        BotBrain.ChooseTarget(GameModeLogic.ModeAroundTheClock, "double", 25, 3).Score.Should().Be(25);
        BotBrain.ChooseTarget(GameModeLogic.ModeDoubleTraining, "double", 7, 3).Should().Be(new BotBrain.Target(7, 2));
    }

    [Fact]
    public void Aim_points_lie_in_their_own_bed()
    {
        foreach (int score in Enumerable.Range(1, 20).Append(25))
            for (int multiplier = 1; multiplier <= (score == 25 ? 2 : 3); multiplier++)
            {
                var (x, y) = BotBoard.AimPoint(score, multiplier);
                BotBoard.Locate(x, y).Should().Be((score, multiplier));
            }
    }

    // Reference values computed with the frontend's formulas (angle, radius * 2 * 1.10 + offset).
    [Fact]
    public void Board_matches_the_frontend_coordinate_system()
    {
        var (x20, y20) = BotBoard.AimPoint(20, 3);
        var (wx, wy) = BotBoard.ToWorld(x20, y20);
        wx.Should().BeApproximately(-0.01, 1e-9);           // 20 is straight up
        wy.Should().BeApproximately(0.3825 * 2.2 + 0.08, 1e-9);

        var (x6, y6) = BotBoard.AimPoint(6, 2);             // 6 is on the right
        (wx, wy) = BotBoard.ToWorld(x6, y6);
        wx.Should().BeApproximately(0.62 * 2.2 - 0.01, 1e-9);
        wy.Should().BeApproximately(0.08, 1e-9);
    }

    [Fact]
    public void Drawn_position_shows_the_bed_that_was_scored()
    {
        var random = new Random(1);
        for (int i = 0; i < 5000; i++)
        {
            var dart = BotBrain.Throw(new BotBrain.Target(1 + i % 20, 1 + i % 3), 0.2, random);
            var (x, y) = BotBoard.FromWorld(dart.X, dart.Y);
            BotBoard.Locate(x, y).Should().Be((dart.Score!.Value, dart.Multiplier!.Value));
        }
    }
}
