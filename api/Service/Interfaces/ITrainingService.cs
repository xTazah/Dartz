using Dartz.Model.DTO;

namespace Dartz.Service.Interfaces
{
    public interface ITrainingService
    {
        Task<CoachTipsDto> GetTips(int playerId);
    }
}
