using Dartz.Model;
using Dartz.Model.DTO;
using Dartz.Service;
using FluentAssertions;

namespace Dartz.GameServer.Tests;

public class CoachAnalysisTests
{
    private static readonly (int, int) Miss = (0, 1), NotThrown = (0, 0);

    private static (int, int) S(int n) => (n, 1);
    private static (int, int) D(int n) => (n, 2);
    private static (int, int) T(int n) => (n, 3);

    private static CoachTurnRow Turn(string mode, int scoreBefore, string? outMode, bool bust, (int, int)[] darts) => new()
    {
        GameModeKey = mode,
        OutMode = outMode,
        ScoreBefore = scoreBefore,
        IsBust = bust,
        Darts = darts.Select(d => new CoachDartRow { BaseScore = d.Item1, Multiplier = d.Item2 }).ToList(),
    };

    private static CoachTurnRow X01(int score, params (int, int)[] darts) => Turn("501", score, "double", false, darts);
    private static CoachTurnRow Bust(int score, params (int, int)[] darts) => Turn("501", score, "double", true, darts);
    private static CoachTurnRow Training(int target, params (int, int)[] darts) => Turn("double-training", target, null, false, darts);
    private static CoachTurnRow Clock(int target, params (int, int)[] darts) => Turn("around-the-clock", target, null, false, darts);

    /// <summary>One-dart turns at D<paramref name="n"/> in a double-out match.</summary>
    private static IEnumerable<CoachTurnRow> Doubles(int n, int hits, int attempts, string mode = "501", string? outMode = "double") =>
        Enumerable.Range(0, attempts).Select(i => Turn(mode, 2 * n, outMode, false, new[] { i < hits ? D(n) : Miss }));

    private static IEnumerable<CoachTurnRow> Numbers(int n, int hits, int attempts) =>
        Enumerable.Range(0, attempts).Select(i => Clock(n, i < hits ? S(n) : Miss));

    /// <summary>One-dart turns from 501 at the given numbers.</summary>
    private static IEnumerable<CoachTurnRow> Scoring(int twenties, int fives, int ones, int elsewhere = 0) =>
        new[] { (S(20), twenties), (S(5), fives), (S(1), ones), (S(18), elsewhere) }
            .SelectMany(d => Enumerable.Range(0, d.Item2).Select(_ => X01(501, d.Item1)));

    private static IEnumerable<CoachTurnRow> Busting(int score, int busts, int turns) =>
        Enumerable.Range(0, turns).Select(i => i < busts ? Bust(score, T(20), NotThrown, NotThrown) : X01(score, Miss));

    private static CoachTipsDto Analyse(params IEnumerable<CoachTurnRow>[] turns) =>
        CoachAnalysis.Analyse(turns.SelectMany(t => t).ToList());

    private static CoachTipsDto Analyse(params CoachTurnRow[] turns) => CoachAnalysis.Analyse(turns);

    [Fact]
    public void No_data_gives_nothing()
    {
        Analyse(Array.Empty<CoachTurnRow>()).Should().BeEquivalentTo(new CoachTipsDto());
    }

    [Fact]
    public void A_double_clearly_below_the_others_is_weak()
    {
        // At 20 attempts the upper bound is 0.28 for 3 hits and 0.34 for 4; the others hit 30%.
        Analyse(Doubles(16, 3, 20), Doubles(10, 30, 100)).Weaknesses.Should().ContainSingle()
            .Which.Should().BeEquivalentTo(new CoachTipDto { Kind = "weakDouble", N = 16, Hits = 3, Attempts = 20, OthersRate = 0.3 });
        Analyse(Doubles(16, 4, 20), Doubles(10, 30, 100)).Weaknesses.Should().BeEmpty();
    }

    [Theory]
    [InlineData(19, 100)]
    [InlineData(20, 19)]
    public void A_double_needs_20_attempts_at_it_and_at_the_others(int attempts, int others)
    {
        var tips = Analyse(Doubles(16, 0, attempts), Doubles(10, others / 2, others));

        tips.Weaknesses.Should().BeEmpty();
        tips.Strength.Should().BeNull();
    }

    [Fact]
    public void A_double_clearly_above_the_others_is_a_strength()
    {
        // At 20 attempts the lower bound is 0.23 for 7 hits and 0.19 for 6; the others hit 20%.
        Analyse(Doubles(20, 7, 20), Doubles(10, 20, 100)).Strength.Should()
            .BeEquivalentTo(new CoachTipDto { Kind = "strongDouble", N = 20, Hits = 7, Attempts = 20, OthersRate = 0.2 });
        Analyse(Doubles(20, 6, 20), Doubles(10, 20, 100)).Strength.Should().BeNull();
    }

