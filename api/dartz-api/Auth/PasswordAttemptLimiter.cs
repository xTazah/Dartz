using System.Collections.Concurrent;

namespace Dartz_API.Auth
{
    /// <summary>
    /// Bounds password guessing through the local-player verification endpoint.
    /// That endpoint is only called by the game server (one IP), so the usual
    /// per-IP rate limit does not apply; failed attempts are counted per calling
    /// user (across all targets) and per caller+target pair in a fixed window.
    /// Limits are never keyed on the target alone, so other callers' failures can
    /// never lock a genuine caller out of adding that target.
    /// </summary>
    public class PasswordAttemptLimiter
    {
        public static readonly TimeSpan Window = TimeSpan.FromMinutes(15);
        public const int MaxFailuresPerCaller = 10;
        public const int MaxFailuresPerPair = 5;

        private readonly ConcurrentDictionary<string, (DateTime Start, int Count)> _failures = new();
        private DateTime _lastPrune = DateTime.UtcNow;

        public bool IsBlocked(int callerUserId, int targetUserId)
        {
            return Count($"caller:{callerUserId}") >= MaxFailuresPerCaller
                || Count($"pair:{callerUserId}:{targetUserId}") >= MaxFailuresPerPair;
        }

        public void RecordFailure(int callerUserId, int targetUserId)
        {
            Increment($"caller:{callerUserId}");
            Increment($"pair:{callerUserId}:{targetUserId}");
            PruneIfDue();
        }

        private int Count(string key)
        {
            if (!_failures.TryGetValue(key, out var entry)) return 0;
            return DateTime.UtcNow - entry.Start < Window ? entry.Count : 0;
        }

        private void Increment(string key)
        {
            var now = DateTime.UtcNow;
            _failures.AddOrUpdate(key, (now, 1), (_, e) =>
                now - e.Start >= Window ? (now, 1) : (e.Start, e.Count + 1));
        }

        private void PruneIfDue()
        {
            var now = DateTime.UtcNow;
            if (now - _lastPrune < TimeSpan.FromMinutes(10)) return;
            _lastPrune = now;
            foreach (var (key, entry) in _failures)
            {
                if (now - entry.Start >= Window) _failures.TryRemove(key, out _);
            }
        }
    }
}
