using System.Collections.Concurrent;
using System.Text.Json;
using Dartz.GameServer.Hubs;
using Dartz.GameServer.Models;
using Dartz.GameServer.Services;
using FluentAssertions;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;

namespace Dartz.GameServer.Tests.Integration;

/// <summary>
/// The usual cast: user 1 owns the lobby and plays on a tablet, a phone is the
/// camera, user 3 plays from somewhere else.
/// </summary>
public class CameraIntegrationTests : IAsyncLifetime
{
    private const string Code = "CAMS";
    private const string Cam = "camera-1";
    private const int Friend = GameServerFactory.NoAuthFriendUserId;
    private const string Picture = "data:image/jpeg;base64,AAAA";
    private static readonly TimeSpan WaitTimeout = TimeSpan.FromSeconds(5);

    private GameServerFactory _factory = null!;

    public Task InitializeAsync()
    {
        _factory = new GameServerFactory();
        _ = _factory.Server;
        return Task.CompletedTask;
    }

    public async Task DisposeAsync() => await _factory.DisposeAsync();

    // ---------- helpers ----------

    /// <summary>The server's own state; a hub call has been carried out once its invocation returns.</summary>
    private ServerLobby Lobby => _factory.Services.GetRequiredService<LobbyManager>().GetLobby(Code)!;
    private LobbyCamera Camera => Lobby.Cameras.Single(c => c.Id == Cam);
    private ServerPlayer Seat(int userId) => Lobby.Players.Single(p => p.UserId == userId);

    private async Task<HubConnection> ConnectAsync(int userId)
    {
        var conn = _factory.CreateHubConnection(userId, $"user{userId}");
        await conn.StartAsync();
        await conn.InvokeAsync("Register", userId, "");
        return conn;
    }

    private static Task<ServerLobby?> Join(HubConnection conn) =>
        conn.InvokeAsync<ServerLobby?>("JoinLobby", Code, 0, "", "", null, "#000000");

    private static Task<ServerLobby?> JoinAsCamera(HubConnection conn, string id = Cam, string? password = null,
        string? key = null) =>
        conn.InvokeAsync<ServerLobby?>("JoinAsCamera", Code, id, password, key);

    private async Task<HubConnection> ConnectPlayerAsync(int userId)
    {
        var conn = await ConnectAsync(userId);
        if (userId == 1) await conn.InvokeAsync("CreateLobby", Code, 1, "", "501");
        await Join(conn);
        return conn;
    }

    private async Task<HubConnection> ConnectCameraAsync(int userId)
    {
        var conn = await ConnectAsync(userId);
        (await JoinAsCamera(conn)).Should().NotBeNull();
        return conn;
    }

    private static Task<bool> UseCamera(HubConnection conn, string? id = Cam) =>
        conn.InvokeAsync<bool>("UseCamera", Code, id);

    private static Task Answer(HubConnection camera, int userId, bool allow = true) =>
        camera.InvokeAsync("AnswerCameraRequest", Code, Cam, userId, allow);

    private static object Dart(string turn = "t1", int score = 20, int multiplier = 3, double x = 0.1) => new
    {
        turn, type = "dart", x, y = 0.6, score, multiplier, confidence = 0.8,
        alternatives = new[] { new { score = 1, multiplier = 3 } },
    };

    private static Task Report(HubConnection camera, object e) =>
        camera.InvokeAsync("ReportCameraEvent", Code, Cam, e);

    private static Task Submit(HubConnection conn, int userId) =>
        conn.InvokeAsync("SubmitThrow", Code, userId, new ServerThrow
        {
            Score1 = 20, Multiplier1 = 1, Multiplier2 = 1, Multiplier3 = 1,
        });

    private static Task<T> WaitFor<T>(HubConnection conn, string method, Func<T, bool>? match = null)
    {
        var tcs = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        conn.On<T>(method, msg => { if (match == null || match(msg)) tcs.TrySetResult(msg); });
        return tcs.Task.WaitAsync(WaitTimeout);
    }

    private static async Task ShouldFail(Func<Task> action, string message) =>
        (await action.Should().ThrowAsync<HubException>()).Which.Message.Should().Contain(message);

    private static async Task WaitUntil(Func<bool> condition)
    {
        var deadline = DateTime.UtcNow + WaitTimeout;
        while (!condition())
        {
            if (DateTime.UtcNow > deadline) throw new TimeoutException("The expected state was not reached");
            await Task.Delay(10);
        }
    }

