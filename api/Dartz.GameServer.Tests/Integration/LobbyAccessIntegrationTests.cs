using System.Text.Json;
using Dartz.GameServer.Hubs;
using Dartz.GameServer.Models;
using Dartz.GameServer.Services;
using FluentAssertions;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;

namespace Dartz.GameServer.Tests.Integration;

public class LobbyAccessIntegrationTests : IAsyncLifetime
{
    private const string Password = "hunter2";
    private GameServerFactory _factory = null!;

    public Task InitializeAsync()
    {
        _factory = new GameServerFactory();
        _ = _factory.Server;
        return Task.CompletedTask;
    }

    public async Task DisposeAsync() => await _factory.DisposeAsync();

    private async Task<HubConnection> ConnectAsync(int userId)
    {
        var conn = _factory.CreateHubConnection(userId, $"user{userId}");
        await conn.StartAsync();
        await conn.InvokeAsync("Register", userId, "");
        return conn;
    }

    private static Task<ServerLobby?> Join(HubConnection conn) =>
        conn.InvokeAsync<ServerLobby?>("JoinLobby", "LOCK", 0, "", "", null, "#000000");

    private static Task<ServerLobby?> Join(HubConnection conn, string password) =>
        conn.InvokeAsync<ServerLobby?>("JoinLobbyWithPassword", "LOCK", null, "#000000", password);

    private static async Task ShouldFail(Func<Task> action, string message) =>
        (await action.Should().ThrowAsync<HubException>()).Which.Message.Should().Contain(message);

    private async Task<HubConnection> OwnerWithLockedLobby()
    {
        var owner = await ConnectAsync(1);
        await owner.InvokeAsync("CreateLobby", "LOCK", 1, "", "501");
        await Join(owner);
        await owner.InvokeAsync("SetLobbyPassword", "LOCK", Password);
        return owner;
    }

    [Fact]
    public async Task Stranger_needs_the_password_and_joins_with_it()
    {
        await OwnerWithLockedLobby();
        var bob = await ConnectAsync(2);

        await ShouldFail(() => Join(bob), GameHub.PasswordRequiredMessage);
        await ShouldFail(() => Join(bob, "nope"), GameHub.IncorrectPasswordMessage);
        (await Join(bob, Password))!.Players.Should().Contain(p => p.UserId == 2);
    }

    [Fact]
    public async Task Spectators_need_the_password_too()
    {
        var owner = await OwnerWithLockedLobby();
        await owner.InvokeAsync("StartGame", "LOCK");
        var bob = await ConnectAsync(2);

        await ShouldFail(() => Join(bob), GameHub.PasswordRequiredMessage);
        (await Join(bob, Password))!.Spectators.Should().ContainSingle(s => s.UserId == 2);
    }

    [Fact]
    public async Task Owner_and_members_reconnect_without_password()
    {
        var owner = await OwnerWithLockedLobby();
        var bob = await ConnectAsync(2);
        await Join(bob, Password);

        await bob.StopAsync();
        (await Join(await ConnectAsync(2))).Should().NotBeNull();

        await owner.InvokeAsync("LeaveLobby", "LOCK", 1);
        (await Join(owner)).Should().NotBeNull("the owner never needs the password");
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)] // the client clears an accepted invite before joining
    public async Task Invited_user_joins_without_password(bool clearFirst)
    {
        var owner = await OwnerWithLockedLobby();
        var bob = await ConnectAsync(2);
        await owner.InvokeAsync("InviteToLobby", "LOCK", 2, 1, "", null, "");

        if (clearFirst)
        {
            var invites = (InviteManager)_factory.Services.GetService(typeof(InviteManager))!;
            await bob.InvokeAsync("ClearLobbyInvite", 2, invites.GetLobbyInvites(2).Single().Key);
            invites.GetLobbyInvites(2).Should().BeEmpty();
        }

        (await Join(bob)).Should().NotBeNull();
        await ShouldFail(async () => await Join(await ConnectAsync(3)), GameHub.PasswordRequiredMessage);
    }

    [Fact]
    public async Task Wrong_guesses_are_throttled_across_reconnects()
    {
        await OwnerWithLockedLobby();
        var bob = await ConnectAsync(2);
        for (int i = 0; i < PasswordThrottle.MaxAttempts; i++)
            await ShouldFail(() => Join(bob, "nope"), GameHub.IncorrectPasswordMessage);

        await bob.StopAsync();
        bob = await ConnectAsync(2);
        await ShouldFail(() => Join(bob, Password), "Too many attempts");
        (await Join(await ConnectAsync(3), Password)).Should().NotBeNull();
    }

    [Fact]
    public async Task Only_the_owner_sets_a_valid_password_while_waiting()
    {
        var owner = await OwnerWithLockedLobby();
        var bob = await ConnectAsync(2);
        await ShouldFail(() => bob.InvokeAsync("SetLobbyPassword", "LOCK", null), "owner");
        await ShouldFail(() => owner.InvokeAsync("SetLobbyPassword", "LOCK", new string('x', 65)), "characters");
        await ShouldFail(() => owner.InvokeAsync("SetLobbyPassword", "LOCK", ""), "characters");

        await owner.InvokeAsync("SetLobbyPassword", "LOCK", null);
        (await Join(bob)).Should().NotBeNull("the password was removed");

        await owner.InvokeAsync("StartGame", "LOCK");
        await ShouldFail(() => owner.InvokeAsync("SetLobbyPassword", "LOCK", "abc"), "before the game starts");
    }

    [Fact]
    public async Task Navigating_away_keeps_the_seat_and_leaving_gives_it_up()
    {
        var owner = await OwnerWithLockedLobby();
        var bob = await ConnectAsync(2);
        await Join(bob, Password);
        (await bob.InvokeAsync<ActiveLobbySummary?>("GetActiveLobby")).Should().BeNull("the game has not started");
        await owner.InvokeAsync("StartGame", "LOCK");

        await bob.InvokeAsync("DisconnectFromLobby", "LOCK", 2);
        var active = await bob.InvokeAsync<JsonElement>("GetActiveLobby");
        active.GetProperty("id").GetString().Should().Be("LOCK");
        active.GetProperty("gameModeKey").GetString().Should().Be("501");
        active.GetProperty("playerNames").GetArrayLength().Should().Be(2);
        (await Join(bob))!.Players.Should().Contain(p => p.UserId == 2 && p.Connected);

        await bob.InvokeAsync("LeaveLobby", "LOCK", 2);
        (await bob.InvokeAsync<ActiveLobbySummary?>("GetActiveLobby")).Should().BeNull();
    }
}
