using System.Text.Json;
using Dartz.GameServer.Models;
using Dartz.GameServer.Services;
using FluentAssertions;

namespace Dartz.GameServer.Tests;

public class LobbyAccessTests
{
    private static readonly DateTime Now = new(2026, 1, 1, 12, 0, 0, DateTimeKind.Utc);
    private static readonly TimeSpan Timeout = TimeSpan.FromMinutes(5);

    // ---------- password ----------

    [Fact]
    public void Password_verifies_only_the_exact_password()
    {
        var password = new LobbyPassword("hunter2");
        password.Verify("hunter2").Should().BeTrue();
        password.Verify("Hunter2").Should().BeFalse();
        password.Verify(new string('x', LobbyPassword.MaxLength + 1)).Should().BeFalse();
    }

    [Fact]
    public void Serialized_lobby_only_reveals_that_a_password_is_set()
    {
        var lobby = new ServerLobby { Id = "X" };
        lobby.Access.Password = new LobbyPassword("hunter2");
        lobby.AbandonedSince = Now;

        var json = JsonSerializer.Serialize(lobby, new JsonSerializerOptions(JsonSerializerDefaults.Web));

        json.Should().Contain("\"hasPassword\":true");
        json.Should().NotContain("hunter2").And.NotContainAny("access", "salt", "hash", "abandonedSince");
    }

    [Fact]
    public void Cleared_invite_opens_the_lobby_only_briefly()
    {
        var access = new LobbyAccess();
        access.InviteCleared(7, Now);
        access.HasRecentInvite(7, Now + LobbyAccess.ClearedInviteGrace).Should().BeTrue();
        access.HasRecentInvite(7, Now + LobbyAccess.ClearedInviteGrace + TimeSpan.FromSeconds(1)).Should().BeFalse();
        access.HasRecentInvite(8, Now).Should().BeFalse();
    }

    // ---------- throttle ----------

    [Fact]
    public void Throttle_blocks_after_max_attempts_per_user_until_the_window_ends()
    {
        var throttle = new PasswordThrottle();
        for (int i = 0; i < PasswordThrottle.MaxAttempts; i++)
            throttle.TryAcquire(1, Now, out _).Should().BeTrue();

        throttle.TryAcquire(1, Now.AddSeconds(20), out var retryAfter).Should().BeFalse();
        retryAfter.Should().Be(PasswordThrottle.Window - TimeSpan.FromSeconds(20));
        throttle.TryAcquire(2, Now, out _).Should().BeTrue("other users are unaffected");
        throttle.TryAcquire(1, Now + PasswordThrottle.Window, out _).Should().BeTrue();
    }

    [Fact]
    public void Correct_password_does_not_reset_earlier_wrong_guesses()
    {
        var throttle = new PasswordThrottle();
        for (int i = 0; i < PasswordThrottle.MaxAttempts - 1; i++)
            throttle.TryAcquire(1, Now, out _);

        throttle.TryAcquire(1, Now, out _).Should().BeTrue();
        throttle.Refund(1);

        throttle.TryAcquire(1, Now, out _).Should().BeTrue();
        throttle.TryAcquire(1, Now, out _).Should().BeFalse();
    }

    [Fact]
    public void Throttle_memory_is_bounded()
    {
        var throttle = new PasswordThrottle(capacity: 3);
        for (int id = 1; id <= 10; id++)
            throttle.TryAcquire(id, Now.AddSeconds(id), out _).Should().BeTrue();
        throttle.Count.Should().Be(3);
    }

    // ---------- cleanup ----------

    private static ServerLobby LobbyWithPlayer(LobbyManager mgr, string id, GameStatus status = GameStatus.Running)
    {
        var lobby = mgr.CreateLobby(id, 1, "alice", "501")!;
        mgr.AddPlayer(lobby, 1, "alice", "A", null, "#000", $"c-{id}");
        lobby.GameStatus = status;
        lobby.CreatedAt = DateTime.UtcNow.AddHours(-2);
        return lobby;
    }

