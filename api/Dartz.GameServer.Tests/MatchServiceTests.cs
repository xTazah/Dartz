using Dartz.Business.Interfaces;
using Dartz.Model;
using Dartz.Model.DTO;
using Dartz.Service;
using FluentAssertions;

namespace Dartz.GameServer.Tests;

/// <summary>Reconstruction of legs/turns and the derived stats in the REST API's MatchService.</summary>
public class MatchServiceTests
{
    private sealed class FakeMatchRepository : IMatchRepository
    {
        public Match? Saved;
        public readonly Dictionary<int, PlayerStats> Stats = new();

        public Task<Match> AddMatch(Match match) { Saved = match; return Task.FromResult(match); }
        public Task<PlayerStats?> GetPlayerStats(int playerId) =>
            Task.FromResult(Stats.TryGetValue(playerId, out var s) ? s : null);
        public Task<PlayerStats> UpsertPlayerStats(PlayerStats stats) { Stats[stats.PlayerID] = stats; return Task.FromResult(stats); }
        public Task<List<MatchSummaryRow>> GetMatchSummaries(int playerId, int page, int pageSize, bool ownRowOnly = false) => throw new NotImplementedException();
        public Task<int> GetMatchCountByPlayer(int playerId) => throw new NotImplementedException();
        public Task<MatchDetailDto?> GetMatchDetail(int matchId) => throw new NotImplementedException();
        public Task<PlayerStatsRow?> GetPlayerStatsWithUsername(int playerId) => throw new NotImplementedException();
        public Task<List<OpponentMatchRow>> GetOpponentMatches(int playerId) => throw new NotImplementedException();
        public Task<List<DateTime>> GetMatchDates(int playerId) => throw new NotImplementedException();
        public Task<List<SegmentCountDto>> GetSegmentCounts(int playerId, DateTime? since, string? mode) => throw new NotImplementedException();
    }

    private static MatchSubmissionThrowDto T(int leg, int seq, int s1, int m1, int s2 = 0, int m2 = 1, int s3 = 0, int m3 = 1)
        => new() { LegNumber = leg, Sequence = seq, Score1 = s1, Multiplier1 = m1, Score2 = s2, Multiplier2 = m2, Score3 = s3, Multiplier3 = m3 };

    private static MatchSubmissionDto Submission(string mode, string? outMode, int winner,
        List<MatchSubmissionThrowDto> p1, List<MatchSubmissionThrowDto> p2) => new()
    {
        GameModeKey = mode,
        OutMode = outMode,
        Legs = 2,
        WinnerPlayerId = winner,
        StartedAt = DateTime.UtcNow,
        FinishedAt = DateTime.UtcNow,
        Players =
        {
            new MatchSubmissionPlayerDto { PlayerId = 1, PlayerIndex = 0, Throws = p1 },
            new MatchSubmissionPlayerDto { PlayerId = 2, PlayerIndex = 1, Throws = p2 },
        },
    };

    [Theory]
    [InlineData("501", "double", "double")]
    [InlineData("301", "straight", "straight")]
    [InlineData("701", "master", "master")]
    [InlineData("501", null, null)] // unknown, not "double"
    [InlineData("around-the-clock", "double", null)]
    [InlineData("double-training", "double", null)]
    [InlineData("checkout-training", "straight", "double")]
    public async Task Out_mode_is_saved_for_x01_matches(string mode, string? submitted, string? saved)
    {
        var repo = new FakeMatchRepository();

        await new MatchService(repo).SubmitMatch(
            Submission(mode, submitted, winner: 1, p1: new() { T(1, 1, 1, 2) }, p2: new() { T(1, 2, 1, 1) }));

        repo.Saved!.OutMode.Should().Be(saved);
    }

    [Fact]
    public async Task Rotating_leg_starters_and_busts_are_reconstructed_from_leg_and_sequence()
    {
        // 301 double out. Leg 1: p1 starts and wins. Leg 2: p2 starts and wins.
        var sub = Submission("301", "double", winner: 2,
            p1: new()
            {
                T(1, 1, 20, 3, 20, 3, 20, 3), // 121
                T(1, 3, 20, 3, 17, 3, 10, 1), // 121 -> 0 on a single = BUST
                T(1, 5, 20, 3, 11, 3, 14, 2), // 121 -> 0 on D14 = checkout
                T(2, 7, 20, 1),               // 281
            },
            p2: new()
            {
                T(1, 2, 20, 1),               // 281
                T(1, 4, 20, 1),               // 261
                T(2, 6, 20, 3, 20, 3, 20, 3), // 121
                T(2, 8, 20, 3, 11, 1, 25, 2), // 121 -> bull finish
            });

        var repo = new FakeMatchRepository();
        await new MatchService(repo).SubmitMatch(sub);

        var legs = repo.Saved!.MatchLegs.OrderBy(l => l.LegNumber).ToList();
        legs.Should().HaveCount(2);
        legs[0].WinnerPlayerID.Should().Be(1);
        legs[1].WinnerPlayerID.Should().Be(2);

        var p1Leg1 = legs[0].Turns.Where(t => t.MatchPlayer.PlayerID == 1).OrderBy(t => t.TurnNumber).ToList();
        p1Leg1[1].IsBust.Should().BeTrue();
        p1Leg1[1].TotalPoints.Should().Be(0);
        p1Leg1[1].ScoreAfter.Should().Be(121);
        p1Leg1[2].ScoreAfter.Should().Be(0);

        // Leg 2 is started by p2: p2's first turn starts from 301, not a carried-over score.
        var p2Leg2 = legs[1].Turns.Where(t => t.MatchPlayer.PlayerID == 2).OrderBy(t => t.TurnNumber).ToList();
        p2Leg2[0].ScoreBefore.Should().Be(301);
        p2Leg2[1].ScoreAfter.Should().Be(0);

        var s1 = repo.Stats[1];
        s1.TotalBusts.Should().Be(1);
        s1.TotalCheckouts.Should().Be(1);
        s1.HighestCheckout.Should().Be(121);
        s1.TotalCheckoutAttempts.Should().Be(2, "both turns starting on 121 were checkout chances; 301/181 were not");
        s1.TotalPoints.Should().Be(180 + 121 + 20, "the bust turn scores nothing");
    }

