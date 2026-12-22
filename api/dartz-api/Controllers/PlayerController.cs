using Dartz.Service.Interfaces;
using Dartz.Model;
using Dartz_API.Auth;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Dartz_API.Controllers
{
    [ApiController]
    [Route("player")]
    [Authorize]
    public class PlayerController : ControllerBase
    {

        private readonly ILogger<PlayerController> _logger;
        private readonly IPlayerService _playerService;
        private readonly IPasswordService _passwordService;
        private readonly JwtTokenService _tokenService;
        private readonly TokenRevocationService _revocation;
        private readonly IFriendsService _friendsService;
        private readonly ServiceKeyValidator _serviceKey;
        private readonly PasswordAttemptLimiter _attemptLimiter;

        public PlayerController(ILogger<PlayerController> logger, IPlayerService playerService, IPasswordService passwordService, JwtTokenService tokenService, TokenRevocationService revocation, IFriendsService friendsService, ServiceKeyValidator serviceKey, PasswordAttemptLimiter attemptLimiter)
        {
            _friendsService = friendsService;
            _serviceKey = serviceKey;
            _attemptLimiter = attemptLimiter;
            _logger = logger;
            _playerService = playerService;
            _passwordService = passwordService;
            _tokenService = tokenService;
            _revocation = revocation;
        }

        // Issues the JWT into the HttpOnly cookie used for subsequent REST requests and
        // returns it so it can also be handed to the SignalR client.
        private string IssueAuthCookie(int playerId, string username)
        {
            var token = _tokenService.CreateToken(playerId, username);
            Response.Cookies.Append(AuthConstants.TokenCookieName, token, new CookieOptions
            {
                HttpOnly = true,
                Secure = true,
                SameSite = SameSiteMode.None,
                Expires = DateTimeOffset.UtcNow.Add(JwtTokenService.Lifetime),
                Path = "/"
            });
            return token;
        }

        // Player lookups return PublicPlayer, never the raw entity, so PasswordHash
        // and navigation properties are never serialized to clients.
        [HttpGet("")]
        public ActionResult<IEnumerable<PublicPlayer>> GetAll()
        {
            return Ok(_playerService.GetAllPlayers().Select(PublicPlayer.FromPlayer));
        }

        [HttpGet("username/{username}")]
        public ActionResult<PublicPlayer> GetByUsername(string username)
        {
            var result = _playerService.GetPlayerByUsername(username);
            if(result == null)
            {
                return NotFound();
            }
            return Ok(PublicPlayer.FromPlayer(result));
        }

        [HttpGet("{id}")]
        public ActionResult<PublicPlayer> GetById(int id)
        {
            var result = _playerService.GetPlayerById(id);
            if (result == null)
            {
                return NotFound();
            }
            return Ok(PublicPlayer.FromPlayer(result));
        }

        [HttpPost("signup")]
        [AllowAnonymous]
        [EnableRateLimiting(AuthConstants.AuthRateLimitPolicy)]
        public ActionResult<int> AddPlayer([FromBody] PlayerDTO p)
        {
            if (string.IsNullOrWhiteSpace(p.Username) || p.Username.Length > 32)
            {
                return BadRequest("Username must be between 1 and 32 characters");
            }
            if (string.IsNullOrEmpty(p.Password) || p.Password.Length < AuthConstants.MinPasswordLength || p.Password.Length > 128)
            {
                return BadRequest($"Password must be between {AuthConstants.MinPasswordLength} and 128 characters");
            }

            var tmp = _playerService.GetPlayerByUsername(p.Username);
            if (tmp != null)
            {
                return BadRequest("Username already exists");
            }
            var player = new Player()
            {
                Username=p.Username,
                PasswordHash= p.Password
            };

            _playerService.AddPlayer(player, p.DartColor);

            // "auto" login the user by issuing a JWT in the HttpOnly cookie
            var token = IssueAuthCookie(player.ID, player.Username);

            var dartColor = _playerService.GetDartColor(player.ID);
            var settings = _playerService.GetPlayerSettings(player.ID);
            return Ok(new FrontendUser { Id = player.ID, Initial = player.Initial, Username = player.Username, DartColor = dartColor, AllowNoAuth = settings?.AllowNoAuth ?? false, Token = token });
        }

        [HttpPost("login")]
        [AllowAnonymous]
        [EnableRateLimiting(AuthConstants.AuthRateLimitPolicy)]
        public ActionResult<FrontendUser> LoginPlayer([FromBody] PlayerDTO p)
        {
            // Same response for unknown user and wrong password so usernames
            // cannot be enumerated through the login endpoint.
            const string invalid = "Invalid username or password";

            if (string.IsNullOrEmpty(p.Username) || string.IsNullOrEmpty(p.Password))
            {
                return Unauthorized(invalid);
            }

            var user = _playerService.GetPlayerByUsername(p.Username);
            if (user == null)
            {
                return Unauthorized(invalid);
            }
            var success = _passwordService.Verify(p.Password, user.PasswordHash);
            if (!success)
            {
                return Unauthorized(invalid);
            }

            var token = IssueAuthCookie(user.ID, user.Username);

            var dartColor = _playerService.GetDartColor(user.ID);
            var settings = _playerService.GetPlayerSettings(user.ID);
            return Ok(new FrontendUser { Id = user.ID, Initial = user.Initial, Username = user.Username, DartColor = dartColor, AllowNoAuth = settings?.AllowNoAuth ?? false, ProfilePicture=user.ProfilePicture, Bio=user.Bio, MemberSince=user.MemberSince, Token = token });
        }

        [HttpPost("editProfile")]
        public ActionResult<int> EditProfile([FromBody] PlayerDTO p)
        {
            // Identity comes from the authenticated token, never from the request body.
            var callerId = User.GetPlayerId();
            if (callerId == null)
                return Unauthorized();

            var tmp = _playerService.GetPlayerById(callerId.Value);
            if (tmp == null)
            {
                return BadRequest("User does not exist");
            }

            if (!ProfileInputValidator.IsAllowedProfilePicture(p.ProfilePicture))
            {
                return BadRequest("Invalid profile picture URL");
            }

            if (p.Bio != null && p.Bio.Length > 1000)
            {
                return BadRequest("Bio must be at most 1000 characters");
            }

            var player = new Player()
            {
                ID = tmp.ID,
                Username = p.Username,
                //PasswordHash = string.IsNullOrEmpty(p.Password) ? null : p.Password,
                ProfilePicture = p.ProfilePicture,
                Bio = p.Bio
            };

            _playerService.UpdatePlayer(player);

            return Ok();
        }

        // Returns the current user based on the JWT in the cookie. Replaces the old
        // server-side session lookup.
        [HttpPost("login/sessionId")]
        public ActionResult<FrontendUser> LoginPlayerBySessionID()
        {
            var callerId = User.GetPlayerId();
            if (callerId == null)
            {
                return Unauthorized("Not authenticated. Please login manually");
            }

            var user = _playerService.GetPlayerById(callerId.Value);

            if (user == null)
            {
                return BadRequest("User does not exist");
            }

            // Re-issue a fresh token so the SignalR client (which can't read the
            // HttpOnly cookie) has one in memory after a page reload.
            var token = IssueAuthCookie(user.ID, user.Username);

            var dartColor = _playerService.GetDartColor(user.ID);
            var settings = _playerService.GetPlayerSettings(user.ID);
            return Ok(new FrontendUser { Id = user.ID, Initial = user.Initial, Username = user.Username, ProfilePicture=user.ProfilePicture, Bio=user.Bio, MemberSince=user.MemberSince, DartColor = dartColor, AllowNoAuth = settings?.AllowNoAuth ?? false, Token = token });
        }

        /// <summary>
        /// Changes the caller's password. On success every previously issued token
        /// of this user is revoked and a fresh one is issued for this session.
        /// </summary>
        [HttpPut("password")]
        [EnableRateLimiting(AuthConstants.AuthRateLimitPolicy)]
        public ActionResult ChangePassword([FromBody] ChangePasswordDTO dto)
        {
            var callerId = User.GetPlayerId();
            if (callerId == null) return Unauthorized();

            var user = _playerService.GetPlayerById(callerId.Value);
            if (user == null) return Unauthorized();

            if (string.IsNullOrEmpty(dto.NewPassword) || dto.NewPassword.Length < AuthConstants.MinPasswordLength || dto.NewPassword.Length > 128)
            {
                return BadRequest($"New password must be between {AuthConstants.MinPasswordLength} and 128 characters");
            }
            if (string.IsNullOrEmpty(dto.CurrentPassword) || dto.CurrentPassword.Length > 128
                || !_passwordService.Verify(dto.CurrentPassword, user.PasswordHash))
            {
                return BadRequest("Current password is incorrect");
            }

            _playerService.SetPassword(user.ID, dto.NewPassword);
            _revocation.RevokeAllForUser(user.ID, DateTime.UtcNow);
            var token = IssueAuthCookie(user.ID, user.Username);
            return Ok(new { token });
        }

        /// <summary>
        /// Game server only (X-Service-Key): may <c>callerUserId</c> add
        /// <c>targetUserId</c> as a local player on their device? Allowed if the
        /// target is a friend of the caller with AllowNoAuth enabled, or if the
        /// supplied password is the target's password. Returns the target's public
        /// profile so the game server never takes display data from a client.
        /// Failed password attempts are limited per caller and per target.
        /// </summary>
        [HttpPost("local-player/verify")]
        [AllowAnonymous] // auth is the service key, not a user JWT
        public ActionResult VerifyLocalPlayer([FromBody] LocalPlayerVerifyDTO dto)
        {
            var fromGameServer = _serviceKey.IsValid(
                Request.Headers[AuthConstants.ServiceKeyHeader].FirstOrDefault());
            if (!fromGameServer) return Unauthorized();

            if (dto.CallerUserId == dto.TargetUserId)
                return BadRequest("You cannot add yourself as a local player");

            var target = _playerService.GetPlayerById(dto.TargetUserId);
            if (target == null) return BadRequest("Player not found");

            var settings = _playerService.GetPlayerSettings(target.ID);
            bool authorised = settings?.AllowNoAuth == true
                && _friendsService.CheckFriendship(dto.CallerUserId, target.ID);

            if (!authorised)
            {
                if (string.IsNullOrEmpty(dto.Password))
                    return BadRequest("This player has to enter their password");
                if (_attemptLimiter.IsBlocked(dto.CallerUserId, target.ID))
                    return StatusCode(StatusCodes.Status429TooManyRequests, "Too many wrong passwords, try again later");
                if (dto.Password.Length > 128 || !_passwordService.Verify(dto.Password, target.PasswordHash))
                {
                    _attemptLimiter.RecordFailure(dto.CallerUserId, target.ID);
                    return BadRequest("Incorrect password");
                }
            }

            return Ok(new
            {
                id = target.ID,
                username = target.Username,
                initial = target.Initial,
                profilePicture = target.ProfilePicture,
                dartColor = _playerService.GetDartColor(target.ID),
            });
        }

        [HttpPost("logout")]
        public ActionResult LogoutPlayer()
        {
            // Revoke the presented token so it is rejected even if a copy was kept.
            var jti = User.FindFirstValue(JwtRegisteredClaimNames.Jti);
            var expRaw = User.FindFirstValue(JwtRegisteredClaimNames.Exp);
            var expiresUtc = long.TryParse(expRaw, out var expSeconds)
                ? DateTimeOffset.FromUnixTimeSeconds(expSeconds).UtcDateTime
                : DateTime.UtcNow.Add(JwtTokenService.Lifetime);
            if (!string.IsNullOrEmpty(jti))
            {
                _revocation.Revoke(jti, expiresUtc);
            }

            Response.Cookies.Delete(AuthConstants.TokenCookieName, new CookieOptions
            {
                HttpOnly = true,
                Secure = true,
                SameSite = SameSiteMode.None,
                Path = "/",
            });
            return Ok();
        }

        [HttpGet("settings/{playerId}")]
        public ActionResult<PlayerSettings> GetSettings(int playerId)
        {
            // Settings are private to their owner.
            var callerId = User.GetPlayerId();
            if (callerId == null) return Unauthorized();
            if (playerId != callerId.Value) return Forbid();

            var settings = _playerService.GetPlayerSettings(playerId);
            if (settings == null)
            {
                return NotFound("Settings not found for this player");
            }
            return Ok(settings);
        }

        [HttpGet("settings/allowNoAuth/{playerId}")]
        [AllowAnonymous]
        public ActionResult<bool> CheckAllowNoAuth(int playerId)
        {
            var settings = _playerService.GetPlayerSettings(playerId);
            return Ok(settings?.AllowNoAuth ?? false);
        }

        [HttpPut("settings")]
        public ActionResult UpdateSettings([FromBody] PlayerSettings settings)
        {
            var callerId = User.GetPlayerId();
            if (callerId == null) return Unauthorized();

            // Only allow editing your own settings.
            var existing = _playerService.GetPlayerSettings(callerId.Value);
            if (existing == null || existing.ID != settings.ID || existing.PlayerID != callerId.Value)
            {
                return Forbid();
            }

            _playerService.UpdatePlayerSettings(settings);
            return Ok();
        }

        [HttpPut("settings/dartColor")]
        public ActionResult UpdateDartColor([FromBody] DartColorDTO dto)
        {
            var callerId = User.GetPlayerId();
            if (callerId == null) return Unauthorized();
            if (dto.PlayerId != callerId.Value) return Forbid();

            var settings = _playerService.GetPlayerSettings(dto.PlayerId);
            if (settings == null)
            {
                // Create settings for existing users who don't have them
                _playerService.CreatePlayerSettings(dto.PlayerId, dto.DartColor);
                return Ok();
            }
            settings.DartColor = dto.DartColor;
            _playerService.UpdatePlayerSettings(settings);
            return Ok();
        }

        [HttpPut("settings/all")]
        public ActionResult UpdateAllSettings([FromBody] UserSettingsDTO dto)
        {
            var callerId = User.GetPlayerId();
            if (callerId == null) return Unauthorized();
            if (dto.PlayerId != callerId.Value) return Forbid();

            var settings = _playerService.GetPlayerSettings(dto.PlayerId);
            if (settings == null)
            {
                // Create settings for existing users who don't have them
                _playerService.CreatePlayerSettings(dto.PlayerId, dto.DartColor);
                settings = _playerService.GetPlayerSettings(dto.PlayerId);
            }
            if (settings != null)
            {
                settings.DartColor = dto.DartColor;
                settings.AllowNoAuth = dto.AllowNoAuth;
                _playerService.UpdatePlayerSettings(settings);
            }
            return Ok();
        }
    }

    public class DartColorDTO
    {
        public int PlayerId { get; set; }
        public string DartColor { get; set; }
    }

    public class ChangePasswordDTO
    {
        public string? CurrentPassword { get; set; }
        public string? NewPassword { get; set; }
    }

    public class LocalPlayerVerifyDTO
    {
        public int CallerUserId { get; set; }
        public int TargetUserId { get; set; }
        public string? Password { get; set; }
    }

    public class UserSettingsDTO
    {
        public int PlayerId { get; set; }
        public string? DartColor { get; set; }
        public bool AllowNoAuth { get; set; }
    }
}
