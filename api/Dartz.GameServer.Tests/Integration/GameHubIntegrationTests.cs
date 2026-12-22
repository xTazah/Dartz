using Dartz.GameServer.Models;
using FluentAssertions;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;

namespace Dartz.GameServer.Tests.Integration;

// End-to-end tests against a real GameHub behind an in-memory TestServer.
// These catch the classes of regression that unit tests can't:
//  - serialization field names (e.g. invite.senderUsername vs invite.sender.username)
//  - group fan-out (every lobby member really receives LobbyUpdated)
//  - turn-skip + disconnect choreography
//  - Play Again (restart from Finished)
public class GameHubIntegrationTests : IAsyncLifetime
{
    private static readonly TimeSpan WaitTimeout = TimeSpan.FromSeconds(3);

    private GameServerFactory _factory = null!;

    public Task InitializeAsync()
    {
        _factory = new GameServerFactory();
        // Force the TestServer to start so HubConnection can attach to it.
        _ = _factory.Server;
        return Task.CompletedTask;
    }

    public async Task DisposeAsync() => await _factory.DisposeAsync();

    // ---------- helpers ----------

    private async Task<HubConnection> ConnectAsync(int userId, string username)
    {
        var conn = _factory.CreateHubConnection(userId, username);
        await conn.StartAsync();
        await conn.InvokeAsync("Register", userId, username);
        return conn;
    }

    private static TaskCompletionSource<T> WaitFor<T>(HubConnection conn, string method)
    {
        var tcs = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        conn.On<T>(method, msg => tcs.TrySetResult(msg));
        return tcs;
    }

    // Like WaitFor, but ignores messages that don't match. Use this when an
    // earlier broadcast (e.g. from StartGame) may still be in flight and would
    // otherwise be mistaken for the one under test.
    private static TaskCompletionSource<T> WaitFor<T>(HubConnection conn, string method, Func<T, bool> match)
    {
        var tcs = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        conn.On<T>(method, msg => { if (match(msg)) tcs.TrySetResult(msg); });
        return tcs;
    }

    private static async Task<T> WithTimeout<T>(Task<T> task, string what)
    {
        var completed = await Task.WhenAny(task, Task.Delay(WaitTimeout));
        if (completed != task)
            throw new TimeoutException($"Timed out waiting for {what}");
        return await task;
    }

    private static async Task<ServerLobby?> JoinLobbyAsync(HubConnection conn,
        string lobbyId, int userId, string username, string color = "#000")
    {
        return await conn.InvokeAsync<ServerLobby?>(
            "JoinLobby", lobbyId, userId, username, username[..1], null, color);
    }

    // LastTurnUserId is computed server-side (get-only), so read it from the raw JSON.
    private static async Task<int?> LastTurnUserIdAsync(HubConnection conn, string lobbyId, int userId)
    {
        var json = await conn.InvokeAsync<System.Text.Json.JsonElement>(
            "JoinLobby", lobbyId, userId, "x", "x", null, "#000");
        var value = json.GetProperty("lastTurnUserId");
        return value.ValueKind == System.Text.Json.JsonValueKind.Null ? null : value.GetInt32();
    }

    // ---------- tests ----------

