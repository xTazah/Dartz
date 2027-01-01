using System.Net;
using System.Net.Http.Json;
using Dartz.GameServer.Hubs;
using Dartz.GameServer.Models;
using Dartz.GameServer.Services;
using FluentAssertions;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.JsonWebTokens;

namespace Dartz.GameServer.Tests.Integration;

/// <summary>Phones that are the camera without being signed in.</summary>
public class CameraPassTests : IAsyncLifetime
{
    private const string Code = "GUEST";
    private GameServerFactory _factory = null!;
    private HubConnection _tablet = null!;

    public async Task InitializeAsync()
    {
        _factory = new GameServerFactory();
        _tablet = _factory.CreateHubConnection(1, "user1");
        await _tablet.StartAsync();
        await _tablet.InvokeAsync("Register", 1, "");
        await _tablet.InvokeAsync("CreateLobby", Code, 1, "", "501");
        await _tablet.InvokeAsync("JoinLobby", Code, 0, "", "", null, "#000000");
    }

    public async Task DisposeAsync() => await _factory.DisposeAsync();

    private ServerLobby Lobby => _factory.Services.GetRequiredService<LobbyManager>().GetLobby(Code)!;

    private async Task<IssuedCameraPass> GetPassAsync(string code = Code)
    {
        var response = await _factory.CreateClient().PostAsJsonAsync("/camera-pass", new { lobbyId = code });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<IssuedCameraPass>())!;
    }

    private async Task<HubConnection> ConnectAsync(IssuedCameraPass pass)
    {
        var phone = _factory.CreateHubConnection(pass.Token);
        await phone.StartAsync();
        return phone;
    }

    private static Task<ServerLobby?> Join(HubConnection phone, string cameraId, string? password = null, string? key = null) =>
        phone.InvokeAsync<ServerLobby?>("JoinAsCamera", Code, cameraId, password, key);

    private static async Task ShouldFail(Func<Task> action, string message) =>
        (await action.Should().ThrowAsync<HubException>()).Which.Message.Should().Contain(message);

    [Fact]
    public async Task Scanned_phone_reports_darts_without_an_account()
    {
        var key = await _tablet.InvokeAsync<string>("GetCameraKey", Code);
        var pass = await GetPassAsync(Code.ToLowerInvariant());
        var phone = await ConnectAsync(pass);
        await Join(phone, pass.CameraId, key: key);

        Lobby.Players.Should().ContainSingle(p => p.CameraId == pass.CameraId);
        Lobby.Spectators.Should().BeEmpty();
        await _tablet.InvokeAsync("StartGame", Code);
        await phone.InvokeAsync("ReportCameraStatus", Code, pass.CameraId, "ready", 0);
        await phone.InvokeAsync("ReportCameraEvent", Code, pass.CameraId,
            new { turn = "t", type = "dart", x = 0, y = 0.6, score = 20, multiplier = 3, confidence = 1 });
        Lobby.Cameras.Single().Events.Should().ContainSingle(e => e.Score == 20);

        await phone.InvokeAsync("LeaveAsCamera", Code, pass.CameraId);
        Lobby.Cameras.Should().BeEmpty();
    }

    [Fact]
    public async Task Camera_goes_offline_and_resumes_with_its_pass()
    {
        await _tablet.InvokeAsync("SetLobbyPassword", Code, "hunter2");
        var pass = await GetPassAsync();
        var phone = await ConnectAsync(pass);
        await ShouldFail(() => Join(phone, pass.CameraId), GameHub.PasswordRequiredMessage);
        await Join(phone, pass.CameraId, password: "hunter2");

        await phone.StopAsync();
        for (int i = 0; Lobby.Cameras.Single().Connected && i < 500; i++) await Task.Delay(10);
        Lobby.Cameras.Single().Connected.Should().BeFalse();

        await Join(await ConnectAsync(pass), pass.CameraId);
        Lobby.Cameras.Single().Connected.Should().BeTrue();

        var other = await GetPassAsync();
        await ShouldFail(async () => await Join(await ConnectAsync(other), other.CameraId), GameHub.PasswordRequiredMessage);
    }

    [Fact]
    public async Task Pass_is_good_for_one_camera_in_one_lobby()
    {
        await _tablet.InvokeAsync("CreateLobby", "OTHER", 1, "", "501");
        var first = await GetPassAsync();
        await Join(await ConnectAsync(first), first.CameraId);

        var second = await GetPassAsync();
        var phone = await ConnectAsync(second);
        await ShouldFail(() => Join(phone, first.CameraId), "may not be a camera");
        await ShouldFail(() => phone.InvokeAsync("JoinAsCamera", "OTHER", second.CameraId, null, null), "may not be a camera");
        await ShouldFail(() => phone.InvokeAsync("LeaveAsCamera", Code, first.CameraId), "Only the lobby owner");
        Lobby.Cameras.Should().ContainSingle();
    }

    [Theory]
    [InlineData("GetBulkOnlineStatus", new int[] { 1 })]
    [InlineData("CheckLobbyExists", Code)]
    [InlineData("GetCameraKey", Code)]
    public async Task Pass_opens_nothing_else(string method, object argument)
    {
        var phone = await ConnectAsync(await GetPassAsync());
        await ShouldFail(() => phone.InvokeAsync<object>(method, argument), "Unauthorized");
        await ShouldFail(() => phone.InvokeAsync("JoinLobby", Code, 1, "", "", null, "#000000"), "Unauthorized");
    }

    [Fact]
    public async Task Pass_is_not_a_login_for_the_rest_api()
    {
        var token = new JsonWebToken((await GetPassAsync()).Token);
        token.Audiences.Should().Equal(CameraPass.Audience);
        token.Claims.Should().NotContain(c => c.Type.EndsWith("nameidentifier") || c.Type == "sub");
    }

    [Fact]
    public async Task No_pass_for_an_unknown_lobby_and_not_too_many()
    {
        var client = _factory.CreateClient();
        Task<HttpResponseMessage> Ask() => client.PostAsJsonAsync("/camera-pass", new { lobbyId = "NOPE" });
        (await Ask()).StatusCode.Should().Be(HttpStatusCode.NotFound);
        var answers = await Task.WhenAll(Enumerable.Range(0, 25).Select(_ => Ask()));
        answers.Should().Contain(a => a.StatusCode == HttpStatusCode.TooManyRequests);
    }
}
