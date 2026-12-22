using Dartz.Business.Interfaces;
using Dartz.Model;
using Dartz.Model.DTO;
using Dartz.Service.Interfaces;

namespace Dartz.Service
{
    public class MatchService : IMatchService
    {
        private readonly IMatchRepository _matchRepository;

        public MatchService(IMatchRepository matchRepository)
        {
            _matchRepository = matchRepository;
        }

        /// <summary>
        /// Processes a match submission from the frontend:
        /// 1. Maps the DTO to entities (Match, MatchPlayers, Legs, Turns, Darts)
        /// 2. Reconstructs leg boundaries from throw data
        /// 3. Inserts everything to the database
        /// 4. Updates precomputed PlayerStats for each participant
        /// </summary>
        public async Task<Match> SubmitMatch(MatchSubmissionDto submission)
        {
            var match = new Match
            {
                GameModeKey = submission.GameModeKey,
                Sets = submission.Sets,
                Legs = submission.Legs,
                WinnerPlayerID = submission.WinnerPlayerId,
                StartedAt = submission.StartedAt.ToUniversalTime(),
                FinishedAt = submission.FinishedAt.ToUniversalTime(),
            };

            // Create MatchPlayer entities
            var matchPlayers = new Dictionary<int, MatchPlayer>(); // playerId -> MatchPlayer
            foreach (var playerDto in submission.Players)
            {
                var matchPlayer = new MatchPlayer
                {
                    Match = match,
                    PlayerID = playerDto.PlayerId,
                    PlayerIndex = playerDto.PlayerIndex,
                    FinalSets = playerDto.FinalSets,
                    FinalLegs = playerDto.FinalLegs,
                };
                matchPlayers[playerDto.PlayerId] = matchPlayer;
                match.MatchPlayers.Add(matchPlayer);
            }

            // Reconstruct legs and turns from the flat throw arrays.
            // In 501, a leg ends when a player's score reaches 0.
            // We interleave throws across players based on their PlayerIndex (turn order).
            ReconstructLegsAndTurns(match, submission, matchPlayers);

            // Save to database
            var savedMatch = await _matchRepository.AddMatch(match);

            // Update precomputed stats for each player
            await UpdatePlayerStats(match, submission, matchPlayers);

            return savedMatch;
        }

        public async Task<List<MatchHistoryDto>> GetMatchHistory(int playerId, int page, int pageSize)
        {
            var matches = await _matchRepository.GetMatchesByPlayer(playerId, page, pageSize);

            return matches.Select(m => new MatchHistoryDto
            {
                MatchId = m.ID,
                GameModeKey = m.GameModeKey,
                FinishedAt = m.FinishedAt,
                WinnerUsername = m.WinnerPlayer?.Username ?? "Unknown",
                WinnerPlayerId = m.WinnerPlayerID ?? 0,
                Sets = m.Sets,
                Legs = m.Legs,
                Players = m.MatchPlayers.Select(mp =>
                {
                    var totalPoints = mp.Turns.Sum(t => t.TotalPoints);
                    var turnCount = mp.Turns.Count;
                    return new MatchHistoryPlayerDto
                    {
                        PlayerId = mp.PlayerID,
                        Username = mp.Player.Username,
                        Initial = mp.Player.Initial,
                        FinalSets = mp.FinalSets,
                        FinalLegs = mp.FinalLegs,
                        Average = turnCount > 0 ? Math.Round((double)totalPoints / turnCount, 2) : 0,
                    };
                }).ToList(),
            }).ToList();
        }