    // ---------- joining ----------

    [Fact]
    public async Task Camera_on_the_account_of_a_player_leaves_the_seat_alone_and_reports_to_it()
    {
        var tablet = await ConnectPlayerAsync(1);
        var phone = await ConnectCameraAsync(1);

        Lobby.Players.Should().ContainSingle();
        Lobby.Spectators.Should().BeEmpty();
        Seat(1).ConnectionId.Should().Be(tablet.ConnectionId);
        Seat(1).CameraId.Should().Be(Cam);

        await tablet.InvokeAsync("StartGame", Code);
        var seen = WaitFor<LobbyCamera>(tablet, "CameraUpdated", c => c.Events.Count == 2);
        await Report(phone, Dart());
        await Report(phone, new { turn = "t1", type = "cleared" });

        var camera = await seen;
        camera.Id.Should().Be(Cam);
        camera.Events.Select(e => (e.Seq, e.Type, e.Turn)).Should()
            .Equal((1, "dart", "t1"), (2, "cleared", "t1"));
        camera.Events[0].Should().BeEquivalentTo(new { X = 0.1, Y = 0.6, Score = 20, Multiplier = 3, Confidence = 0.8 });
        camera.Events[0].Alternatives.Should().ContainSingle(a => a.Score == 1 && a.Multiplier == 3);
    }

    [Fact]
    public async Task Camera_on_the_account_of_a_local_player_reads_for_everybody_on_that_device()
    {
        var tablet = await ConnectPlayerAsync(1);
        await tablet.InvokeAsync("AddLocalPlayer", Code, Friend, null);
        var phone = await ConnectCameraAsync(Friend);

        Seat(Friend).ControlledByUserId.Should().Be(1, "the camera does not take over the seat of its account");
        Seat(1).CameraId.Should().Be(Cam);

        await tablet.InvokeAsync("StartGame", Code);
        await Report(phone, Dart("t1"));
        Camera.Events.Should().ContainSingle();
        await Submit(tablet, 1);
        await Report(phone, Dart("t2"));
        Camera.Events.Should().ContainSingle(e => e.Turn == "t2" && e.Seq == 2);
    }

    [Fact]
    public async Task Camera_of_an_outsider_has_to_be_chosen()
    {
        var tablet = await ConnectPlayerAsync(1);
        var phone = await ConnectCameraAsync(2);
        await tablet.InvokeAsync("StartGame", Code);

        Seat(1).CameraId.Should().BeNull();
        await Report(phone, Dart());
        Camera.Events.Should().BeEmpty();

        await ShouldFail(() => UseCamera(tablet, "no-such-camera"), "no longer");
        var asked = WaitFor<LobbyCamera>(phone, "CameraUpdated", c => c.Requests.Count > 0);
        (await UseCamera(tablet)).Should().BeFalse("the camera has to allow it");
        (await UseCamera(tablet)).Should().BeFalse();
        (await asked).Requests.Should().Equal(1);
        Camera.Requests.Should().Equal(new[] { 1 }, "asking twice is one request");
        await Report(phone, Dart());
        Camera.Events.Should().BeEmpty();

        await Answer(phone, 1);
        Camera.Requests.Should().BeEmpty();
        await Report(phone, Dart());
        Camera.Events.Should().ContainSingle();

        (await UseCamera(tablet, null)).Should().BeTrue();
        Seat(1).CameraId.Should().BeNull();
        (await UseCamera(tablet)).Should().BeTrue("it was allowed before");
        Seat(1).CameraId.Should().Be(Cam);
    }

    [Fact]
    public async Task Nobody_changes_the_camera_of_somebody_elses_seat()
    {
        var tablet = await ConnectPlayerAsync(1);
        await tablet.InvokeAsync("AddLocalPlayer", Code, Friend, null);
        var online = await ConnectPlayerAsync(3);
        var phone = await ConnectCameraAsync(2);

        await UseCamera(online);
        await Answer(phone, 3);
        Seat(3).CameraId.Should().Be(Cam);
        Seat(1).CameraId.Should().BeNull();

        // Neither the account of a local player nor somebody without a seat has one to change.
        foreach (var userId in new[] { Friend, 2 })
        {
            var conn = await ConnectAsync(userId);
            await ShouldFail(() => UseCamera(conn), "must be a player");
            await ShouldFail(() => conn.InvokeAsync("GetCameraKey", Code), "must be a player");
        }
    }

