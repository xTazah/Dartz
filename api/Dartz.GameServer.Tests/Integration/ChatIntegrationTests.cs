using System.Text.Json;
using Dartz.GameServer.Models;
using Dartz.GameServer.Services;
using FluentAssertions;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;

namespace Dartz.GameServer.Tests.Integration;

public class ChatIntegrationTests : IAsyncLifetime
{
    private const string Lobby = "CHAT";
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

    private static Task JoinAsync(HubConnection conn, int userId, string username) =>
        conn.InvokeAsync("JoinLobby", Lobby, userId, username, username[..1], null, "#000");

    private async Task<HubConnection> CreateLobbyAsync()
    {
        var alice = await ConnectAsync(1, "alice");
        await alice.InvokeAsync("CreateLobby", Lobby, 1, "alice", "501");
        await JoinAsync(alice, 1, "alice");
        return alice;
    }

    /// <summary>Everything the event brings, as the raw arguments.</summary>
    private static List<JsonElement[]> Collect(HubConnection conn, string method, params Type[] types)
    {
        var received = new List<JsonElement[]>();
        conn.On(method, types, args =>
        {
            lock (received) received.Add(args.Select(a => JsonSerializer.SerializeToElement(a)).ToArray());
            return Task.CompletedTask;
        });
        return received;
    }

    private static List<JsonElement[]> CollectChat(HubConnection conn) =>
        Collect(conn, "LobbyChatMessage", typeof(string), typeof(JsonElement));

    private static async Task<JsonElement[]> WaitFor(List<JsonElement[]> received, int count)
    {
        var deadline = DateTime.UtcNow + WaitTimeout;
        while (true)
        {
            lock (received) if (received.Count >= count) return received[count - 1];
            if (DateTime.UtcNow > deadline) throw new TimeoutException($"Only {received.Count} of {count} events");
            await Task.Delay(20);
        }
    }

    [Fact]
    public async Task Messages_reach_everyone_while_waiting_and_in_the_game()
    {
        var alice = await CreateLobbyAsync();
        var bob = await ConnectAsync(2, "bob");
        await JoinAsync(bob, 2, "bob");
        var atBob = CollectChat(bob);
        var atAlice = CollectChat(alice);

        await alice.InvokeAsync("SendLobbyMessage", Lobby, " good luck ", null);
        var args = await WaitFor(atBob, 1);
        args[0].GetString().Should().Be(Lobby);
        args[1].GetProperty("text").GetString().Should().Be("good luck");
        args[1].GetProperty("senderId").GetInt32().Should().Be(1);
        args[1].GetProperty("senderName").GetString().Should().Be("alice");

        await alice.InvokeAsync("StartGame", Lobby);
        var carol = await ConnectAsync(3, "carol");
        await JoinAsync(carol, 3, "carol"); // spectator
        await carol.InvokeAsync("SendLobbyMessage", Lobby, null,
            new ChatGif("https://static.klipy.com/a.gif", "Bullseye", 220, 120));

        (await WaitFor(atAlice, 2))[1].GetProperty("gif").GetProperty("width").GetInt32().Should().Be(220);
        (await carol.InvokeAsync<List<JsonElement>>("GetLobbyChat", Lobby)).Should().HaveCount(2, "late joiners see what was said");
    }

    [Fact]
    public async Task The_chat_is_not_part_of_lobby_updates()
    {
        var alice = await CreateLobbyAsync();
        await alice.InvokeAsync("SendLobbyMessage", Lobby, "hi", null);

        var lobby = await alice.InvokeAsync<JsonElement>("JoinLobby", Lobby, 1, "alice", "a", null, "#000");

        lobby.TryGetProperty("chat", out _).Should().BeFalse();
    }

    [Fact]
    public async Task Outsiders_can_neither_read_nor_write()
    {
        var alice = await CreateLobbyAsync();
        await alice.InvokeAsync("SendLobbyMessage", Lobby, "hi", null);
        var mallory = await ConnectAsync(9, "mallory");

        foreach (var call in new Func<Task>[]
                 {
                     () => mallory.InvokeAsync("GetLobbyChat", Lobby),
                     () => mallory.InvokeAsync("SendLobbyMessage", Lobby, "hi", null),
                     () => mallory.InvokeAsync("ReactToLobbyMessage", Lobby, 1, "👍", true),
                     () => mallory.InvokeAsync("DeleteLobbyMessage", Lobby, 1),
                 })
            await call.Should().ThrowAsync<HubException>().WithMessage("*not in this lobby*");
    }