        public async Task<MatchDetailDto?> GetMatchDetail(int matchId)
        {
            var match = await _matchRepository.GetMatchDetail(matchId);
            if (match == null) return null;

            return new MatchDetailDto
            {
                MatchId = match.ID,
                GameModeKey = match.GameModeKey,
                Sets = match.Sets,
                Legs = match.Legs,
                StartedAt = match.StartedAt,
                FinishedAt = match.FinishedAt,
                WinnerPlayerId = match.WinnerPlayerID ?? 0,
                WinnerUsername = match.WinnerPlayer?.Username ?? "Unknown",
                Players = match.MatchPlayers.OrderBy(mp => mp.PlayerIndex).Select(mp => new MatchDetailPlayerDto
                {
                    PlayerId = mp.PlayerID,
                    Username = mp.Player.Username,
                    Initial = mp.Player.Initial,
                    PlayerIndex = mp.PlayerIndex,
                    FinalSets = mp.FinalSets,
                    FinalLegs = mp.FinalLegs,
                }).ToList(),
                MatchLegs = match.MatchLegs.OrderBy(l => l.LegNumber).Select(l => new MatchDetailLegDto
                {
                    LegNumber = l.LegNumber,
                    WinnerPlayerId = l.WinnerPlayerID,
                    Turns = l.Turns.OrderBy(t => t.TurnNumber).Select(t => new MatchDetailTurnDto
                    {
                        TurnNumber = t.TurnNumber,
                        PlayerId = t.MatchPlayer.PlayerID,
                        Username = t.MatchPlayer.Player.Username,
                        ScoreBefore = t.ScoreBefore,
                        ScoreAfter = t.ScoreAfter,
                        TotalPoints = t.TotalPoints,
                        IsBust = t.IsBust,
                        Darts = t.Darts.OrderBy(d => d.DartNumber).Select(d => new MatchDetailDartDto
                        {
                            DartNumber = d.DartNumber,
                            BaseScore = d.BaseScore,
                            Multiplier = d.Multiplier,
                        }).ToList(),
                    }).ToList(),
                }).ToList(),
            };
        }

        public async Task<PlayerStatsDto?> GetPlayerStats(int playerId)
        {
            var stats = await _matchRepository.GetPlayerStats(playerId);
            if (stats == null) return null;

            return new PlayerStatsDto
            {
                PlayerId = stats.PlayerID,
                Username = stats.Player.Username,
                TotalMatches = stats.TotalMatches,
                TotalWins = stats.TotalWins,
                WinRate = stats.TotalMatches > 0 ? Math.Round((double)stats.TotalWins / stats.TotalMatches * 100, 1) : 0,
                TotalLegs = stats.TotalLegs,
                TotalLegsWon = stats.TotalLegsWon,
                OverallAverage = Math.Round(stats.OverallAverage, 2),
                TotalDarts = stats.TotalDarts,
                HighestTurnScore = stats.HighestTurnScore,
                Count100Plus = stats.Count100Plus,
                Count140Plus = stats.Count140Plus,
                Count180s = stats.Count180s,
                TotalBusts = stats.TotalBusts,
                TotalCheckoutAttempts = stats.TotalCheckoutAttempts,
                TotalCheckouts = stats.TotalCheckouts,
                CheckoutRate = stats.TotalCheckoutAttempts > 0
                    ? Math.Round((double)stats.TotalCheckouts / stats.TotalCheckoutAttempts * 100, 1) : 0,
                HighestCheckout = stats.HighestCheckout,
                BestLegDarts = stats.BestLegDarts,
                BestMatchAverage = Math.Round(stats.BestMatchAverage, 2),
                WorstMatchAverage = Math.Round(stats.WorstMatchAverage, 2),
                CurrentWinStreak = stats.CurrentWinStreak,
                LongestWinStreak = stats.LongestWinStreak,
                First9Average = Math.Round(stats.First9Average, 2),
                DartsPerLeg = stats.TotalLegsWon > 0
                    ? Math.Round((double)stats.TotalDarts / stats.TotalLegsWon, 1) : 0,
                LastPlayedAt = stats.LastPlayedAt,
            };
        }
        public async Task<List<OpponentStatsDto>> GetOpponentStats(int playerId)
        {
            var matches = await _matchRepository.GetMatchesWithOpponents(playerId);

            // Group by opponent
            var opponentMap = new Dictionary<int, OpponentStatsDto>();

            foreach (var match in matches)
            {
                var opponents = match.MatchPlayers
                    .Where(mp => mp.PlayerID != playerId)
                    .ToList();

                bool playerWon = match.WinnerPlayerID == playerId;

                foreach (var opp in opponents)
                {
                    if (!opponentMap.ContainsKey(opp.PlayerID))
                    {
                        opponentMap[opp.PlayerID] = new OpponentStatsDto
                        {
                            OpponentPlayerId = opp.PlayerID,
                            OpponentUsername = opp.Player.Username,
                            OpponentInitial = opp.Player.Initial,
                        };
                    }

                    var stats = opponentMap[opp.PlayerID];
                    stats.MatchesPlayed++;
                    if (playerWon) stats.Wins++;
                    else stats.Losses++;

                    if (stats.LastPlayedAt == null || match.FinishedAt > stats.LastPlayedAt)
                        stats.LastPlayedAt = match.FinishedAt;
                }
            }

            // Calculate win rates and sort
            foreach (var stats in opponentMap.Values)
            {
                stats.WinRate = stats.MatchesPlayed > 0
                    ? Math.Round((double)stats.Wins / stats.MatchesPlayed * 100, 1)
                    : 0;
            }

            return opponentMap.Values
                .OrderByDescending(o => o.MatchesPlayed)
                .ThenByDescending(o => o.WinRate)
                .ToList();
        }