    [Fact]
    public async Task Late_joiner_to_running_game_becomes_a_spectator_and_receives_updates()
    {
        // 1. p1 creates + joins, p2 joins, game starts.
        var p1 = await ConnectAsync(1, "alice");
        await p1.InvokeAsync("CreateLobby", "LATE", 1, "alice", "501");
        await JoinLobbyAsync(p1, "LATE", 1, "alice");

        var p2 = await ConnectAsync(2, "bob");
        await JoinLobbyAsync(p2, "LATE", 2, "bob");
        await p1.InvokeAsync("StartGame", "LATE");

        // 2. p3 tries to join after the game has begun.
        var p3 = await ConnectAsync(3, "carol");
        var spectatorUpdate = WaitFor<ServerLobby>(p3, "LobbyUpdated");
        var joinResult = await JoinLobbyAsync(p3, "LATE", 3, "carol");

        // Server broadcasts LobbyUpdated when p3 joins the group.
        var lobby = await WithTimeout(spectatorUpdate.Task, "LobbyUpdated for p3");

        // Carol is in spectators, not players, and the game is still running.
        lobby.Spectators.Should().ContainSingle().Which.UserId.Should().Be(3);
        lobby.Players.Select(p => p.UserId).Should().BeEquivalentTo(new[] { 1, 2 });
        lobby.GameStatus.Should().Be(GameStatus.Running);
        joinResult.Should().NotBeNull("the hub returns the lobby even when falling back to spectator");

        // 3. A subsequent player action fans out to the spectator too.
        var spectatorSeesThrow = WaitFor<ServerLobby>(p3, "LobbyUpdated");
        // ServerThrow.IsValid requires each multiplier to be 1..3 even for zero-score darts.
        await p1.InvokeAsync("SubmitThrow", "LATE", 1, new ServerThrow
        {
            Score1 = 20, Multiplier1 = 1,
            Score2 = 0, Multiplier2 = 1,
            Score3 = 0, Multiplier3 = 1,
        });
        var updated = await WithTimeout(spectatorSeesThrow.Task, "spectator LobbyUpdated after throw");

        updated.Players[0].Score.Should().Be(481, "spectators must see live score changes");
    }

    [Fact]
    public async Task Skip_vote_from_sole_connected_player_advances_disconnected_players_turn()
    {
        // Two-player game; p1 is up; p1 drops; p2 votes skip; turn passes to p2.
        var p1 = await ConnectAsync(1, "alice");
        await p1.InvokeAsync("CreateLobby", "SKIP", 1, "alice", "501");
        await JoinLobbyAsync(p1, "SKIP", 1, "alice");

        var p2 = await ConnectAsync(2, "bob");
        await JoinLobbyAsync(p2, "SKIP", 2, "bob");
        await p1.InvokeAsync("StartGame", "SKIP");

        // StartGame's own LobbyUpdated can still arrive after this point, so wait
        // specifically for the update that reflects Alice's disconnect.
        var p2SeesDisconnect = WaitFor<ServerLobby>(p2, "LobbyUpdated",
            l => l.Players.Any(p => p.UserId == 1 && !p.Connected));
        await p1.StopAsync(); // simulates Alice's tab closing mid-turn
        var afterDisconnect = await WithTimeout(p2SeesDisconnect.Task, "disconnect LobbyUpdated");
        afterDisconnect.Players.Single(p => p.UserId == 1).Connected.Should().BeFalse();
        afterDisconnect.CurrentPlayerIndex.Should().Be(0, "turn index doesn't move on disconnect alone");

        // Bob votes to skip Alice's turn. He's the only connected player, so
        // ceil(1/2) = 1 vote is enough.
        var turnSkipped = WaitFor<int>(p2, "TurnSkipped");
        var lobbyAfterSkip = WaitFor<ServerLobby>(p2, "LobbyUpdated");
        await p2.InvokeAsync("VoteSkipTurn", "SKIP", 2);

        var skippedUserId = await WithTimeout(turnSkipped.Task, "TurnSkipped");
        var lobby = await WithTimeout(lobbyAfterSkip.Task, "post-skip LobbyUpdated");

        skippedUserId.Should().Be(1);
        lobby.CurrentPlayerIndex.Should().Be(1, "turn advances to Bob");
        lobby.SkipVotes.Should().BeEmpty("votes reset after the turn is skipped");
        // The skipped player's throws list gains a zero throw so averages don't break.
        lobby.Players.Single(p => p.UserId == 1).Throws.Should().ContainSingle()
            .Which.TotalScore.Should().Be(0);
    }

