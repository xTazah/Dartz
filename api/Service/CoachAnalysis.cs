using Dartz.Model;
using Dartz.Model.DTO;

namespace Dartz.Service
{
    /// <summary>
    /// Finds weaknesses and strengths in the darts a player really threw. A dart with
    /// multiplier 0 was never thrown; base score 0 with multiplier 1 is a miss.
    /// </summary>
    public static class CoachAnalysis
    {
        private const double Z = 1.28;
        private const int Bull = 25;
        private const int MinAttempts = 20;
        private const int MaxWeaknesses = 3;

        private const int DriftAbove = 170;
        private const int DriftMinDarts = 20;
        private const double DriftMinRatio = 1.5;
        private const double DriftMinZ = 1.96;

        private const int BustMinTurns = 5;
        private const int BustMinBusts = 3;
        private const double BustMinRate = 0.4;

        private sealed class Count
        {
            public int Hits, Attempts;
        }

        private sealed class Darts
        {
            public int Total;
            /// <summary>Index 1 to 20: the double or number of that value.</summary>
            public readonly Count[] Doubles = NewCounts();
            public readonly Count[] Numbers = NewCounts();
            public int Twenties, Fives, Ones, HighScoring;
            public readonly Dictionary<int, (int Busts, int Turns)> Busts = new();

            private static Count[] NewCounts() => Enumerable.Range(0, 21).Select(_ => new Count()).ToArray();
        }

        public static CoachTipsDto Analyse(IReadOnlyCollection<CoachTurnRow> turns)
        {
            var darts = new Darts();
            foreach (var turn in turns)
            {
                if (int.TryParse(turn.GameModeKey, out _)) ReadX01(turn, darts);
                else if (turn.GameModeKey == "double-training") ReadDoubleTraining(turn, darts);
                else if (turn.GameModeKey == "around-the-clock") ReadAroundTheClock(turn, darts);
            }

            var weaknesses = Compare("weakDouble", darts.Doubles, weak: true)
                .Concat(Compare("weakNumber", darts.Numbers, weak: true))
                .OrderByDescending(c => c.Gap)
                .Select(c => c.Tip)
                .ToList();
            if (Drift(darts) is { } drift) weaknesses.Add(drift);
            if (BustScore(darts) is { } bustScore) weaknesses.Add(bustScore);

            var tips = new CoachTipsDto
            {
                DartsAnalysed = darts.Total,
                Weaknesses = weaknesses.Take(MaxWeaknesses).ToList(),
                Strength = Compare("strongDouble", darts.Doubles, weak: false)
                    .OrderByDescending(c => (double)c.Tip.Hits!.Value / c.Tip.Attempts!.Value)
                    .Select(c => c.Tip)
                    .FirstOrDefault(),
            };
            if (tips.Weaknesses.Count == 0 && tips.Strength == null) tips.Progress = Progress(darts.Doubles);
            return tips;
        }

        private static IEnumerable<CoachDartRow> Thrown(CoachTurnRow turn) =>
            turn.Darts.TakeWhile(d => d.Multiplier != 0);

        private static void Record(Count count, bool hit)
        {
            count.Attempts++;
            if (hit) count.Hits++;
        }

        private static void ReadX01(CoachTurnRow turn, Darts darts)
        {
            var (busts, turns) = darts.Busts.GetValueOrDefault(turn.ScoreBefore);
            darts.Busts[turn.ScoreBefore] = (busts + (turn.IsBust ? 1 : 0), turns + 1);

            int remaining = turn.ScoreBefore;
            foreach (var dart in Thrown(turn))
            {
                darts.Total++;

                // Other out rules (or unknown) may aim at something else than the double.
                if (turn.OutMode == "double" && remaining is >= 2 and <= 40 && remaining % 2 == 0)
                    Record(darts.Doubles[remaining / 2], dart.Multiplier == 2 && dart.BaseScore == remaining / 2);

                if (remaining > DriftAbove)
                {
                    darts.HighScoring++;
                    if (dart.BaseScore == 20) darts.Twenties++;
                    else if (dart.BaseScore == 5) darts.Fives++;
                    else if (dart.BaseScore == 1) darts.Ones++;
                }

                remaining -= dart.BaseScore * dart.Multiplier;
                // Finished or bust: whatever follows is padding. Leaving 1 is only a
                // bust under some out rules, which the saved turn knows.
                if (remaining <= 0 || (remaining == 1 && turn.IsBust)) break;
            }
        }

