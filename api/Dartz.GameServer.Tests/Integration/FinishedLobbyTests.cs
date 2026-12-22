using Dartz.GameServer.Models;
using Dartz.GameServer.Services;
using FluentAssertions;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;

namespace Dartz.GameServer.Tests.Integration;

/// <summary>What happens to a lobby when people leave after the match is over.</summary>
public class FinishedLobbyTests : IClassFixture<GameServerFactory>
{
    private readonly GameServerFactory _factory;
    private static int _nextCode;

    public FinishedLobbyTests(GameServerFactory factory) => _factory = factory;

    private static Task<ServerLobby?> JoinAsync(HubConnection conn, string code, int userId) =>
        conn.InvokeAsync<ServerLobby?>("JoinLobby", code, userId, "x", "x", null, "#000000");

    private async Task<HubConnection> ConnectAsync(string code, int userId)
    {
        var conn = _factory.CreateHubConnection(userId, $"user{userId}");
        await conn.StartAsync();
        await conn.InvokeAsync("Register", userId, $"user{userId}");
        if (userId == 1)
            await conn.InvokeAsync("CreateLobby", code, 1, "user1", "301");
        await JoinAsync(conn, code, userId);
        return conn;
    }

    /// <summary>User 1 wins a 301 straight-out leg; the others only miss.</summary>
    private static async Task WinAsync(string code, HubConnection owner, HubConnection? guest = null)
    {
        await owner.InvokeAsync("ChangeOutMode", code, "straight");
        await owner.InvokeAsync("StartGame", code);
        await owner.InvokeAsync("SubmitThrow", code, 1, Throw(20, 3, 20, 3, 20, 3));
        if (guest != null) await guest.InvokeAsync("SubmitThrow", code, 2, Throw(0, 1, 0, 1, 0, 1));
        await owner.InvokeAsync("SubmitThrow", code, 1, Throw(20, 3, 20, 3, 1, 1));
    }

    private static ServerThrow Throw(int s1, int m1, int s2, int m2, int s3, int m3) => new()
    {
        Score1 = s1, Multiplier1 = m1, Score2 = s2, Multiplier2 = m2, Score3 = s3, Multiplier3 = m3,
    };

    private static string NewCode() => $"DONE{Interlocked.Increment(ref _nextCode)}";
    private ServerLobby Lobby(string code) => _factory.Services.GetRequiredService<LobbyManager>().GetLobby(code)!;

    [Fact]
    public async Task Rejoining_after_everyone_left_a_finished_match_opens_a_waiting_lobby_with_its_bots()
    {
        var code = NewCode();
        await using var owner = await ConnectAsync(code, 1);
        await WinAsync(code, owner);
        var bot = new ServerPlayer { UserId = -1, Username = "Bot", BotDifficulty = "easy", Legs = 1, Score = 12 };
        lock (Lobby(code).SyncRoot) Lobby(code).Players.Add(bot);
        Lobby(code).GameStatus.Should().Be(GameStatus.Finished);

        await owner.InvokeAsync("DisconnectFromLobby", code, 1);
        var rejoined = await JoinAsync(owner, code, 1);

        rejoined!.GameStatus.Should().Be(GameStatus.Waiting);
        rejoined.WinnerUserId.Should().BeNull();
        rejoined.OutMode.Should().Be("straight");
        rejoined.Players.Select(p => p.UserId).Should().Equal(-1, 1);
        rejoined.Players.Should().OnlyContain(p => p.Legs == 0 && p.Throws.Count == 0);
        rejoined.Spectators.Should().BeEmpty();
    }

    [Fact]
    public async Task The_result_stays_while_somebody_is_still_looking_at_it()
    {
        var code = NewCode();
        await using var owner = await ConnectAsync(code, 1);
        await using var guest = await ConnectAsync(code, 2);
        await WinAsync(code, owner, guest);

        await owner.InvokeAsync("DisconnectFromLobby", code, 1);
        var rejoined = await JoinAsync(owner, code, 1);

        rejoined!.GameStatus.Should().Be(GameStatus.Finished);
        rejoined.WinnerUserId.Should().Be(1);
    }

    [Fact]
    public async Task A_returning_host_does_not_have_to_wait_for_players_who_left()
    {
        var code = NewCode();
        await using var owner = await ConnectAsync(code, 1);
        await using var guest = await ConnectAsync(code, 2);
        await WinAsync(code, owner, guest);

        await guest.InvokeAsync("DisconnectFromLobby", code, 2);
        await owner.InvokeAsync("DisconnectFromLobby", code, 1);
        var rejoined = await JoinAsync(owner, code, 1);

        rejoined!.GameStatus.Should().Be(GameStatus.Waiting);
        rejoined.Players.Select(p => p.UserId).Should().Equal(1);
        await owner.InvokeAsync("StartGame", code);
        Lobby(code).GameStatus.Should().Be(GameStatus.Running);
    }

    [Fact]
    public async Task A_lost_connection_keeps_the_result()
    {
        var code = NewCode();
        await using (var owner = await ConnectAsync(code, 1))
            await WinAsync(code, owner);
        for (int i = 0; i < 100 && Lobby(code).Players[0].Connected; i++) await Task.Delay(20);

        Lobby(code).Players[0].Connected.Should().BeFalse();
        Lobby(code).GameStatus.Should().Be(GameStatus.Finished);
    }

    [Fact]
    public async Task Leaving_a_running_game_keeps_the_seat()
    {
        var code = NewCode();
        await using var owner = await ConnectAsync(code, 1);
        await owner.InvokeAsync("StartGame", code);

        await owner.InvokeAsync("DisconnectFromLobby", code, 1);

        Lobby(code).GameStatus.Should().Be(GameStatus.Running);
        Lobby(code).Players.Should().ContainSingle(p => p.UserId == 1);
    }
}
