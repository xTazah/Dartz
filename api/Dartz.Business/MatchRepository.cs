using Microsoft.EntityFrameworkCore;
using Dartz.Business.Interfaces;
using Dartz.Model;
using Dartz.Model.DTO;

namespace Dartz.Business
{
    public class MatchRepository : IMatchRepository
    {
        private readonly DataContext _dataContext;

        public MatchRepository(DataContext context)
        {
            _dataContext = context;
        }

        public async Task<Match> AddMatch(Match match)
        {
            _dataContext.Matches.Add(match);
            await _dataContext.SaveChangesAsync();
            return match;
        }

        private IQueryable<Match> MatchesOf(int playerId) =>
            _dataContext.Matches
                .AsNoTracking()
                .Where(m => m.MatchPlayers.Any(mp => mp.PlayerID == playerId));

        public async Task<List<MatchSummaryRow>> GetMatchSummaries(int playerId, int page, int pageSize, bool ownRowOnly = false)
        {
            return await MatchesOf(playerId)
                .OrderByDescending(m => m.FinishedAt)
                .ThenBy(m => m.ID)
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .Select(m => new MatchSummaryRow
                {
                    MatchId = m.ID,
                    GameModeKey = m.GameModeKey,
                    Sets = m.Sets,
                    Legs = m.Legs,
                    FinishedAt = m.FinishedAt,
                    WinnerPlayerId = m.WinnerPlayerID,
                    WinnerUsername = m.WinnerPlayer!.Username,
                    Players = m.MatchPlayers
                        .Where(mp => !ownRowOnly || mp.PlayerID == playerId)
                        .OrderBy(mp => mp.ID)
                        .Select(mp => new MatchSummaryPlayerRow
                        {
                            PlayerId = mp.PlayerID,
                            Username = mp.Player.Username,
                            FinalSets = mp.FinalSets,
                            FinalLegs = mp.FinalLegs,
                            TotalPoints = mp.Turns.Sum(t => t.TotalPoints),
                            TurnCount = mp.Turns.Count(),
                        }).ToList(),
                })
                .ToListAsync();
        }

        public async Task<int> GetMatchCountByPlayer(int playerId)
        {
            return await _dataContext.Matches
                .Where(m => m.MatchPlayers.Any(mp => mp.PlayerID == playerId))
                .CountAsync();
        }

        public async Task<MatchDetailDto?> GetMatchDetail(int matchId)
        {
            var match = await _dataContext.Matches
                .AsNoTracking()
                .Where(m => m.ID == matchId)
                .Select(m => new
                {
                    m.GameModeKey,
                    m.Sets,
                    m.Legs,
                    m.StartedAt,
                    m.FinishedAt,
                    m.WinnerPlayerID,
                    WinnerUsername = m.WinnerPlayer!.Username,
                    Players = m.MatchPlayers
                        .OrderBy(mp => mp.PlayerIndex).ThenBy(mp => mp.ID)
                        .Select(mp => new { mp.ID, mp.PlayerID, mp.Player.Username, mp.PlayerIndex, mp.FinalSets, mp.FinalLegs })
                        .ToList(),
                })
                .FirstOrDefaultAsync();
            if (match == null) return null;

            // Queried separately from the players, otherwise every dart row would be
            // repeated per player. Legs, turns and darts are nested, so one query
            // returns just one row per dart.
            var legs = await _dataContext.Legs
                .AsNoTracking()
                .AsSingleQuery()
                .Where(l => l.MatchID == matchId)
                .OrderBy(l => l.LegNumber).ThenBy(l => l.ID)
                .Select(l => new
                {
                    l.LegNumber,
                    l.WinnerPlayerID,
                    Turns = l.Turns
                        .OrderBy(t => t.TurnNumber).ThenBy(t => t.ID)
                        .Select(t => new
                        {
                            t.TurnNumber,
                            t.MatchPlayerID,
                            t.ScoreBefore,
                            t.ScoreAfter,
                            t.TotalPoints,
                            t.IsBust,
                            Darts = t.Darts
                                .OrderBy(d => d.DartNumber).ThenBy(d => d.ID)
                                .Select(d => new MatchDetailDartDto
                                {
                                    DartNumber = d.DartNumber,
                                    BaseScore = d.BaseScore,
                                    Multiplier = d.Multiplier,
                                }).ToList(),
                        }).ToList(),
                })
                .ToListAsync();

            var playersById = match.Players.ToDictionary(p => p.ID);
            return new MatchDetailDto
            {
                MatchId = matchId,
                GameModeKey = match.GameModeKey,
                Sets = match.Sets,
                Legs = match.Legs,
                StartedAt = match.StartedAt,
                FinishedAt = match.FinishedAt,
                WinnerPlayerId = match.WinnerPlayerID ?? 0,
                WinnerUsername = match.WinnerUsername ?? "Unknown",
                Players = match.Players.Select(p => new MatchDetailPlayerDto
                {
                    PlayerId = p.PlayerID,
                    Username = p.Username,
                    Initial = Player.InitialOf(p.Username),
                    PlayerIndex = p.PlayerIndex,
                    FinalSets = p.FinalSets,
                    FinalLegs = p.FinalLegs,
                }).ToList(),
                MatchLegs = legs.Select(l => new MatchDetailLegDto
                {
                    LegNumber = l.LegNumber,
                    WinnerPlayerId = l.WinnerPlayerID,
                    Turns = l.Turns.Select(t => new MatchDetailTurnDto
                    {
                        TurnNumber = t.TurnNumber,
                        PlayerId = playersById[t.MatchPlayerID].PlayerID,
                        Username = playersById[t.MatchPlayerID].Username,
                        ScoreBefore = t.ScoreBefore,
                        ScoreAfter = t.ScoreAfter,
                        TotalPoints = t.TotalPoints,
                        IsBust = t.IsBust,
                        Darts = t.Darts,
                    }).ToList(),
                }).ToList(),
            };
        }