        /// <summary>
        /// Reconstructs the leg/turn/dart structure from the per-player throw arrays.
        ///
        /// Current game servers stamp every throw with its leg number and a
        /// match-wide sequence number, so the exact turn order is known even though
        /// the leg starter rotates. Older submissions without that metadata fall back
        /// to replaying rounds in PlayerIndex order.
        /// X01 turns are replayed dart by dart under the match's out mode so busts
        /// and checkouts are detected correctly.
        /// </summary>
        private void ReconstructLegsAndTurns(Match match, MatchSubmissionDto submission, Dictionary<int, MatchPlayer> matchPlayers)
        {
            bool hasOrdering = submission.Players.Any(p => p.Throws.Count > 0)
                && submission.Players.All(p => p.Throws.All(t => t.LegNumber > 0 && t.Sequence > 0));

            if (hasOrdering)
                ReconstructFromOrdering(match, submission, matchPlayers);
            else
                ReconstructLegacy(match, submission, matchPlayers);
        }

        private void ReconstructFromOrdering(Match match, MatchSubmissionDto submission, Dictionary<int, MatchPlayer> matchPlayers)
        {
            int startingScore = GetStartingScore(submission.GameModeKey);
            string outMode = NormalizeOutMode(submission.OutMode);

            var legs = submission.Players
                .SelectMany(p => p.Throws.Select(t => (Player: p, Throw: t)))
                .GroupBy(e => e.Throw.LegNumber)
                .OrderBy(g => g.Key);

            int legNumber = 1;
            foreach (var legThrows in legs)
            {
                var leg = new Leg { Match = match, LegNumber = legNumber++ };
                var scores = submission.Players.ToDictionary(p => p.PlayerId, _ => startingScore);
                var turnCounts = submission.Players.ToDictionary(p => p.PlayerId, _ => 0);

                foreach (var (playerDto, throwDto) in legThrows.OrderBy(e => e.Throw.Sequence))
                {
                    int turnNumber = ++turnCounts[playerDto.PlayerId];
                    var turn = BuildTurn(leg, matchPlayers[playerDto.PlayerId], turnNumber,
                        scores[playerDto.PlayerId], throwDto, submission.GameModeKey, outMode);
                    scores[playerDto.PlayerId] = turn.ScoreAfter;
                    leg.Turns.Add(turn);

                    if (turn.ScoreAfter == 0)
                        leg.WinnerPlayerID = playerDto.PlayerId;
                }

                match.MatchLegs.Add(leg);
            }
        }

        /// <summary>
        /// Legacy reconstruction: replays throws round by round in PlayerIndex order,
        /// every leg starting with the first player.
        /// </summary>
        private void ReconstructLegacy(Match match, MatchSubmissionDto submission, Dictionary<int, MatchPlayer> matchPlayers)
        {
            // Sort players by their index (turn order)
            var sortedPlayers = submission.Players.OrderBy(p => p.PlayerIndex).ToList();
            int playerCount = sortedPlayers.Count;
            int startingScore = GetStartingScore(submission.GameModeKey);
            string outMode = NormalizeOutMode(submission.OutMode);

            // Track throw indices per player
            var throwIndices = new Dictionary<int, int>();
            foreach (var p in sortedPlayers)
                throwIndices[p.PlayerId] = 0;

            int legNumber = 1;
            bool hasMoreThrows = true;

            while (hasMoreThrows)
            {
                var leg = new Leg
                {
                    Match = match,
                    LegNumber = legNumber,
                };

                // Track scores per player for this leg
                var scores = new Dictionary<int, int>();
                foreach (var p in sortedPlayers)
                    scores[p.PlayerId] = startingScore;

                int turnNumber = 1;
                bool legComplete = false;

                while (!legComplete)
                {
                    bool anyThrowInRound = false;

                    for (int i = 0; i < playerCount; i++)
                    {
                        var playerDto = sortedPlayers[i];
                        int idx = throwIndices[playerDto.PlayerId];

                        if (idx >= playerDto.Throws.Count)
                            continue;

                        anyThrowInRound = true;
                        var throwDto = playerDto.Throws[idx];
                        throwIndices[playerDto.PlayerId] = idx + 1;

                        var turn = BuildTurn(leg, matchPlayers[playerDto.PlayerId], turnNumber,
                            scores[playerDto.PlayerId], throwDto, submission.GameModeKey, outMode);
                        scores[playerDto.PlayerId] = turn.ScoreAfter;
                        leg.Turns.Add(turn);

                        // Check if this player won the leg
                        if (turn.ScoreAfter == 0)
                        {
                            leg.WinnerPlayerID = playerDto.PlayerId;
                            legComplete = true;
                            break;
                        }
                    }

                    if (!anyThrowInRound)
                    {
                        legComplete = true; // No more throws available
                    }

                    turnNumber++;
                }

                match.MatchLegs.Add(leg);
                legNumber++;

                // Check if any player still has throws remaining
                hasMoreThrows = sortedPlayers.Any(p => throwIndices[p.PlayerId] < p.Throws.Count);
            }
        }