    [Fact]
    public async Task Self_skip_and_non_lobby_voter_are_rejected()
    {
        var p1 = await ConnectAsync(1, "alice");
        await p1.InvokeAsync("CreateLobby", "SELF", 1, "alice", "501");
        await JoinLobbyAsync(p1, "SELF", 1, "alice");

        var p2 = await ConnectAsync(2, "bob");
        await JoinLobbyAsync(p2, "SELF", 2, "bob");
        await p1.InvokeAsync("StartGame", "SELF");

        // Disconnect p1 so the "can only skip disconnected" branch is reachable.
        await p1.StopAsync();
        await Task.Delay(100);

        // p1 is disconnected — can't self-vote anyway, but more importantly
        // an outsider (p3, not in the lobby) must not be able to skip either.
        var p3 = await ConnectAsync(3, "outsider");
        await p3.InvokeAsync("VoteSkipTurn", "SELF", 3);
        await Task.Delay(100); // give the hub time to fan out if it did anything

        // p2 did not vote, p3's vote was rejected → CurrentPlayerIndex stays at 0.
        // We verify by having p2 vote and observing that the threshold is still 1
        // (not 2), i.e. p3's vote wasn't recorded.
        var skipped = WaitFor<int>(p2, "TurnSkipped");
        await p2.InvokeAsync("VoteSkipTurn", "SELF", 2);
        var who = await WithTimeout(skipped.Task, "TurnSkipped after p2 single vote");
        who.Should().Be(1);
    }

    [Fact]
    public async Task StartGame_restarts_a_finished_match_play_again()
    {
        // Regression guard for the "Play Again" bug.
        var p1 = await ConnectAsync(1, "alice");
        await p1.InvokeAsync("CreateLobby", "AGAIN", 1, "alice", "501");
        await JoinLobbyAsync(p1, "AGAIN", 1, "alice");
        await p1.InvokeAsync("StartGame", "AGAIN");

        // Win with a 501 checkout in a legs=1 match: scoring the exact 501 as 3
        // darts needs at most T20+T20+S61-invalid → instead, drive the score to
        // 40 manually via a valid flow. Simplest: use repeated valid throws.
        await p1.InvokeAsync("SubmitThrow", "AGAIN", 1,
            new ServerThrow { Score1 = 20, Multiplier1 = 3, Score2 = 20, Multiplier2 = 3, Score3 = 20, Multiplier3 = 3 }); // -180 => 321
        await p1.InvokeAsync("SubmitThrow", "AGAIN", 1,
            new ServerThrow { Score1 = 20, Multiplier1 = 3, Score2 = 20, Multiplier2 = 3, Score3 = 20, Multiplier3 = 3 }); // -180 => 141
        // Close out: T20 + S1 (= 61) → leaves 80. Bust-safe path: T19 (57) + D20 ... keep it simple:
        await p1.InvokeAsync("SubmitThrow", "AGAIN", 1,
            new ServerThrow { Score1 = 19, Multiplier1 = 3, Score2 = 14, Multiplier2 = 2, Score3 = 14, Multiplier3 = 2 }); // -113 => 28
        // 28 out: D14
        var gameFinished = WaitFor<int>(p1, "GameFinished");
        await p1.InvokeAsync("SubmitThrow", "AGAIN", 1,
            new ServerThrow { Score1 = 14, Multiplier1 = 2, Score2 = 0, Multiplier2 = 1, Score3 = 0, Multiplier3 = 1 });
        await WithTimeout(gameFinished.Task, "GameFinished");

        // Press Play Again: server must accept StartGame from Finished.
        var restarted = WaitFor<ServerLobby>(p1, "LobbyUpdated");
        await p1.InvokeAsync("StartGame", "AGAIN");
        var lobby = await WithTimeout(restarted.Task, "LobbyUpdated after restart");

        lobby.GameStatus.Should().Be(GameStatus.Running);
        lobby.WinnerUserId.Should().BeNull();
        lobby.Players.Should().OnlyContain(p => p.Score == 501 && p.Legs == 0 && p.Sets == 0);
    }

