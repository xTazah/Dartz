using Dartz.Service.Interfaces;
using Dartz.Model;
using Dartz_API.Auth;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Dartz_API.Controllers
{
    [ApiController]
    [Route("friends")]
    [Authorize]
    public class FriendsController : ControllerBase
    {

        private readonly ILogger<FriendsController> _logger;
        private readonly IFriendsService _friendsService;
        private readonly ServiceKeyValidator _serviceKey;

        public FriendsController(ILogger<FriendsController> logger, IFriendsService friendsService, ServiceKeyValidator serviceKey)
        {
            _logger = logger;
            _friendsService = friendsService;
            _serviceKey = serviceKey;
        }

        [HttpGet("{id}")]
        public ActionResult GetFriends(int id)
        {
            return Ok(_friendsService.GetFriends(id));
        }

        /// <summary>
        /// Creates a friendship. Only the game server may call this (X-Service-Key),
        /// after it has verified that the recipient actually accepted a pending
        /// friend request from the sender. Letting users call this directly would
        /// allow anyone to add themselves to anybody's friend list without consent.
        /// </summary>
        [HttpPost("add")]
        [AllowAnonymous] // auth is the service key, not a user JWT
        public ActionResult AddFriend([FromBody] Relationship rs)
        {
            var fromGameServer = _serviceKey.IsValid(
                Request.Headers[AuthConstants.ServiceKeyHeader].FirstOrDefault());
            if (!fromGameServer) return Unauthorized();

            if (rs.userId1 == rs.userId2) return BadRequest("Cannot befriend yourself");

            var isFriend = _friendsService.CheckFriendship(rs.userId1, rs.userId2);
            if (!isFriend)
            {
                _friendsService.AddFriend(rs.userId1, rs.userId2);
                return Ok();
            }

            return StatusCode(StatusCodes.Status406NotAcceptable);

        }

        [HttpPost("isFriend")]
        public ActionResult IsFriend([FromBody] Relationship rs)
        {
            // Only allow querying relationships the caller is part of.
            var callerId = User.GetPlayerId();
            if (callerId == null) return Unauthorized();
            if (rs.userId1 != callerId.Value && rs.userId2 != callerId.Value) return Forbid();

            var isFriend = _friendsService.CheckFriendship(rs.userId1, rs.userId2);
            if (!isFriend)
                return Ok();

            return StatusCode(StatusCodes.Status406NotAcceptable, isFriend);
        }

        [HttpDelete("remove")]
        public ActionResult DeleteFriend([FromBody] Relationship rs)
        {
            var callerId = User.GetPlayerId();
            if (callerId == null) return Unauthorized();
            if (rs.userId1 != callerId.Value && rs.userId2 != callerId.Value) return Forbid();

            var isFriend = _friendsService.CheckFriendship(rs.userId1, rs.userId2);
            if (isFriend)
            {
                _friendsService.DeleteFriend(rs.userId1, rs.userId2);
                return Ok();
            }

            return Ok();

        }
    }

    public class Relationship()
    {
        public int userId1 { get; set; }
        public int userId2 { get; set; }
    }
}