    [Fact]
    public async Task Invalid_messages_and_reactions_are_rejected()
    {
        var alice = await CreateLobbyAsync();

        var empty = () => alice.InvokeAsync("SendLobbyMessage", Lobby, "  ", null);
        var foreignGif = () => alice.InvokeAsync("SendLobbyMessage", Lobby, null, new ChatGif("https://evil.example/a.gif", null, 9, 9));
        var notAnEmoji = () => alice.InvokeAsync("ReactToLobbyMessage", Lobby, 1, "lol", true);

        await empty.Should().ThrowAsync<HubException>().WithMessage("*empty*");
        await foreignGif.Should().ThrowAsync<HubException>().WithMessage("*GIF*");
        await notAnEmoji.Should().ThrowAsync<HubException>().WithMessage("*emoji*");
    }

    [Fact]
    public async Task Reactions_and_deletions_send_the_updated_message()
    {
        var alice = await CreateLobbyAsync();
        var bob = await ConnectAsync(2, "bob");
        await JoinAsync(bob, 2, "bob");
        var atAlice = CollectChat(alice);

        await alice.InvokeAsync("SendLobbyMessage", Lobby, "180!", null);
        await bob.InvokeAsync("ReactToLobbyMessage", Lobby, 1, "🎯", true);
        await bob.InvokeAsync("ReactToLobbyMessage", Lobby, 1, "🎯", true); // no change, no event
        await bob.InvokeAsync("DeleteLobbyMessage", Lobby, 1); // not his: no event
        await alice.InvokeAsync("DeleteLobbyMessage", Lobby, 1);

        var reaction = (await WaitFor(atAlice, 2))[1].GetProperty("reactions")[0];
        reaction.GetProperty("emoji").GetString().Should().Be("🎯");
        reaction.GetProperty("userIds").EnumerateArray().Select(u => u.GetInt32()).Should().Equal(2);
        var deleted = (await WaitFor(atAlice, 3))[1];
        deleted.GetProperty("deleted").GetBoolean().Should().BeTrue();
        deleted.GetProperty("text").ValueKind.Should().Be(JsonValueKind.Null);
        deleted.GetProperty("reactions").GetArrayLength().Should().Be(0);
    }

    [Fact]
    public async Task Flooding_is_stopped()
    {
        var alice = await CreateLobbyAsync();
        var flood = async () =>
        {
            for (var i = 0; i < ChatRateLimiter.MessageBurst * 3; i++)
                await alice.InvokeAsync("SendLobbyMessage", Lobby, "spam", null);
        };
        await flood.Should().ThrowAsync<HubException>().WithMessage("*too fast*");
    }

    [Fact]
    public async Task Direct_message_signals_reach_the_friend_and_my_other_devices_only()
    {
        var types = new[] { typeof(int), typeof(int), typeof(bool) };
        var alice = await ConnectAsync(1, "alice");
        var aliceElsewhere = await ConnectAsync(1, "alice");
        var bob = await ConnectAsync(2, "bob");
        var carol = await ConnectAsync(3, "carol");
        var atAlice = Collect(alice, "DirectMessageChanged", types);
        var atAliceElsewhere = Collect(aliceElsewhere, "DirectMessageChanged", types);
        var atBob = Collect(bob, "DirectMessageChanged", types);
        var atCarol = Collect(carol, "DirectMessageChanged", types);
        var readElsewhere = Collect(aliceElsewhere, "ConversationRead", typeof(int));

        await alice.InvokeAsync("SignalDirectMessage", 2, 77, true);
        await alice.InvokeAsync("SignalConversationRead", 2);

        (await WaitFor(atBob, 1)).Select(a => a.ToString()).Should().Equal("1", "77", "True");
        (await WaitFor(atAliceElsewhere, 1)).Select(a => a.ToString()).Should().Equal("2", "77", "True");
        (await WaitFor(readElsewhere, 1))[0].GetInt32().Should().Be(2);
        atAlice.Should().BeEmpty();
        atCarol.Should().BeEmpty();
    }

    [Fact]
    public void Old_messages_drop_out_and_a_reopened_lobby_starts_empty()
    {
        var lobby = new ServerLobby { GameStatus = GameStatus.Finished };
        for (var i = 0; i < LobbyChat.MaxMessages + 5; i++) lobby.Chat.Add(1, "alice", $"{i}", null);
        lobby.Chat.Snapshot().Should().HaveCount(LobbyChat.MaxMessages);
        lobby.Chat.Snapshot()[0].Text.Should().Be("5");

        LobbyManager.ReopenIfDeserted(lobby);

        lobby.Chat.Snapshot().Should().BeEmpty();
        lobby.Chat.Add(1, "alice", "new", null).Id.Should().Be(LobbyChat.MaxMessages + 6);
    }
}