    [Fact]
    public async Task LobbyInviteReceived_payload_has_the_flat_sender_fields_the_client_reads()
    {
        // Regression: friendList.tsx used invite.sender.username — never populated
        // by the server. This test asserts the DTO shape the client expects.
        var alice = await ConnectAsync(1, "alice");
        await alice.InvokeAsync("CreateLobby", "INV", 1, "alice", "501");
        await JoinLobbyAsync(alice, "INV", 1, "alice");

        var bob = await ConnectAsync(2, "bob");
        var inviteReceived = WaitFor<LobbyInvitePayload>(bob, "LobbyInviteReceived");
        await alice.InvokeAsync("InviteToLobby", "INV", /*targetUserId*/2,
            /*senderUserId*/1, "alice", /*profilePicture*/null, "a");

        var invite = await WithTimeout(inviteReceived.Task, "LobbyInviteReceived");
        invite.Key.Should().NotBeNullOrEmpty();
        invite.LobbyId.Should().Be("INV");
        invite.SenderUserId.Should().Be(1);
        invite.SenderUsername.Should().Be("alice", "the UI renders this as the inviter's name");
    }

    [Fact]
    public async Task Deleting_a_lobby_emits_LobbyInviteRemoved_to_pending_recipients()
    {
        // Alice invites Bob, then leaves → lobby is deleted → Bob must be told
        // the invite is gone so his notifications popover prunes it.
        var alice = await ConnectAsync(1, "alice");
        await alice.InvokeAsync("CreateLobby", "GONE", 1, "alice", "501");
        await JoinLobbyAsync(alice, "GONE", 1, "alice");

        var bob = await ConnectAsync(2, "bob");
        var invited = WaitFor<LobbyInvitePayload>(bob, "LobbyInviteReceived");
        await alice.InvokeAsync("InviteToLobby", "GONE", 2, 1, "alice", null, "a");
        var invite = await WithTimeout(invited.Task, "LobbyInviteReceived");

        var removal = WaitFor<string>(bob, "LobbyInviteRemoved");
        await alice.InvokeAsync("LeaveLobby", "GONE", 1); // last player leaves → lobby removed
        var removedKey = await WithTimeout(removal.Task, "LobbyInviteRemoved");

        removedKey.Should().Be(invite.Key);
    }

    // ---------- authorization ----------

    [Fact]
    public async Task CreateLobby_with_an_existing_id_is_rejected_and_does_not_hijack()
    {
        var alice = await ConnectAsync(1, "alice");
        await alice.InvokeAsync("CreateLobby", "TAKEN", 1, "alice", "501");

        var mallory = await ConnectAsync(9, "mallory");
        var act = async () => await mallory.InvokeAsync("CreateLobby", "TAKEN", 9, "mallory", "501");

        await act.Should().ThrowAsync<HubException>();
        var lobby = await JoinLobbyAsync(alice, "TAKEN", 1, "alice");
        lobby!.OwnerUserId.Should().Be(1);
    }

    [Fact]
    public async Task Non_owner_cannot_start_game_or_change_settings()
    {
        var alice = await ConnectAsync(1, "alice");
        await alice.InvokeAsync("CreateLobby", "OWN", 1, "alice", "501");
        await JoinLobbyAsync(alice, "OWN", 1, "alice");

        var bob = await ConnectAsync(2, "bob");
        await JoinLobbyAsync(bob, "OWN", 2, "bob");

        // Rejections are now reported to the caller as HubExceptions (the client
        // toasts the message) instead of being silently ignored.
        await bob.Invoking(c => c.InvokeAsync("ChangeGameMode", "OWN", "double-training"))
            .Should().ThrowAsync<HubException>().WithMessage("*Only the lobby owner*");
        await bob.Invoking(c => c.InvokeAsync("ChangeSetsAndLegs", "OWN", 5, 5))
            .Should().ThrowAsync<HubException>();
        await bob.Invoking(c => c.InvokeAsync("ChangeOutMode", "OWN", "straight"))
            .Should().ThrowAsync<HubException>();
        await bob.Invoking(c => c.InvokeAsync("StartGame", "OWN"))
            .Should().ThrowAsync<HubException>();

        var lobby = await JoinLobbyAsync(alice, "OWN", 1, "alice");
        lobby!.GameStatus.Should().Be(GameStatus.Waiting);
        lobby.GameModeKey.Should().Be("501");
        lobby.TargetSets.Should().Be(0);
        lobby.TargetLegs.Should().Be(0);
        lobby.OutMode.Should().Be("double");
    }