    [Fact]
    public void A_number_clearly_below_the_others_is_weak()
    {
        Analyse(Numbers(7, 3, 20), Numbers(8, 30, 100)).Weaknesses.Should().ContainSingle()
            .Which.Should().BeEquivalentTo(new CoachTipDto { Kind = "weakNumber", N = 7, Hits = 3, Attempts = 20, OthersRate = 0.3 });
        Analyse(Numbers(7, 4, 20), Numbers(8, 30, 100)).Weaknesses.Should().BeEmpty();
        Analyse(Numbers(7, 0, 19), Numbers(8, 30, 100)).Weaknesses.Should().BeEmpty();
        Analyse(Numbers(7, 0, 20), Numbers(8, 10, 19)).Weaknesses.Should().BeEmpty();
    }

    [Theory]
    [InlineData(null)]
    [InlineData("straight")]
    [InlineData("master")]
    public void Doubles_only_count_in_double_out_matches(string? outMode)
    {
        var tips = Analyse(Doubles(16, 0, 40, outMode: outMode), Doubles(10, 30, 100, outMode: outMode));

        tips.Weaknesses.Should().BeEmpty();
        tips.Strength.Should().BeNull();
        tips.Progress.Should().BeNull();
        tips.DartsAnalysed.Should().Be(140);
    }

    [Theory]
    [InlineData("301")]
    [InlineData("701")]
    public void Every_x01_key_counts(string mode)
    {
        Analyse(Doubles(16, 2, 5, mode)).Progress!.Attempts.Should().Be(5);
    }

    [Fact]
    public void Unknown_game_modes_are_ignored()
    {
        Analyse(Turn("cricket", 32, "double", false, new[] { D(16) })).DartsAnalysed.Should().Be(0);
    }

    [Fact]
    public void Remaining_score_is_followed_dart_by_dart_and_50_is_not_a_double()
    {
        // 50 is skipped, a single 10 leaves 40 = D20, missing it leaves D20 again.
        var tips = Analyse(X01(50, S(10), Miss, Miss));

        tips.Progress.Should().BeEquivalentTo(new CoachProgressDto { Double = 20, Attempts = 2, OtherAttempts = 0, Needed = 20 });
        tips.DartsAnalysed.Should().Be(3);
    }

    [Theory]
    [InlineData(41)]
    [InlineData(39)]
    [InlineData(42)]
    public void Odd_scores_and_scores_above_40_are_not_attempts(int score)
    {
        Analyse(X01(score, Miss)).Progress.Should().BeNull();
    }

    [Fact]
    public void Nothing_counts_after_the_finish_or_the_busting_dart()
    {
        Analyse(X01(32, D(16), Miss, Miss)).DartsAnalysed.Should().Be(1);
        Analyse(Bust(32, T(20), Miss, Miss)).DartsAnalysed.Should().Be(1);
        // Leaving 1 is a bust with double out, but not with straight out.
        Analyse(Bust(32, S(31), Miss, Miss)).DartsAnalysed.Should().Be(1);
        Analyse(Turn("501", 32, "straight", false, new[] { S(31), Miss, Miss })).DartsAnalysed.Should().Be(3);
        // Finishing on a single is a bust too.
        Analyse(Bust(16, S(16), Miss, Miss)).DartsAnalysed.Should().Be(1);
        Analyse(X01(32, D(16), Miss, Miss)).Progress!.Attempts.Should().Be(1);
    }

    [Theory]
    [InlineData("501", 32)]
    [InlineData("double-training", 5)]
    [InlineData("around-the-clock", 5)]
    public void Darts_that_were_never_thrown_end_the_turn(string mode, int scoreBefore)
    {
        Analyse(Turn(mode, scoreBefore, "double", false, new[] { Miss, NotThrown, Miss })).DartsAnalysed.Should().Be(1);
    }

    [Fact]
    public void Double_training_moves_the_target_on_within_a_turn_and_stops_after_D20()
    {
        // D5 hit, D6 missed, D6 hit.
        Analyse(Training(5, D(5), S(6), D(6))).Progress.Should()
            .BeEquivalentTo(new CoachProgressDto { Double = 6, Attempts = 2, OtherAttempts = 1, Needed = 20 });
        Analyse(Training(20, D(20), Miss, Miss)).DartsAnalysed.Should().Be(1);
    }

    [Fact]
    public void Around_the_clock_moves_the_target_on_and_leaves_the_bull_out()
    {
        // 20 and 19 hit with any multiplier in one turn each; bull darts are not numbers.
        var turns = Enumerable.Range(0, 20).Select(_ => Clock(19, T(19), Miss, D(20)))
            .Append(Clock(20, S(20), Miss, D(25)));
        var numbers = Numbers(1, 0, 20);

        // 20 was tried 41 times and hit 21 times, 19 hit 20 of 20, 1 not at all.
        var tips = Analyse(turns, numbers);

        tips.Weaknesses.Should().ContainSingle().Which.Should().BeEquivalentTo(
            new CoachTipDto { Kind = "weakNumber", N = 1, Hits = 0, Attempts = 20, OthersRate = 41.0 / 61 });
        tips.DartsAnalysed.Should().Be(83);
        Analyse(Clock(25, S(25), Miss, Miss)).DartsAnalysed.Should().Be(1);
    }

