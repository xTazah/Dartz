using Dartz.GameServer.Models;
using FluentAssertions;
using Microsoft.AspNetCore.SignalR.Client;

namespace Dartz.GameServer.Tests.Integration;

public class DartDesignIntegrationTests : IAsyncLifetime
{
    private const string Lobby = "DARTS";
    private const string Picture = "data:image/webp;base64,UklGRg==";

    private GameServerFactory _factory = null!;
    private HubConnection _alice = null!;
    private HubConnection _bob = null!;

    public async Task InitializeAsync()
    {
        _factory = new GameServerFactory();
        _ = _factory.Server;
        _alice = await ConnectAsync(1, "alice");
        await _alice.InvokeAsync("CreateLobby", Lobby, 1, "alice", "501");
        await JoinAsync(_alice, 1, "alice");
        _bob = await ConnectAsync(2, "bob");
        await JoinAsync(_bob, 2, "bob");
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

    [Fact]
    public async Task Everyone_in_the_lobby_receives_a_players_own_design()
    {
        var update = new TaskCompletionSource<ServerLobby>(TaskCreationOptions.RunContinuationsAsynchronously);
        _bob.On<ServerLobby>("LobbyUpdated", l => { if (l.Players[0].DartMaterial != null) update.TrySetResult(l); });

        await _alice.InvokeAsync<ServerLobby>("SetDartDesign", Lobby, "carbon", Picture);

        var lobby = await update.Task.WaitAsync(TimeSpan.FromSeconds(3));
        lobby.Players[0].Should().BeEquivalentTo(new { UserId = 1, DartMaterial = "carbon", FlightPicture = Picture });
        lobby.Players[1].Should().BeEquivalentTo(new { UserId = 2, DartMaterial = (string?)null, FlightPicture = (string?)null });
    }

    [Theory]
    [InlineData("url(evil)", "https://example.com/me.png")]
    [InlineData("Carbon", "data:image/svg+xml;base64,PHN2Zz4=")]
    public async Task Invalid_values_are_dropped(string material, string picture)
    {
        var lobby = await _alice.InvokeAsync<ServerLobby>("SetDartDesign", Lobby, material, picture);

        lobby.Players[0].DartMaterial.Should().BeNull();
        lobby.Players[0].FlightPicture.Should().BeNull();
    }

    [Fact]
    public async Task Oversized_pictures_are_dropped()
    {
        var lobby = await _alice.InvokeAsync<ServerLobby>("SetDartDesign", Lobby, "metal",
            "data:image/png;base64,".PadRight(8_001, 'A'));

        lobby.Players[0].DartMaterial.Should().Be("metal");
        lobby.Players[0].FlightPicture.Should().BeNull();
    }

    [Fact]
    public async Task Local_players_bring_their_design_and_it_is_checked()
    {
        var lobby = await _alice.InvokeAsync<ServerLobby>("AddLocalPlayer", Lobby, GameServerFactory.NoAuthFriendUserId, null);

        lobby.Players[2].DartMaterial.Should().Be("wood");
        lobby.Players[2].FlightPicture.Should().BeNull("only inline pictures are allowed");
    }
}
