namespace Dartz.GameServer.Services;

/// <summary>
/// Per-user emote cooldown. Thread-safe, and bounded: expired entries are pruned
/// once <see cref="MaxEntries"/> is reached, and while the table is full of
/// active ones further users are refused.
/// </summary>
public class EmoteRateLimiter
{
    public static readonly TimeSpan Cooldown = TimeSpan.FromSeconds(2);
    public const int MaxEntries = 10_000;

    private readonly Dictionary<int, DateTime> _lastSent = new();
    private readonly object _sync = new();

    public bool TryAcquire(int userId) => TryAcquire(userId, DateTime.UtcNow);

    public bool TryAcquire(int userId, DateTime now)
    {
        lock (_sync)
        {
            if (_lastSent.TryGetValue(userId, out var last))
            {
                if (now - last < Cooldown) return false;
            }
            else if (_lastSent.Count >= MaxEntries)
            {
                foreach (var (id, sentAt) in _lastSent)
                {
                    if (now - sentAt >= Cooldown) _lastSent.Remove(id);
                }
                if (_lastSent.Count >= MaxEntries) return false;
            }

            _lastSent[userId] = now;
            return true;
        }
    }
}
