using Dartz.Model;

namespace Dartz.Business.Interfaces
{
    public interface ITrainingRepository
    {
        /// <summary>The player's own turns from matches finished since <paramref name="since"/>, newest first.</summary>
        Task<List<CoachTurnRow>> GetRecentTurns(int playerId, DateTime since, int limit);

        Task AddResult(TrainingResult result);

        /// <summary>The player's own drill results since <paramref name="since"/>, newest first.</summary>
        Task<List<TrainingResult>> GetResults(int playerId, DateTime since, int limit);
    }
}
