using System.Threading.RateLimiting;

namespace Dartz_API.Auth
{
    /// <summary>
    /// Limits how fast one player can send, react and delete. Keyed on the player,
    /// which the rate limiting middleware can't do as it runs before authentication.
    /// </summary>
    public sealed class ChatRateLimiter : IDisposable
    {
        public const int Burst = 20;

        private readonly PartitionedRateLimiter<int> _limiter = PartitionedRateLimiter.Create<int, int>(playerId =>
            RateLimitPartition.GetTokenBucketLimiter(playerId, _ => new TokenBucketRateLimiterOptions
            {
                TokenLimit = Burst,
                TokensPerPeriod = 1,
                ReplenishmentPeriod = TimeSpan.FromSeconds(1),
                QueueLimit = 0,
            }));

        public bool TryAcquire(int playerId)
        {
            using var lease = _limiter.AttemptAcquire(playerId);
            return lease.IsAcquired;
        }

        public void Dispose() => _limiter.Dispose();
    }
}
