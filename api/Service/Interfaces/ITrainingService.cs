using Dartz.Model.DTO;

namespace Dartz.Service.Interfaces
{
    public interface ITrainingService
    {
        Task<CoachTipsDto> GetTips(int playerId);

        /// <summary>Stores a result that passed <see cref="TrainingDrills.Validate"/>.</summary>
        Task<TrainingResultDto> SaveResult(int playerId, TrainingResultRequest result);

        Task<List<TrainingResultDto>> GetResults(int playerId);
    }
}