    [Fact]
    public async Task JoinLobby_uses_the_username_from_the_token_not_the_argument()
    {
        var alice = await ConnectAsync(1, "alice");
        await alice.InvokeAsync("CreateLobby", "NAME", 1, "alice", "501");

        var mallory = await ConnectAsync(9, "mallory");
        var lobby = await JoinLobbyAsync(mallory, "NAME", 9, "alice");

        lobby!.Players.Should().ContainSingle(p => p.UserId == 9)
            .Which.Username.Should().Be("mallory");
    }

    [Fact]
    public async Task AcceptFriendRequest_requires_a_real_pending_request()
    {
        var alice = await ConnectAsync(1, "alice");
        var bob = await ConnectAsync(2, "bob");

        (await bob.InvokeAsync<bool>("AcceptFriendRequest", "made-up-key")).Should().BeFalse();

        var received = WaitFor<FriendRequestPayload>(bob, "FriendRequestReceived");
        await alice.InvokeAsync("SendFriendRequest", 2, 1, "not-alice");
        var request = await WithTimeout(received.Task, "FriendRequestReceived");
        request.SenderUsername.Should().Be("alice");

        (await bob.InvokeAsync<bool>("AcceptFriendRequest", request.Key)).Should().BeTrue();
        // The request is consumed, so it cannot be replayed.
        (await bob.InvokeAsync<bool>("AcceptFriendRequest", request.Key)).Should().BeFalse();
    }

    // ---------- local players ----------

    private static ServerThrow T(int s1, int m1, int s2 = 0, int m2 = 1, int s3 = 0, int m3 = 1)
        => new() { Score1 = s1, Multiplier1 = m1, Score2 = s2, Multiplier2 = m2, Score3 = s3, Multiplier3 = m3 };

    private const int Friend = GameServerFactory.NoAuthFriendUserId;

    [Fact]
    public async Task Local_player_can_be_added_and_only_its_controller_throws_for_it()
    {
        var alice = await ConnectAsync(1, "alice");
        await alice.InvokeAsync("CreateLobby", "LOCAL", 1, "alice", "501");
        await JoinLobbyAsync(alice, "LOCAL", 1, "alice");
        var bob = await ConnectAsync(2, "bob");
        await JoinLobbyAsync(bob, "LOCAL", 2, "bob");

        var lobby = await alice.InvokeAsync<ServerLobby>("AddLocalPlayer", "LOCAL", Friend, null);
        var local = lobby.Players.Should().ContainSingle(p => p.UserId == Friend).Subject;
        local.ControlledByUserId.Should().Be(1);
        local.Username.Should().Be($"local{Friend}", "display data comes from the API, not the client");
        local.Connected.Should().BeTrue();

        await alice.InvokeAsync("StartGame", "LOCAL");
        await alice.InvokeAsync("SubmitThrow", "LOCAL", 1, T(20, 1));
        await bob.InvokeAsync("SubmitThrow", "LOCAL", 2, T(20, 1));

        // It's the local player's turn: bob may not throw for it.
        await bob.Invoking(c => c.InvokeAsync("SubmitThrow", "LOCAL", Friend, T(20, 3)))
            .Should().ThrowAsync<HubException>().WithMessage("*cannot throw for this player*");

        await alice.InvokeAsync("SubmitThrow", "LOCAL", Friend, T(20, 3));
        var updated = (await JoinLobbyAsync(alice, "LOCAL", 1, "alice"))!; // re-join returns current state
        updated.CurrentPlayerIndex.Should().Be(0);
        updated.Players.Single(p => p.UserId == Friend).Score.Should().Be(441);
        (await LastTurnUserIdAsync(alice, "LOCAL", 1)).Should().Be(Friend);
    }

