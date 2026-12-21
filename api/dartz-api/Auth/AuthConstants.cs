namespace Dartz_API.Auth
{
    public static class AuthConstants
    {
        /// <summary>HttpOnly cookie that carries the JWT access token.</summary>
        public const string TokenCookieName = "SessionId";

        /// <summary>
        /// Header the game server uses to authenticate trusted server-to-server
        /// match submissions. The value is a shared secret (GAMESERVER_API_KEY env var).
        /// </summary>
        public const string ServiceKeyHeader = "X-Service-Key";

        /// <summary>Rate limiting policy applied to login/signup to slow brute force.</summary>
        public const string AuthRateLimitPolicy = "auth";

        /// <summary>Minimum accepted password length on signup.</summary>
        public const int MinPasswordLength = 8;
    }
}