        public async Task<PlayerStats?> GetPlayerStats(int playerId)
        {
            return await _dataContext.PlayerStatsSet
                .FirstOrDefaultAsync(ps => ps.PlayerID == playerId);
        }

        public async Task<PlayerStatsRow?> GetPlayerStatsWithUsername(int playerId)
        {
            return await _dataContext.PlayerStatsSet
                .AsNoTracking()
                .Where(ps => ps.PlayerID == playerId)
                .Select(ps => new PlayerStatsRow { Stats = ps, Username = ps.Player.Username })
                .FirstOrDefaultAsync();
        }

        public async Task<PlayerStats> UpsertPlayerStats(PlayerStats stats)
        {
            var existing = await _dataContext.PlayerStatsSet
                .FirstOrDefaultAsync(ps => ps.PlayerID == stats.PlayerID);

            if (existing == null)
            {
                _dataContext.PlayerStatsSet.Add(stats);
            }
            else
            {
                existing.TotalMatches = stats.TotalMatches;
                existing.TotalWins = stats.TotalWins;
                existing.TotalLegs = stats.TotalLegs;
                existing.TotalLegsWon = stats.TotalLegsWon;
                existing.TotalTurns = stats.TotalTurns;
                existing.TotalPoints = stats.TotalPoints;
                existing.TotalDarts = stats.TotalDarts;
                existing.OverallAverage = stats.OverallAverage;
                existing.HighestTurnScore = stats.HighestTurnScore;
                existing.Count100Plus = stats.Count100Plus;
                existing.Count140Plus = stats.Count140Plus;
                existing.Count180s = stats.Count180s;
                existing.TotalBusts = stats.TotalBusts;
                existing.TotalCheckoutAttempts = stats.TotalCheckoutAttempts;
                existing.TotalCheckouts = stats.TotalCheckouts;
                existing.HighestCheckout = stats.HighestCheckout;
                existing.BestLegDarts = stats.BestLegDarts;
                existing.BestMatchAverage = stats.BestMatchAverage;
                existing.WorstMatchAverage = stats.WorstMatchAverage;
                existing.CurrentWinStreak = stats.CurrentWinStreak;
                existing.LongestWinStreak = stats.LongestWinStreak;
                existing.TotalFirst9Turns = stats.TotalFirst9Turns;
                existing.TotalFirst9Points = stats.TotalFirst9Points;
                existing.First9Average = stats.First9Average;
                existing.LastPlayedAt = stats.LastPlayedAt;
            }

            await _dataContext.SaveChangesAsync();
            return existing ?? stats;
        }

        public async Task<List<OpponentMatchRow>> GetOpponentMatches(int playerId)
        {
            return await MatchesOf(playerId)
                .SelectMany(m => m.MatchPlayers, (m, mp) => new { Match = m, Opponent = mp })
                .Where(x => x.Opponent.PlayerID != playerId)
                .OrderByDescending(x => x.Match.FinishedAt)
                .ThenBy(x => x.Match.ID)
                .ThenBy(x => x.Opponent.ID)
                .Select(x => new OpponentMatchRow
                {
                    OpponentPlayerId = x.Opponent.PlayerID,
                    OpponentUsername = x.Opponent.Player.Username,
                    WinnerPlayerId = x.Match.WinnerPlayerID,
                    FinishedAt = x.Match.FinishedAt,
                })
                .ToListAsync();
        }

        public async Task<List<DateTime>> GetMatchDates(int playerId)
        {
            return await MatchesOf(playerId).Select(m => m.FinishedAt).ToListAsync();
        }

        public async Task<List<SegmentCountDto>> GetSegmentCounts(int playerId, DateTime? since, string? mode)
        {
            var turns = _dataContext.Turns
                .AsNoTracking()
                .Where(t => t.MatchPlayer.PlayerID == playerId);

            if (since != null)
                turns = turns.Where(t => t.MatchPlayer.Match.FinishedAt >= since);

            if (mode == "x01")
                turns = turns.Where(t => System.Text.RegularExpressions.Regex.IsMatch(t.MatchPlayer.Match.GameModeKey, "^[0-9]+$"));
            else if (mode != null)
                turns = turns.Where(t => t.MatchPlayer.Match.GameModeKey == mode);

            // Multiplier 0 marks a dart that was never thrown. Bust turns are padded
            // with 0 x 1 after the busting dart, so their zeros are not misses.
            return await turns
                .SelectMany(t => t.Darts, (t, d) => new { t.IsBust, d.BaseScore, d.Multiplier })
                .Where(d => d.Multiplier != 0 && !(d.IsBust && d.BaseScore == 0))
                .GroupBy(d => new { d.BaseScore, d.Multiplier })
                .OrderBy(g => g.Key.BaseScore).ThenBy(g => g.Key.Multiplier)
                .Select(g => new SegmentCountDto
                {
                    BaseScore = g.Key.BaseScore,
                    Multiplier = g.Key.Multiplier,
                    Count = g.Count(),
                })
                .ToListAsync();
        }
    }
}