    [Fact]
    public async Task AddLocalPlayer_enforces_password_and_preconditions()
    {
        var alice = await ConnectAsync(1, "alice");
        await alice.InvokeAsync("CreateLobby", "LPWD", 1, "alice", "501");
        await JoinLobbyAsync(alice, "LPWD", 1, "alice");

        int pwUser = GameServerFactory.PasswordUserId;
        await alice.Invoking(c => c.InvokeAsync<ServerLobby>("AddLocalPlayer", "LPWD", pwUser, null))
            .Should().ThrowAsync<HubException>().WithMessage("*password*");
        await alice.Invoking(c => c.InvokeAsync<ServerLobby>("AddLocalPlayer", "LPWD", pwUser, "wrong"))
            .Should().ThrowAsync<HubException>().WithMessage("*HubException: Incorrect password");

        var lobby = await alice.InvokeAsync<ServerLobby>("AddLocalPlayer", "LPWD", pwUser,
            GameServerFactory.PasswordUserPassword);
        lobby.Players.Should().Contain(p => p.UserId == pwUser && p.ControlledByUserId == 1);

        await alice.Invoking(c => c.InvokeAsync<ServerLobby>("AddLocalPlayer", "LPWD", pwUser,
                GameServerFactory.PasswordUserPassword))
            .Should().ThrowAsync<HubException>().WithMessage("*already in the lobby*");
        await alice.Invoking(c => c.InvokeAsync<ServerLobby>("AddLocalPlayer", "LPWD", 1, null))
            .Should().ThrowAsync<HubException>();

        // Someone who is not a player in the lobby cannot add local players.
        var carol = await ConnectAsync(3, "carol");
        await carol.Invoking(c => c.InvokeAsync<ServerLobby>("AddLocalPlayer", "LPWD", Friend, null))
            .Should().ThrowAsync<HubException>().WithMessage("*must be a player*");

        // Not once the game is running.
        await alice.InvokeAsync("StartGame", "LPWD");
        await alice.Invoking(c => c.InvokeAsync<ServerLobby>("AddLocalPlayer", "LPWD", Friend, null))
            .Should().ThrowAsync<HubException>().WithMessage("*before the game starts*");
    }

    [Fact]
    public async Task RemoveLocalPlayer_is_limited_to_controller_or_owner()
    {
        var alice = await ConnectAsync(1, "alice");
        await alice.InvokeAsync("CreateLobby", "LREM", 1, "alice", "501");
        await JoinLobbyAsync(alice, "LREM", 1, "alice");
        var bob = await ConnectAsync(2, "bob");
        await JoinLobbyAsync(bob, "LREM", 2, "bob");
        var carol = await ConnectAsync(3, "carol");
        await JoinLobbyAsync(carol, "LREM", 3, "carol");

        await bob.InvokeAsync<ServerLobby>("AddLocalPlayer", "LREM", Friend, null);

        await carol.Invoking(c => c.InvokeAsync<ServerLobby>("RemoveLocalPlayer", "LREM", Friend))
            .Should().ThrowAsync<HubException>();
        // Real (non-local) players can't be removed through this method.
        await alice.Invoking(c => c.InvokeAsync<ServerLobby>("RemoveLocalPlayer", "LREM", 3))
            .Should().ThrowAsync<HubException>();

        var lobby = await alice.InvokeAsync<ServerLobby>("RemoveLocalPlayer", "LREM", Friend); // owner
        lobby.Players.Should().NotContain(p => p.UserId == Friend);

        await bob.InvokeAsync<ServerLobby>("AddLocalPlayer", "LREM", Friend, null);
        lobby = await bob.InvokeAsync<ServerLobby>("RemoveLocalPlayer", "LREM", Friend); // controller
        lobby.Players.Should().NotContain(p => p.UserId == Friend);
    }

