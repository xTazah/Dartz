using Dartz.Business.Interfaces;
using Dartz.Model;
using Dartz.Model.DTO;
using Dartz.Service.Interfaces;

namespace Dartz.Service
{
    public class TrainingService : ITrainingService
    {
        private const int Days = 365;
        private const int MaxTurns = 3000;
        private const int MaxResults = 500;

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

        public async Task<TrainingResultDto> SaveResult(int playerId, TrainingResultRequest result)
        {
            var entity = new TrainingResult
            {
                PlayerID = playerId,
                Drill = result.Drill!,
                Target = result.Target,
                Hits = result.Hits!.Value,
                Attempts = result.Attempts!.Value,
                Points = result.Points!.Value,
                FinishedAt = DateTime.UtcNow,
            };
            await _trainingRepository.AddResult(entity);
            return ToDto(entity);
        }

        public async Task<List<TrainingResultDto>> GetResults(int playerId)
        {
            var results = await _trainingRepository.GetResults(playerId, DateTime.UtcNow.AddDays(-Days), MaxResults);
            return results.Select(ToDto).ToList();
        }

        private static TrainingResultDto ToDto(TrainingResult result) => new()
        {
            Id = result.ID,
            Drill = result.Drill,
            Target = result.Target,
            Hits = result.Hits,
            Attempts = result.Attempts,
            Points = result.Points,
            FinishedAt = result.FinishedAt,
        };
    }
}