    [Fact]
    public async Task Player_finds_their_camera_when_joining_after_it()
    {
        await ConnectPlayerAsync(1);
        await ConnectCameraAsync(3);

        await ConnectPlayerAsync(3);

        Seat(3).CameraId.Should().Be(Cam);
        Seat(1).CameraId.Should().BeNull();
    }

    [Fact]
    public async Task Device_that_joined_as_a_player_gives_the_seat_up()
    {
        var tablet = await ConnectPlayerAsync(1);

        // Their only device: they never wanted to play.
        var guest = await ConnectPlayerAsync(2);
        await JoinAsCamera(guest, "camera-of-2");
        Lobby.Players.Should().NotContain(p => p.UserId == 2);

        // The phone took the seat from the tablet; the seat waits for the tablet.
        var phone = await ConnectAsync(1);
        await Join(phone);
        await JoinAsCamera(phone);
        Seat(1).Connected.Should().BeFalse();
        Seat(1).CameraId.Should().Be(Cam);
        await Join(tablet);
        Seat(1).ConnectionId.Should().Be(tablet.ConnectionId);

        // The page of the player is left after the camera has started.
        await phone.InvokeAsync("DisconnectFromLobby", Code, 1);
        var update = WaitFor<ServerLobby>(phone, "LobbyUpdated", l => l.OutMode == "straight");
        await tablet.InvokeAsync("ChangeOutMode", Code, "straight");
        await update;
    }

    [Fact]
    public async Task Spectator_becomes_a_camera()
    {
        var tablet = await ConnectPlayerAsync(1);
        await tablet.InvokeAsync("StartGame", Code);
        var phone = await ConnectPlayerAsync(2);
        Lobby.Spectators.Should().ContainSingle();

        await JoinAsCamera(phone);

        Lobby.Spectators.Should().BeEmpty();
        Lobby.Cameras.Should().ContainSingle(c => c.UserId == 2 && c.Username == "user2" && c.Connected);
    }

    [Fact]
    public async Task Password_is_needed_once()
    {
        var tablet = await ConnectPlayerAsync(1);
        await tablet.InvokeAsync("SetLobbyPassword", Code, "hunter2");
        var phone = await ConnectAsync(2);

        await ShouldFail(() => JoinAsCamera(phone), GameHub.PasswordRequiredMessage);
        await ShouldFail(() => JoinAsCamera(phone, password: "nope"), GameHub.IncorrectPasswordMessage);
        (await JoinAsCamera(phone, password: "hunter2"))!.Cameras.Should().ContainSingle();

        await phone.StopAsync();
        (await JoinAsCamera(await ConnectAsync(2))).Should().NotBeNull("it already has a camera here");
    }

    [Fact]
    public async Task Camera_ids_are_checked_and_belong_to_one_user()
    {
        await ConnectPlayerAsync(1);
        var phone = await ConnectCameraAsync(2);
        var stranger = await ConnectAsync(3);

        await ShouldFail(() => JoinAsCamera(stranger, "short"), "Invalid camera id");
        await ShouldFail(() => JoinAsCamera(stranger), "belongs to somebody else");
        Camera.ConnectionId.Should().Be(phone.ConnectionId);

        (await stranger.InvokeAsync<ServerLobby?>("JoinAsCamera", "NOPE", Cam, null, null)).Should().BeNull();
    }

    [Fact]
    public async Task Camera_that_is_there_first_is_attached_when_its_user_is_added_as_a_local_player()
    {
        var tablet = await ConnectPlayerAsync(1);
        await ConnectCameraAsync(Friend);
        Seat(1).CameraId.Should().BeNull();

        await tablet.InvokeAsync("AddLocalPlayer", Code, Friend, null);

        Seat(1).CameraId.Should().Be(Cam);
        Seat(Friend).CameraId.Should().BeNull();
    }

    // ---------- consent ----------

