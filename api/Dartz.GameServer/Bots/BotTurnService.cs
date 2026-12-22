using System.Collections.Concurrent;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Options;
using Dartz.GameServer.Hubs;
using Dartz.GameServer.Models;
using Dartz.GameServer.Services;

namespace Dartz.GameServer.Bots;

/// <summary>
/// Plays the turns of bots. Call <see cref="Kick"/> after anything that may have
/// given a bot the turn or brought a human back; it is cheap and idempotent.
///
/// At most one loop runs per lobby. It repeats: plan the next step under the
/// lobby lock, wait, then re-check under the lock that nothing changed before
/// applying it. The <see cref="CurrentTurnDarts"/> instance identifies the bot's
/// turn: undo, restart and every processed turn replace or clear it, which turns
/// a pending step into a no-op. The darts thrown so far live in it as well, so a
/// turn paused because all humans left continues where it stopped.
/// </summary>
public class BotTurnService
{
    private const int MaxConsecutiveFailures = 5;

    private readonly LobbyManager _lobbies;
    private readonly IHubContext<GameHub> _hub;
    private readonly BotOptions _options;
    private readonly ILogger<BotTurnService> _logger;
    private readonly CancellationToken _stopping;

    // Lobbies with a running loop. Entries are added and removed under the lobby
    // lock, so a kick can never slip between a loop's last check and its exit.
    private readonly ConcurrentDictionary<ServerLobby, byte> _active = new();

    public BotTurnService(LobbyManager lobbies, IHubContext<GameHub> hub, IOptions<BotOptions> options,
        IHostApplicationLifetime lifetime, ILogger<BotTurnService> logger)
    {
        _lobbies = lobbies;
        _hub = hub;
        _options = options.Value;
        _logger = logger;
        _stopping = lifetime.ApplicationStopping;
    }

    private sealed record Step(ServerPlayer Bot, CurrentTurnDarts Turn, int DartsThrown, bool EndsTurn, int DelayMs);

    /// <summary>Starts the bot loop if a bot is to throw and none is running yet.</summary>
    public void Kick(ServerLobby lobby)
    {
        lock (lobby.SyncRoot)
        {
            if (BotToThrow(lobby) == null || !_active.TryAdd(lobby, 0)) return;
        }
        _ = Task.Run(() => RunAsync(lobby));
    }

    private async Task RunAsync(ServerLobby lobby)
    {
        int failures = 0;
        while (true)
        {
            try
            {
                Step step;
                lock (lobby.SyncRoot)
                {
                    if (_stopping.IsCancellationRequested || PlanStep(lobby) is not { } next)
                    {
                        _active.TryRemove(lobby, out _);
                        return;
                    }
                    step = next;
                }

                await Task.Delay(Math.Max(0, step.DelayMs), _stopping);
                await ExecuteAsync(lobby, step);
                failures = 0;
            }
            catch (OperationCanceledException) when (_stopping.IsCancellationRequested)
            {
                // Server shutdown: the next iteration deregisters and exits.
            }
            catch (Exception ex)
            {
                failures++;
                _logger.LogError(ex, "Bot turn failed in lobby {LobbyId} (attempt {Attempt})", lobby.Id, failures);
                if (failures >= MaxConsecutiveFailures)
                {
                    _logger.LogError("Bots stopped in lobby {LobbyId} until its next action", lobby.Id);
                    lock (lobby.SyncRoot) _active.TryRemove(lobby, out _);
                    return;
                }
                await Task.Delay(Math.Max(0, _options.ErrorRetryDelayMs));
            }
        }
    }

    /// <summary>The bot whose turn it is, or null if bots have nothing to do (or nobody is watching).</summary>
    private ServerPlayer? BotToThrow(ServerLobby lobby)
    {
        if (lobby.GameStatus != GameStatus.Running || lobby.Players.Count == 0) return null;
        if (!ReferenceEquals(_lobbies.GetLobby(lobby.Id), lobby)) return null;

        var current = lobby.Players[lobby.CurrentPlayerIndex % lobby.Players.Count];
        if (!current.IsBot) return null;

        bool humanConnected = lobby.Players.Any(p => !p.IsBot && p.Connected)
            || lobby.Spectators.Any(s => s.Connected);
        return humanConnected ? current : null;
    }

    private Step? PlanStep(ServerLobby lobby)
    {
        var bot = BotToThrow(lobby);
        if (bot == null) return null;

        var turn = lobby.CurrentTurnDarts;
        if (turn == null || turn.PlayerId != bot.UserId)
            lobby.CurrentTurnDarts = turn = new CurrentTurnDarts { PlayerId = bot.UserId };

        int thrown = turn.Darts.Count;
        bool over = BotBrain.Evaluate(lobby.GameModeKey, lobby.OutMode, bot.Score, turn.Darts).Over;

        int delay = over ? _options.TurnEndDelayMs
            : thrown > 0 ? _options.DartDelayMs
            : _options.FirstDartDelayMs + (IsFirstTurnAfterLegWin(lobby) ? _options.NewLegDelayMs : 0);
        return new Step(bot, turn, thrown, over, delay);
    }

    private static bool IsFirstTurnAfterLegWin(ServerLobby lobby) =>
        lobby.UndoHistory.Count > 0 && lobby.UndoHistory[^1].CurrentLegNumber < lobby.CurrentLegNumber;

    private async Task ExecuteAsync(ServerLobby lobby, Step step)
    {
        List<DartPosition>? darts = null;
        TurnResult result = default;
        lock (lobby.SyncRoot)
        {
            // Undo, restart, leave, pause or removal while waiting: drop this step.
            // The loop then plans again from the current state.
            if (!ReferenceEquals(BotToThrow(lobby), step.Bot)
                || !ReferenceEquals(lobby.CurrentTurnDarts, step.Turn)
                || step.Turn.Darts.Count != step.DartsThrown)
                return;

            if (step.EndsTurn)
            {
                (result, _) = GameModeLogic.ProcessTurn(lobby, BotBrain.ToThrow(step.Turn.Darts));
                lobby.CurrentTurnDarts = null;
                lobby.SkipVotes.Clear();
            }
            else
            {
                var state = BotBrain.Evaluate(lobby.GameModeKey, lobby.OutMode, step.Bot.Score, step.Turn.Darts);
                var target = BotBrain.ChooseTarget(lobby.GameModeKey, lobby.OutMode, state.Remaining,
                    3 - step.DartsThrown);
                var dart = BotBrain.Throw(target, BotDifficulty.Scatter(step.Bot.BotDifficulty), Random.Shared);
                // A new list each time: the old one may be being serialized right now.
                step.Turn.Darts = darts = new List<DartPosition>(step.Turn.Darts) { dart };
            }
        }

        var group = _hub.Clients.Group(GameHub.GroupOf(lobby));
        if (darts != null)
            await group.SendAsync("DartPositionsUpdated", step.Bot.UserId, darts);
        else
            await GameHub.SendTurnEventsAsync(group, lobby, result, skippedUserId: null);
    }
}