        /// <summary>
        /// Replays one turn and builds its Turn/Dart entities. ScoreAfter == 0 marks
        /// a won leg in every mode (for sequence modes: the completed sequence).
        /// </summary>
        private static Turn BuildTurn(Leg leg, MatchPlayer matchPlayer, int turnNumber, int scoreBefore,
            MatchSubmissionThrowDto throwDto, string gameModeKey, string outMode)
        {
            int scoreAfter;
            int totalPoints;
            bool isBust = false;

            if (IsSequenceMode(gameModeKey))
            {
                // "score" is the current target. TotalPoints = targets hit this turn.
                var (hits, targetAfter, completed) = ReplaySequenceThrow(gameModeKey, scoreBefore, throwDto);
                totalPoints = hits;
                scoreAfter = completed ? 0 : targetAfter;
            }
            else
            {
                (scoreAfter, totalPoints, isBust) = ReplayX01Throw(scoreBefore, DartsOf(throwDto), outMode);
            }

            var turn = new Turn
            {
                Leg = leg,
                MatchPlayer = matchPlayer,
                TurnNumber = turnNumber,
                ScoreBefore = scoreBefore,
                ScoreAfter = scoreAfter,
                TotalPoints = totalPoints,
                IsBust = isBust,
            };

            turn.Darts.Add(new Dart { Turn = turn, DartNumber = 1, BaseScore = throwDto.Score1, Multiplier = throwDto.Multiplier1 });
            turn.Darts.Add(new Dart { Turn = turn, DartNumber = 2, BaseScore = throwDto.Score2, Multiplier = throwDto.Multiplier2 });
            turn.Darts.Add(new Dart { Turn = turn, DartNumber = 3, BaseScore = throwDto.Score3, Multiplier = throwDto.Multiplier3 });
            return turn;
        }

        private static (int Score, int Multiplier)[] DartsOf(MatchSubmissionThrowDto t) => new[]
        {
            (t.Score1, t.Multiplier1),
            (t.Score2, t.Multiplier2),
            (t.Score3, t.Multiplier3),
        };

        // ==================== X01 rules ====================
        // Mirrors the authoritative GameServer logic (GameModeLogic.ProcessTurnX01).

        private const string OutDouble = "double";
        private const string OutStraight = "straight";
        private const string OutMaster = "master";

        private static string NormalizeOutMode(string? outMode) =>
            outMode is OutStraight or OutMaster ? outMode : OutDouble;

        private static bool IsLegalFinish(int multiplier, string outMode) => outMode switch
        {
            OutStraight => multiplier >= 1,
            OutMaster => multiplier is 2 or 3, // bull (25 x2) counts as a double
            _ => multiplier == 2,
        };

        /// <summary>
        /// Replays an X01 turn dart by dart. Reaching 0 with a legal finishing dart
        /// ends the turn (later darts ignored). Going below 0, leaving 1 (double /
        /// master out) or reaching 0 with an illegal finishing dart is a bust: the
        /// score is unchanged and the turn scores 0 points.
        /// </summary>
        internal static (int scoreAfter, int points, bool isBust) ReplayX01Throw(
            int scoreBefore, (int Score, int Multiplier)[] darts, string outMode)
        {
            int remaining = scoreBefore;
            foreach (var (score, multiplier) in darts)
            {
                int after = remaining - score * multiplier;
                if (after < 0) return (scoreBefore, 0, true);
                if (after == 0)
                {
                    return IsLegalFinish(multiplier, outMode)
                        ? (0, scoreBefore, false)
                        : (scoreBefore, 0, true);
                }
                if (after == 1 && outMode != OutStraight) return (scoreBefore, 0, true);
                remaining = after;
            }
            return (remaining, scoreBefore - remaining, false);
        }

