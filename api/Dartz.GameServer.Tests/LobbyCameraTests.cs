using Dartz.GameServer.Models;
using Dartz.GameServer.Services;
using FluentAssertions;

namespace Dartz.GameServer.Tests;

public class LobbyCameraTests
{
    private readonly LobbyManager _mgr = new();
    private readonly ServerLobby _lobby;

    public LobbyCameraTests() =>
        _lobby = _mgr.CreateLobby("CAM", ownerUserId: 1, ownerUsername: "p1", gameModeKey: "501")!;

    private ServerPlayer AddPlayer(int userId, int? controlledBy = null)
    {
        var player = _mgr.AddPlayer(_lobby, userId, $"p{userId}", "P", null, "#000000", $"conn{userId}")!;
        player.ControlledByUserId = controlledBy;
        if (controlledBy != null) player.ConnectionId = null;
        return player;
    }

    private LobbyCamera AddCamera(string id, int userId = 9) =>
        LobbyManager.AddCamera(_lobby, id, userId, $"p{userId}", $"conn-{id}")!;

    private static CameraEventInput Dart(string turn) => new()
    {
        Turn = turn, Type = CameraEvent.Dart, Score = 20, Multiplier = 3, Confidence = 0.9,
    };

    [Fact]
    public void A_camera_is_attached_to_the_devices_its_user_plays_on_only()
    {
        var own = AddPlayer(1);
        var local = AddPlayer(2, controlledBy: 1);
        var other = AddPlayer(3);

        LobbyManager.AttachToOwnSeats(_lobby, AddCamera("local-account", userId: 2));

        own.CameraId.Should().Be("local-account", "player 2 throws on the device of player 1");
        local.CameraId.Should().BeNull();
        other.CameraId.Should().BeNull();
    }

    [Theory]
    [InlineData(true, "first")]
    [InlineData(false, "second")]
    public void Only_a_camera_that_is_gone_is_replaced(bool firstConnected, string expected)
    {
        var seat = AddPlayer(1);
        var first = AddCamera("first", userId: 1);
        LobbyManager.AttachToOwnSeats(_lobby, first);
        first.Connected = firstConnected;

        LobbyManager.AttachToOwnSeats(_lobby, AddCamera("second", userId: 1));

        seat.CameraId.Should().Be(expected);
    }

    [Fact]
    public void A_full_lobby_makes_room_by_dropping_a_disconnected_unused_camera()
    {
        for (int i = 0; i < LobbyManager.MaxCamerasPerLobby; i++) AddCamera($"cam{i}");
        LobbyManager.AddCamera(_lobby, "extra", 9, "p9", "c").Should().BeNull("all are connected");

        AddPlayer(1).CameraId = "cam0";
        _lobby.Cameras[0].Connected = false;
        LobbyManager.AddCamera(_lobby, "extra", 9, "p9", "c").Should().BeNull("the disconnected one is in use");

        _lobby.Cameras[3].Connected = false;
        LobbyManager.AddCamera(_lobby, "extra", 9, "p9", "c").Should().NotBeNull();
        _lobby.Cameras.Should().HaveCount(LobbyManager.MaxCamerasPerLobby).And.NotContain(c => c.Id == "cam3");
    }

    [Fact]
    public void Events_are_numbered_across_turns_and_limited_per_turn()
    {
        var camera = AddCamera("cam");
        camera.AddEvent(_lobby, Dart("a")).Should().BeTrue();
        var serialized = camera.Events;
        camera.AddEvent(_lobby, Dart("a")).Should().BeTrue();
        serialized.Should().HaveCount(1, "a list that may be being serialized is not changed");

        camera.AddEvent(_lobby, Dart("b")).Should().BeTrue();
        camera.Events.Select(e => e.Seq).Should().Equal(3);

        for (int i = 1; i < LobbyCamera.MaxEventsPerTurn; i++) camera.AddEvent(_lobby, Dart("b")).Should().BeTrue();
        camera.AddEvent(_lobby, Dart("b")).Should().BeFalse();
        camera.Events.Should().HaveCount(LobbyCamera.MaxEventsPerTurn);

        _lobby.ClearTurn();
        camera.Events.Should().BeEmpty();
        camera.AddEvent(_lobby, Dart("b"));
        camera.Events.Single().Seq.Should().Be(LobbyCamera.MaxEventsPerTurn + 3);
    }

    [Fact]
    public void Removing_the_player_to_throw_clears_what_the_camera_saw()
    {
        AddPlayer(1);
        AddPlayer(2);
        AddPlayer(3);
        GameModeLogic.Initialize(_lobby);
        var camera = AddCamera("cam");
        camera.AddEvent(_lobby, Dart("a"));

        _mgr.RemovePlayer(_lobby, 2);
        camera.Events.Should().HaveCount(1, "it is still the same turn");

        _mgr.RemovePlayer(_lobby, 1);
        camera.Events.Should().BeEmpty();
    }

