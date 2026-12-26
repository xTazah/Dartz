using Dartz.Business.Interfaces;
using Dartz.Model.DTO;
using Dartz.Service.Interfaces;

namespace Dartz.Service
{
    public class TrainingService : ITrainingService
    {
        private const int Days = 365;
        private const int MaxTurns = 3000;

        private readonly ITrainingRepository _trainingRepository;

        public TrainingService(ITrainingRepository trainingRepository)
        {
            _trainingRepository = trainingRepository;
        }

        public async Task<CoachTipsDto> GetTips(int playerId)
        {
            var turns = await _trainingRepository.GetRecentTurns(playerId, DateTime.UtcNow.AddDays(-Days), MaxTurns);
            return CoachAnalysis.Analyse(turns);
        }
    }
}
