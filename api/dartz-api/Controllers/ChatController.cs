using Dartz.Model;
using Dartz.Model.DTO;
using Dartz.Service.Interfaces;
using Dartz_API.Auth;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Dartz_API.Controllers
{
    /// <summary>
    /// Direct messages between friends. The caller only ever reaches their own chats.
    /// After a change the client tells the game server, which makes the friend's client
    /// load the message from here.
    /// </summary>
    [ApiController]
    [Route("chat")]
    [Authorize]
    public class ChatController : ControllerBase
    {
        private readonly IChatService _chat;
        private readonly ChatRateLimiter _limiter;

        public ChatController(IChatService chat, ChatRateLimiter limiter)
        {
            _chat = chat;
            _limiter = limiter;
        }

        [HttpGet("unread")]
        public async Task<ActionResult> GetUnread()
        {
            if (User.GetPlayerId() is not { } playerId) return Unauthorized();
            return Ok(await _chat.GetUnread(playerId));
        }

        [HttpGet("{friendId:int}/messages")]
        public async Task<ActionResult> GetMessages(int friendId, [FromQuery] int? before)
        {
            if (User.GetPlayerId() is not { } playerId) return Unauthorized();
            return Ok(await _chat.GetPage(playerId, friendId, before));
        }

        [HttpPost("{friendId:int}/messages")]
        public async Task<ActionResult> Send(int friendId, [FromBody] SendChatMessageRequest request)
        {
            if (User.GetPlayerId() is not { } playerId) return Unauthorized();

            var text = ChatRules.CleanText(request.Text);
            if (ChatRules.Validate(text, request.Gif) is { } invalid) return BadRequest(invalid);
            if (!_limiter.TryAcquire(playerId)) return TooFast();
            if (!await _chat.AreFriends(playerId, friendId))
                return StatusCode(StatusCodes.Status403Forbidden, "You can only message your friends");

            return Ok(await _chat.Send(playerId, friendId, text, request.Gif));
        }

        [HttpPost("{friendId:int}/read")]
        public async Task<ActionResult> MarkRead(int friendId, [FromBody] ChatReadRequest request)
        {
            if (User.GetPlayerId() is not { } playerId) return Unauthorized();
            await _chat.MarkRead(playerId, friendId, request.UpToId);
            return Ok();
        }

        [HttpGet("messages/{id:int}")]
        public async Task<ActionResult> GetMessage(int id)
        {
            if (User.GetPlayerId() is not { } playerId) return Unauthorized();
            return await _chat.GetMessage(playerId, id) is { } message ? Ok(message) : NotFound();
        }

        [HttpPut("messages/{id:int}/reaction")]
        public async Task<ActionResult> React(int id, [FromBody] ChatReactionRequest request)
        {
            if (User.GetPlayerId() is not { } playerId) return Unauthorized();
            if (!ChatRules.IsEmoji(request.Emoji)) return BadRequest("Unknown emoji");
            if (!_limiter.TryAcquire(playerId)) return TooFast();
            return await _chat.React(playerId, id, request.Emoji!, request.Active) is { } message
                ? Ok(message) : NotFound();
        }

        [HttpDelete("messages/{id:int}")]
        public async Task<ActionResult> Delete(int id)
        {
            if (User.GetPlayerId() is not { } playerId) return Unauthorized();
            if (!_limiter.TryAcquire(playerId)) return TooFast();
            return await _chat.Delete(playerId, id) is { } message ? Ok(message) : NotFound();
        }

        private ObjectResult TooFast() =>
            StatusCode(StatusCodes.Status429TooManyRequests, "You are too fast, wait a moment");
    }
}
