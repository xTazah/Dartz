using Dartz.GameServer.Models;
using Dartz.GameServer.Services;
using FluentAssertions;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;

namespace Dartz.GameServer.Tests.Integration;

public class ReorderPlayersTests : IAsyncLifetime
{
    private const string Lobby = "ORDER";

    private GameServerFactory _factory = null!;
    private HubConnection _owner = null!;
    private HubConnection _guest = null!;

    public async Task InitializeAsync()
    {
        _factory = new GameServerFactory();
        _ = _factory.Server;

        _owner = await ConnectAsync(1, "alice");
        await _owner.InvokeAsync("CreateLobby", Lobby, 1, "alice", "501");
        await JoinAsync(_owner, 1, "alice");
        _guest = await ConnectAsync(2, "bob");
        await JoinAsync(_guest, 2, "bob");
    }

    public async Task DisposeAsync() => await _factory.DisposeAsync();

    private async Task<HubConnection> ConnectAsync(int userId, string username)
    {
        var conn = _factory.CreateHubConnection(userId, username);
        await conn.StartAsync();
        return conn;
    }

    private static Task<ServerLobby?> JoinAsync(HubConnection conn, int userId, string username) =>
        conn.InvokeAsync<ServerLobby?>("JoinLobby", Lobby, userId, username, "x", null, "#000000");

    private ServerLobby ServerSide => _factory.Services.GetRequiredService<LobbyManager>().GetLobby(Lobby)!;

    private int[] Order => ServerSide.Players.Select(p => p.UserId).ToArray();

    [Fact]
    public async Task Owner_reorders_and_members_receive_the_new_order()
    {
        var update = new TaskCompletionSource<ServerLobby>(TaskCreationOptions.RunContinuationsAsynchronously);
        _guest.On<ServerLobby>("LobbyUpdated", l => { if (l.Players[0].UserId == 2) update.TrySetResult(l); });

        await _owner.InvokeAsync("ReorderPlayers", Lobby, new[] { 2, 1 });

        var lobby = await update.Task.WaitAsync(TimeSpan.FromSeconds(3));
        lobby.Players.Select(p => p.UserId).Should().Equal(2, 1);
        Order.Should().Equal(2, 1);
    }

    [Fact]
    public async Task Negative_user_ids_can_be_reordered()
    {
        ServerSide.Players.Add(new ServerPlayer { UserId = -1, Username = "bot" });

        await _owner.InvokeAsync("ReorderPlayers", Lobby, new[] { -1, 2, 1 });

        Order.Should().Equal(-1, 2, 1);
    }

    [Fact]
    public async Task Non_owner_is_rejected()
    {
        var act = () => _guest.InvokeAsync("ReorderPlayers", Lobby, new[] { 2, 1 });

        await act.Should().ThrowAsync<HubException>().WithMessage("*owner*");
        Order.Should().Equal(1, 2);
    }

    [Theory]
    [InlineData(new int[0])]
    [InlineData(new[] { 1 })]
    [InlineData(new[] { 1, 1 })]
    [InlineData(new[] { 1, 3 })]
    [InlineData(new[] { 2, 1, 3 })]
    public async Task Anything_but_a_permutation_is_rejected(int[] userIds)
    {
        var act = () => _owner.InvokeAsync("ReorderPlayers", Lobby, userIds);

        await act.Should().ThrowAsync<HubException>().WithMessage("*player list*");
        Order.Should().Equal(1, 2);
    }

    [Fact]
    public async Task Running_game_is_rejected()
    {
        await _owner.InvokeAsync("StartGame", Lobby);

        var act = () => _owner.InvokeAsync("ReorderPlayers", Lobby, new[] { 2, 1 });

        await act.Should().ThrowAsync<HubException>().WithMessage("*before the game starts*");
        Order.Should().Equal(1, 2);
    }
}