    [Fact]
    public async Task Scanned_key_opens_the_lobby_and_attaches_the_camera()
    {
        var tablet = await ConnectPlayerAsync(1);
        await tablet.InvokeAsync("SetLobbyPassword", Code, "hunter2");
        await JoinAsCamera(await ConnectAsync(1), "old-camera");
        Seat(1).CameraId.Should().Be("old-camera");
        var key = await tablet.InvokeAsync<string>("GetCameraKey", Code);
        (await tablet.InvokeAsync<string>("GetCameraKey", Code)).Should().Be(key);
        key.Should().MatchRegex("^[A-Za-z0-9_-]{16,}$");

        await JoinAsCamera(await ConnectAsync(2), key: key);

        Seat(1).CameraId.Should().Be(Cam, "the one just set up replaces the other");
    }

    [Fact]
    public async Task Wrong_key_neither_opens_nor_attaches()
    {
        var tablet = await ConnectPlayerAsync(1);
        await tablet.InvokeAsync("GetCameraKey", Code);
        var phone = await ConnectAsync(2);

        await JoinAsCamera(phone, key: "0123456789abcdef");
        Seat(1).CameraId.Should().BeNull();

        await tablet.InvokeAsync("SetLobbyPassword", Code, "hunter2");
        var stranger = await ConnectAsync(3);
        await ShouldFail(() => JoinAsCamera(stranger, "camera-3", key: "0123456789abcdef"), GameHub.PasswordRequiredMessage);
    }

    [Fact]
    public async Task Chosen_none_lasts_when_camera_and_player_come_back()
    {
        var tablet = await ConnectPlayerAsync(1);
        var key = await tablet.InvokeAsync<string>("GetCameraKey", Code);
        var phone = await ConnectAsync(1);
        await JoinAsCamera(phone, key: key);
        Seat(1).CameraId.Should().Be(Cam);

        await UseCamera(tablet, null);
        await JoinAsCamera(phone, key: key);
        await Join(tablet);
        Seat(1).CameraId.Should().BeNull();

        // Scanned anew after it had left, so it is wanted again.
        await phone.InvokeAsync("LeaveAsCamera", Code, Cam);
        await JoinAsCamera(phone, key: key);
        Seat(1).CameraId.Should().Be(Cam);
    }

    [Fact]
    public async Task Stranger_sees_no_pictures_until_the_camera_allows_it()
    {
        await ConnectPlayerAsync(1);
        var online = await ConnectPlayerAsync(3);
        var phone = await ConnectCameraAsync(1);
        var pictures = new ConcurrentQueue<string>();
        online.On<string, string>("CameraPicture", (_, picture) => pictures.Enqueue(picture));

        await UseCamera(online);
        // Only the camera itself answers, not the one who asks nor another device of its user.
        await Answer(online, 3);
        await Answer(await ConnectAsync(1), 3);
        await phone.InvokeAsync("SendCameraPicture", Code, Cam, Picture);
        Seat(3).CameraId.Should().BeNull();
        (await online.InvokeAsync<string?>("GetCameraPicture", Code, Cam)).Should().BeNull();

        await Answer(phone, 3, allow: false);
        Camera.Requests.Should().BeEmpty();
        await Answer(phone, 3);
        Seat(3).CameraId.Should().BeNull("nobody is asking any more");

        await UseCamera(online);
        await Answer(phone, 3);
        (await online.InvokeAsync<string?>("GetCameraPicture", Code, Cam)).Should().Be(Picture);
        await phone.InvokeAsync("SendCameraPicture", Code, Cam, Picture + "BBBB");
        await WaitUntil(() => !pictures.IsEmpty);
        pictures.Should().Equal(Picture + "BBBB");
    }

    [Fact]
    public async Task Key_and_permissions_stay_on_the_server()
    {
        var tablet = await ConnectPlayerAsync(1);
        var online = await ConnectPlayerAsync(3);
        var key = await tablet.InvokeAsync<string>("GetCameraKey", Code);
        var update = WaitFor<JsonElement>(online, "LobbyUpdated", l => l.GetProperty("cameras").GetArrayLength() == 1);

        await JoinAsCamera(await ConnectAsync(2), key: key);

        var json = (await update).GetRawText();
        json.Should().Contain(Cam).And.Contain("\"requests\":[]");
        json.Should().NotContain(key).And.NotContainEquivalentOf("cameraKey")
            .And.NotContainEquivalentOf("allowedUserIds").And.NotContainEquivalentOf("cameraDeclined");
        await ShouldFail(async () => await (await ConnectAsync(4)).InvokeAsync("GetCameraKey", Code), "must be a player");
    }