    [Fact]
    public async Task Unfinishable_scores_are_not_counted_as_checkout_attempts()
    {
        // p1 sits on 169 (no three-dart double-out finish) and then on 159.
        var sub = Submission("501", "double", winner: 2,
            p1: new()
            {
                T(1, 1, 20, 3, 20, 3, 19, 3), // 501 -> 324
                T(1, 3, 20, 3, 19, 3, 20, 1), // 324 -> 187
                T(1, 5, 18, 1),               // 187 -> 169
                T(1, 7, 10, 1),               // 169 -> 159
            },
            p2: new()
            {
                T(1, 2, 1, 1),                // 500
                T(1, 4, 20, 3, 20, 3, 20, 3), // 320
                T(1, 6, 20, 3, 20, 3, 20, 3), // 140
                T(1, 8, 20, 3, 20, 3, 10, 2), // 140 -> 0
            });

        var repo = new FakeMatchRepository();
        await new MatchService(repo).SubmitMatch(sub);

        repo.Stats[1].TotalCheckoutAttempts.Should().Be(0,
            "187, 169 and 159 can't be finished in three darts with a double");
        repo.Stats[2].TotalCheckoutAttempts.Should().Be(1);
        repo.Stats[2].TotalCheckouts.Should().Be(1);
    }

    [Fact]
    public async Task Straight_out_submission_is_replayed_with_straight_out_rules()
    {
        var sub = Submission("301", "straight", winner: 1,
            p1: new() { T(1, 1, 20, 3, 20, 3, 20, 3), T(1, 3, 20, 3, 20, 3, 1, 1) },
            p2: new() { T(1, 2, 20, 1) });

        var repo = new FakeMatchRepository();
        await new MatchService(repo).SubmitMatch(sub);

        var leg = repo.Saved!.MatchLegs.Single();
        leg.WinnerPlayerID.Should().Be(1);
        leg.Turns.Should().NotContain(t => t.IsBust);
    }

    [Fact]
    public async Task Legacy_submission_without_ordering_metadata_still_reconstructs()
    {
        var sub = Submission("501", null, winner: 1,
            p1: new() { T(0, 0, 20, 3, 20, 3, 20, 3), T(0, 0, 20, 3, 20, 3, 20, 3), T(0, 0, 20, 3, 19, 3, 12, 2) },
            p2: new() { T(0, 0, 1, 1), T(0, 0, 1, 1) });

        var repo = new FakeMatchRepository();
        await new MatchService(repo).SubmitMatch(sub);

        var leg = repo.Saved!.MatchLegs.Single();
        leg.WinnerPlayerID.Should().Be(1);
        leg.Turns.Should().HaveCount(5);
    }

    [Fact]
    public async Task Checkout_training_reconstruction_uses_server_scores_for_random_setups_and_resets()
    {
        var resetTurn = T(1, 1, 10, 1, 10, 1, 10, 1);
        resetTurn.ScoreBefore = 32;
        resetTurn.ScoreAfter = 32;
        var finishTurn = T(1, 2, 16, 2);
        finishTurn.ScoreBefore = 32;
        finishTurn.ScoreAfter = 0;
        var sub = Submission("checkout-training", "straight", winner: 1,
            p1: new() { resetTurn, finishTurn },
            p2: new());

        var repo = new FakeMatchRepository();
        await new MatchService(repo).SubmitMatch(sub);

        var leg = repo.Saved!.MatchLegs.Single();
        var turns = leg.Turns.OrderBy(turn => turn.TurnNumber).ToArray();
        leg.WinnerPlayerID.Should().Be(1);
        turns[0].ScoreBefore.Should().Be(32);
        turns[0].ScoreAfter.Should().Be(32);
        turns[0].IsBust.Should().BeFalse();
        turns[1].ScoreBefore.Should().Be(32);
        turns[1].ScoreAfter.Should().Be(0);
        repo.Saved.OutMode.Should().Be("double");
    }
}