    [Fact]
    public async Task Local_players_follow_their_controller_and_the_real_account_takes_over()
    {
        var alice = await ConnectAsync(1, "alice");
        await alice.InvokeAsync("CreateLobby", "LFOL", 1, "alice", "501");
        await JoinLobbyAsync(alice, "LFOL", 1, "alice");
        var bob = await ConnectAsync(2, "bob");
        await JoinLobbyAsync(bob, "LFOL", 2, "bob");
        await bob.InvokeAsync<ServerLobby>("AddLocalPlayer", "LFOL", Friend, null);

        // Controller disconnects -> local player shows as disconnected too.
        var seesDisconnect = WaitFor<ServerLobby>(alice, "LobbyUpdated",
            l => l.Players.Any(p => p.UserId == 2 && !p.Connected));
        await bob.StopAsync();
        var lobby = await WithTimeout(seesDisconnect.Task, "disconnect LobbyUpdated");
        lobby.Players.Single(p => p.UserId == Friend).Connected.Should().BeFalse();

        // The real account joins from its own connection and takes over the seat.
        var real = await ConnectAsync(Friend, $"local{Friend}");
        lobby = (await JoinLobbyAsync(real, "LFOL", Friend, $"local{Friend}"))!;
        var seat = lobby.Players.Single(p => p.UserId == Friend);
        seat.ControlledByUserId.Should().BeNull();
        seat.Connected.Should().BeTrue();
        lobby.Players.Should().HaveCount(3);
    }

    [Fact]
    public async Task Leaving_controller_takes_their_local_players_along()
    {
        var alice = await ConnectAsync(1, "alice");
        await alice.InvokeAsync("CreateLobby", "LLEAVE", 1, "alice", "501");
        await JoinLobbyAsync(alice, "LLEAVE", 1, "alice");
        var bob = await ConnectAsync(2, "bob");
        await JoinLobbyAsync(bob, "LLEAVE", 2, "bob");
        await bob.InvokeAsync<ServerLobby>("AddLocalPlayer", "LLEAVE", Friend, null);

        await bob.InvokeAsync("LeaveLobby", "LLEAVE", 2);
        var lobby = (await JoinLobbyAsync(alice, "LLEAVE", 1, "alice"))!;

        lobby.Players.Select(p => p.UserId).Should().Equal(1);
    }

    // ---------- undo / leg flow / out mode ----------

    [Fact]
    public async Task Undo_is_allowed_for_owner_and_last_thrower_only()
    {
        var alice = await ConnectAsync(1, "alice");
        await alice.InvokeAsync("CreateLobby", "UNDO", 1, "alice", "501");
        await JoinLobbyAsync(alice, "UNDO", 1, "alice");
        var bob = await ConnectAsync(2, "bob");
        await JoinLobbyAsync(bob, "UNDO", 2, "bob");
        await alice.InvokeAsync("StartGame", "UNDO");

        await bob.Invoking(c => c.InvokeAsync("UndoTurn", "UNDO", 2))
            .Should().ThrowAsync<HubException>().WithMessage("*nothing to undo*");

        await alice.InvokeAsync("SubmitThrow", "UNDO", 1, T(20, 1));
        // Bob didn't throw the last turn and isn't the owner.
        await bob.Invoking(c => c.InvokeAsync("UndoTurn", "UNDO", 2))
            .Should().ThrowAsync<HubException>().WithMessage("*Only the lobby owner*");

        await bob.InvokeAsync("SubmitThrow", "UNDO", 2, T(19, 1));
        await bob.InvokeAsync("UndoTurn", "UNDO", 2); // bob undoes his own turn
        var lobby = (await JoinLobbyAsync(alice, "UNDO", 1, "alice"))!;
        lobby.CurrentPlayerIndex.Should().Be(1);
        lobby.Players[1].Score.Should().Be(501);
        (await LastTurnUserIdAsync(alice, "UNDO", 1)).Should().Be(1);

        await alice.InvokeAsync("UndoTurn", "UNDO", 1); // owner
        lobby = (await JoinLobbyAsync(alice, "UNDO", 1, "alice"))!;
        lobby.CurrentPlayerIndex.Should().Be(0);
        lobby.Players[0].Score.Should().Be(501);
        (await LastTurnUserIdAsync(alice, "UNDO", 1)).Should().BeNull();
    }