    // ---------- reporting ----------

    [Fact]
    public async Task Player_somewhere_else_is_not_affected()
    {
        var tablet = await ConnectPlayerAsync(1);
        var online = await ConnectPlayerAsync(3);
        var phone = await ConnectCameraAsync(1);
        await tablet.InvokeAsync("StartGame", Code);
        await Submit(tablet, 1);

        await Report(phone, Dart());
        Camera.Events.Should().BeEmpty("it is the turn of somebody who does not use the camera");

        var onlinePictures = new ConcurrentQueue<string>();
        online.On<string, string>("CameraPicture", (id, _) => onlinePictures.Enqueue(id));
        var pictureOnTablet = new TaskCompletionSource<(string, string)>(TaskCreationOptions.RunContinuationsAsynchronously);
        tablet.On<string, string>("CameraPicture", (id, picture) => pictureOnTablet.TrySetResult((id, picture)));
        // Sent after the picture, so once it is there the picture would be too.
        var statusOnline = WaitFor<LobbyCamera>(online, "CameraUpdated", c => c.Status == "ready");

        await phone.InvokeAsync("SendCameraPicture", Code, Cam, Picture);
        await phone.InvokeAsync("ReportCameraStatus", Code, Cam, "ready", 2);

        (await pictureOnTablet.Task.WaitAsync(WaitTimeout)).Should().Be((Cam, Picture));
        (await statusOnline).DartsInBoard.Should().Be(2);
        onlinePictures.Should().BeEmpty();
        (await online.InvokeAsync<string?>("GetCameraPicture", Code, Cam)).Should().BeNull();
        (await tablet.InvokeAsync<string?>("GetCameraPicture", Code, Cam)).Should().Be(Picture);
    }

    [Fact]
    public async Task Bad_pictures_are_ignored()
    {
        var tablet = await ConnectPlayerAsync(1);
        var phone = await ConnectCameraAsync(1);
        const string prefix = "data:image/webp;base64,";
        var largest = prefix + new string('A', 60_000 - prefix.Length);

        await phone.InvokeAsync("SendCameraPicture", Code, Cam, largest);
        Camera.Picture.Should().Be(largest, "it fits into a message");

        await phone.InvokeAsync("SendCameraPicture", Code, Cam, largest + "A");
        await phone.InvokeAsync("SendCameraPicture", Code, Cam, "https://example.com/a.jpg");
        await phone.InvokeAsync("SendCameraPicture", Code, Cam, "data:image/svg+xml;base64,AAAA");
        await tablet.InvokeAsync("SendCameraPicture", Code, Cam, Picture);
        Camera.Picture.Should().Be(largest);
    }

    [Fact]
    public async Task Only_the_connection_of_the_camera_reports()
    {
        var tablet = await ConnectPlayerAsync(1);
        await ConnectCameraAsync(1);
        await tablet.InvokeAsync("StartGame", Code);

        await ShouldFail(() => Report(tablet, Dart()), "not a camera");
        await tablet.InvokeAsync("ReportCameraStatus", Code, Cam, "ready", 1);

        Camera.Events.Should().BeEmpty();
        Camera.Status.Should().Be("starting");
    }

    [Fact]
    public async Task Invalid_reports_are_rejected()
    {
        var tablet = await ConnectPlayerAsync(1);
        var phone = await ConnectCameraAsync(1);
        await tablet.InvokeAsync("StartGame", Code);

        await ShouldFail(() => Report(phone, Dart(score: 21)), "Invalid camera event");
        await ShouldFail(() => Report(phone, Dart(x: 3)), "Invalid camera event");
        await ShouldFail(() => Report(phone, Dart(turn: "")), "Invalid camera event");
        await ShouldFail(() => phone.InvokeAsync("ReportCameraStatus", Code, Cam, "asleep", 0), "Invalid camera status");
        Camera.Events.Should().BeEmpty();

        await ShouldFail(() => phone.InvokeAsync("ReportCameraEvent", "NOPE", Cam, Dart()), "Lobby not found");
        await ShouldFail(() => phone.InvokeAsync("ReportCameraStatus", "NOPE", Cam, "ready", 0), "Lobby not found");
    }

