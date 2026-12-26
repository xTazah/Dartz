using System.Threading.RateLimiting;

namespace Dartz.GameServer.Services;

/// <summary>Per-user limits for chatting. Idle users are forgotten by the limiter itself.</summary>
public sealed class ChatRateLimiter : IDisposable
{
    public const int MessageBurst = 10;
    public const int SignalBurst = 30;

    private readonly PartitionedRateLimiter<int> _messages = Create(MessageBurst, perSecond: 1);
    private readonly PartitionedRateLimiter<int> _signals = Create(SignalBurst, perSecond: 3);

    /// <summary>Lobby messages, reactions and deletions.</summary>
    public bool TryMessage(int userId) => TryAcquire(_messages, userId);

    /// <summary>Hints that a direct message changed. The REST API limits the messages themselves.</summary>
    public bool TrySignal(int userId) => TryAcquire(_signals, userId);

    private static bool TryAcquire(PartitionedRateLimiter<int> limiter, int userId)
    {
        using var lease = limiter.AttemptAcquire(userId);
        return lease.IsAcquired;
    }

    private static PartitionedRateLimiter<int> Create(int burst, int perSecond) =>
        PartitionedRateLimiter.Create<int, int>(userId =>
            RateLimitPartition.GetTokenBucketLimiter(userId, _ => new TokenBucketRateLimiterOptions
            {
                TokenLimit = burst,
                TokensPerPeriod = perSecond,
                ReplenishmentPeriod = TimeSpan.FromSeconds(1),
                QueueLimit = 0,
            }));

    public void Dispose()
    {
        _messages.Dispose();
        _signals.Dispose();
    }
}
