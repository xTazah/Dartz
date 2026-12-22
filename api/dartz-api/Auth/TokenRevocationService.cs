using System.Collections.Concurrent;

namespace Dartz_API.Auth
{
    /// <summary>
    /// In-memory denylist of revoked JWT ids (jti). Logout adds the current
    /// token here so it stops being accepted before its natural expiry, which
    /// is what makes "logout" actually end the session on the API side.
    /// Entries are dropped once the token would have expired anyway.
    /// </summary>
    public class TokenRevocationService
    {
        private readonly ConcurrentDictionary<string, DateTime> _revoked = new();
        private DateTime _lastPrune = DateTime.UtcNow;

        public void Revoke(string jti, DateTime expiresUtc)
        {
            if (string.IsNullOrEmpty(jti)) return;
            _revoked[jti] = expiresUtc;
            PruneIfDue();
        }

        public bool IsRevoked(string? jti)
        {
            if (string.IsNullOrEmpty(jti)) return false;
            if (!_revoked.TryGetValue(jti, out var exp)) return false;
            if (exp <= DateTime.UtcNow)
            {
                _revoked.TryRemove(jti, out _);
                return false;
            }
            return true;
        }

        // userId -> unix seconds; tokens of that user issued before this are rejected.
        private readonly ConcurrentDictionary<int, long> _userCutoffs = new();

        /// <summary>
        /// Revokes every token of a user issued before <paramref name="nowUtc"/>
        /// (e.g. after a password change). A token issued in the same second or
        /// later stays valid, so the caller can immediately issue a fresh one.
        /// </summary>
        public void RevokeAllForUser(int userId, DateTime nowUtc)
        {
            _userCutoffs[userId] = new DateTimeOffset(nowUtc).ToUnixTimeSeconds();
        }

        /// <param name="issuedAtUtc">The token's iat, or null if it has none (legacy tokens).</param>
        public bool IsRevokedForUser(int? userId, DateTime? issuedAtUtc)
        {
            if (userId == null || !_userCutoffs.TryGetValue(userId.Value, out var cutoff)) return false;
            if (issuedAtUtc == null) return true;
            return new DateTimeOffset(DateTime.SpecifyKind(issuedAtUtc.Value, DateTimeKind.Utc)).ToUnixTimeSeconds() < cutoff;
        }

        private void PruneIfDue()
        {
            var now = DateTime.UtcNow;
            if (now - _lastPrune < TimeSpan.FromMinutes(10)) return;
            _lastPrune = now;
            foreach (var (key, exp) in _revoked)
            {
                if (exp <= now) _revoked.TryRemove(key, out _);
            }
        }
    }
}
