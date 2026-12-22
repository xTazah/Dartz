using System.Collections.Concurrent;
using Dartz.GameServer.Bots;
using Dartz.GameServer.Models;
using Dartz.GameServer.Services;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace Dartz.GameServer.Tests.Integration;

/// <summary>Bot turns end to end: who triggers them, what stops them, and what clients see.</summary>
public class BotIntegrationTests
{
    /// <summary>Test host whose bots wait <paramref name="delayMs"/> before every step.</summary>
    private sealed class BotFactory(int delayMs) : GameServerFactory
    {
        public readonly ConcurrentQueue<string?> SubmittedMatches = new();

        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            base.ConfigureWebHost(builder);
            foreach (var key in new[] { "FirstDartDelayMs", "DartDelayMs", "TurnEndDelayMs" })
                builder.UseSetting($"Bots:{key}", delayMs.ToString());
            builder.UseSetting("Bots:NewLegDelayMs", "0");
            builder.ConfigureTestServices(services => services.AddHttpClient<MatchSubmitter>()
                .ConfigurePrimaryHttpMessageHandler(() => new RecordingHandler(SubmittedMatches)));
        }
    }

    private sealed class RecordingHandler(ConcurrentQueue<string?> log) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            log.Enqueue(request.RequestUri?.ToString());
            return Task.FromResult(new HttpResponseMessage(System.Net.HttpStatusCode.OK));
        }
    }

    private const int Fast = 1;
    /// <summary>Slow enough to act reliably in the middle of a bot's turn.</summary>
    private const int Slow = 250;
    private const string Code = "BOTS";

    // ---------- helpers ----------

    private static async Task<HubConnection> ConnectAsync(GameServerFactory factory, int userId, bool join = true)
    {
        var conn = factory.CreateHubConnection(userId, $"user{userId}");
        await conn.StartAsync();
        await conn.InvokeAsync("Register", userId, $"user{userId}");
        if (join) await JoinAsync(conn, userId);
        return conn;
    }

    private static Task<ServerLobby?> JoinAsync(HubConnection conn, int userId) =>
        conn.InvokeAsync<ServerLobby?>("JoinLobby", Code, userId, "x", "x", null, "#000000");

    /// <summary>Owner (user 1) in a new lobby, with bots seated before and/or after them.</summary>
    private static async Task<(HubConnection Owner, ServerLobby Lobby)> SetUpAsync(
        GameServerFactory factory, int botsBefore, int botsAfter, string mode = "501", string difficulty = "medium")
    {
        var owner = await ConnectAsync(factory, 1, join: false);
        await owner.InvokeAsync("CreateLobby", Code, 1, "user1", mode);
        for (int i = 0; i < botsBefore; i++) await owner.InvokeAsync("AddBot", Code, difficulty);
        await JoinAsync(owner, 1);
        for (int i = 0; i < botsAfter; i++) await owner.InvokeAsync("AddBot", Code, difficulty);
        return (owner, factory.Services.GetRequiredService<LobbyManager>().GetLobby(Code)!);
    }

    private static T Read<T>(ServerLobby lobby, Func<ServerLobby, T> read)
    {
        lock (lobby.SyncRoot) return read(lobby);
    }

    private static async Task UntilAsync(ServerLobby lobby, Func<ServerLobby, bool> condition, string what)
    {
        for (var end = DateTime.UtcNow.AddSeconds(10); DateTime.UtcNow < end; await Task.Delay(5))
            if (Read(lobby, condition)) return;
        throw new TimeoutException($"Timed out waiting for {what}");
    }

    private static bool IsTurnOf(ServerLobby lobby, int userId) =>
        lobby.Players[lobby.CurrentPlayerIndex].UserId == userId;

    private static bool BotHasThrown(ServerLobby lobby, int darts) =>
        lobby.CurrentTurnDarts is { PlayerId: < 0 } turn && turn.Darts.Count >= darts;

    private static ServerThrow Sixty() => new()
        { Score1 = 20, Multiplier1 = 1, Score2 = 20, Multiplier2 = 1, Score3 = 20, Multiplier3 = 1 };

    private static async Task ShouldRejectAsync(Task call, string message) =>
        (await FluentActions.Awaiting(() => call).Should().ThrowAsync<HubException>()).WithMessage($"*{message}*");

    // ---------- lobby management ----------

    [Fact]
    public async Task Only_the_owner_manages_bots_and_only_before_the_game()
    {
        await using var factory = new BotFactory(Slow);
        var (owner, lobby) = await SetUpAsync(factory, 0, 2);
        var guest = await ConnectAsync(factory, 2);

        var bots = Read(lobby, l => l.Players.Where(p => p.IsBot).ToList());
        bots.Select(b => b.UserId).Should().OnlyHaveUniqueItems().And.OnlyContain(id => id < 0);
        bots.Select(b => b.Username).Should().OnlyHaveUniqueItems();
        bots.Should().OnlyContain(b => b.Connected && b.ConnectionId == null && b.BotDifficulty == "medium");

        await ShouldRejectAsync(guest.InvokeAsync("AddBot", Code, "easy"), "Only the lobby owner");
        await ShouldRejectAsync(guest.InvokeAsync("RemoveBot", Code, bots[0].UserId), "Only the lobby owner");
        await ShouldRejectAsync(owner.InvokeAsync("AddBot", Code, "godlike"), "Invalid bot difficulty");
        await ShouldRejectAsync(owner.InvokeAsync("RemoveBot", Code, 2), "not in the lobby");
        await ShouldRejectAsync(owner.InvokeAsync("AddBot", "NOPE", "easy"), "Lobby not found");

        await owner.InvokeAsync("RemoveBot", Code, bots[0].UserId);
        Read(lobby, l => l.Players.Count(p => p.IsBot)).Should().Be(1);
        for (int i = Read(lobby, l => l.Players.Count); i < 16; i++) await owner.InvokeAsync("AddBot", Code, "pro");
        await ShouldRejectAsync(owner.InvokeAsync("AddBot", Code, "pro"), "Lobby is full");
        Read(lobby, l => l.Players.Select(p => p.UserId).ToList()).Should().OnlyHaveUniqueItems();

        await owner.InvokeAsync("StartGame", Code);
        await ShouldRejectAsync(owner.InvokeAsync("AddBot", Code, "easy"), "before the game starts");
        await ShouldRejectAsync(owner.InvokeAsync("RemoveBot", Code, bots[1].UserId), "before the game starts");
    }

    // ---------- turns ----------

    [Fact]
    public async Task Bots_open_the_game_and_follow_each_other_dart_by_dart()
    {
        await using var factory = new BotFactory(Fast);
        var (owner, lobby) = await SetUpAsync(factory, 2, 1);
        var events = new ConcurrentQueue<(int Player, int Darts)>();
        owner.On<int, List<DartPosition>>("DartPositionsUpdated", (id, darts) => events.Enqueue((id, darts.Count)));

        await owner.InvokeAsync("StartGame", Code);
        await UntilAsync(lobby, l => IsTurnOf(l, 1), "both opening bots to throw");
        await owner.InvokeAsync("SubmitThrow", Code, 1, Sixty());
        await UntilAsync(lobby, l => IsTurnOf(l, 1) && l.TurnSequence == 6, "bots to throw again");

        Read(lobby, l => l.Players.Select(p => p.Throws.Count).ToList()).Should().Equal(2, 2, 1, 1);
        for (int i = 0; i < 100 && events.Count < 15; i++) await Task.Delay(10);
        int[] order = { -1, -2, -3, -1, -2 };
        events.Should().Equal(order.SelectMany(id => new[] { (id, 1), (id, 2), (id, 3) }));
    }

    [Fact]
    public async Task Nobody_can_throw_or_sync_darts_for_a_bot()
    {
        await using var factory = new BotFactory(5000);
        var (owner, lobby) = await SetUpAsync(factory, 1, 0);
        await owner.InvokeAsync("StartGame", Code);

        await ShouldRejectAsync(owner.InvokeAsync("SubmitThrow", Code, -1, Sixty()), "cannot throw for this player");
        await owner.InvokeAsync("SyncDartPositions", Code, -1, new List<DartPosition> { new() { Score = 20 } });
        await owner.InvokeAsync("VoteSkipTurn", Code, 1);

        Read(lobby, l => (l.TurnSequence, l.CurrentTurnDarts?.Darts.Count ?? 0, l.SkipVotes.Count)).Should().Be((0, 0, 0));
    }

    [Fact]
    public async Task Bots_are_not_voters_and_throw_after_a_skipped_turn()
    {
        await using var factory = new BotFactory(Fast);
        var (owner, lobby) = await SetUpAsync(factory, 0, 3);
        var guest = await ConnectAsync(factory, 2);
        await owner.InvokeAsync("StartGame", Code);
        await owner.StopAsync();
        await UntilAsync(lobby, l => !l.Players[0].Connected, "disconnect");

        await guest.InvokeAsync("VoteSkipTurn", Code, 2); // one vote is enough: bots don't count

        await UntilAsync(lobby, l => IsTurnOf(l, 2), "bots to throw after the skip");
        Read(lobby, l => l.TurnSequence).Should().Be(4);
    }

    [Fact]
    public async Task Concurrent_kicks_never_start_a_second_loop()
    {
        await using var factory = new BotFactory(Fast);
        var (owner, lobby) = await SetUpAsync(factory, 0, 3);
        var counts = new ConcurrentQueue<int>();
        owner.On<int, List<DartPosition>>("DartPositionsUpdated", (_, darts) => counts.Enqueue(darts.Count));
        await owner.InvokeAsync("StartGame", Code);
        var service = factory.Services.GetRequiredService<BotTurnService>();

        const int rounds = 5; // 501 can't be won in five turns of 60 or by a bot busting out early
        for (int round = 1; round <= rounds; round++)
        {
            await owner.InvokeAsync("SubmitThrow", Code, 1, Sixty());
            Parallel.For(0, 200, _ => service.Kick(lobby));
            await UntilAsync(lobby, l => IsTurnOf(l, 1), "bots to finish the round");
            Read(lobby, l => l.TurnSequence).Should().Be(round * 4);
        }
        for (int i = 0; i < 100 && counts.Count < rounds * 9; i++) await Task.Delay(10);
        counts.Should().Equal(Enumerable.Range(0, rounds * 3).SelectMany(_ => new[] { 1, 2, 3 }));
    }

    // ---------- undo ----------

    [Fact]
    public async Task Undo_rewinds_past_bot_turns_to_the_last_human_turn()
    {
        await using var factory = new BotFactory(Fast);
        var (owner, lobby) = await SetUpAsync(factory, 0, 0);
        var guest = await ConnectAsync(factory, 2);
        var other = await ConnectAsync(factory, 3);
        await owner.InvokeAsync("AddBot", Code, "hard");
        await owner.InvokeAsync("AddBot", Code, "easy");
        // Seats: 1, 2, 3, bot, bot. User 3 throws last before the bots.
        await owner.InvokeAsync("StartGame", Code);
        await owner.InvokeAsync("SubmitThrow", Code, 1, Sixty());
        await guest.InvokeAsync("SubmitThrow", Code, 2, Sixty());
        await other.InvokeAsync("SubmitThrow", Code, 3, Sixty());
        await UntilAsync(lobby, l => IsTurnOf(l, 1), "bots to throw");
        Read(lobby, l => l.LastTurnUserId).Should().Be(3, "clients judge the undo permission by the human turn");

        await ShouldRejectAsync(guest.InvokeAsync("UndoTurn", Code, 2), "Only the lobby owner");
        await other.InvokeAsync("UndoTurn", Code, 3);

        await Task.Delay(50); // a stray bot loop would throw now
        Read(lobby, l => (l.TurnSequence, IsTurnOf(l, 3))).Should().Be((2, true));
        Read(lobby, l => l.Players.Select(p => p.Score).ToList()).Should().Equal(441, 441, 501, 501, 501);

        await other.InvokeAsync("SubmitThrow", Code, 3, Sixty());
        await UntilAsync(lobby, l => IsTurnOf(l, 1), "bots to throw again after the undo");
        Read(lobby, l => l.TurnSequence).Should().Be(5);
    }

    [Fact]
    public async Task Undo_in_the_middle_of_a_bot_turn_cancels_it()
    {
        await using var factory = new BotFactory(Slow);
        var (owner, lobby) = await SetUpAsync(factory, 0, 1);
        await owner.InvokeAsync("StartGame", Code);
        await owner.InvokeAsync("SubmitThrow", Code, 1, Sixty());
        await UntilAsync(lobby, l => BotHasThrown(l, 1), "the bot's first dart");

        await owner.InvokeAsync("UndoTurn", Code, 1);
        // Same turn number and player as before the undo, but a new turn: the old darts must not count.
        await owner.InvokeAsync("SubmitThrow", Code, 1, Sixty());
        Read(lobby, l => BotHasThrown(l, 1)).Should().BeFalse();
        await UntilAsync(lobby, l => IsTurnOf(l, 1), "the bot's new turn");
        Read(lobby, l => (l.TurnSequence, l.Players[1].Throws.Count)).Should().Be((2, 1));

        await owner.InvokeAsync("UndoTurn", Code, 1);
        await Task.Delay(Slow * 2);
        Read(lobby, l => (l.TurnSequence, l.CurrentTurnDarts)).Should().Be((0, null));
    }

    [Fact]
    public async Task There_is_nothing_to_undo_when_only_bots_have_thrown()
    {
        await using var factory = new BotFactory(Fast);
        var (owner, lobby) = await SetUpAsync(factory, 1, 0);
        await owner.InvokeAsync("StartGame", Code);
        await UntilAsync(lobby, l => IsTurnOf(l, 1), "the bot to open");

        Read(lobby, l => l.LastTurnUserId).Should().BeNull();
        await ShouldRejectAsync(owner.InvokeAsync("UndoTurn", Code, 1), "nothing to undo");
        Read(lobby, l => l.TurnSequence).Should().Be(1);
    }

    // ---------- leaving, pausing, resuming ----------

    [Fact]
    public async Task Bot_takes_over_when_the_current_human_leaves()
    {
        await using var factory = new BotFactory(Fast);
        var (owner, lobby) = await SetUpAsync(factory, 0, 1);
        await ConnectAsync(factory, 2);
        await owner.InvokeAsync("StartGame", Code);

        await owner.InvokeAsync("LeaveLobby", Code, 1);

        await UntilAsync(lobby, l => IsTurnOf(l, 2) && l.TurnSequence == 1, "the bot to throw");
    }

    [Fact]
    public async Task Lobby_with_only_bots_left_is_removed_and_its_bots_stop()
    {
        await using var factory = new BotFactory(Slow);
        var (owner, lobby) = await SetUpAsync(factory, 2, 0);
        await owner.InvokeAsync("StartGame", Code);
        await UntilAsync(lobby, l => BotHasThrown(l, 1), "the bot's first dart");

        await owner.InvokeAsync("LeaveLobby", Code, 1);

        factory.Services.GetRequiredService<LobbyManager>().GetLobby(Code).Should().BeNull();
        int darts = Read(lobby, l => l.CurrentTurnDarts!.Darts.Count);
        await Task.Delay(Slow * 2);
        Read(lobby, l => (l.TurnSequence, l.CurrentTurnDarts!.Darts.Count)).Should().Be((0, darts));
    }

    [Fact]
    public async Task Bots_pause_without_connected_humans_and_resume_on_rejoin()
    {
        await using var factory = new BotFactory(Slow);
        var (owner, lobby) = await SetUpAsync(factory, 1, 0);
        await owner.InvokeAsync("StartGame", Code);
        await UntilAsync(lobby, l => BotHasThrown(l, 1), "the bot's first dart");
        await owner.InvokeAsync("DisconnectFromLobby", Code, 1);

        var before = Read(lobby, l => l.CurrentTurnDarts!.Darts);
        await Task.Delay(Slow * 3);
        Read(lobby, l => l.CurrentTurnDarts!.Darts).Should().BeSameAs(before);

        await JoinAsync(owner, 1);
        await UntilAsync(lobby, l => BotHasThrown(l, before.Count + 1), "the bot to resume");
        Read(lobby, l => l.CurrentTurnDarts!.Darts[0]).Should().BeSameAs(before[0], "the turn continues, it doesn't restart");
        await UntilAsync(lobby, l => IsTurnOf(l, 1), "the bot to finish its turn");
    }

    // ---------- match end ----------

    [Fact]
    public async Task Bot_match_finishes_without_being_submitted_and_can_be_replayed()
    {
        await using var factory = new BotFactory(Fast);
        var (owner, lobby) = await SetUpAsync(factory, 1, 0, "301", "pro");
        await owner.InvokeAsync("ChangeSetsAndLegs", Code, 0, 2);
        var finished = new TaskCompletionSource<int?>();
        owner.On<int?>("GameFinished", id => finished.TrySetResult(id));
        var legs = new ConcurrentQueue<LegWonInfo>();
        owner.On<LegWonInfo>("LegWon", legs.Enqueue);
        await owner.InvokeAsync("StartGame", Code);

        var miss = new ServerThrow { Multiplier1 = 1, Multiplier2 = 1, Multiplier3 = 1 };
        for (int i = 0; i < 500; i++)
        {
            await UntilAsync(lobby, l => l.GameStatus == GameStatus.Finished || IsTurnOf(l, 1), "the bot");
            if (Read(lobby, l => l.GameStatus) == GameStatus.Finished) break;
            await owner.InvokeAsync("SubmitThrow", Code, 1, miss);
        }

        (await finished.Task.WaitAsync(TimeSpan.FromSeconds(3))).Should().Be(-1);
        legs.Should().ContainSingle().Which.WinnerUserId.Should().Be(-1);
        factory.SubmittedMatches.Should().BeEmpty("bots have no account");

        await owner.InvokeAsync("StartGame", Code);
        await UntilAsync(lobby, l => IsTurnOf(l, 1) && l.TurnSequence == 1, "the bot to open the rematch");
    }

    [Fact]
    public async Task Matches_between_humans_are_still_submitted()
    {
        await using var factory = new BotFactory(Fast);
        var (owner, _) = await SetUpAsync(factory, 0, 0, "301");
        await owner.InvokeAsync("ChangeOutMode", Code, "straight");
        await owner.InvokeAsync("StartGame", Code);
        for (int i = 0; i < 5; i++) await owner.InvokeAsync("SubmitThrow", Code, 1, Sixty());
        await owner.InvokeAsync("SubmitThrow", Code, 1,
            new ServerThrow { Score1 = 1, Multiplier1 = 1, Multiplier2 = 1, Multiplier3 = 1 });
        for (int i = 0; i < 100 && factory.SubmittedMatches.IsEmpty; i++) await Task.Delay(10);
        factory.SubmittedMatches.Should().ContainSingle();
    }
}
