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
