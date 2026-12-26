using Dartz.Service.Interfaces;
using Dartz.Model;
using Dartz_API.Auth;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.Features;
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
            // Compressing a secret next to user-controlled text can leak it (BREACH).
            if (HttpContext.Features.Get<IHttpsCompressionFeature>() is { } compression)
                compression.Mode = HttpsCompressionMode.DoNotCompress;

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
        public async Task<ActionResult<IEnumerable<PublicPlayer>>> GetAll()
        {
            return Ok(await _playerService.GetPublicPlayers());
        }

        [HttpGet("username/{username}")]
        public async Task<ActionResult<PublicPlayer>> GetByUsername(string username)
        {
            var result = await _playerService.GetPublicPlayer(username);
            if(result == null)
            {
                return NotFound();
            }
            return Ok(result);
        }

        [HttpGet("{id}")]
        public async Task<ActionResult<PublicPlayer>> GetById(int id)
        {
            var result = await _playerService.GetPublicPlayer(id);
            if (result == null)
            {
                return NotFound();
            }
            return Ok(result);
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
            var dart = new DartDesign(p.DartColor, p.DartMaterial, p.FlightPicture);
            if (dart.Error() is { } dartError) return BadRequest(dartError);

            var player = new Player()
            {
                Username=p.Username,
                PasswordHash= p.Password
            };

            _playerService.AddPlayer(player, dart);

            // "auto" login the user by issuing a JWT in the HttpOnly cookie
            var token = IssueAuthCookie(player.ID, player.Username);

            var settings = _playerService.GetPlayerSettings(player.ID);
            var dartColor = settings?.DartColor ?? PlayerSettings.FallbackDartColor;
            return Ok(new FrontendUser { Id = player.ID, Initial = player.Initial, Username = player.Username, DartColor = dartColor, DartMaterial = settings?.DartMaterial, FlightPicture = settings?.FlightPicture, AllowNoAuth = settings?.AllowNoAuth ?? false, Token = token });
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

            var settings = _playerService.GetPlayerSettings(user.ID);
            var dartColor = settings?.DartColor ?? PlayerSettings.FallbackDartColor;
            return Ok(new FrontendUser { Id = user.ID, Initial = user.Initial, Username = user.Username, DartColor = dartColor, DartMaterial = settings?.DartMaterial, FlightPicture = settings?.FlightPicture, AllowNoAuth = settings?.AllowNoAuth ?? false, ProfilePicture=user.ProfilePicture, Bio=user.Bio, MemberSince=user.MemberSince, Token = token });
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

            // null leaves the stored picture as it is.
            var picture = ProfileInputValidator.IsUnchanged(p.ProfilePicture, tmp.ProfilePicture)
                ? null
                : p.ProfilePicture?.Trim();
            if (!ProfileInputValidator.IsAllowedProfilePicture(picture))
            {
                return BadRequest(ProfileInputValidator.PictureError(picture));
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
                ProfilePicture = picture,
                Bio = p.Bio
            };

            _playerService.UpdatePlayer(player);

            return Ok();
        }

        // Returns the current user based on the JWT in the cookie. Replaces the old
        // server-side session lookup.
        [HttpPost("login/sessionId")]
        public async Task<ActionResult<FrontendUser>> LoginPlayerBySessionID()
        {
            var callerId = User.GetPlayerId();
            if (callerId == null)
            {
                return Unauthorized("Not authenticated. Please login manually");
            }

            var user = await _playerService.GetSessionUser(callerId.Value);

            if (user == null)
            {
                return BadRequest("User does not exist");
            }

            // Re-issue a fresh token so the SignalR client (which can't read the
            // HttpOnly cookie) has one in memory after a page reload.
            user.Token = IssueAuthCookie(user.Id, user.Username);
            return Ok(user);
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
        public async Task<ActionResult> VerifyLocalPlayer([FromBody] LocalPlayerVerifyDTO dto)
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
                && await _friendsService.CheckFriendship(dto.CallerUserId, target.ID);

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
                dartColor = settings?.DartColor ?? PlayerSettings.FallbackDartColor,
                dartMaterial = settings?.DartMaterial,
                flightPicture = settings?.FlightPicture,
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
        public async Task<ActionResult<PlayerSettings>> GetSettings(int playerId)
        {
            // Settings are private to their owner.
            var callerId = User.GetPlayerId();
            if (callerId == null) return Unauthorized();
            if (playerId != callerId.Value) return Forbid();

            var settings = await _playerService.GetPlayerSettingsAsync(playerId);
            if (settings == null)
            {
                return NotFound("Settings not found for this player");
            }
            return Ok(settings);
        }

        [HttpGet("settings/allowNoAuth/{playerId}")]
        [AllowAnonymous]
        public async Task<ActionResult<bool>> CheckAllowNoAuth(int playerId)
        {
            var settings = await _playerService.GetPlayerSettingsAsync(playerId);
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

            var dart = new DartDesign(settings.DartColor, settings.DartMaterial, settings.FlightPicture);
            if (dart.Error() is { } dartError) return BadRequest(dartError);

            existing.Apply(dart);
            existing.AllowNoAuth = settings.AllowNoAuth;
            _playerService.UpdatePlayerSettings(existing);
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
                _playerService.CreatePlayerSettings(dto.PlayerId, new DartDesign(dto.DartColor));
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

            var dart = new DartDesign(dto.DartColor, dto.DartMaterial, dto.FlightPicture);
            if (dart.Error() is { } dartError) return BadRequest(dartError);

            var settings = _playerService.GetPlayerSettings(dto.PlayerId);
            if (settings == null)
            {
                // Create settings for existing users who don't have them
                _playerService.CreatePlayerSettings(dto.PlayerId, dart);
                settings = _playerService.GetPlayerSettings(dto.PlayerId);
            }
            if (settings != null)
            {
                settings.Apply(dart);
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
        public string? DartMaterial { get; set; }
        public string? FlightPicture { get; set; }
        public bool AllowNoAuth { get; set; }
    }
}
