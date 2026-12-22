using System.Text.Json;
using Dartz.GameServer.Services;
using FluentAssertions;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;

namespace Dartz.GameServer.Tests.Integration;

public class EmoteIntegrationTests : IAsyncLifetime
{
    private static readonly TimeSpan WaitTimeout = TimeSpan.FromSeconds(3);

    private GameServerFactory _factory = null!;

    public Task InitializeAsync()
    {
        _factory = new GameServerFactory();
        _ = _factory.Server;
        return Task.CompletedTask;
    }

    public async Task DisposeAsync() => await _factory.DisposeAsync();

    private async Task<HubConnection> ConnectAsync(int userId, string username)
    {
        var conn = _factory.CreateHubConnection(userId, username);
        await conn.StartAsync();
        await conn.InvokeAsync("Register", userId, username);
        return conn;
    }

    private static Task JoinAsync(HubConnection conn, string lobbyId, int userId, string username) =>
        conn.InvokeAsync("JoinLobby", lobbyId, userId, username, username[..1], null, "#000");

    /// <summary>Alice seated, plus Carol who joins the running game as a spectator.</summary>
    private async Task<(HubConnection Player, HubConnection Spectator)> SetUpLobbyAsync()
    {
        var player = await ConnectAsync(1, "alice");
        await player.InvokeAsync("CreateLobby", "EMOTE", 1, "alice", "501");
        await JoinAsync(player, "EMOTE", 1, "alice");
        await player.InvokeAsync("StartGame", "EMOTE");

        var spectator = await ConnectAsync(3, "carol");
        await JoinAsync(spectator, "EMOTE", 3, "carol");
        return (player, spectator);
    }

    private static List<JsonElement> Collect(HubConnection conn)
    {
        var received = new List<JsonElement>();
        conn.On<JsonElement>("EmoteReceived", e => { lock (received) received.Add(e); });
        return received;
    }

    private static async Task<List<(int UserId, string EmoteId)>> WaitForCount(List<JsonElement> received, int count)
    {
        var deadline = DateTime.UtcNow + WaitTimeout;
        while (true)
        {
            lock (received)
            {
                if (received.Count >= count)
                    return received
                        .Select(e => (e.GetProperty("userId").GetInt32(), e.GetProperty("emoteId").GetString()!))
                        .ToList();
            }
            if (DateTime.UtcNow > deadline) throw new TimeoutException("Timed out waiting for EmoteReceived");
            await Task.Delay(20);
        }
    }

    [Fact]
    public async Task Player_emote_reaches_everyone_including_spectators()
    {
        var (player, spectator) = await SetUpLobbyAsync();
        var atPlayer = Collect(player);
        var atSpectator = Collect(spectator);

        await player.InvokeAsync("SendEmote", "EMOTE", "oneEighty");

        (await WaitForCount(atPlayer, 1)).Should().Equal((1, "oneEighty"));
        (await WaitForCount(atSpectator, 1)).Should().Equal((1, "oneEighty"));
        atPlayer[0].GetProperty("id").GetString().Should().NotBeNullOrEmpty();
    }

    [Fact]
    public async Task Spectator_can_send_emotes()
    {
        var (player, spectator) = await SetUpLobbyAsync();
        var atPlayer = Collect(player);

        await spectator.InvokeAsync("SendEmote", "EMOTE", "niceDarts");

        (await WaitForCount(atPlayer, 1)).Should().Equal((3, "niceDarts"));
    }

    [Fact]
    public async Task Non_member_is_rejected()
    {
        await SetUpLobbyAsync();
        var outsider = await ConnectAsync(9, "mallory");

        var send = () => outsider.InvokeAsync("SendEmote", "EMOTE", "oops");

        await send.Should().ThrowAsync<HubException>().WithMessage("*not in this lobby*");
    }

    [Fact]
    public async Task Unknown_emote_id_is_rejected()
    {
        var (player, _) = await SetUpLobbyAsync();

        var send = () => player.InvokeAsync("SendEmote", "EMOTE", "<script>");

        await send.Should().ThrowAsync<HubException>().WithMessage("*Unknown emote*");
    }

    [Fact]
    public async Task Emotes_within_the_cooldown_are_dropped_silently()
    {
        var (player, spectator) = await SetUpLobbyAsync();
        var atPlayer = Collect(player);

        await player.InvokeAsync("SendEmote", "EMOTE", "oops");
        await player.InvokeAsync("SendEmote", "EMOTE", "haha");
        // Another user's cooldown is independent; its emote also marks the end of the stream.
        await spectator.InvokeAsync("SendEmote", "EMOTE", "goodGame");

        (await WaitForCount(atPlayer, 2)).Should().Equal((1, "oops"), (3, "goodGame"));
    }

    [Fact]
    public void Limiter_releases_after_the_cooldown_and_stays_bounded()
    {
        var limiter = new EmoteRateLimiter();
        var start = DateTime.UtcNow;

        for (var user = 0; user < EmoteRateLimiter.MaxEntries; user++)
            limiter.TryAcquire(user, start).Should().BeTrue();

        limiter.TryAcquire(0, start).Should().BeFalse("the cooldown is still running");
        limiter.TryAcquire(-1, start).Should().BeFalse("the table is full of active entries");

        var later = start + EmoteRateLimiter.Cooldown;
        limiter.TryAcquire(-1, later).Should().BeTrue("expired entries are pruned");
        limiter.TryAcquire(0, later).Should().BeTrue();
    }
}
