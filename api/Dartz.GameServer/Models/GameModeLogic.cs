namespace Dartz.GameServer.Models;

public enum TurnResult { Valid, Bust, LegWon, GameFinished }

public static class GameModeLogic
{
    public const string Mode301 = "301";
    public const string Mode501 = "501";
    public const string Mode701 = "701";
    public const string ModeAroundTheClock = "around-the-clock";
    public const string ModeDoubleTraining = "double-training";
    public const string ModeCheckoutTraining = "checkout-training";

    public const string CheckoutDifficultyEasy = "easy";
    public const string CheckoutDifficultyMedium = "medium";
    public const string CheckoutDifficultyHard = "hard";

    public const string OutDouble = "double";
    public const string OutStraight = "straight";
    public const string OutMaster = "master";

    public static readonly IReadOnlySet<string> GameModes = new HashSet<string>
    {
        Mode301, Mode501, Mode701, ModeAroundTheClock, ModeDoubleTraining, ModeCheckoutTraining,
    };

    public static readonly IReadOnlySet<string> CheckoutDifficulties = new HashSet<string>
    {
        CheckoutDifficultyEasy, CheckoutDifficultyMedium, CheckoutDifficultyHard,
    };

    public static readonly IReadOnlySet<string> OutModes = new HashSet<string>
    {
        OutDouble, OutStraight, OutMaster,
    };

    public const int BullScore = 25;

    /// <summary>Maximum number of undo snapshots kept per lobby.</summary>
    public const int MaxUndoHistory = 50;

    // ==================== DISPATCH ====================

    public static bool IsSequenceMode(string gameModeKey) =>
        gameModeKey is ModeAroundTheClock or ModeDoubleTraining;

    public static void Initialize(ServerLobby lobby)
    {
        foreach (var player in lobby.Players)
        {
            player.Throws.Clear();
            player.Legs = 0;
            player.Sets = 0;
        }
        ResetStartingScores(lobby);
        lobby.CurrentPlayerIndex = 0;
        lobby.LegStarterIndex = 0;
        lobby.CurrentLegNumber = 1;
        lobby.TurnSequence = 0;
        lobby.UndoHistory.Clear();
        lobby.LastLegWon = null;
        lobby.GameStatus = GameStatus.Running;
        lobby.WinnerUserId = null;
    }

    public static (TurnResult result, ServerLobby lobby) ProcessTurn(
        ServerLobby lobby, ServerThrow dartThrow)
    {
        return lobby.GameModeKey switch
        {
            // Targets 1-20 in order, then Bull. Any multiplier counts.
            ModeAroundTheClock => ProcessTurnSequence(lobby, dartThrow,
                doublesOnly: false, endWithBull: true),
            // Doubles D1-D20 in order. Only doubles on the target count.
            ModeDoubleTraining => ProcessTurnSequence(lobby, dartThrow,
                doublesOnly: true, endWithBull: false),
            _ => ProcessTurnX01(lobby, dartThrow),
        };
    }

    /// <summary>
    /// Undoes the last processed turn by restoring the snapshot taken before it:
    /// scores, legs and sets of every player, the current player, the leg starter
    /// and the match status. Works across leg and set wins.
    /// </summary>
    /// <returns>false if there was nothing to undo.</returns>
    public static bool UndoLastTurn(ServerLobby lobby)
    {
        if (lobby.UndoHistory.Count == 0) return false;
        var snapshot = lobby.UndoHistory[^1];
        lobby.UndoHistory.RemoveAt(lobby.UndoHistory.Count - 1);

        foreach (var ps in snapshot.Players)
        {
            var player = lobby.Players.FirstOrDefault(p => p.UserId == ps.UserId);
            if (player == null) continue;
            player.Score = ps.Score;
            player.Legs = ps.Legs;
            player.Sets = ps.Sets;
            if (player.Throws.Count > ps.ThrowCount)
                player.Throws.RemoveRange(ps.ThrowCount, player.Throws.Count - ps.ThrowCount);
        }

        lobby.CurrentPlayerIndex = lobby.Players.Count == 0
            ? 0 : Math.Clamp(snapshot.CurrentPlayerIndex, 0, lobby.Players.Count - 1);
        lobby.LegStarterIndex = lobby.Players.Count == 0
            ? 0 : Math.Clamp(snapshot.LegStarterIndex, 0, lobby.Players.Count - 1);
        lobby.CurrentLegNumber = snapshot.CurrentLegNumber;
        lobby.TurnSequence = snapshot.TurnSequence;
        lobby.GameStatus = snapshot.GameStatus;
        lobby.WinnerUserId = snapshot.WinnerUserId;
        lobby.LastLegWon = null;
        return true;
    }

