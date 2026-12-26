using System.Data;
using System.Data.Common;
using Dartz.Business;
using Dartz.Model;
using Dartz.Model.DTO;
using Dartz.Service;
using FluentAssertions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace Dartz.GameServer.Tests;

/// <summary>
/// The REST API's queries aggregate in SQL. These tests run them on SQLite and
/// compare with the same numbers computed from fully loaded entities.
/// </summary>
public sealed class MatchQueryTests : IDisposable
{
    private const int Anna = 1, Ben = 2, Cleo = 3, Newcomer = 4;

    private readonly SqliteConnection _connection = new("DataSource=:memory:");
    private readonly DataContext _db;
    private readonly MatchService _service;

    public MatchQueryTests()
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
        foreach (var name in new[] { "anna", "ben", "cleo", "newcomer" })
            _db.Players.Add(new Player { Username = name, PasswordHash = "x", ProfilePicture = "data:image/png;base64,AAAA" });
        _db.SaveChanges();

        var day = new DateTime(2026, 3, 1, 23, 30, 0, DateTimeKind.Utc);
        AddMatch(day, winner: Anna, (Anna, new[] { 100, 60, 41 }), (Ben, new[] { 26, 0, 45 })); // Ben busts once
        AddMatch(day.AddHours(1), winner: Ben, (Ben, new[] { 180 }), (Anna, new[] { 0 }));      // only a bust
        AddMatch(day.AddHours(2), winner: null, (Anna, new[] { 7, 7, 6 }), (Cleo, new[] { 1 })); // unfinished
        AddMatch(day.AddDays(3), winner: Cleo, (Cleo, Array.Empty<int>()), (Anna, Array.Empty<int>())); // no turns
        AddMatch(day.AddDays(4), winner: Anna, (Cleo, new[] { 20 }), (Ben, new[] { 5 }), (Anna, new[] { 60, 60, 61 }));
        AddMatch(day.AddDays(5), winner: Ben, (Ben, new[] { 60 }), (Cleo, new[] { 30 }));       // without Anna
        _db.SaveChanges();
    }

    private void AddMatch(DateTime finishedAt, int? winner, params (int Player, int[] Points)[] players)
    {
        var match = new Match { GameModeKey = "501", Sets = 0, Legs = 1, WinnerPlayerID = winner, StartedAt = finishedAt, FinishedAt = finishedAt };
        var leg = new Leg { LegNumber = 1, WinnerPlayerID = winner };
        match.MatchLegs.Add(leg);
        for (int i = 0; i < players.Length; i++)
        {
            var mp = new MatchPlayer { PlayerID = players[i].Player, PlayerIndex = players.Length - 1 - i, FinalLegs = i };
            match.MatchPlayers.Add(mp);
            for (int n = 0; n < players[i].Points.Length; n++)
            {
                int points = players[i].Points[n];
                var turn = new Turn { MatchPlayer = mp, TurnNumber = n + 1, ScoreBefore = 501, ScoreAfter = 501 - points, TotalPoints = points, IsBust = points == 0 };
                for (int d = 3; d >= 1; d--)
                    turn.Darts.Add(new Dart { DartNumber = d, BaseScore = d, Multiplier = 1 });
                leg.Turns.Add(turn);
            }
        }
        _db.Matches.Add(match);
    }

    /// <summary>The player's matches as complete entity graphs, newest first.</summary>
    private List<Match> LoadedMatches(int playerId) => NewContext().Matches
        .Include(m => m.WinnerPlayer)
        .Include(m => m.MatchPlayers).ThenInclude(mp => mp.Player)
        .Include(m => m.MatchPlayers).ThenInclude(mp => mp.Turns)
        .ToList()
        .Where(m => m.MatchPlayers.Any(mp => mp.PlayerID == playerId))
        .OrderByDescending(m => m.FinishedAt)
        .ToList();

    private static double Average(MatchPlayer mp) =>
        mp.Turns.Count > 0 ? Math.Round((double)mp.Turns.Sum(t => t.TotalPoints) / mp.Turns.Count, 2) : 0;

    [Theory]
    [InlineData(Anna)]
    [InlineData(Ben)]
    [InlineData(Newcomer)]
    public async Task History_equals_the_numbers_from_the_loaded_matches(int playerId)
    {
        var expected = LoadedMatches(playerId).Select(m => new MatchHistoryDto
        {
            MatchId = m.ID,
            GameModeKey = m.GameModeKey,
            FinishedAt = m.FinishedAt,
            WinnerUsername = m.WinnerPlayer?.Username ?? "Unknown",
            WinnerPlayerId = m.WinnerPlayerID ?? 0,
            Sets = m.Sets,
            Legs = m.Legs,
            Players = m.MatchPlayers.OrderBy(mp => mp.ID).Select(mp => new MatchHistoryPlayerDto
            {
                PlayerId = mp.PlayerID,
                Username = mp.Player.Username,
                Initial = mp.Player.Initial,
                FinalSets = mp.FinalSets,
                FinalLegs = mp.FinalLegs,
                Average = Average(mp),
            }).ToList(),
        }).ToList();

        (await _service.GetMatchHistory(playerId, 1, 100)).Should().BeEquivalentTo(expected, o => o.WithStrictOrdering());
        (await _service.GetMatchHistory(playerId, 2, 2)).Should()
            .BeEquivalentTo(expected.Skip(2).Take(2), o => o.WithStrictOrdering());
    }

    [Theory]
    [InlineData(Anna)]
    [InlineData(Cleo)]
    [InlineData(Newcomer)]
    public async Task Trends_and_activity_equal_the_numbers_from_the_loaded_matches(int playerId)
    {
        var matches = LoadedMatches(playerId);

        (await _service.GetMatchTrends(playerId)).Should().BeEquivalentTo(
            matches.OrderBy(m => m.FinishedAt).Select(m => new MatchTrendPointDto
            {
                MatchId = m.ID,
                Date = m.FinishedAt,
                Average = Average(m.MatchPlayers.Single(mp => mp.PlayerID == playerId)),
                Won = m.WinnerPlayerID == playerId,
            }), o => o.WithStrictOrdering());

        (await _service.GetActivityData(playerId)).Should().BeEquivalentTo(
            matches.GroupBy(m => m.FinishedAt.Date).OrderBy(g => g.Key)
                .Select(g => new ActivityDayDto { Date = g.Key.ToString("yyyy-MM-dd"), Count = g.Count() }),
            o => o.WithStrictOrdering());
    }

    [Fact]
    public async Task Opponents_count_a_match_without_winner_as_a_loss()
    {
        var opponents = await _service.GetOpponentStats(Anna);

        opponents.Select(o => (o.OpponentPlayerId, o.OpponentInitial, o.MatchesPlayed, o.Wins, o.Losses, o.WinRate))
            .Should().Equal(
                (Ben, "B", 3, 2, 1, 66.7),
                (Cleo, "C", 3, 1, 2, 33.3));
        opponents.Should().OnlyContain(o => o.LastPlayedAt == LoadedMatches(Anna)[0].FinishedAt);
        (await _service.GetOpponentStats(Newcomer)).Should().BeEmpty();
    }

    [Fact]
    public async Task Detail_returns_every_leg_turn_and_dart_in_order()
    {
        var match = LoadedMatches(Anna).Last();
        var detail = (await _service.GetMatchDetail(match.ID))!;

        detail.WinnerUsername.Should().Be("anna");
        detail.Players.Select(p => p.Username).Should().Equal("ben", "anna"); // by PlayerIndex
        var turns = detail.MatchLegs.Single().Turns;
        turns.Select(t => t.TurnNumber).Should().Equal(1, 1, 2, 2, 3, 3);
        turns.Where(t => t.PlayerId == Ben).Select(t => (t.Username, t.TotalPoints, t.IsBust))
            .Should().Equal(("ben", 26, false), ("ben", 0, true), ("ben", 45, false));
        turns.Should().OnlyContain(t => t.Darts.Select(d => d.DartNumber).SequenceEqual(new[] { 1, 2, 3 }));

        var unfinished = LoadedMatches(Anna).Single(m => m.WinnerPlayerID == null);
        var unfinishedDetail = (await _service.GetMatchDetail(unfinished.ID))!;
        unfinishedDetail.WinnerPlayerId.Should().Be(0);
        unfinishedDetail.WinnerUsername.Should().Be("Unknown");
        (await _service.GetMatchDetail(999)).Should().BeNull();
    }

    [Fact]
    public async Task Friends_are_listed_checked_and_removed_in_both_directions()
    {
        var repo = new FriendsRepository(NewContext());
        repo.AddFriend(Anna, Ben);
        repo.AddFriend(Anna, Cleo);

        var service = new FriendsService(new FriendsRepository(NewContext()));
        (await service.GetFriends(Anna)).Select(f => (f.Id, f.Initial, f.Username)).Should().Equal((Ben, "B", "ben"), (Cleo, "C", "cleo"));
        (await service.CheckFriendship(Ben, Anna)).Should().BeTrue();
        (await service.CheckFriendship(Ben, Cleo)).Should().BeFalse();
        (await service.CheckFriendship(999, Anna)).Should().BeTrue("an unknown player has always been reported as a friend");

        service.DeleteFriend(Ben, Anna);
        (await service.GetFriends(Anna)).Select(f => f.Id).Should().Equal(Cleo);
        (await service.GetFriends(Ben)).Should().BeEmpty();
    }

    [Fact]
    public async Task Session_user_falls_back_to_default_settings()
    {
        _db.PlayerSettings.Add(new PlayerSettings { PlayerID = Ben, AllowNoAuth = true, DartColor = null });
        _db.PlayerSettings.Add(new PlayerSettings { PlayerID = Cleo, DartColor = "#112233" });
        _db.SaveChanges();
        var repo = new PlayerRepository(NewContext());

        (await repo.GetSessionUser(Anna))!.Should().BeEquivalentTo(new { Id = Anna, Username = "anna", Initial = "A", DartColor = "#C0C0C0", AllowNoAuth = false });
        (await repo.GetSessionUser(Ben))!.Should().BeEquivalentTo(new { DartColor = "#C0C0C0", AllowNoAuth = true });
        (await repo.GetSessionUser(Cleo))!.DartColor.Should().Be("#112233");
        (await repo.GetSessionUser(999)).Should().BeNull();
    }

    [Fact]
    public async Task Queries_translate_to_PostgreSQL_and_never_read_unneeded_profile_pictures()
    {
        var log = new FakeDatabase();
        DataContext Postgres() => new(new DbContextOptionsBuilder<DataContext>()
            .UseNpgsql("Host=unused").AddInterceptors(log, new FakeConnection()).Options);

        var matches = new MatchRepository(Postgres());
        await matches.GetMatchSummaries(1, 1, 10);
        await matches.GetMatchSummaries(1, 1, 100, ownRowOnly: true);
        await matches.GetMatchDetail(1);
        await matches.GetPlayerStatsWithUsername(1);
        await matches.GetOpponentMatches(1);
        await matches.GetMatchDates(1);
        await matches.GetSegmentCounts(1, DateTime.UtcNow, "x01");
        await new FriendsRepository(Postgres()).IsFriend(1, 2);
        log.Sql.Should().HaveCount(8).And.OnlyContain(sql => !sql.Contains("ProfilePicture"));

        var players = new PlayerRepository(Postgres());
        await players.GetSessionUser(1);
        await players.GetPublicPlayer(1);
        await players.GetPublicPlayer("anna");
        await players.GetPublicPlayers();
        await players.GetPlayerSettingsAsync(1);
        await new FriendsRepository(Postgres()).GetFriends(1);
        log.Sql.Should().HaveCount(14).And.OnlyContain(sql => !sql.Contains("PasswordHash"));
    }

    /// <summary>Records each query and answers it with no rows.</summary>
    private sealed class FakeDatabase : DbCommandInterceptor
    {
        public readonly List<string> Sql = new();

        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command,
            CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            Sql.Add(command.CommandText);
            return ValueTask.FromResult(InterceptionResult<DbDataReader>.SuppressWithResult(new DataTable().CreateDataReader()));
        }
    }

    private sealed class FakeConnection : DbConnectionInterceptor
    {
        public override ValueTask<InterceptionResult> ConnectionOpeningAsync(DbConnection connection,
            ConnectionEventData eventData, InterceptionResult result, CancellationToken cancellationToken = default) =>
            ValueTask.FromResult(InterceptionResult.Suppress());
    }
}
