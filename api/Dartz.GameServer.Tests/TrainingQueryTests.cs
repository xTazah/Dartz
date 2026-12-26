using Dartz.Business;
using Dartz.Model;
using Dartz.Service;
using FluentAssertions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace Dartz.GameServer.Tests;

public sealed class TrainingQueryTests : IDisposable
{
    private const int Anna = 1, Ben = 2;
    private static readonly DateTime Now = DateTime.UtcNow;

    private readonly SqliteConnection _connection = new("DataSource=:memory:");

    public TrainingQueryTests()
    {
        _connection.Open();
        using var db = NewContext();
        db.Database.EnsureCreated();
        foreach (var name in new[] { "anna", "ben" })
            db.Players.Add(new Player { Username = name, PasswordHash = "x" });
        db.SaveChanges();

        AddMatch(db, Now.AddDays(-1), "501", "double", (Anna, 40), (Ben, 100), (Anna, 8));
        AddMatch(db, Now.AddDays(-400), "501", "double", (Anna, 16));
        AddMatch(db, Now.AddDays(-30), "double-training", null, (Anna, 3));
    }

    public void Dispose() => _connection.Dispose();

    private DataContext NewContext() =>
        new(new DbContextOptionsBuilder<DataContext>().UseSqlite(_connection).Options);

    private static void AddMatch(DataContext db, DateTime finishedAt, string mode, string? outMode,
        params (int Player, int ScoreBefore)[] turns)
    {
        var match = new Match { GameModeKey = mode, OutMode = outMode, Legs = 1, StartedAt = finishedAt, FinishedAt = finishedAt };
        var leg = new Leg { LegNumber = 1 };
        match.MatchLegs.Add(leg);
        var players = turns.Select(t => t.Player).Distinct()
            .ToDictionary(id => id, id => new MatchPlayer { PlayerID = id });
        foreach (var player in players.Values) match.MatchPlayers.Add(player);
        foreach (var (player, scoreBefore) in turns)
        {
            var turn = new Turn { MatchPlayer = players[player], ScoreBefore = scoreBefore, IsBust = scoreBefore == 8 };
            // Stored out of order on purpose.
            foreach (var number in new[] { 3, 1, 2 })
                turn.Darts.Add(new Dart { DartNumber = number, BaseScore = number, Multiplier = 1 });
            leg.Turns.Add(turn);
        }
        db.Matches.Add(match);
        db.SaveChanges();
    }

    [Fact]
    public async Task Loads_only_the_players_own_recent_turns_newest_first_with_darts_in_order()
    {
        var turns = await new TrainingRepository(NewContext()).GetRecentTurns(Anna, Now.AddDays(-365), 3000);

        turns.Select(t => (t.GameModeKey, t.OutMode, t.ScoreBefore, t.IsBust)).Should().Equal(
            ("501", "double", 8, true),
            ("501", "double", 40, false),
            ("double-training", null, 3, false));
        turns.Should().OnlyContain(t => t.Darts.Select(d => d.BaseScore).SequenceEqual(new[] { 1, 2, 3 }));
    }

    [Fact]
    public async Task Limits_the_number_of_turns_not_of_darts()
    {
        var turns = await new TrainingRepository(NewContext()).GetRecentTurns(Anna, Now.AddDays(-365), 2);

        turns.Select(t => t.ScoreBefore).Should().Equal(8, 40);
        turns.Should().OnlyContain(t => t.Darts.Count == 3);
    }

    [Fact]
    public async Task The_service_looks_back_one_year()
    {
        var tips = await new TrainingService(new TrainingRepository(NewContext())).GetTips(Anna);

        tips.DartsAnalysed.Should().Be(9);
    }

    [Fact]
    public void The_query_translates_to_PostgreSQL_and_reads_no_players()
    {
        using var db = new DataContext(new DbContextOptionsBuilder<DataContext>().UseNpgsql("Host=unused").Options);

        var sql = new TrainingRepository(db).RecentTurns(Anna, Now.AddDays(-365), 3000).ToQueryString();

        sql.Should().Contain("LIMIT").And.NotContain("\"Players\"");
    }
}