    [Fact]
    public async Task Events_are_gone_after_submit_undo_and_restart()
    {
        var tablet = await ConnectPlayerAsync(1);
        var phone = await ConnectCameraAsync(1);
        await tablet.InvokeAsync("StartGame", Code);

        await Report(phone, Dart("t1"));
        await Submit(tablet, 1);
        Camera.Events.Should().BeEmpty();

        await Report(phone, Dart("t2"));
        var undone = WaitFor<ServerLobby>(tablet, "LobbyUpdated", l => l.Players[0].Score == 501);
        await tablet.InvokeAsync("UndoTurn", Code, 1);
        (await undone).Cameras.Single().Events.Should().BeEmpty();

        // The same turn again: not added to what was seen before the undo.
        await Report(phone, Dart("t1"));
        Camera.Events.Should().ContainSingle(e => e.Seq == 3);
    }

    // ---------- leaving ----------

    [Fact]
    public async Task Camera_resumes_after_a_lost_connection()
    {
        var tablet = await ConnectPlayerAsync(1);
        var phone = await ConnectCameraAsync(1);
        await tablet.InvokeAsync("StartGame", Code);
        await Report(phone, Dart());

        var lost = WaitFor<ServerLobby>(tablet, "LobbyUpdated", l => l.Cameras.Any(c => !c.Connected));
        await phone.StopAsync();
        (await lost).Players.Single().CameraId.Should().Be(Cam, "it can come back");

        phone = await ConnectCameraAsync(1);
        Lobby.Cameras.Should().ContainSingle(c => c.Connected);
        await Report(phone, Dart());
        Camera.Events.Select(e => e.Seq).Should().Equal(1, 2);
    }

    [Fact]
    public async Task Owner_removes_a_camera_which_is_told_and_then_left_alone()
    {
        var tablet = await ConnectPlayerAsync(1);
        var online = await ConnectPlayerAsync(3);
        var phone = await ConnectCameraAsync(2);
        await UseCamera(online);
        await Answer(phone, 3);
        var updates = new ConcurrentQueue<ServerLobby>();
        phone.On<ServerLobby>("LobbyUpdated", updates.Enqueue);

        await ShouldFail(() => online.InvokeAsync("LeaveAsCamera", Code, Cam), "Only the lobby owner");
        await tablet.InvokeAsync("LeaveAsCamera", Code, Cam);

        await WaitUntil(() => updates.Any(l => l.Cameras.Count == 0));
        Lobby.Cameras.Should().BeEmpty();
        Seat(3).CameraId.Should().BeNull();

        await tablet.InvokeAsync("ChangeOutMode", Code, "straight");
        // Delivered in order, so an update would be here before this answer to a message sent after it.
        await JoinAsCamera(phone);
        await WaitUntil(() => updates.Any(l => l.Cameras.Count == 1));
        updates.Should().NotContain(l => l.Cameras.Count == 0 && l.OutMode == "straight");
    }

    [Fact]
    public async Task Camera_leaves_by_itself()
    {
        var tablet = await ConnectPlayerAsync(1);
        var phone = await ConnectCameraAsync(1);
        await tablet.InvokeAsync("StartGame", Code);
        await Report(phone, Dart());
        var gone = WaitFor<ServerLobby>(tablet, "LobbyUpdated", l => l.Cameras.Count == 0);

        await phone.InvokeAsync("LeaveAsCamera", Code, Cam);

        (await gone).Players.Single().CameraId.Should().BeNull();

        // Clients remember the last number they have seen, so it must not start over.
        await JoinAsCamera(phone);
        await Report(phone, Dart());
        Camera.Events.Should().ContainSingle(e => e.Seq == 2);
        Seat(1).ConnectionId.Should().Be(tablet.ConnectionId);
    }

    [Fact]
    public async Task Camera_is_told_when_the_last_player_has_left()
    {
        var tablet = await ConnectPlayerAsync(1);
        var phone = await ConnectCameraAsync(2);
        var closed = WaitFor<string>(phone, "LobbyClosed");

        await tablet.InvokeAsync("LeaveLobby", Code, 1);

        (await closed).Should().Be(Code);
        (await phone.InvokeAsync<bool>("CheckLobbyExists", Code)).Should().BeFalse();
    }

    // ---------- two devices on one account ----------

