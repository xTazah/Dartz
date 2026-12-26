using Dartz.Model.DTO;
using Dartz.Service;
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

        /// <summary>Saves a finished drill of the signed-in player.</summary>
        [HttpPost("results")]
        public async Task<ActionResult> SaveResult([FromBody] TrainingResultRequest result)
        {
            var playerId = User.GetPlayerId();
            if (playerId == null) return Unauthorized();

            var invalid = TrainingDrills.Validate(result);
            if (invalid != null) return BadRequest(new { error = invalid });

            try
            {
                return Ok(await _trainingService.SaveResult(playerId.Value, result));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error saving a drill result of player {PlayerId}", playerId);
                return StatusCode(500, new { error = "Failed to save the result" });
            }
        }

        /// <summary>The signed-in player's own drill results of the last year, newest first.</summary>
        [HttpGet("results")]
        public async Task<ActionResult> GetResults()
        {
            var playerId = User.GetPlayerId();
            if (playerId == null) return Unauthorized();

            try
            {
                return Ok(await _trainingService.GetResults(playerId.Value));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error fetching drill results of player {PlayerId}", playerId);
                return StatusCode(500, new { error = "Failed to fetch your results" });
            }
        }
    }
}