    /// <summary>
    /// Undoes the last human turn and every bot turn after it. Undoing only a bot
    /// turn would be pointless: the bot would throw again at once.
    /// </summary>
    /// <returns>false (and nothing changes) if there is no human turn to undo.</returns>
    public static bool UndoLastHumanTurn(ServerLobby lobby)
    {
        int index = lobby.UndoHistory.FindLastIndex(s => !s.IsBotTurn);
        if (index < 0) return false;
        while (lobby.UndoHistory.Count > index) UndoLastTurn(lobby);
        return true;
    }

    public static int GetStartingScore(string gameModeKey)
    {
        if (IsSequenceMode(gameModeKey)) return 1;
        return int.TryParse(gameModeKey, out var start) && start > 1 ? start : 501;
    }

    private static void PushSnapshot(ServerLobby lobby, ServerPlayer thrower)
    {
        lobby.UndoHistory.Add(new TurnSnapshot
        {
            ThrowerUserId = thrower.UserId,
            IsBotTurn = thrower.IsBot,
            CurrentPlayerIndex = lobby.CurrentPlayerIndex,
            LegStarterIndex = lobby.LegStarterIndex,
            CurrentLegNumber = lobby.CurrentLegNumber,
            TurnSequence = lobby.TurnSequence,
            GameStatus = lobby.GameStatus,
            WinnerUserId = lobby.WinnerUserId,
            Players = lobby.Players
                .Select(p => new PlayerSnapshot(p.UserId, p.Score, p.Legs, p.Sets, p.Throws.Count))
                .ToList(),
        });
        if (lobby.UndoHistory.Count > MaxUndoHistory)
            lobby.UndoHistory.RemoveRange(0, lobby.UndoHistory.Count - MaxUndoHistory);
    }

    /// <summary>Stamps the server-side metadata on a throw about to be recorded.</summary>
    private static void Stamp(ServerLobby lobby, ServerThrow recorded, int scoreBefore)
    {
        lobby.TurnSequence++;
        recorded.ScoreBefore = scoreBefore;
        recorded.LegNumber = lobby.CurrentLegNumber;
        recorded.Sequence = lobby.TurnSequence;
    }

    // ==================== X01 (301 / 501 / 701) ====================

    /// <summary>A dart may finish the leg under the given out mode.</summary>
    public static bool IsLegalFinish(int score, int multiplier, string outMode) => outMode switch
    {
        OutStraight => multiplier >= 1,
        OutMaster => multiplier is 2 or 3, // bull (25 x2) counts as a double
        _ => multiplier == 2,
    };

    /// <summary>Kept for existing callers; X01 logic is shared by all X01 variants.</summary>
    public static (TurnResult result, ServerLobby lobby) ProcessTurn501(
        ServerLobby lobby, ServerThrow dartThrow) => ProcessTurnX01(lobby, dartThrow);