    [Fact]
    public async Task Second_device_leaving_does_not_disconnect_the_seat()
    {
        var phone = await ConnectPlayerAsync(1);
        var tablet = await ConnectAsync(1);
        await Join(tablet); // takes the seat

        await phone.InvokeAsync("DisconnectFromLobby", Code, 1);
        Seat(1).Connected.Should().BeTrue();

        await tablet.InvokeAsync("DisconnectFromLobby", Code, 1);
        Seat(1).Connected.Should().BeFalse();
    }

    [Fact]
    public async Task Device_is_told_when_it_takes_the_seat_from_another_one()
    {
        var tablet = await ConnectPlayerAsync(1);
        var told = new ConcurrentQueue<string>();
        tablet.On<string>("SeatOnOtherDevice", id => told.Enqueue("tablet " + id));
        await Join(tablet);

        var phone = await ConnectAsync(1);
        phone.On<string>("SeatOnOtherDevice", id => told.Enqueue("phone " + id));
        await Join(phone);
        await WaitUntil(() => !told.IsEmpty);

        // The other device is gone now, so there is nothing to tell.
        await phone.StopAsync();
        await WaitUntil(() => !Seat(1).Connected);
        await tablet.StopAsync();
        var again = await ConnectAsync(1);
        again.On<string>("SeatOnOtherDevice", id => told.Enqueue("again " + id));
        var joined = WaitFor<ServerLobby>(again, "LobbyUpdated", l => l.OutMode == "master");
        await Join(again);
        await again.InvokeAsync("ChangeOutMode", Code, "master");
        await joined;

        told.Should().Equal("phone " + Code);
    }

    // ---------- mix-ups ----------

    [Fact]
    public async Task Local_player_whose_phone_passed_through_the_lobby_is_back_on_the_tablet()
    {
        var tablet = await ConnectPlayerAsync(1);
        await tablet.InvokeAsync("AddLocalPlayer", Code, Friend, null);
        var phone = await ConnectPlayerAsync(Friend);
        Seat(Friend).ControlledByUserId.Should().BeNull("their own device took the seat over");

        await JoinAsCamera(phone);

        Seat(Friend).ControlledByUserId.Should().Be(1);
        Seat(Friend).Connected.Should().BeTrue();
        Seat(Friend).CameraId.Should().BeNull();
        Seat(1).CameraId.Should().Be(Cam);
    }

    [Fact]
    public async Task Key_attaches_the_camera_to_nobody_but_its_owner()
    {
        var tablet = await ConnectPlayerAsync(1);
        await ConnectPlayerAsync(3); // plays at home, their phone is at player 1's
        var key = await tablet.InvokeAsync<string>("GetCameraKey", Code);

        await JoinAsCamera(await ConnectAsync(3), key: key);

        Seat(1).CameraId.Should().Be(Cam);
        Seat(3).CameraId.Should().BeNull();
    }

    [Fact]
    public async Task Adding_its_user_as_a_local_player_does_not_get_a_camera_that_is_in_use()
    {
        var tablet = await ConnectPlayerAsync(1);
        var elsewhere = await ConnectPlayerAsync(3);
        var key = await tablet.InvokeAsync<string>("GetCameraKey", Code);
        var phone = await ConnectAsync(Friend);
        await JoinAsCamera(phone, key: key);
        await phone.InvokeAsync("SendCameraPicture", Code, Cam, Picture);

        await elsewhere.InvokeAsync("AddLocalPlayer", Code, Friend, null);
        Seat(3).CameraId.Should().BeNull();
        (await UseCamera(elsewhere)).Should().BeFalse("the camera has to allow it");
        (await elsewhere.InvokeAsync<string?>("GetCameraPicture", Code, Cam)).Should().BeNull();
    }

    [Fact]
    public async Task Event_sent_twice_counts_once()
    {
        var tablet = await ConnectPlayerAsync(1);
        var phone = await ConnectCameraAsync(1);
        await tablet.InvokeAsync("StartGame", Code);
        var dart = new { id = "a1", turn = "t1", type = "dart", x = 0, y = 0.6, score = 20, multiplier = 3, confidence = 1 };

        await Report(phone, dart);
        await phone.StopAsync();
        await WaitUntil(() => !Camera.Connected);
        var again = await ConnectAsync(1);
        await ShouldFail(() => Report(again, dart), "not a camera");
        await JoinAsCamera(again);
        await Report(again, dart);

        Camera.Events.Should().ContainSingle();
    }
}