    [Fact]
    public async Task Leg_win_sends_LegWon_and_finished_match_cannot_be_undone()
    {
        var alice = await ConnectAsync(1, "alice");
        await alice.InvokeAsync("CreateLobby", "LEGS", 1, "alice", "301");
        await JoinLobbyAsync(alice, "LEGS", 1, "alice");
        await alice.InvokeAsync("ChangeOutMode", "LEGS", "straight");
        await alice.InvokeAsync("ChangeSetsAndLegs", "LEGS", 0, 2);
        await alice.Invoking(c => c.InvokeAsync("ChangeOutMode", "LEGS", "triple"))
            .Should().ThrowAsync<HubException>().WithMessage("*HubException: Invalid out mode");
        await alice.InvokeAsync("StartGame", "LEGS");

        var legWon = WaitFor<LegWonPayload>(alice, "LegWon");
        await alice.InvokeAsync("SubmitThrow", "LEGS", 1, T(20, 3, 20, 3, 20, 3)); // 121
        await alice.InvokeAsync("SubmitThrow", "LEGS", 1, T(20, 3, 20, 3, 1, 1));  // straight out on a single
        var payload = await WithTimeout(legWon.Task, "LegWon");
        payload.Should().Be(new LegWonPayload(1, "alice", false, 121));

        var finished = WaitFor<int?>(alice, "GameFinished");
        await alice.InvokeAsync("SubmitThrow", "LEGS", 1, T(20, 3, 20, 3, 20, 3));
        await alice.InvokeAsync("SubmitThrow", "LEGS", 1, T(20, 3, 20, 3, 1, 1));
        (await WithTimeout(finished.Task, "GameFinished")).Should().Be(1);

        await alice.Invoking(c => c.InvokeAsync("UndoTurn", "LEGS", 1))
            .Should().ThrowAsync<HubException>().WithMessage("*finished*");
    }

    [Fact]
    public async Task Lobby_codes_are_case_insensitive()
    {
        var alice = await ConnectAsync(1, "alice");
        await alice.InvokeAsync("CreateLobby", "CaseX", 1, "alice", "501");
        await JoinLobbyAsync(alice, "CaseX", 1, "alice");

        var bob = await ConnectAsync(2, "bob");
        (await bob.InvokeAsync<bool>("CheckLobbyExists", "casex")).Should().BeTrue();
        var aliceSeesBob = WaitFor<ServerLobby>(alice, "LobbyUpdated", l => l.Players.Any(p => p.UserId == 2));
        var lobby = await JoinLobbyAsync(bob, "CASEX", 2, "bob");
        lobby!.Id.Should().Be("CaseX");
        await WithTimeout(aliceSeesBob.Task, "group broadcast reaches members who joined with other casing");

        var mallory = await ConnectAsync(9, "mallory");
        await mallory.Invoking(c => c.InvokeAsync("CreateLobby", "casex", 9, "mallory", "501"))
            .Should().ThrowAsync<HubException>();
    }

    private record LegWonPayload(int WinnerUserId, string WinnerUsername, bool SetWon, int? CheckoutScore);

    private record FriendRequestPayload(string Key, int SenderUserId, string SenderUsername);

    // Mirrors the client's expected shape (camelCase → PascalCase via STJ default).
    private record LobbyInvitePayload(
        string Key,
        string LobbyId,
        int SenderUserId,
        string SenderUsername,
        string? SenderProfilePicture,
        string SenderInitial);
}