        private static readonly (int Score, int Multiplier)[] AllDarts =
            Enumerable.Range(1, 20)
                .SelectMany(s => new[] { (s, 1), (s, 2), (s, 3) })
                .Concat(new[] { (25, 1), (25, 2) })
                .ToArray();

        private const int MaxFinishTable = 180;
        private static readonly Dictionary<string, bool[,]> FinishTables = new()
        {
            [OutDouble] = BuildFinishTable(OutDouble),
            [OutStraight] = BuildFinishTable(OutStraight),
            [OutMaster] = BuildFinishTable(OutMaster),
        };

        /// <summary>table[n, s] = score s can be finished with at most n darts.</summary>
        private static bool[,] BuildFinishTable(string outMode)
        {
            var table = new bool[4, MaxFinishTable + 1];
            foreach (var (s, m) in AllDarts)
                if (s * m <= MaxFinishTable && IsLegalFinish(m, outMode))
                    table[1, s * m] = true;

            for (int n = 2; n <= 3; n++)
            {
                for (int score = 2; score <= MaxFinishTable; score++)
                {
                    if (table[n - 1, score]) { table[n, score] = true; continue; }
                    foreach (var (s, m) in AllDarts)
                    {
                        int v = s * m;
                        if (v < score && table[n - 1, score - v]) { table[n, score] = true; break; }
                    }
                }
            }
            return table;
        }

        /// <summary>True if <paramref name="score"/> can be finished with at most <paramref name="darts"/> darts.</summary>
        internal static bool CanFinish(int score, int darts, string outMode)
        {
            if (score <= 0 || score > MaxFinishTable || darts <= 0) return false;
            return FinishTables[NormalizeOutMode(outMode)][Math.Min(darts, 3), score];
        }

        /// <summary>
        /// A turn counts as a checkout attempt if, before any of its darts, the
        /// remaining score could be finished with the darts left in the turn
        /// (e.g. 100 → S20 leaves 80 with two darts: an attempt; 180 → T20 → T20
        /// never leaves a finish: not an attempt).
        /// </summary>
        internal static bool IsCheckoutAttempt(int scoreBefore, (int Score, int Multiplier)[] darts, string outMode)
        {
            int remaining = scoreBefore;
            for (int i = 0; i < darts.Length; i++)
            {
                if (CanFinish(remaining, darts.Length - i, outMode)) return true;
                remaining -= darts[i].Score * darts[i].Multiplier;
                if (remaining <= 0) return false; // bust or already finished
            }
            return false;
        }

        /// <summary>
        /// Returns the starting score for a given game mode. X01 modes encode it
        /// in the key ("301", "501", "701").
        /// </summary>
        private static int GetStartingScore(string gameModeKey)
        {
            if (IsSequenceMode(gameModeKey)) return 1; // sequence modes start at target 1
            return int.TryParse(gameModeKey, out var start) && start > 1 ? start : 501;
        }

        /// <summary>
        /// True for modes where players work through a sequence of targets
        /// instead of counting down points.
        /// </summary>
        private static bool IsSequenceMode(string gameModeKey) =>
            gameModeKey is "around-the-clock" or "double-training";

        /// <summary>
        /// Replays one throw of a sequence mode. Mirrors the authoritative
        /// GameServer logic: around-the-clock targets 1-20 then Bull (any
        /// multiplier counts); double-training targets D1-D20 (doubles only).
        /// </summary>
        private static (int hits, int targetAfter, bool completed) ReplaySequenceThrow(
            string gameModeKey, int targetBefore, MatchSubmissionThrowDto throwDto)
        {
            bool doublesOnly = gameModeKey == "double-training";
            bool endWithBull = gameModeKey == "around-the-clock";
            const int bull = 25;

            int target = targetBefore;
            int hits = 0;
            bool completed = false;

            foreach (var (score, multiplier) in DartsOf(throwDto))
            {
                if (completed) break;

                bool hit = doublesOnly
                    ? score == target && multiplier == 2
                    : score == target;
                if (!hit) continue;

                hits++;
                if (target == 20)
                {
                    if (endWithBull) target = bull;
                    else completed = true;
                }
                else if (target == bull)
                {
                    completed = true;
                }
                else
                {
                    target++;
                }
            }

            return (hits, target, completed);
        }

