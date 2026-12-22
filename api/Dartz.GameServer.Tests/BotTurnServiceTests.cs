using Dartz.GameServer.Bots;
using Dartz.GameServer.Hubs;
using Dartz.GameServer.Models;
using Dartz.GameServer.Services;
using FluentAssertions;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Dartz.GameServer.Tests;

/// <summary>A failing broadcast must neither end the bot's game silently nor crash the server.</summary>
public class BotTurnServiceTests
{
    private sealed class FlakyHub : IHubContext<GameHub>, IHubClients, IClientProxy
    {
        public volatile int FailuresLeft;

        public IHubClients Clients => this;
        public IGroupManager Groups => throw new NotSupportedException();
        public IClientProxy All => this;
        public IClientProxy AllExcept(IReadOnlyList<string> excludedConnectionIds) => this;
        public IClientProxy Client(string connectionId) => this;
        IClientProxy IHubClients<IClientProxy>.Clients(IReadOnlyList<string> connectionIds) => this;
        public IClientProxy Group(string groupName) => this;
        public IClientProxy GroupExcept(string groupName, IReadOnlyList<string> excludedConnectionIds) => this;
        IClientProxy IHubClients<IClientProxy>.Groups(IReadOnlyList<string> groupNames) => this;
        public IClientProxy User(string userId) => this;
        public IClientProxy Users(IReadOnlyList<string> userIds) => this;

        public Task SendCoreAsync(string method, object?[] args, CancellationToken cancellationToken = default) =>
            Interlocked.Decrement(ref FailuresLeft) >= 0
                ? throw new InvalidOperationException("broadcast failed") : Task.CompletedTask;
    }

    private sealed class Lifetime : IHostApplicationLifetime
    {
        public CancellationToken ApplicationStarted => default;
        public CancellationToken ApplicationStopping => default;
        public CancellationToken ApplicationStopped => default;
        public void StopApplication() { }
    }

    private sealed class CountingLogger : ILogger<BotTurnService>
    {
        public int Errors;
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel level, EventId id, TState state, Exception? ex, Func<TState, Exception?, string> f)
        {
            if (level == LogLevel.Error) Interlocked.Increment(ref Errors);
        }
    }

    private static async Task<bool> EventuallyAsync(Func<bool> condition)
    {
        for (int i = 0; i < 500; i++)
        {
            if (condition()) return true;
            await Task.Delay(5);
        }
        return false;
    }

    private static (BotTurnService Service, ServerLobby Lobby, FlakyHub Hub, CountingLogger Log) SetUp(int failures)
    {
        var manager = new LobbyManager();
        var lobby = manager.CreateLobby("ERR", 1, "alice", "501")!;
        for (int i = 0; i < 3; i++) lobby.Players.Add(BotRoster.Create(lobby, "medium"));
        manager.AddPlayer(lobby, 1, "alice", "A", null, "#000", "c1");
        lobby.TargetLegs = 1;
        GameModeLogic.Initialize(lobby);

        var hub = new FlakyHub { FailuresLeft = failures };
        var log = new CountingLogger();
        var options = Options.Create(new BotOptions
        {
            FirstDartDelayMs = 0, DartDelayMs = 0, TurnEndDelayMs = 0, NewLegDelayMs = 0, ErrorRetryDelayMs = 0,
        });
        return (new BotTurnService(manager, hub, options, new Lifetime(), log), lobby, hub, log);
    }

    [Fact]
    public async Task Transient_errors_are_logged_and_the_bots_carry_on()
    {
        var (service, lobby, _, log) = SetUp(failures: 3);
        service.Kick(lobby);
        (await EventuallyAsync(() => lobby.CurrentPlayerIndex == 3)).Should().BeTrue();
        log.Errors.Should().Be(3);
        lobby.TurnSequence.Should().Be(3, "an error after a step must not repeat the step");
    }

    [Fact]
    public async Task Permanent_errors_stop_the_loop_until_the_next_kick()
    {
        var (service, lobby, hub, log) = SetUp(failures: 5);
        service.Kick(lobby);
        (await EventuallyAsync(() => log.Errors == 6)).Should().BeTrue("five failures plus the final notice");
        await Task.Delay(30);
        lobby.CurrentPlayerIndex.Should().BeLessThan(3);

        hub.FailuresLeft = 0;
        service.Kick(lobby);
        (await EventuallyAsync(() => lobby.CurrentPlayerIndex == 3)).Should().BeTrue();
    }
}
