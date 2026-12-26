using Dartz.Service.Interfaces;
using Dartz_API.Auth;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Dartz_API.Controllers
{
    [ApiController]
    [Route("training")]
    [Authorize]
    public class TrainingController : ControllerBase
    {
        private readonly ILogger<TrainingController> _logger;
        private readonly ITrainingService _trainingService;

        public TrainingController(ILogger<TrainingController> logger, ITrainingService trainingService)
        {
            _logger = logger;
            _trainingService = trainingService;
        }

        /// <summary>
        /// Coach tips for the signed-in player. They are private, so there is no way to
        /// ask for another player's.
        /// </summary>
        [HttpGet("tips")]
        public async Task<ActionResult> GetTips()
        {
            var playerId = User.GetPlayerId();
            if (playerId == null) return Unauthorized();

            try
            {
                return Ok(await _trainingService.GetTips(playerId.Value));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error fetching coach tips for player {PlayerId}", playerId);
                return StatusCode(500, new { error = "Failed to fetch coach tips" });
            }
        }
    }
}