        /// <summary>
        /// Returns match counts per date for the GitHub-style activity heatmap.
        /// </summary>
        public async Task<List<ActivityDayDto>> GetActivityData(int playerId)
        {
            var matches = await _matchRepository.GetMatchesWithOpponents(playerId);

            return matches
                .GroupBy(m => m.FinishedAt.Date)
                .Select(g => new ActivityDayDto
                {
                    Date = g.Key.ToString("yyyy-MM-dd"),
                    Count = g.Count(),
                })
                .OrderBy(d => d.Date)
                .ToList();
        }

        /// <summary>
        /// Returns per-match averages in chronological order for trend chart.
        /// </summary>
        public async Task<List<MatchTrendPointDto>> GetMatchTrends(int playerId)
        {
            var matches = await _matchRepository.GetMatchesByPlayer(playerId, 1, 100);

            return matches
                .OrderBy(m => m.FinishedAt)
                .Select(m =>
                {
                    var mp = m.MatchPlayers.FirstOrDefault(p => p.PlayerID == playerId);
                    var totalPoints = mp?.Turns.Sum(t => t.TotalPoints) ?? 0;
                    var turnCount = mp?.Turns.Count ?? 0;
                    return new MatchTrendPointDto
                    {
                        MatchId = m.ID,
                        Date = m.FinishedAt,
                        Average = turnCount > 0 ? Math.Round((double)totalPoints / turnCount, 2) : 0,
                        Won = m.WinnerPlayerID == playerId,
                    };
                })
                .ToList();
        }

