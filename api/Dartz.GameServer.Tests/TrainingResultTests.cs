using Dartz.Business;
using Dartz.Model;
using Dartz.Model.DTO;
using Dartz.Service;
using FluentAssertions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace Dartz.GameServer.Tests;

public sealed class TrainingResultTests : IDisposable
{
    private const int Anna = 1, Ben = 2;
    private static readonly DateTime Now = DateTime.UtcNow;

    private readonly SqliteConnection _connection = new("DataSource=:memory:");

    public TrainingResultTests()
    {
        _connection.Open();
        using var db = NewContext();
        db.Database.EnsureCreated();
        foreach (var name in new[] { "anna", "ben" })
            db.Players.Add(new Player { Username = name, PasswordHash = "x" });
        db.SaveChanges();
    }

    public void Dispose() => _connection.Dispose();

    private DataContext NewContext() =>
        new(new DbContextOptionsBuilder<DataContext>().UseSqlite(_connection).Options);

    private TrainingService NewService() => new(new TrainingRepository(NewContext()));

    private void Add(int player, int daysAgo, int hits)
    {
        using var db = NewContext();
        db.TrainingResults.Add(new TrainingResult
        {
            PlayerID = player, Drill = "double", Target = 16, Hits = hits, Attempts = 30,
            FinishedAt = Now.AddDays(-daysAgo),
        });
        db.SaveChanges();
    }

    private static TrainingResultRequest Request(string? drill, int? target, int? hits, int? attempts, int? points = 0) =>
        new() { Drill = drill, Target = target, Hits = hits, Attempts = attempts, Points = points };

    [Theory]
    [InlineData("double", 1, 0, 30, 0)]
    [InlineData("double", 25, 30, 30, 0)]
    [InlineData("number", 20, 7, 30, 0)]
    [InlineData("scoring", 20, 0, 30, 0)]
    [InlineData("scoring", 20, 10, 30, 200)]
    [InlineData("scoring", 20, 30, 30, 1800)]
    [InlineData("checkout", null, 10, 10, 0)]
    public void Accepts_possible_results(string drill, int? target, int hits, int attempts, int points) =>
        TrainingDrills.Validate(Request(drill, target, hits, attempts, points)).Should().BeNull();

    [Theory]
    [InlineData(null, 16, 1, 30, 0)]
    [InlineData("Double", 16, 1, 30, 0)]
    [InlineData("cricket", 16, 1, 30, 0)]
    [InlineData("double", null, 1, 30, 0)]
    [InlineData("double", 0, 1, 30, 0)]
    [InlineData("double", 21, 1, 30, 0)]
    [InlineData("number", 25, 1, 30, 0)]
    [InlineData("scoring", 19, 1, 30, 20)]
    [InlineData("checkout", 20, 1, 10, 0)]
    [InlineData("double", 16, 1, 29, 0)]
    [InlineData("checkout", null, 1, 30, 0)]
    [InlineData("double", 16, 1, null, 0)]
    [InlineData("double", 16, -1, 30, 0)]
    [InlineData("double", 16, 31, 30, 0)]
    [InlineData("checkout", null, 11, 10, 0)]
    [InlineData("double", 16, null, 30, 0)]
    [InlineData("double", 16, 1, 30, 20)]
    [InlineData("double", 16, 1, 30, null)]
    [InlineData("scoring", 20, 2, 30, 20)]
    [InlineData("scoring", 20, 2, 30, 140)]
    [InlineData("scoring", 20, 2, 30, 50)]
    [InlineData("scoring", 20, 0, 30, 20)]
    [InlineData("scoring", 20, 2, 30, null)]
    public void Rejects_impossible_results(string? drill, int? target, int? hits, int? attempts, int? points) =>
        TrainingDrills.Validate(Request(drill, target, hits, attempts, points)).Should().NotBeNull();

    [Fact]
    public async Task Saves_for_the_given_player_with_the_servers_time()
    {
        var saved = await NewService().SaveResult(Ben, Request("scoring", 20, 12, 30, 360));

        saved.Id.Should().BePositive();
        saved.FinishedAt.Should().BeCloseTo(DateTime.UtcNow, TimeSpan.FromMinutes(1));
        using var db = NewContext();
        db.TrainingResults.Single().Should().BeEquivalentTo(
            new { PlayerID = Ben, Drill = "scoring", Target = 20, Hits = 12, Attempts = 30, Points = 360 });
    }

    [Fact]
    public async Task Returns_only_the_players_own_results_of_the_last_year_newest_first()
    {
        Add(Anna, 30, hits: 2);
        Add(Ben, 1, hits: 9);
        Add(Anna, 400, hits: 3);
        Add(Anna, 1, hits: 1);

        var results = await NewService().GetResults(Anna);

        results.Select(r => r.Hits).Should().Equal(1, 2);
    }

    [Fact]
    public async Task Returns_at_most_500_results_keeping_the_newest()
    {
        using (var db = NewContext())
        {
            db.TrainingResults.AddRange(Enumerable.Range(0, 501).Select(i => new TrainingResult
            {
                PlayerID = Anna, Drill = "checkout", Attempts = 10, FinishedAt = Now.AddMinutes(-i),
            }));
            db.SaveChanges();
        }

        var results = await NewService().GetResults(Anna);

        results.Should().HaveCount(500).And.BeInDescendingOrder(r => r.FinishedAt);
        results[0].FinishedAt.Should().BeCloseTo(Now, TimeSpan.FromSeconds(1));
    }

    [Fact]
    public void Deleting_a_player_deletes_their_results()
    {
        Add(Anna, 1, hits: 1);
        using var db = NewContext();

        db.Players.Remove(db.Players.Find(Anna)!);
        db.SaveChanges();

        db.TrainingResults.Should().BeEmpty();
    }
}
