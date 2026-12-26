using Dartz.Model;

namespace Dartz.Business.Interfaces
{
    public interface ITrainingRepository
    {
        /// <summary>The player's own turns from matches finished since <paramref name="since"/>, newest first.</summary>
        Task<List<CoachTurnRow>> GetRecentTurns(int playerId, DateTime since, int limit);
    }
}