    [Fact]
    public void Old_game_survives_everyone_dropping_and_times_out_from_the_drop()
    {
        var mgr = new LobbyManager();
        var lobby = LobbyWithPlayer(mgr, "A");
        mgr.DisconnectPlayer("c-A");

        mgr.CleanupStaleLobbies(Timeout).Should().BeEmpty();

        lobby.AbandonedSince = DateTime.UtcNow - Timeout - TimeSpan.FromSeconds(1);
        mgr.CleanupStaleLobbies(Timeout).Should().Equal("A");
        mgr.GetLobby("A").Should().BeNull();
    }

    [Fact]
    public void Rejoining_restarts_the_timeout()
    {
        var mgr = new LobbyManager();
        var lobby = LobbyWithPlayer(mgr, "A");
        LobbyManager.MarkDisconnected(lobby, 1);
        lobby.AbandonedSince = DateTime.UtcNow.AddHours(-1);

        mgr.AddPlayer(lobby, 1, "alice", "A", null, "#000", "c2");
        lobby.AbandonedSince.Should().BeNull();
        LobbyManager.MarkDisconnected(lobby, 1);

        mgr.CleanupStaleLobbies(Timeout).Should().BeEmpty();
    }

    [Fact]
    public void Running_games_get_the_longer_timeout()
    {
        var mgr = new LobbyManager();
        foreach (var (id, status) in new[] { ("RUN", GameStatus.Running), ("WAIT", GameStatus.Waiting) })
        {
            var lobby = LobbyWithPlayer(mgr, id, status);
            LobbyManager.MarkDisconnected(lobby, 1);
            lobby.AbandonedSince = DateTime.UtcNow.AddMinutes(-10);
        }

        mgr.CleanupStaleLobbies(Timeout, TimeSpan.FromMinutes(30)).Should().Equal("WAIT");
    }

    [Fact]
    public void Bots_do_not_keep_a_lobby_alive_but_spectators_do()
    {
        var mgr = new LobbyManager();
        var lobby = LobbyWithPlayer(mgr, "A");
        lobby.Players.Add(new ServerPlayer { UserId = -1, BotDifficulty = "easy", Connected = true });
        mgr.AddSpectator(lobby, 2, "bob", "B", null, "c-bob");

        LobbyManager.MarkDisconnected(lobby, 1);
        lobby.AbandonedSince.Should().BeNull();
        LobbyManager.MarkDisconnected(lobby, 2);
        lobby.AbandonedSince.Should().NotBeNull();

        lobby.AbandonedSince = DateTime.UtcNow.AddHours(-1);
        mgr.CleanupStaleLobbies(Timeout).Should().Equal("A");
    }

    // ---------- active lobby ----------

    [Fact]
    public void Active_lobby_is_the_newest_running_one_with_an_own_seat()
    {
        var mgr = new LobbyManager();
        LobbyWithPlayer(mgr, "OLD").CreatedAt = Now;
        LobbyWithPlayer(mgr, "NEW").CreatedAt = Now.AddMinutes(1);
        LobbyWithPlayer(mgr, "WAIT", GameStatus.Waiting).CreatedAt = Now.AddMinutes(2);
        LobbyWithPlayer(mgr, "DONE", GameStatus.Finished).CreatedAt = Now.AddMinutes(3);
        mgr.GetLobby("NEW")!.Players.Add(new ServerPlayer { UserId = 5, Username = "eve", ControlledByUserId = 1 });

        var active = mgr.FindActiveLobby(1);
        active!.Id.Should().Be("NEW");
        active.GameModeKey.Should().Be("501");
        active.PlayerNames.Should().Equal("alice", "eve");
        mgr.FindActiveLobby(5).Should().BeNull("a local seat is not their own");
        mgr.FindActiveLobby(99).Should().BeNull();
    }
}