        private static void ReadDoubleTraining(CoachTurnRow turn, Darts darts)
        {
            int target = turn.ScoreBefore;
            if (target is < 1 or > 20) return;

            foreach (var dart in Thrown(turn))
            {
                darts.Total++;
                bool hit = dart.BaseScore == target && dart.Multiplier == 2;
                Record(darts.Doubles[target], hit);
                if (hit && ++target > 20) break;
            }
        }

        private static void ReadAroundTheClock(CoachTurnRow turn, Darts darts)
        {
            int target = turn.ScoreBefore;
            if (target is < 1 or > 20 && target != Bull) return;

            foreach (var dart in Thrown(turn))
            {
                darts.Total++;
                bool hit = dart.BaseScore == target;
                // The bull is much smaller than a number, so it is not compared with them.
                if (target != Bull) Record(darts.Numbers[target], hit);
                if (!hit) continue;
                if (target == Bull) break;
                target = target == 20 ? Bull : target + 1;
            }
        }

        /// <summary>
        /// Targets whose hit rate is clearly below (or above) the pooled rate of all others,
        /// by the Wilson score interval.
        /// </summary>
        private static IEnumerable<(CoachTipDto Tip, double Gap)> Compare(string kind, Count[] counts, bool weak)
        {
            int hits = counts.Sum(c => c.Hits), attempts = counts.Sum(c => c.Attempts);
            for (int n = 1; n < counts.Length; n++)
            {
                var own = counts[n];
                int others = attempts - own.Attempts;
                if (own.Attempts < MinAttempts || others < MinAttempts) continue;

                double othersRate = (double)(hits - own.Hits) / others;
                var (lower, upper) = Wilson(own.Hits, own.Attempts);
                if (weak ? upper >= othersRate : lower <= othersRate) continue;

                var tip = new CoachTipDto
                {
                    Kind = kind,
                    N = n,
                    Hits = own.Hits,
                    Attempts = own.Attempts,
                    OthersRate = othersRate,
                };
                yield return (tip, Math.Abs(othersRate - (double)own.Hits / own.Attempts));
            }
        }

        private static (double Lower, double Upper) Wilson(int hits, int attempts)
        {
            double p = (double)hits / attempts, z2 = Z * Z / attempts;
            double centre = p + z2 / 2;
            double half = Z * Math.Sqrt(p * (1 - p) / attempts + z2 / (4 * attempts));
            return ((centre - half) / (1 + z2), (centre + half) / (1 + z2));
        }

        /// <summary>5 is left of 20 and 1 is right of it.</summary>
        private static CoachTipDto? Drift(Darts darts)
        {
            int a = darts.Fives, b = darts.Ones;
            // Fewer darts around the 20 means the player probably aims elsewhere.
            if ((darts.Twenties + a + b) * 2 < darts.HighScoring) return null;
            if (a + b < DriftMinDarts || Math.Max(a, b) < DriftMinRatio * Math.Min(a, b)) return null;
            if (Math.Abs(a - b) / Math.Sqrt(a + b) < DriftMinZ) return null;

            return new CoachTipDto { Kind = "drift", Side = a > b ? "left" : "right", Fives = a, Ones = b };
        }

        private static CoachTipDto? BustScore(Darts darts) => darts.Busts
            .Where(s => s.Value.Turns >= BustMinTurns && s.Value.Busts >= BustMinBusts
                && (double)s.Value.Busts / s.Value.Turns >= BustMinRate)
            .OrderByDescending(s => s.Value.Busts)
            .ThenByDescending(s => (double)s.Value.Busts / s.Value.Turns)
            .ThenBy(s => s.Key)
            .Select(s => new CoachTipDto { Kind = "bustScore", Score = s.Key, Busts = s.Value.Busts, Turns = s.Value.Turns })
            .FirstOrDefault();

        private static CoachProgressDto? Progress(Count[] doubles)
        {
            int total = doubles.Sum(c => c.Attempts);
            if (total == 0) return null;

            int n = Enumerable.Range(1, 20)
                .Where(i => doubles[i].Attempts > 0)
                .OrderBy(i => Math.Abs(doubles[i].Attempts - MinAttempts))
                .ThenByDescending(i => doubles[i].Attempts)
                .ThenByDescending(i => i)
                .First();
            return new CoachProgressDto
            {
                Double = n,
                Attempts = doubles[n].Attempts,
                OtherAttempts = total - doubles[n].Attempts,
                Needed = MinAttempts,
            };
        }
    }
}