    [Theory]
    [InlineData(15, 5, "left")]
    [InlineData(5, 15, "right")]
    [InlineData(120, 80, "left")] // ratio exactly 1.5
    public void Drift_reports_the_side_and_both_counts(int fives, int ones, string side)
    {
        Analyse(Scoring(30, fives, ones)).Weaknesses.Should().ContainSingle()
            .Which.Should().BeEquivalentTo(new CoachTipDto { Kind = "drift", Side = side, Fives = fives, Ones = ones });
    }

    [Theory]
    [InlineData(15, 4)]   // 19 darts
    [InlineData(14, 6)]   // z = 1.79
    [InlineData(30, 20)]  // z = 1.41
    [InlineData(119, 80)] // ratio 1.49
    public void Drift_needs_enough_darts_and_a_clear_difference(int fives, int ones)
    {
        Analyse(Scoring(30, fives, ones)).Weaknesses.Should().BeEmpty();
    }

    [Fact]
    public void Drift_needs_half_of_the_scoring_darts_around_the_20()
    {
        Analyse(Scoring(10, 15, 5, elsewhere: 30)).Weaknesses.Should().ContainSingle();
        Analyse(Scoring(10, 15, 5, elsewhere: 31)).Weaknesses.Should().BeEmpty();
    }

    [Fact]
    public void Drift_only_counts_darts_thrown_above_170()
    {
        IEnumerable<CoachTurnRow> From(int score) => Enumerable.Range(0, 20).Select(_ => X01(score, S(5)));

        Analyse(From(171)).Weaknesses.Should().ContainSingle();
        Analyse(From(170)).Weaknesses.Should().BeEmpty();
        // Only the first dart is above 170.
        Analyse(From(171).Take(19).Append(X01(171, S(18), S(5), S(5)))).Weaknesses.Should().BeEmpty();
    }

    [Theory]
    [InlineData(3, 5)]
    [InlineData(4, 10)]
    public void A_score_that_often_busts_is_reported(int busts, int turns)
    {
        Analyse(Busting(32, busts, turns)).Weaknesses.Should().ContainSingle()
            .Which.Should().BeEquivalentTo(new CoachTipDto { Kind = "bustScore", Score = 32, Busts = busts, Turns = turns });
    }

    [Theory]
    [InlineData(3, 4)] // too few turns
    [InlineData(2, 5)] // too few busts
    [InlineData(3, 8)] // 37.5%
    public void A_bust_score_needs_turns_busts_and_rate(int busts, int turns)
    {
        Analyse(Busting(32, busts, turns)).Weaknesses.Should().BeEmpty();
    }

    [Fact]
    public void Weaknesses_are_limited_to_three_ordered_by_gap_then_drift_then_busts()
    {
        var doubles = Doubles(16, 2, 30).Concat(Doubles(8, 0, 30)).Concat(Doubles(10, 100, 200));
        var numbers = Numbers(7, 0, 30).Concat(Numbers(8, 100, 100));
        var drift = Scoring(30, 20, 2);
        var busts = Busting(33, 3, 5).Concat(Busting(35, 5, 5));

        var all = Analyse(doubles, numbers, drift, busts);
        all.Weaknesses.Select(w => (w.Kind, w.N)).Should().Equal(("weakNumber", 7), ("weakDouble", 8), ("weakDouble", 16));

        var oneDouble = Analyse(Doubles(8, 0, 30).Concat(Doubles(10, 100, 200)), drift, busts);
        oneDouble.Weaknesses.Select(w => w.Kind).Should().Equal("weakDouble", "drift", "bustScore");
        oneDouble.Weaknesses[2].Score.Should().Be(35); // only the worst bust score
    }

    [Fact]
    public void Only_the_best_strength_is_reported_and_tips_replace_progress()
    {
        var tips = Analyse(Doubles(20, 15, 30), Doubles(18, 20, 30), Doubles(10, 10, 200));

        tips.Strength!.N.Should().Be(18);
        tips.Progress.Should().BeNull();
    }

    [Fact]
    public void Progress_names_the_double_closest_to_20_attempts()
    {
        Analyse(Doubles(16, 4, 12), Doubles(8, 1, 3)).Progress.Should()
            .BeEquivalentTo(new CoachProgressDto { Double = 16, Attempts = 12, OtherAttempts = 3, Needed = 20 });
        Analyse(Doubles(16, 6, 22), Doubles(8, 1, 12)).Progress!.Double.Should().Be(16);
    }
}