    /// <summary>
    /// Processes an X01 turn dart by dart. A dart reaching exactly 0 with a legal
    /// finishing dart wins the leg (later darts are ignored and recorded as 0x0).
    /// Going below 0, leaving 1 (double/master out) or reaching 0 with an illegal
    /// finishing dart is a bust: the turn scores nothing and is recorded as an
    /// empty throw flagged IsBust.
    /// </summary>
    public static (TurnResult result, ServerLobby lobby) ProcessTurnX01(
        ServerLobby lobby, ServerThrow dartThrow)
    {
        var player = lobby.Players[lobby.CurrentPlayerIndex];
        PushSnapshot(lobby, player);

        string outMode = lobby.GameModeKey == ModeCheckoutTraining
            ? OutDouble
            : lobby.OutMode ?? OutDouble;
        int scoreBefore = player.Score;
        int remaining = scoreBefore;
        int finishedAtDart = -1;
        bool bust = false;

        var darts = dartThrow.GetDarts();
        for (int i = 0; i < darts.Length; i++)
        {
            var (score, multiplier) = darts[i];
            int after = remaining - score * multiplier;

            if (after < 0) { bust = true; break; }
            if (after == 0)
            {
                if (IsLegalFinish(score, multiplier, outMode)) finishedAtDart = i;
                else bust = true;
                break;
            }
            if (after == 1 && outMode != OutStraight) { bust = true; break; }
            remaining = after;
        }

        if (bust)
        {
            var empty = new ServerThrow { IsBust = true, BustDarts = dartThrow.DartsOnly() };
            Stamp(lobby, empty, scoreBefore);
            if (lobby.GameModeKey == ModeCheckoutTraining)
                empty.ScoreAfter = scoreBefore;
            player.Throws.Add(empty);
            AdvancePlayer(lobby);
            return (TurnResult.Bust, lobby);
        }

        var recorded = dartThrow.DartsOnly();
        if (finishedAtDart >= 0)
        {
            // Darts after the finishing dart were never thrown.
            if (finishedAtDart < 2) { recorded.Score3 = 0; recorded.Multiplier3 = 0; }
            if (finishedAtDart < 1) { recorded.Score2 = 0; recorded.Multiplier2 = 0; }
            if (lobby.GameModeKey == ModeCheckoutTraining)
                recorded.ScoreAfter = 0;
        }
        Stamp(lobby, recorded, scoreBefore);
        player.Throws.Add(recorded);

        if (finishedAtDart >= 0)
        {
            player.Score = 0;
            return HandleLegWin(lobby, player, checkoutScore: scoreBefore);
        }

        player.Score = lobby.GameModeKey == ModeCheckoutTraining
            && lobby.CheckoutResetAfterThreeDarts
                ? scoreBefore
                : remaining;
        if (lobby.GameModeKey == ModeCheckoutTraining)
            recorded.ScoreAfter = player.Score;
        AdvancePlayer(lobby);
        return (TurnResult.Valid, lobby);
    }

    public static void Initialize501(ServerLobby lobby)
    {
        // Kept for backwards compatibility; Initialize() is mode-aware.
        lobby.GameModeKey = Mode501;
        Initialize(lobby);
    }

    // ==================== SEQUENCE MODES (Around the Clock / Double Training) ====================

    // Player.Score holds the current target: 1..20, then 25 (= Bull) if endWithBull.
    private static (TurnResult result, ServerLobby lobby) ProcessTurnSequence(
        ServerLobby lobby, ServerThrow dartThrow, bool doublesOnly, bool endWithBull)
    {
        var player = lobby.Players[lobby.CurrentPlayerIndex];
        PushSnapshot(lobby, player);

        int scoreBefore = player.Score;
        int target = player.Score;
        bool completed = false;

        foreach (var (score, multiplier) in dartThrow.GetDarts())
        {
            if (completed) break;

            bool hit = doublesOnly
                ? score == target && multiplier == 2
                : score == target;
            if (!hit) continue;

            if (target == 20)
            {
                if (endWithBull) target = BullScore;
                else completed = true;
            }
            else if (target == BullScore)
            {
                completed = true;
            }
            else
            {
                target++;
            }
        }

        var recorded = dartThrow.DartsOnly();
        Stamp(lobby, recorded, scoreBefore);
        player.Score = target;
        player.Throws.Add(recorded);

        if (!completed)
        {
            AdvancePlayer(lobby);
            return (TurnResult.Valid, lobby);
        }

        return HandleLegWin(lobby, player, checkoutScore: null);
    }

    // ==================== SHARED ====================

