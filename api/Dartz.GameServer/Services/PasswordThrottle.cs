namespace Dartz.GameServer.Services;

/// <summary>
/// Limits lobby password guesses per user account, across all lobbies and
/// connections. Memory is bounded: expired entries are pruned and, at capacity,
/// the oldest entry makes room.
/// </summary>
public class PasswordThrottle
{
    public const int MaxAttempts = 5;
    public static readonly TimeSpan Window = TimeSpan.FromMinutes(1);

    private readonly int _capacity;
    private readonly Dictionary<int, (int Count, DateTime Start)> _attempts = new();

    public PasswordThrottle(int capacity = 10_000) => _capacity = capacity;

    public int Count { get { lock (_attempts) return _attempts.Count; } }

    /// <summary>
    /// Counts an attempt before it is checked, so parallel guesses can't slip
    /// through. Returns false (with the remaining wait) when the user is blocked.
    /// </summary>
    public bool TryAcquire(int userId, DateTime now, out TimeSpan retryAfter)
    {
        retryAfter = TimeSpan.Zero;
        lock (_attempts)
        {
            if (_attempts.TryGetValue(userId, out var entry) && now - entry.Start < Window)
            {
                if (entry.Count >= MaxAttempts)
                {
                    retryAfter = entry.Start + Window - now;
                    return false;
                }
                _attempts[userId] = (entry.Count + 1, entry.Start);
                return true;
            }

            if (!_attempts.ContainsKey(userId) && _attempts.Count >= _capacity)
                MakeRoom(now);
            _attempts[userId] = (1, now);
            return true;
        }
    }

    /// <summary>
    /// Takes back one attempt that turned out to be correct. Earlier wrong guesses
    /// stay counted, so joining a lobby with a known password can't reset them.
    /// </summary>
    public void Refund(int userId)
    {
        lock (_attempts)
        {
            if (!_attempts.TryGetValue(userId, out var entry)) return;
            if (entry.Count <= 1) _attempts.Remove(userId);
            else _attempts[userId] = (entry.Count - 1, entry.Start);
        }
    }

    private void MakeRoom(DateTime now)
    {
        foreach (var id in _attempts.Where(e => now - e.Value.Start >= Window).Select(e => e.Key).ToList())
            _attempts.Remove(id);
        if (_attempts.Count >= _capacity)
            _attempts.Remove(_attempts.MinBy(e => e.Value.Start).Key);
    }
}
