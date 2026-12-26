using Dartz.Model.DTO;

namespace Dartz.Service
{
    /// <summary>The practice drills. The frontend's copy is gameLogic/training.ts.</summary>
    public static class TrainingDrills
    {
        public const string Double = "double";
        public const string Number = "number";
        public const string Scoring = "scoring";
        public const string Checkout = "checkout";

        public const int Darts = 30;
        public const int CheckoutAttempts = 10;
        public const int ScoringTarget = 20;
        private const int Bull = 25;

        /// <summary>Why a result can't be true, or null when it can.</summary>
        public static string? Validate(TrainingResultRequest result)
        {
            if (result.Drill is not (Double or Number or Scoring or Checkout)) return "Unknown drill";

            var targetAllowed = result.Drill switch
            {
                Double => result.Target is >= 1 and <= 20 or Bull,
                Number => result.Target is >= 1 and <= 20,
                Scoring => result.Target == ScoringTarget,
                _ => result.Target == null,
            };
            if (!targetAllowed) return "Invalid target";

            var attempts = result.Drill == Checkout ? CheckoutAttempts : Darts;
            if (result.Attempts != attempts) return "Invalid number of attempts";
            if (result.Hits is not int hits || hits < 0 || hits > attempts) return "Invalid number of hits";

            // A hit in the 20 is worth 1, 2 or 3 times 20.
            var pointsAllowed = result.Drill == Scoring
                ? result.Points is int points && points >= 20 * hits && points <= 60 * hits && points % 20 == 0
                : result.Points == 0;
            return pointsAllowed ? null : "Invalid points";
        }
    }
}
