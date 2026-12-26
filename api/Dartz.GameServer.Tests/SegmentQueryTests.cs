using Dartz.Business;
using Dartz.Model;
using Dartz.Service;
using FluentAssertions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace Dartz.GameServer.Tests;

/// <summary>The dart counts behind the board heatmap, run on SQLite.</summary>
public sealed class SegmentQueryTests : IDisposable
{
    private const int Anna = 1, Ben = 2, Newcomer = 3;

    private readonly SqliteConnection _connection = new("DataSource=:memory:");
    private readonly DataContext _db;
    private readonly MatchService _service;

    public SegmentQueryTests()
    {
        _connection.Open();
        _db = NewContext();
        _db.Database.EnsureCreated();
        Seed();
        _service = new MatchService(new MatchRepository(NewContext()));
    }

    public void Dispose() => _connection.Dispose();

    private DataContext NewContext() =>
        new(new DbContextOptionsBuilder<DataContext>().UseSqlite(_connection).Options);

    private void Seed()
    {
        foreach (var name in new[] { "anna", "ben", "newcomer" })
            _db.Players.Add(new Player { Username = name, PasswordHash = "x" });
        _db.SaveChanges();

        // T20 twice, a miss, D16, and a checkout followed by two darts never thrown.
        AddTurn("501", daysAgo: 1, Anna, bust: false, (20, 3), (20, 3), (0, 1));
        AddTurn("301", daysAgo: 40, Anna, bust: false, (16, 2), (0, 0), (0, 0));
        // A bust: the S5 was thrown, the zeros after it are padding.
        AddTurn("701", daysAgo: 100, Anna, bust: true, (5, 1), (0, 1), (0, 1));
        AddTurn("around-the-clock", daysAgo: 2, Anna, bust: false, (1, 1), (25, 1), (25, 2));
        AddTurn("double-training", daysAgo: 3, Anna, bust: false, (1, 2), (0, 1), (0, 1));
        AddTurn("501", daysAgo: 1, Ben, bust: false, (19, 3), (19, 3), (19, 3));
        _db.SaveChanges();
    }

    private void AddTurn(string mode, int daysAgo, int playerId, bool bust, params (int Score, int Multiplier)[] darts)
    {
        var finishedAt = DateTime.UtcNow.AddDays(-daysAgo);
        var match = new Match { GameModeKey = mode, Legs = 1, StartedAt = finishedAt, FinishedAt = finishedAt };
        var leg = new Leg { LegNumber = 1 };
        var player = new MatchPlayer { PlayerID = playerId };
        var turn = new Turn { MatchPlayer = player, TurnNumber = 1, IsBust = bust };
        for (int i = 0; i < darts.Length; i++)
            turn.Darts.Add(new Dart { DartNumber = i + 1, BaseScore = darts[i].Score, Multiplier = darts[i].Multiplier });
        leg.Turns.Add(turn);
        match.MatchPlayers.Add(player);
        match.MatchLegs.Add(leg);
        _db.Matches.Add(match);
    }

    private async Task<IEnumerable<(int, int, int)>> Counts(int playerId, int? days = null, string? mode = null) =>
        (await _service.GetSegmentCounts(playerId, days, mode)).Select(s => (s.BaseScore, s.Multiplier, s.Count));

    [Fact]
    public async Task Counts_thrown_darts_per_segment_without_unthrown_darts_and_bust_padding()
    {
        (await Counts(Anna)).Should().Equal(
            (0, 1, 3), (1, 1, 1), (1, 2, 1), (5, 1, 1), (16, 2, 1), (20, 3, 2), (25, 1, 1), (25, 2, 1));
        (await Counts(Ben)).Should().Equal((19, 3, 3));
    }

    [Fact]
    public async Task Filters_by_period_and_mode()
    {
        (await Counts(Anna, days: 30, mode: "x01")).Should().Equal((0, 1, 1), (20, 3, 2));
        (await Counts(Anna, days: 90, mode: "x01")).Should().Equal((0, 1, 1), (16, 2, 1), (20, 3, 2));
        (await Counts(Anna, mode: "x01")).Should().Equal((0, 1, 1), (5, 1, 1), (16, 2, 1), (20, 3, 2));
        (await Counts(Anna, mode: "301")).Should().Equal((16, 2, 1));
        (await Counts(Anna, mode: "around-the-clock")).Should().Equal((1, 1, 1), (25, 1, 1), (25, 2, 1));
        (await Counts(Anna, mode: "double-training")).Should().Equal((0, 1, 2), (1, 2, 1));
        (await Counts(Anna, days: int.MaxValue)).Should().HaveCount(8);
    }

    [Fact]
    public async Task A_player_without_matches_has_no_segments()
    {
        (await Counts(Newcomer)).Should().BeEmpty();
    }

    [Theory]
    [InlineData("x01", true)]
    [InlineData("501", true)]
    [InlineData("double-training", true)]
    [InlineData("cricket", false)]
    [InlineData("X01", false)]
    public void Only_known_modes_are_accepted(string mode, bool valid) =>
        MatchService.IsSegmentMode(mode).Should().Be(valid);
}