    [Fact]
    public void Cameras_do_not_keep_a_lobby_alive()
    {
        AddPlayer(1);
        AddCamera("cam");
        _mgr.DisconnectPlayer("conn1");
        _lobby.AbandonedSince.Should().NotBeNull();

        _mgr.LeaveLobby(_lobby, 1).Should().BeTrue();
        _mgr.GetLobby("CAM").Should().BeNull();
    }

    [Fact]
    public void Reopening_a_deserted_lobby_keeps_connected_cameras()
    {
        AddPlayer(1).CameraId = "here";
        var here = AddCamera("here");
        here.Requests = new() { 1 };
        here.AddEvent(_lobby, Dart("a"));
        AddCamera("gone");
        _mgr.DisconnectPlayer("conn-gone");
        _lobby.GameStatus = GameStatus.Finished;
        LobbyManager.MarkDisconnected(_lobby, 1);

        LobbyManager.ReopenIfDeserted(_lobby);

        _lobby.GameStatus.Should().Be(GameStatus.Waiting);
        _lobby.Cameras.Should().Equal(here);
        here.Events.Should().BeEmpty();
        here.Requests.Should().BeEmpty("player 1 has left");
    }

    [Fact]
    public void No_camera_is_attached_to_a_player_who_wanted_none()
    {
        var seat = AddPlayer(1);
        LobbyManager.DetachCamera(_lobby, seat);

        LobbyManager.AttachToOwnSeats(_lobby, AddCamera("cam", userId: 1));
        LobbyManager.AttachOwnCamera(_lobby, seat);
        seat.CameraId.Should().BeNull();

        LobbyManager.AttachCamera(_lobby, seat, _lobby.Cameras[0]);
        seat.CameraDeclined.Should().BeFalse("they chose one");
    }

    [Fact]
    public void Requests_end_with_another_camera_with_none_and_with_leaving()
    {
        var seat = AddPlayer(1);
        var asked = AddCamera("asked");
        var other = AddCamera("other");

        asked.Requests = new() { 1, 2 };
        LobbyManager.AttachCamera(_lobby, seat, other);
        asked.Requests.Should().Equal(2);

        asked.Requests = new() { 1, 2 };
        LobbyManager.DetachCamera(_lobby, seat);
        asked.Requests.Should().Equal(2);

        asked.Requests = new() { 1, 2 };
        _mgr.RemovePlayer(_lobby, 1);
        asked.Requests.Should().Equal(2);
    }

    [Fact]
    public void Only_the_device_with_the_seat_can_mark_it_disconnected()
    {
        var seat = AddPlayer(1);
        LobbyManager.MarkDisconnected(_lobby, 1, "other-device");
        seat.Connected.Should().BeTrue();
        LobbyManager.MarkDisconnected(_lobby, 1, "conn1");
        seat.Connected.Should().BeFalse();
    }

    public static TheoryData<string, Action<CameraEventInput>> InvalidChanges => new()
    {
        { "no turn", e => e.Turn = "" },
        { "long turn", e => e.Turn = new string('x', 65) },
        { "type", e => e.Type = "bounce" },
        { "x", e => e.X = 2.1 },
        { "y", e => e.Y = double.NaN },
        { "infinite", e => e.X = double.NegativeInfinity },
        { "dart", e => { e.Score = 25; e.Multiplier = 3; } },
        { "confidence", e => e.Confidence = 1.1 },
        { "alternative", e => e.Alternatives = new() { new CameraHit { Score = 21, Multiplier = 1 } } },
        { "too many alternatives", e => e.Alternatives = Enumerable.Range(1, 5)
            .Select(i => new CameraHit { Score = i, Multiplier = 1 }).ToList() },
    };

    [Theory]
    [MemberData(nameof(InvalidChanges))]
    public void Invalid_events_are_recognised(string what, Action<CameraEventInput> change)
    {
        var e = Dart("a");
        e.IsValid().Should().BeTrue();
        change(e);
        e.IsValid().Should().BeFalse(what);
    }

    [Fact]
    public void An_emptied_board_passes_on_no_dart()
    {
        var e = Dart("a");
        e.Type = CameraEvent.Cleared;
        e.X = double.PositiveInfinity; // would fail to serialize
        e.IsValid().Should().BeTrue();
        e.ToEvent(1).Should().BeEquivalentTo(new CameraEvent { Seq = 1, Turn = "a", Type = CameraEvent.Cleared });
    }
}
