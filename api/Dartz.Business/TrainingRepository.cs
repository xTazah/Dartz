using Microsoft.EntityFrameworkCore;
using Dartz.Business.Interfaces;
using Dartz.Model;

namespace Dartz.Business
{
    public class TrainingRepository : ITrainingRepository
    {
        private readonly DataContext _dataContext;

        public TrainingRepository(DataContext context)
        {
            _dataContext = context;
        }

        public Task<List<CoachTurnRow>> GetRecentTurns(int playerId, DateTime since, int limit) =>
            RecentTurns(playerId, since, limit).ToListAsync();

        public async Task AddResult(TrainingResult result)
        {
            _dataContext.TrainingResults.Add(result);
            await _dataContext.SaveChangesAsync();
        }

        public Task<List<TrainingResult>> GetResults(int playerId, DateTime since, int limit) =>
            _dataContext.TrainingResults
                .AsNoTracking()
                .Where(r => r.PlayerID == playerId && r.FinishedAt >= since)
                .OrderByDescending(r => r.FinishedAt)
                .ThenByDescending(r => r.ID)
                .Take(limit)
                .ToListAsync();

        public IQueryable<CoachTurnRow> RecentTurns(int playerId, DateTime since, int limit) =>
            _dataContext.Turns
                .AsNoTracking()
                .AsSingleQuery()
                .Where(t => t.MatchPlayer.PlayerID == playerId && t.Leg.Match.FinishedAt >= since)
                .OrderByDescending(t => t.Leg.Match.FinishedAt)
                .ThenByDescending(t => t.ID)
                .Take(limit)
                .Select(t => new CoachTurnRow
                {
                    GameModeKey = t.Leg.Match.GameModeKey,
                    OutMode = t.Leg.Match.OutMode,
                    ScoreBefore = t.ScoreBefore,
                    IsBust = t.IsBust,
                    Darts = t.Darts
                        .OrderBy(d => d.DartNumber)
                        .Select(d => new CoachDartRow { BaseScore = d.BaseScore, Multiplier = d.Multiplier })
                        .ToList(),
                });
    }
}
