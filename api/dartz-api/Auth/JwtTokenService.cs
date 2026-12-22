using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;

namespace Dartz_API.Auth
{
    /// <summary>
    /// Issues signed JWT access tokens for authenticated players.
    /// The signing key, issuer and audience are shared with the game server
    /// (via JWT_* environment variables) so the same token validates on both.
    /// </summary>
    public class JwtTokenService
    {
        private readonly JwtOptions _options;

        /// <summary>How long an issued token stays valid.</summary>
        public static readonly TimeSpan Lifetime = TimeSpan.FromDays(7);

        public JwtTokenService(JwtOptions options)
        {
            _options = options;
        }

        public string CreateToken(int playerId, string username)
        {
            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_options.Key));
            var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

            var claims = new[]
            {
                // ClaimTypes.NameIdentifier maps to "nameid"; we read it back as the player id.
                new Claim(ClaimTypes.NameIdentifier, playerId.ToString()),
                new Claim(ClaimTypes.Name, username),
                new Claim(JwtRegisteredClaimNames.Sub, playerId.ToString()),
                // Unique token id so an individual token can be revoked on logout.
                new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString("N")),
                // Issue time, so all tokens issued before a password change can be revoked.
                new Claim(JwtRegisteredClaimNames.Iat, DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(), ClaimValueTypes.Integer64),
            };

            var token = new JwtSecurityToken(
                issuer: _options.Issuer,
                audience: _options.Audience,
                claims: claims,
                // The frontend re-issues a fresh token on every page load, so active
                // users stay logged in; a leaked token is bounded to this window.
                expires: DateTime.UtcNow.Add(Lifetime),
                signingCredentials: creds);

            return new JwtSecurityTokenHandler().WriteToken(token);
        }
    }
}