    private static (TurnResult result, ServerLobby lobby) HandleLegWin(
        ServerLobby lobby, ServerPlayer player, int? checkoutScore)
    {
        player.Legs++;
        bool setWon = false;

        if (lobby.TargetLegs != 0 && lobby.TargetSets != 0
            && player.Legs >= lobby.TargetLegs)
        {
            player.Sets++;
            setWon = true;
            // Reset every player's leg counter when a new set begins
            foreach (var p in lobby.Players)
                p.Legs = 0;
        }

        lobby.LastLegWon = new LegWonInfo(player.UserId, player.Username, setWon, checkoutScore);

        bool matchWon = false;
        if (lobby.TargetSets > 0 && player.Sets >= lobby.TargetSets)
            matchWon = true;
        else if (lobby.TargetSets == 0 && lobby.TargetLegs > 0
                 && player.Legs >= lobby.TargetLegs)
            matchWon = true;

        if (matchWon)
        {
            lobby.GameStatus = GameStatus.Finished;
            lobby.WinnerUserId = player.UserId;
            AdvancePlayer(lobby);
            return (TurnResult.GameFinished, lobby);
        }

        // Leg won but match continues: reset scores and rotate the leg starter.
        ResetStartingScores(lobby);

        lobby.CurrentLegNumber++;
        lobby.LegStarterIndex = (lobby.LegStarterIndex + 1) % lobby.Players.Count;
        lobby.CurrentPlayerIndex = lobby.LegStarterIndex;
        return (TurnResult.LegWon, lobby);
    }

    private static void AdvancePlayer(ServerLobby lobby)
    {
        lobby.CurrentPlayerIndex =
            (lobby.CurrentPlayerIndex + 1) % lobby.Players.Count;
    }

    private static void ResetStartingScores(ServerLobby lobby)
    {
        if (lobby.GameModeKey != ModeCheckoutTraining)
        {
            int startingScore = GetStartingScore(lobby.GameModeKey);
            foreach (var player in lobby.Players)
                player.Score = startingScore;
            return;
        }

        var scores = GetCheckoutTrainingScores(lobby.CheckoutDifficulty);
        if (scores.Count == 0)
            throw new InvalidOperationException("Checkout Training has no valid setup scores.");

        if (lobby.CheckoutSameSetupForAll)
        {
            int score = scores[Random.Shared.Next(scores.Count)];
            foreach (var player in lobby.Players)
                player.Score = score;
            return;
        }

        if (scores.Count < lobby.Players.Count)
            throw new InvalidOperationException("There are not enough distinct checkout scores for all players.");

        var shuffled = scores.ToArray();
        for (int i = shuffled.Length - 1; i > 0; i--)
        {
            int j = Random.Shared.Next(i + 1);
            (shuffled[i], shuffled[j]) = (shuffled[j], shuffled[i]);
        }
        for (int i = 0; i < lobby.Players.Count; i++)
            lobby.Players[i].Score = shuffled[i];
    }

    private static IReadOnlyList<int> GetCheckoutTrainingScores(string difficulty)
    {
        int maxDarts = difficulty switch
        {
            CheckoutDifficultyEasy => 1,
            CheckoutDifficultyMedium => 2,
            CheckoutDifficultyHard => 3,
            _ => throw new InvalidOperationException("Invalid Checkout Training difficulty."),
        };

        int[] dartScores = Enumerable.Range(1, 20)
            .SelectMany(segment => new[] { segment, segment * 2, segment * 3 })
            .Concat(new[] { 25, 50 })
            .Distinct()
            .ToArray();
        int[] finishScores = Enumerable.Range(1, 20)
            .Select(segment => segment * 2)
            .Append(50)
            .ToArray();

        var possible = new HashSet<int>();
        var setupSums = new HashSet<int> { 0 };
        for (int setupDarts = 0; setupDarts < maxDarts; setupDarts++)
        {
            foreach (int setup in setupSums)
            foreach (int finish in finishScores)
            {
                int score = setup + finish;
                if (score <= 170)
                    possible.Add(score);
            }

            setupSums = setupSums
                .SelectMany(sum => dartScores
                    .Where(dart => sum + dart <= 170)
                    .Select(dart => sum + dart))
                .ToHashSet();
        }

        return possible.Order().ToArray();
    }
}