        /// <summary>
        /// Updates the precomputed PlayerStats for all match participants.
        /// </summary>
        private async Task UpdatePlayerStats(Match match, MatchSubmissionDto submission, Dictionary<int, MatchPlayer> matchPlayers)
        {
            foreach (var playerDto in submission.Players)
            {
                var existingStats = await _matchRepository.GetPlayerStats(playerDto.PlayerId);
                var stats = existingStats ?? new PlayerStats
                {
                    PlayerID = playerDto.PlayerId,
                    WorstMatchAverage = double.MaxValue,
                };

                bool isWinner = match.WinnerPlayerID == playerDto.PlayerId;

                // ── Per-turn stats (from the reconstructed turns, so busts score 0) ──
                int matchTurns = 0;
                int matchPoints = 0;
                int matchHighest = 0;
                int match100Plus = 0;
                int match140Plus = 0;
                int match180s = 0;
                var mp = matchPlayers[playerDto.PlayerId];

                foreach (var playerTurn in match.MatchLegs.SelectMany(l => l.Turns).Where(t => t.MatchPlayer == mp))
                {
                    int turnTotal = playerTurn.TotalPoints;

                    matchTurns++;
                    matchPoints += turnTotal;
                    if (turnTotal > matchHighest) matchHighest = turnTotal;
                    if (turnTotal >= 100) match100Plus++;
                    if (turnTotal >= 140) match140Plus++;
                    if (turnTotal == 180) match180s++;
                }

                int matchDarts = matchTurns * 3;

                // ── First 9 (first 3 turns per leg) ──
                int first9Turns = 0;
                int first9Points = 0;
                foreach (var leg in match.MatchLegs)
                {
                    var playerTurnsInLeg = leg.Turns
                        .Where(t => t.MatchPlayer == mp)
                        .OrderBy(t => t.TurnNumber)
                        .Take(3)
                        .ToList();
                    first9Turns += playerTurnsInLeg.Count;
                    first9Points += playerTurnsInLeg.Sum(t => t.TotalPoints);
                }

                // ── Checkout & bust stats from reconstructed turns ──
                int matchBusts = 0;
                int matchCheckoutAttempts = 0;
                string outMode = NormalizeOutMode(submission.OutMode);
                int matchCheckouts = 0;
                int matchHighestCheckout = 0;

                foreach (var leg in match.MatchLegs)
                {
                    foreach (var turn in leg.Turns.Where(t => t.MatchPlayer == mp))
                    {
                        if (turn.IsBust) matchBusts++;

                        // Checkout attempt: at some point in the turn the remaining
                        // score could be finished with the darts left, under the
                        // match's out mode (e.g. 169 in double-out is never one).
                        var darts = turn.Darts.OrderBy(d => d.DartNumber)
                            .Select(d => (d.BaseScore, d.Multiplier)).ToArray();
                        if (IsCheckoutAttempt(turn.ScoreBefore, darts, outMode))
                        {
                            matchCheckoutAttempts++;

                            if (turn.ScoreAfter == 0)
                            {
                                matchCheckouts++;
                                if (turn.TotalPoints > matchHighestCheckout)
                                    matchHighestCheckout = turn.TotalPoints;
                            }
                        }
                    }
                }

                // ── Best leg darts ──
                int? bestLegDartsThisMatch = null;
                foreach (var leg in match.MatchLegs)
                {
                    if (leg.WinnerPlayerID == playerDto.PlayerId)
                    {
                        int turnsInLeg = leg.Turns.Count(t => t.MatchPlayer == mp);
                        int dartsInLeg = turnsInLeg * 3;
                        if (bestLegDartsThisMatch == null || dartsInLeg < bestLegDartsThisMatch)
                            bestLegDartsThisMatch = dartsInLeg;
                    }
                }

                // ── Legs ──
                int legsPlayed = match.MatchLegs.Count;
                int legsWon = match.MatchLegs.Count(l => l.WinnerPlayerID == playerDto.PlayerId);

                // ── Match average for best/worst records ──
                double matchAverage = matchTurns > 0 ? (double)matchPoints / matchTurns : 0;

                // ── Update aggregate stats ──
                // Match/leg/win counters apply to every game mode. Scoring
                // stats (averages, 100+/140+/180s, busts, checkouts, first 9,
                // best leg darts) only make sense for point-countdown modes
                // like 501 and would be polluted by training modes, where
                // "points" are target hits.
                bool isScoringMode = !IsSequenceMode(match.GameModeKey);

                stats.TotalMatches++;
                stats.TotalWins += isWinner ? 1 : 0;
                stats.TotalLegs += legsPlayed;
                stats.TotalLegsWon += legsWon;

                if (isScoringMode)
                {
                    stats.TotalTurns += matchTurns;
                    stats.TotalPoints += matchPoints;
                    stats.TotalDarts += matchDarts;
                    stats.OverallAverage = stats.TotalTurns > 0 ? (double)stats.TotalPoints / stats.TotalTurns : 0;
                    stats.HighestTurnScore = Math.Max(stats.HighestTurnScore, matchHighest);
                    stats.Count100Plus += match100Plus;
                    stats.Count140Plus += match140Plus;
                    stats.Count180s += match180s;

                    // Busts
                    stats.TotalBusts += matchBusts;

                    // Checkouts
                    stats.TotalCheckoutAttempts += matchCheckoutAttempts;
                    stats.TotalCheckouts += matchCheckouts;
                    stats.HighestCheckout = Math.Max(stats.HighestCheckout, matchHighestCheckout);

                    // Best leg darts
                    if (bestLegDartsThisMatch.HasValue)
                    {
                        stats.BestLegDarts = stats.BestLegDarts.HasValue
                            ? Math.Min(stats.BestLegDarts.Value, bestLegDartsThisMatch.Value)
                            : bestLegDartsThisMatch.Value;
                    }

                    // Best/Worst match average
                    if (matchTurns > 0)
                    {
                        stats.BestMatchAverage = Math.Max(stats.BestMatchAverage, matchAverage);
                        stats.WorstMatchAverage = Math.Min(stats.WorstMatchAverage, matchAverage);
                    }

                    // First 9 average
                    stats.TotalFirst9Turns += first9Turns;
                    stats.TotalFirst9Points += first9Points;
                    stats.First9Average = stats.TotalFirst9Turns > 0
                        ? (double)stats.TotalFirst9Points / stats.TotalFirst9Turns : 0;
                }

                // Win streaks
                if (isWinner)
                {
                    stats.CurrentWinStreak++;
                    stats.LongestWinStreak = Math.Max(stats.LongestWinStreak, stats.CurrentWinStreak);
                }
                else
                {
                    stats.CurrentWinStreak = 0;
                }

                stats.LastPlayedAt = DateTime.UtcNow;

                await _matchRepository.UpsertPlayerStats(stats);
            }
        }
    }
}
